import JSZip from "jszip";
import { APP_CREATOR, APP_NAME } from "@/config/constants";
import { DEFAULT_MODEL_ID } from "@/config/models";
import { DEFAULT_PERSONA_ID } from "@/config/personas";
import { escapeHtml } from "@/lib/utils/security";
import { createId, triggerFileDownload } from "@/lib/utils/tokens";
import { escapeCsvCell, sanitizeFilename, workspaceBackupSchema } from "@/lib/utils/validators";
import type {
  ArtifactRecord,
  ChatRecord,
  MessageNode,
  PersonaRecord,
  PromptTemplateRecord,
  StorageRepository,
  WorkspaceBackup,
} from "@/types";

export interface ExportOptions {
  includeReasoning?: boolean;
  includeFootnotes?: boolean;
}

/** Export a single active conversation branch as clean Markdown with YAML frontmatter. */
export function formatChatAsMarkdown(
  chat: ChatRecord,
  activeMessages: readonly MessageNode[],
  options: ExportOptions = {},
): string {
  const { includeReasoning = false, includeFootnotes = true } = options;
  const frontmatter = [
    "---",
    `title: "${chat.title.replace(/"/g, '\\"')}"`,
    `model: "${chat.modelId}"`,
    `date: "${new Date(chat.updatedAt).toISOString()}"`,
    `app: "${APP_NAME} (Engineered by ${APP_CREATOR})"`,
    "---",
    "",
  ].join("\n");

  const body = activeMessages
    .map((m) => {
      const heading = m.role === "user" ? "## User" : `## Nexus AI (${m.model ?? chat.modelId})`;
      const chunks: string[] = [heading];

      if (includeReasoning && m.reasoningContent?.trim()) {
        chunks.push(
          `<details>\n<summary>Thought Process</summary>\n\n${m.reasoningContent.trim()}\n\n</details>`,
        );
      }

      chunks.push(m.content);

      if (includeFootnotes && m.grounding?.sources.length) {
        const footnotes = m.grounding.sources
          .map((s) => `[${s.id}]: ${s.uri} "${s.title.replace(/"/g, "'")}"`)
          .join("\n");
        chunks.push(`**Sources:**\n${footnotes}`);
      }

      return chunks.join("\n\n");
    })
    .join("\n\n---\n\n");

  return `${frontmatter}# ${chat.title}\n\n${body}\n`;
}

/** Export a single conversation as a standalone offline-readable styled HTML document. */
export function formatChatAsHtml(
  chat: ChatRecord,
  activeMessages: readonly MessageNode[],
): string {
  const items = activeMessages
    .map((m) => {
      const roleLabel = m.role === "user" ? "User" : `Nexus AI · ${escapeHtml(m.model ?? chat.modelId)}`;
      const bg = m.role === "user" ? "#1e293b" : "#0f172a";
      return `<section style="background:${bg};border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:18px;margin-bottom:16px;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;">${roleLabel}</div>
        <pre style="white-space:pre-wrap;word-break:break-word;font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.65;margin:0;color:#e2e8f0;">${escapeHtml(m.content)}</pre>
      </section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(chat.title)} — ${APP_NAME}</title>
</head>
<body style="background:#05070b;color:#f1f5f9;font-family:Inter,system-ui,sans-serif;margin:0;padding:32px 16px;">
  <main style="max-width:780px;margin:0 auto;">
    <header style="margin-bottom:24px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:14px;">
      <h1 style="margin:0;font-size:24px;">${escapeHtml(chat.title)}</h1>
      <p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">Exported from ${APP_NAME} • Engineered by ${APP_CREATOR} • ${new Date(chat.updatedAt).toLocaleString("en-IN")}</p>
    </header>
    ${items}
  </main>
</body>
</html>`;
}

export function downloadChatMarkdown(
  chat: ChatRecord,
  activeMessages: readonly MessageNode[],
  options?: ExportOptions,
): void {
  const md = formatChatAsMarkdown(chat, activeMessages, options);
  const name = `${sanitizeFilename(chat.title, "nexus_chat")}.md`;
  triggerFileDownload(new Blob([md], { type: "text/markdown;charset=utf-8" }), name);
}

export function downloadChatHtml(chat: ChatRecord, activeMessages: readonly MessageNode[]): void {
  const html = formatChatAsHtml(chat, activeMessages);
  const name = `${sanitizeFilename(chat.title, "nexus_chat")}.html`;
  triggerFileDownload(new Blob([html], { type: "text/html;charset=utf-8" }), name);
}

export interface WhiteLabelReportOptions {
  brandName: string;
  footerNote?: string;
}

/**
 * Studio Pro White-Label HTML report export (custom brand/author, zero Nexus watermark).
 */
export function formatWhiteLabelHtml(
  chat: ChatRecord,
  activeMessages: readonly MessageNode[],
  options: WhiteLabelReportOptions,
): string {
  const brand = options.brandName.trim() || "Client Report";
  const footer = options.footerNote?.trim() ?? "";
  const items = activeMessages
    .map((m) => {
      const roleLabel = m.role === "user" ? "Prompt" : `Response · ${escapeHtml(m.model ?? chat.modelId)}`;
      const bg = m.role === "user" ? "#f8fafc" : "#ffffff";
      return `<section style="background:${bg};border:1px solid #e2e8f0;border-radius:12px;padding:18px;margin-bottom:14px;">
        <div style="font-size:11px;color:#64748b;margin-bottom:8px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;">${roleLabel}</div>
        <pre style="white-space:pre-wrap;word-break:break-word;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:1.68;margin:0;color:#0f172a;">${escapeHtml(m.content)}</pre>
      </section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(chat.title)} — ${escapeHtml(brand)}</title>
</head>
<body style="background:#f1f5f9;color:#0f172a;font-family:Inter,system-ui,sans-serif;margin:0;padding:36px 16px;">
  <main style="max-width:820px;margin:0 auto;">
    <header style="margin-bottom:24px;border-bottom:2px solid #0f172a;padding-bottom:14px;display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;">
      <div>
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#475569;">${escapeHtml(brand)}</div>
        <h1 style="margin:4px 0 0;font-size:24px;">${escapeHtml(chat.title)}</h1>
      </div>
      <div style="font-size:12px;color:#64748b;">${new Date(chat.updatedAt).toLocaleDateString("en-IN")}</div>
    </header>
    ${items}
    ${footer ? `<footer style="margin-top:28px;border-top:1px solid #cbd5e1;padding-top:12px;font-size:11px;color:#64748b;">${escapeHtml(footer)}</footer>` : ""}
  </main>
</body>
</html>`;
}

export function downloadWhiteLabelHtml(
  chat: ChatRecord,
  activeMessages: readonly MessageNode[],
  options: WhiteLabelReportOptions,
): void {
  const html = formatWhiteLabelHtml(chat, activeMessages, options);
  const name = `${sanitizeFilename(chat.title, "client_report")}-report.html`;
  triggerFileDownload(new Blob([html], { type: "text/html;charset=utf-8" }), name);
}

/**
 * Studio Pro Token-Spend & Audit CSV ledger export (formula-injection safe).
 */
export function formatTokenAuditCsv(
  chats: readonly ChatRecord[],
  messagesByChat: Record<string, Record<string, MessageNode>>,
): string {
  const headers = [
    "Chat Title",
    "Date (ISO)",
    "Role",
    "Model",
    "Prompt Tokens",
    "Thought Tokens",
    "Output Tokens",
    "Total Tokens",
    "TTFT (ms)",
    "TPS",
    "Failover Count",
    "Status",
  ];
  const rows: string[] = [headers.map((h) => escapeCsvCell(h)).join(",")];

  for (const chat of chats) {
    const msgs = Object.values(messagesByChat[chat.id] ?? {}).sort((a, b) => a.createdAt - b.createdAt);
    for (const m of msgs) {
      rows.push(
        [
          chat.title,
          new Date(m.createdAt).toISOString(),
          m.role,
          m.model ?? chat.modelId,
          m.usage?.promptTokens ?? 0,
          m.usage?.thoughtTokens ?? 0,
          m.usage?.outputTokens ?? 0,
          m.usage?.totalTokens ?? 0,
          m.usage?.ttftMs ?? "",
          m.usage?.tokensPerSecond ?? "",
          m.failoverHistory?.length ?? 0,
          m.status,
        ]
          .map((cell) => escapeCsvCell(cell))
          .join(","),
      );
    }
  }
  return `${rows.join("\n")}\n`;
}

export function downloadTokenAuditCsv(
  chats: readonly ChatRecord[],
  messagesByChat: Record<string, Record<string, MessageNode>>,
): void {
  const csv = formatTokenAuditCsv(chats, messagesByChat);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    `nexus-token-audit-${dateTag}.csv`,
  );
}

export function downloadChatJson(
  chat: ChatRecord,
  allMessages: readonly MessageNode[],
  artifacts: readonly ArtifactRecord[],
): void {
  const payload = {
    schemaVersion: 2,
    app: "nexus-ai-3d",
    chat,
    messages: allMessages,
    artifacts,
  };
  const name = `${sanitizeFilename(chat.title, "nexus_chat")}.json`;
  triggerFileDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    name,
  );
}

/** Export every artifact inside a chat as a single `.zip` bundle. */
export async function downloadArtifactsZip(
  chatTitle: string,
  artifacts: readonly ArtifactRecord[],
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const art of artifacts) {
    const active =
      art.versions.find((v) => v.version === art.activeVersion) ??
      art.versions[art.versions.length - 1];
    if (!active) continue;
    let filename = sanitizeFilename(art.filename, `${art.kind}.txt`);
    if (usedNames.has(filename)) {
      filename = `${art.activeVersion}-${filename}`;
    }
    usedNames.add(filename);
    zip.file(filename, active.code);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  triggerFileDownload(blob, `${sanitizeFilename(chatTitle, "nexus_artifacts")}.zip`);
}

export async function downloadWorkspaceBackup(repo: StorageRepository): Promise<WorkspaceBackup> {
  const backup = await repo.exportBackup();
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
    `nexus-backup-${dateTag}.nexus.json`,
  );
  return backup;
}

/* ────────────────── MIGRATION & IMPORT ENGINE ────────────────── */
export interface ImportPreviewSummary {
  format: "nexus-backup" | "chatgpt" | "markdown" | "unknown";
  chatCount: number;
  messageCount: number;
  personaCount: number;
  memoryCount: number;
  promptCount: number;
  error?: string;
}

interface ChatGptNode {
  id: string;
  parent: string | null;
  children: string[];
  message?: {
    id: string;
    author?: { role?: string };
    create_time?: number;
    content?: { parts?: unknown[] };
  } | null;
}

interface ChatGptConversation {
  title?: string;
  create_time?: number;
  update_time?: number;
  mapping?: Record<string, ChatGptNode>;
}

export function previewImportFile(rawText: string, filename: string): ImportPreviewSummary {
  if (filename.toLowerCase().endsWith(".md")) {
    const headings = rawText.match(/^##\s+/gm)?.length ?? 1;
    return {
      format: "markdown",
      chatCount: 1,
      messageCount: headings,
      personaCount: 0,
      memoryCount: 0,
      promptCount: 0,
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return {
      format: "unknown",
      chatCount: 0,
      messageCount: 0,
      personaCount: 0,
      memoryCount: 0,
      promptCount: 0,
      error: "File is not valid JSON or Markdown.",
    };
  }

  // Native Nexus backup
  if (typeof json === "object" && json !== null && "app" in json && (json as { app: unknown }).app === "nexus-ai-3d") {
    const checked = workspaceBackupSchema.safeParse(json);
    if (!checked.success) {
      return {
        format: "nexus-backup",
        chatCount: 0,
        messageCount: 0,
        personaCount: 0,
        memoryCount: 0,
        promptCount: 0,
        error: checked.error.issues[0]?.message ?? "Invalid Nexus backup schema.",
      };
    }
    return {
      format: "nexus-backup",
      chatCount: checked.data.chats.length,
      messageCount: checked.data.messages.length,
      personaCount: checked.data.personas.length,
      memoryCount: checked.data.memories.length,
      promptCount: checked.data.prompts.length,
    };
  }

  // ChatGPT conversations.json export
  if (Array.isArray(json) && json.length > 0 && typeof json[0] === "object" && json[0] !== null && "mapping" in json[0]) {
    const convs = json as ChatGptConversation[];
    let messageCount = 0;
    for (const c of convs) {
      messageCount += Object.values(c.mapping ?? {}).filter((n) => n.message?.content?.parts?.length).length;
    }
    return {
      format: "chatgpt",
      chatCount: convs.length,
      messageCount,
      personaCount: 0,
      memoryCount: 0,
      promptCount: 0,
    };
  }

  return {
    format: "unknown",
    chatCount: 0,
    messageCount: 0,
    personaCount: 0,
    memoryCount: 0,
    promptCount: 0,
    error: "Unrecognized format. Supply a .nexus.json backup, ChatGPT conversations.json, or .md transcript.",
  };
}

/**
 * Import ChatGPT `conversations.json` preserving its branching tree into Nexus DAG.
 */
export async function importChatGptConversations(
  rawJson: string,
  repo: StorageRepository,
): Promise<{ chatsImported: number; messagesImported: number }> {
  const convs = JSON.parse(rawJson) as ChatGptConversation[];
  let chatsImported = 0;
  let messagesImported = 0;

  for (const conv of convs) {
    if (!conv.mapping) continue;
    const chatId = createId();
    const idMap = new Map<string, string>();
    const nodes = Object.values(conv.mapping);
    for (const n of nodes) idMap.set(n.id, createId());

    const createdMessages: MessageNode[] = [];
    for (const n of nodes) {
      const role = n.message?.author?.role;
      if (role !== "user" && role !== "assistant") continue;
      const text = (n.message?.content?.parts ?? [])
        .filter((p): p is string => typeof p === "string")
        .join("\n")
        .trim();
      if (!text) continue;

      const msgId = idMap.get(n.id)!;
      const mappedParent = n.parent ? idMap.get(n.parent) ?? null : null;
      const ts = Math.round((n.message?.create_time ?? conv.create_time ?? Date.now() / 1000) * 1000);

      createdMessages.push({
        id: msgId,
        chatId,
        parentId: mappedParent,
        childrenIds: n.children.map((cid) => idMap.get(cid)).filter((v): v is string => Boolean(v)),
        activeChildIndex: 0,
        role,
        content: text,
        status: "complete",
        createdAt: ts,
        updatedAt: ts,
      });
    }

    if (createdMessages.length === 0) continue;

    // Repair parent links skipping system/empty ChatGPT nodes
    const msgSet = new Set(createdMessages.map((m) => m.id));
    for (const m of createdMessages) {
      if (m.parentId && !msgSet.has(m.parentId)) m.parentId = null;
      m.childrenIds = m.childrenIds.filter((cid) => msgSet.has(cid));
    }
    createdMessages.sort((a, b) => a.createdAt - b.createdAt);

    // Ensure linear root-to-child wiring for orphaned nodes if system node dropped
    for (let i = 1; i < createdMessages.length; i += 1) {
      const curr = createdMessages[i]!;
      const prev = createdMessages[i - 1]!;
      if (!curr.parentId) {
        curr.parentId = prev.id;
        if (!prev.childrenIds.includes(curr.id)) prev.childrenIds.push(curr.id);
      }
    }

    for (const m of createdMessages) {
      await repo.saveMessage(m);
      messagesImported += 1;
    }

    const last = createdMessages[createdMessages.length - 1]!;
    await repo.saveChat({
      id: chatId,
      title: (conv.title ?? "Imported ChatGPT Thread").slice(0, 80),
      folderId: null,
      tags: ["imported", "chatgpt"],
      personaId: DEFAULT_PERSONA_ID,
      modelId: DEFAULT_MODEL_ID,
      rootMessageId: createdMessages[0]!.id,
      messageCount: createdMessages.length,
      isPinned: false,
      isArchived: false,
      isTemporary: false,
      hasAttachments: false,
      hasArtifacts: false,
      hasGrounding: false,
      hasBookmarkedMessage: false,
      lastMessagePreview: last.content.slice(0, 120),
      createdAt: createdMessages[0]!.createdAt,
      updatedAt: last.updatedAt,
    });
    chatsImported += 1;
  }

  return { chatsImported, messagesImported };
}

/** Import a native `.nexus.json` workspace backup in merge or overwrite mode. */
export async function importNexusBackup(
  rawJson: string,
  repo: StorageRepository,
  mode: "merge" | "overwrite",
): Promise<{ chatsImported: number; messagesImported: number }> {
  const checked = workspaceBackupSchema.safeParse(JSON.parse(rawJson));
  if (!checked.success) {
    throw new Error(checked.error.issues[0]?.message ?? "Invalid Nexus backup.");
  }

  if (mode === "overwrite") {
    await repo.deleteAllData();
  }

  const data = checked.data;
  for (const folder of data.folders) await repo.saveFolder(folder);
  for (const persona of data.personas) await repo.savePersona(persona as PersonaRecord);
  for (const memory of data.memories) await repo.saveMemory(memory);
  for (const prompt of data.prompts) await repo.savePrompt(prompt as PromptTemplateRecord);

  // Remap IDs on merge to prevent accidental overwrite collisions
  const chatIdMap = new Map<string, string>();
  const msgIdMap = new Map<string, string>();

  const chats = data.chats as unknown as ChatRecord[];
  const messages = data.messages as unknown as MessageNode[];
  const artifacts = data.artifacts as unknown as ArtifactRecord[];

  for (const c of chats) {
    chatIdMap.set(c.id, mode === "merge" ? createId() : c.id);
  }
  for (const m of messages) {
    msgIdMap.set(m.id, mode === "merge" ? createId() : m.id);
  }

  for (const m of messages) {
    await repo.saveMessage({
      ...m,
      id: msgIdMap.get(m.id) ?? m.id,
      chatId: chatIdMap.get(m.chatId) ?? m.chatId,
      parentId: m.parentId ? msgIdMap.get(m.parentId) ?? null : null,
      childrenIds: (m.childrenIds ?? []).map((cid) => msgIdMap.get(cid) ?? cid),
    });
  }

  for (const a of artifacts) {
    await repo.saveArtifact({
      ...a,
      id: mode === "merge" ? createId() : a.id,
      chatId: chatIdMap.get(a.chatId) ?? a.chatId,
      messageId: msgIdMap.get(a.messageId) ?? a.messageId,
    });
  }

  for (const c of chats) {
    await repo.saveChat({
      ...c,
      id: chatIdMap.get(c.id) ?? c.id,
      rootMessageId: c.rootMessageId ? msgIdMap.get(c.rootMessageId) ?? null : null,
    });
  }

  return { chatsImported: chats.length, messagesImported: messages.length };
}

/** Import a Markdown transcript as a single conversation. */
export async function importMarkdownTranscript(
  rawMd: string,
  filename: string,
  repo: StorageRepository,
): Promise<{ chatId: string; messagesImported: number }> {
  const titleMatch = rawMd.match(/^#\s+([^\n]+)/m);
  const title = (titleMatch?.[1] ?? filename.replace(/\.md$/i, "")).trim().slice(0, 80);
  const chatId = createId();
  const sections = rawMd.split(/\n##\s+/).slice(1);
  const now = Date.now();
  const msgs: MessageNode[] = [];

  if (sections.length === 0) {
    msgs.push({
      id: createId(),
      chatId,
      parentId: null,
      childrenIds: [],
      activeChildIndex: 0,
      role: "user",
      content: rawMd.trim(),
      status: "complete",
      createdAt: now,
      updatedAt: now,
    });
  } else {
    let prevId: string | null = null;
    for (let i = 0; i < sections.length; i += 1) {
      const sec = sections[i]!;
      const [header = "", ...rest] = sec.split("\n");
      const content = rest.join("\n").replace(/\n---\s*$/, "").trim();
      if (!content) continue;
      const role = /user/i.test(header) ? "user" : "assistant";
      const id = createId();
      const node: MessageNode = {
        id,
        chatId,
        parentId: prevId,
        childrenIds: [],
        activeChildIndex: 0,
        role,
        content,
        status: "complete",
        createdAt: now + i * 1000,
        updatedAt: now + i * 1000,
      };
      if (prevId) {
        const prev = msgs.find((m) => m.id === prevId);
        if (prev) prev.childrenIds.push(id);
      }
      msgs.push(node);
      prevId = id;
    }
  }

  for (const m of msgs) await repo.saveMessage(m);
  await repo.saveChat({
    id: chatId,
    title: title || "Imported Markdown Chat",
    folderId: null,
    tags: ["imported"],
    personaId: DEFAULT_PERSONA_ID,
    modelId: DEFAULT_MODEL_ID,
    rootMessageId: msgs[0]?.id ?? null,
    messageCount: msgs.length,
    isPinned: false,
    isArchived: false,
    isTemporary: false,
    hasAttachments: false,
    hasArtifacts: false,
    hasGrounding: false,
    hasBookmarkedMessage: false,
    lastMessagePreview: msgs[msgs.length - 1]?.content.slice(0, 120) ?? "",
    createdAt: now,
    updatedAt: now,
  });

  return { chatId, messagesImported: msgs.length };
}
