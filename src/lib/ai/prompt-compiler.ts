import { CORE_IDENTITY_RULE, LANGUAGE_RULES } from "@/config/constants";
import type {
  ChatPayloadMessage,
  CustomInstructions,
  FolderRecord,
  LanguageMode,
  MemoryRecord,
  PersonaRecord,
} from "@/types";

export interface CompileSystemPromptInput {
  persona: PersonaRecord;
  languageMode: LanguageMode;
  customInstructions?: CustomInstructions;
  memories?: MemoryRecord[];
  folder?: FolderRecord | null;
  searchEnabled?: boolean;
  deepResearch?: boolean;
  overrideSystemPrompt?: string;
  simulateThinkingPrompt?: boolean;
}

/**
 * Compile the deterministic system instruction sent to Gemini:
 * Core Identity (Mukul Saini attribution) + Persona + Knowledge Files +
 * Folder Context + Global Instructions + Memories + Language + Mode Directives.
 */
export function compileSystemPrompt(input: CompileSystemPromptInput): string {
  const sections: string[] = [];

  // Mandatory non-negotiable brand & creator attribution
  sections.push(`# CORE IDENTITY\n${CORE_IDENTITY_RULE}`);

  const personaBody = input.overrideSystemPrompt?.trim() || input.persona.systemPrompt.trim();
  if (personaBody) {
    sections.push(`# ACTIVE PERSONA (${input.persona.name})\n${personaBody}`);
  }

  if (input.persona.knowledgeFiles.length > 0) {
    const knowledgeBlock = input.persona.knowledgeFiles
      .map((f) => `## File: ${f.name}\n${f.content}`)
      .join("\n\n");
    sections.push(`# PERSONA KNOWLEDGE BASE\n${knowledgeBlock}`);
  }

  if (input.folder?.knowledgeNotes?.trim()) {
    sections.push(
      `# PROJECT FOLDER CONTEXT (${input.folder.name})\n${input.folder.knowledgeNotes.trim()}`,
    );
  }

  if (input.customInstructions?.enabled) {
    const about = input.customInstructions.aboutUser.trim();
    const style = input.customInstructions.responseStyle.trim();
    if (about || style) {
      const ciParts: string[] = [];
      if (about) ciParts.push(`About the user:\n${about}`);
      if (style) ciParts.push(`Preferred response style:\n${style}`);
      sections.push(`# USER CUSTOM INSTRUCTIONS\n${ciParts.join("\n\n")}`);
    }
  }

  const activeMemories = (input.memories ?? []).filter((m) => m.enabled && !m.deletedAt);
  if (activeMemories.length > 0) {
    const memLines = activeMemories.map((m) => `- ${m.content.trim()}`).join("\n");
    sections.push(`# PERSISTENT USER MEMORY\nUse these approved facts naturally when relevant:\n${memLines}`);
  }

  sections.push(`# LANGUAGE REQUIREMENT\n${LANGUAGE_RULES[input.languageMode].instruction}`);

  if (input.deepResearch) {
    sections.push(
      "# DEEP RESEARCH MODE\nConduct thorough multi-angle analysis. Verify claims carefully, present structured executive sections, compare tradeoffs, include grounded citations whenever search results are present, and separate facts from assumptions.",
    );
  } else if (input.searchEnabled) {
    sections.push(
      "# LIVE WEB GROUNDING\nGround current facts in retrieved Google Search results. Never invent URLs or citations.",
    );
  }

  if (input.simulateThinkingPrompt) {
    sections.push(
      "# REASONING FORMAT\nThink step-by-step inside `<think>...</think>` tags first (verify premises, math, and edge cases), then provide the final answer outside the tags.",
    );
  }

  sections.push(
    "# ARTIFACT & DIAGRAM FORMATTING\nWhen asked to build runnable UIs, HTML widgets, React components, SVGs, or Mermaid diagrams, output clean self-contained fenced code blocks (```html, ```tsx, ```svg, ```mermaid) so they render in the Live Canvas.",
  );

  return sections.join("\n\n");
}

export interface GeminiContentPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiContentTurn {
  role: "user" | "model";
  parts: GeminiContentPart[];
}

/**
 * Guarantee strict Gemini alternation (`user -> model -> user`), skip leading
 * assistant greetings, collapse consecutive same-role turns, and serialize
 * multimodal attachments safely with filename headers.
 */
export function serializeMessagesForGemini(messages: ChatPayloadMessage[]): GeminiContentTurn[] {
  const turns: GeminiContentTurn[] = [];

  for (const msg of messages) {
    const parts: GeminiContentPart[] = [];
    let combinedText = msg.text.trim();

    if (msg.attachments && msg.attachments.length > 0) {
      const textAttachments: string[] = [];
      for (const att of msg.attachments) {
        if (att.textContent !== undefined) {
          textAttachments.push(
            `--- Attached File: ${att.name} ---\n\`\`\`\n${att.textContent}\n\`\`\``,
          );
        } else if (att.base64Data) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64Data,
            },
          });
        }
      }
      if (textAttachments.length > 0) {
        combinedText = [combinedText, ...textAttachments].filter(Boolean).join("\n\n");
      }
    }

    if (combinedText) {
      parts.unshift({ text: combinedText });
    }

    if (parts.length === 0) continue;

    // Gemini conversations must begin with a user turn
    if (turns.length === 0 && msg.role !== "user") {
      continue;
    }

    const prev = turns[turns.length - 1];
    if (prev && prev.role === msg.role) {
      prev.parts.push(...parts);
    } else {
      turns.push({ role: msg.role, parts });
    }
  }

  // Gemini 3.5+ / 3.8 / 4 forbid prefilled trailing model turns — always end on user
  while (turns.length > 0 && turns[turns.length - 1]?.role !== "user") {
    turns.pop();
  }

  return turns;
}
