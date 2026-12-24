import type { GroundingMetadata, GroundingSource, GroundingSupport } from "@/types";
import { sanitizeUrl } from "@/lib/utils/validators";

interface RawGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface RawGroundingSupport {
  segment?: {
    text?: string;
    startIndex?: number;
    endIndex?: number;
  };
  groundingChunkIndices?: number[];
}

export interface RawGeminiGroundingMetadata {
  webSearchQueries?: string[];
  groundingChunks?: RawGroundingChunk[];
  groundingSupports?: RawGroundingSupport[];
  searchEntryPoint?: {
    renderedContent?: string;
  };
}

function extractDomain(rawUri: string): string {
  try {
    return new URL(rawUri).hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
}

/**
 * Convert raw Gemini `groundingMetadata` into sanitized, deduplicated Nexus structures.
 * Blocks unsafe protocols (javascript:/data:/vbscript:) and skips invalid URLs.
 */
export function normalizeGroundingMetadata(
  raw: RawGeminiGroundingMetadata | undefined,
): GroundingMetadata | null {
  if (!raw) return null;

  const queries = Array.from(
    new Set((raw.webSearchQueries ?? []).map((q) => q.trim()).filter(Boolean)),
  );

  const sources: GroundingSource[] = [];
  const indexMap = new Map<number, number>();

  (raw.groundingChunks ?? []).forEach((chunk, originalIndex) => {
    const rawUri = chunk.web?.uri;
    if (!rawUri) return;
    const safeUri = sanitizeUrl(rawUri);
    if (!safeUri) return;

    const existing = sources.find((s) => s.uri === safeUri);
    if (existing) {
      indexMap.set(originalIndex, existing.id);
      return;
    }

    const id = sources.length + 1;
    sources.push({
      id,
      title: (chunk.web?.title ?? extractDomain(safeUri)).trim().slice(0, 180),
      uri: safeUri,
      domain: extractDomain(safeUri),
    });
    indexMap.set(originalIndex, id);
  });

  const supports: GroundingSupport[] = [];
  for (const sup of raw.groundingSupports ?? []) {
    const segmentText = sup.segment?.text ?? "";
    const mappedIds = Array.from(
      new Set(
        (sup.groundingChunkIndices ?? [])
          .map((idx) => indexMap.get(idx))
          .filter((id): id is number => id !== undefined),
      ),
    );
    if (!segmentText || mappedIds.length === 0) continue;

    // Attach snippet preview onto linked sources if absent
    for (const sid of mappedIds) {
      const target = sources.find((s) => s.id === sid);
      if (target && !target.snippet) {
        target.snippet = segmentText.trim().slice(0, 220);
      }
    }

    supports.push({
      segmentText,
      startIndex: sup.segment?.startIndex ?? 0,
      endIndex: sup.segment?.endIndex ?? segmentText.length,
      sourceIndices: mappedIds,
    });
  }

  const searchEntryPointHtml = raw.searchEntryPoint?.renderedContent;

  if (queries.length === 0 && sources.length === 0 && !searchEntryPointHtml) {
    return null;
  }

  return {
    queries,
    sources,
    supports,
    ...(searchEntryPointHtml ? { searchEntryPointHtml } : {}),
    answeredFromMemory: queries.length === 0 && sources.length === 0,
  };
}

/**
 * Merge incremental grounding chunks arriving across multiple stream events.
 */
export function mergeGroundingMetadata(
  prev: GroundingMetadata | null,
  next: GroundingMetadata,
): GroundingMetadata {
  if (!prev) return next;

  const queries = Array.from(new Set([...prev.queries, ...next.queries]));
  const sources = [...prev.sources];
  const remap = new Map<number, number>();

  for (const src of next.sources) {
    const match = sources.find((s) => s.uri === src.uri);
    if (match) {
      if (!match.snippet && src.snippet) match.snippet = src.snippet;
      remap.set(src.id, match.id);
    } else {
      const assignedId = sources.length + 1;
      sources.push({ ...src, id: assignedId });
      remap.set(src.id, assignedId);
    }
  }

  const supports = [...prev.supports];
  for (const sup of next.supports) {
    const remapped = Array.from(
      new Set(
        sup.sourceIndices
          .map((id) => remap.get(id))
          .filter((id): id is number => id !== undefined),
      ),
    );
    if (remapped.length === 0) continue;
    const dup = supports.some(
      (s) => s.startIndex === sup.startIndex && s.endIndex === sup.endIndex && s.segmentText === sup.segmentText,
    );
    if (!dup) {
      supports.push({ ...sup, sourceIndices: remapped });
    }
  }

  return {
    queries,
    sources,
    supports,
    ...(next.searchEntryPointHtml || prev.searchEntryPointHtml
      ? { searchEntryPointHtml: next.searchEntryPointHtml ?? prev.searchEntryPointHtml }
      : {}),
    answeredFromMemory: queries.length === 0 && sources.length === 0,
  };
}
