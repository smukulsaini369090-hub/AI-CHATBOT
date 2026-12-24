"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  LIMITS,
  SUPPORTED_CODE_EXTENSIONS,
  SUPPORTED_IMAGE_MIME_TYPES,
} from "@/config/constants";
import { createId, estimateTokens, sha256Hex } from "@/lib/utils/tokens";
import type { AttachmentMeta } from "@/types";

const MAX_IMAGE_DIM = 1600;

async function readFileAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file."));
    reader.readAsDataURL(blob);
  });
}

async function compressImageIfNeeded(
  file: File,
): Promise<{ blob: Blob; mimeType: string; width?: number; height?: number; thumbnailDataUrl?: string }> {
  if (file.type === "image/gif") {
    const b64 = await readFileAsBase64(file);
    return {
      blob: file,
      mimeType: file.type,
      thumbnailDataUrl: `data:${file.type};base64,${b64}`,
    };
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const { naturalWidth: w, naturalHeight: h } = img;
      const shouldResize = Math.max(w, h) > MAX_IMAGE_DIM || file.size > 2.5 * 1024 * 1024;

      const scale = shouldResize ? Math.min(1, MAX_IMAGE_DIM / Math.max(w, h)) : 1;
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));

      const canvas = document.createElement("canvas");
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ blob: file, mimeType: file.type || "image/png", width: w, height: h });
        return;
      }
      ctx.drawImage(img, 0, 0, tw, th);

      // Lightweight thumbnail for fast history rendering
      const thumbScale = Math.min(1, 320 / Math.max(w, h));
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.width = Math.max(1, Math.round(w * thumbScale));
      thumbCanvas.height = Math.max(1, Math.round(h * thumbScale));
      const tCtx = thumbCanvas.getContext("2d");
      tCtx?.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbnailDataUrl = thumbCanvas.toDataURL("image/webp", 0.72);

      if (!shouldResize) {
        resolve({ blob: file, mimeType: file.type || "image/png", width: w, height: h, thumbnailDataUrl });
        return;
      }

      const outMime = file.type === "image/png" ? "image/png" : "image/webp";
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve({ blob: file, mimeType: file.type || "image/png", width: w, height: h, thumbnailDataUrl });
          } else {
            resolve({ blob, mimeType: outMime, width: tw, height: th, thumbnailDataUrl });
          }
        },
        outMime,
        0.86,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ blob: file, mimeType: file.type || "image/png" });
    };
    img.src = url;
  });
}

function detectCodeLanguage(filename: string): string {
  const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  const map: Record<string, string> = {
    ".py": "python",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".js": "javascript",
    ".jsx": "jsx",
    ".html": "html",
    ".css": "css",
    ".scss": "scss",
    ".sql": "sql",
    ".json": "json",
    ".md": "markdown",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".csv": "csv",
    ".sh": "bash",
    ".ps1": "powershell",
    ".rs": "rust",
    ".go": "go",
    ".java": "java",
    ".kt": "kotlin",
    ".cpp": "cpp",
    ".c": "c",
    ".cs": "csharp",
  };
  return map[ext] ?? "text";
}

function classifyFileKind(file: File): AttachmentMeta["kind"] | null {
  if ((SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) return "image";
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("audio/")) return "audio";

  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".json") || lower.endsWith(".xml")) return "data";
  if (
    SUPPORTED_CODE_EXTENSIONS.some((ext) => lower.endsWith(ext)) ||
    file.type.startsWith("text/")
  ) {
    return lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".log") ? "text" : "code";
  }
  return null;
}

/**
 * Per-turn multimodal attachment pipeline — clears automatically on send so
 * legacy sticky-sidebar file leakage can never happen.
 */
export function useAttachments() {
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setIsProcessing(true);
    try {
      const processed: AttachmentMeta[] = [];
      for (const file of incoming) {
        if (file.size === 0) {
          toast.error(`Skipped empty file: ${file.name}`);
          continue;
        }
        if (file.size > LIMITS.MAX_FILE_BYTES) {
          toast.error(`${file.name} exceeds 10 MB limit.`);
          continue;
        }

        const kind = classifyFileKind(file);
        if (!kind) {
          toast.error(`Unsupported file type: ${file.name}`);
          continue;
        }

        if (kind === "image") {
          const opt = await compressImageIfNeeded(file);
          const buf = await opt.blob.arrayBuffer();
          const hash = await sha256Hex(buf);
          const base64Data = await readFileAsBase64(opt.blob);
          processed.push({
            id: createId(),
            name: file.name,
            mimeType: opt.mimeType,
            sizeBytes: opt.blob.size,
            sha256: hash,
            kind: "image",
            ...(opt.width ? { width: opt.width } : {}),
            ...(opt.height ? { height: opt.height } : {}),
            ...(opt.thumbnailDataUrl ? { thumbnailDataUrl: opt.thumbnailDataUrl } : {}),
            estimatedTokens: 258,
            base64Data,
          });
        } else if (kind === "pdf" || kind === "audio") {
          const buf = await file.arrayBuffer();
          const hash = await sha256Hex(buf);
          const base64Data = await readFileAsBase64(file);
          processed.push({
            id: createId(),
            name: file.name,
            mimeType: file.type || (kind === "pdf" ? "application/pdf" : "audio/webm"),
            sizeBytes: file.size,
            sha256: hash,
            kind,
            estimatedTokens: kind === "pdf" ? Math.ceil(file.size / 1000) : Math.ceil(file.size / 1500),
            base64Data,
          });
        } else {
          const text = await file.text();
          const hash = await sha256Hex(text);
          processed.push({
            id: createId(),
            name: file.name,
            mimeType: file.type || "text/plain",
            sizeBytes: file.size,
            sha256: hash,
            kind,
            language: detectCodeLanguage(file.name),
            estimatedTokens: estimateTokens(text),
            previewText: text,
          });
        }
      }

      if (processed.length > 0) {
        setAttachments((prev) => {
          const existingHashes = new Set(prev.map((a) => a.sha256));
          const fresh = processed.filter((p) => !existingHashes.has(p.sha256));
          const combined = [...prev, ...fresh];
          if (combined.length > LIMITS.MAX_ATTACHMENTS_PER_TURN) {
            toast.warning(`Max ${LIMITS.MAX_ATTACHMENTS_PER_TURN} attachments per message.`);
            return combined.slice(0, LIMITS.MAX_ATTACHMENTS_PER_TURN);
          }
          return combined;
        });
      }
    } finally {
      setIsProcessing(false);
    }
  }, []);

  /** Convert ultra-long pasted text (> 4,000 chars) into a clean attachment chip. */
  const addPastedTextAsFile = useCallback(async (text: string) => {
    const hash = await sha256Hex(text);
    const filename = `pasted-text-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.txt`;
    setAttachments((prev) => {
      if (prev.length >= LIMITS.MAX_ATTACHMENTS_PER_TURN) return prev;
      return [
        ...prev,
        {
          id: createId(),
          name: filename,
          mimeType: "text/plain",
          sizeBytes: new Blob([text]).size,
          sha256: hash,
          kind: "text",
          language: "text",
          estimatedTokens: estimateTokens(text),
          previewText: text,
        },
      ];
    });
    toast.info("Long paste converted to attachment chip.");
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const clearAttachments = useCallback(() => {
    setAttachments([]);
  }, []);

  const totalEstimatedTokens = attachments.reduce((sum, a) => sum + a.estimatedTokens, 0);

  return {
    attachments,
    isProcessing,
    totalEstimatedTokens,
    addFiles,
    addPastedTextAsFile,
    removeAttachment,
    clearAttachments,
  };
}
