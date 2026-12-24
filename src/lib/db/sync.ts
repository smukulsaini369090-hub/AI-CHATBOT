import { STORAGE_KEYS } from "@/config/constants";

export type SyncMessage =
  | { type: "chats-changed"; chatId?: string; tabId: string }
  | { type: "settings-changed"; tabId: string }
  | { type: "vault-changed"; kind: "personas" | "memories" | "prompts" | "folders"; tabId: string }
  | { type: "data-wiped"; tabId: string };

const TAB_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(STORAGE_KEYS.BROADCAST_CHANNEL);
  }
  return channel;
}

/** Notify other open Nexus AI 3D browser tabs of local mutations. */
export function publishSyncEvent(
  event:
    | { type: "chats-changed"; chatId?: string }
    | { type: "settings-changed" }
    | { type: "vault-changed"; kind: "personas" | "memories" | "prompts" | "folders" }
    | { type: "data-wiped" },
): void {
  const ch = getChannel();
  if (!ch) return;
  try {
    ch.postMessage({ ...event, tabId: TAB_ID } satisfies SyncMessage);
  } catch {
    // Channel may be closed during unload
  }
}

/** Subscribe to mutations from other open browser tabs (ignores self). */
export function subscribeSyncEvents(listener: (msg: SyncMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => undefined;

  const handler = (ev: MessageEvent<SyncMessage>) => {
    if (!ev.data || ev.data.tabId === TAB_ID) return;
    listener(ev.data);
  };
  ch.addEventListener("message", handler);
  return () => ch.removeEventListener("message", handler);
}
