import type { MessageNode } from "@/types";

export interface SiblingInfo {
  currentIndex: number; // 0-indexed
  total: number;
  parentId: string | null;
  siblingIds: string[];
}

export interface OutlineItem {
  messageId: string;
  preview: string;
  createdAt: number;
}

/**
 * Walk the active branch path from root to leaf following `activeChildIndex`
 * at every fork. Guards against cyclic or dangling pointers cleanly.
 */
export function getActivePath(
  messagesById: Readonly<Record<string, MessageNode>>,
  rootMessageId: string | null,
): MessageNode[] {
  if (!rootMessageId) return [];
  const path: MessageNode[] = [];
  const visited = new Set<string>();
  let currentId: string | null = rootMessageId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node: MessageNode | undefined = messagesById[currentId];
    if (!node || node.deletedAt) break;

    path.push(node);

    const liveChildren: string[] = node.childrenIds.filter((cid: string) => {
      const child: MessageNode | undefined = messagesById[cid];
      return Boolean(child && !child.deletedAt);
    });
    if (liveChildren.length === 0) break;

    const clamped = Math.min(Math.max(0, node.activeChildIndex), liveChildren.length - 1);
    currentId = liveChildren[clamped] ?? null;
  }

  return path;
}

/**
 * Collect sibling branch metadata for `< 2 / 3 >` switcher UI.
 */
export function getSiblingInfo(
  messagesById: Readonly<Record<string, MessageNode>>,
  messageId: string,
  allMessagesInChat?: MessageNode[],
): SiblingInfo {
  const node = messagesById[messageId];
  if (!node) {
    return { currentIndex: 0, total: 1, parentId: null, siblingIds: [messageId] };
  }

  if (node.parentId) {
    const parent = messagesById[node.parentId];
    if (parent) {
      const liveSiblings = parent.childrenIds.filter((cid) => {
        const c = messagesById[cid];
        return Boolean(c && !c.deletedAt);
      });
      const idx = Math.max(0, liveSiblings.indexOf(messageId));
      return {
        currentIndex: idx,
        total: Math.max(1, liveSiblings.length),
        parentId: node.parentId,
        siblingIds: liveSiblings.length > 0 ? liveSiblings : [messageId],
      };
    }
  }

  // Root-level sibling branches (editing the very first user turn)
  if (allMessagesInChat) {
    const roots = allMessagesInChat
      .filter((m) => m.parentId === null && !m.deletedAt)
      .sort((a, b) => a.createdAt - b.createdAt);
    const rootIds = roots.map((r) => r.id);
    const idx = Math.max(0, rootIds.indexOf(messageId));
    return {
      currentIndex: idx,
      total: Math.max(1, rootIds.length),
      parentId: null,
      siblingIds: rootIds.length > 0 ? rootIds : [messageId],
    };
  }

  return { currentIndex: 0, total: 1, parentId: null, siblingIds: [messageId] };
}

/**
 * Gather a node ID and every descendant ID for subtree deletion with undo.
 */
export function collectSubtreeIds(
  messagesById: Readonly<Record<string, MessageNode>>,
  startId: string,
): string[] {
  const result: string[] = [];
  const stack = [startId];
  const seen = new Set<string>();

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = messagesById[id];
    if (!node) continue;
    result.push(id);
    for (const childId of node.childrenIds) {
      stack.push(childId);
    }
  }

  return result;
}

/**
 * Self-heal corrupted activeChildIndex pointers or dangling children after import.
 */
export function selfHealTree(
  messagesById: Record<string, MessageNode>,
): { patched: MessageNode[] } {
  const patched: MessageNode[] = [];
  for (const node of Object.values(messagesById)) {
    const validChildren = Array.from(
      new Set(
        node.childrenIds.filter((cid) => {
          const child = messagesById[cid];
          return Boolean(child && !child.deletedAt && cid !== node.id);
        }),
      ),
    );
    const nextIndex =
      validChildren.length === 0
        ? 0
        : Math.min(Math.max(0, node.activeChildIndex), validChildren.length - 1);

    if (
      validChildren.length !== node.childrenIds.length ||
      nextIndex !== node.activeChildIndex
    ) {
      const updated: MessageNode = {
        ...node,
        childrenIds: validChildren,
        activeChildIndex: nextIndex,
      };
      messagesById[node.id] = updated;
      patched.push(updated);
    }
  }
  return { patched };
}

/**
 * Build a quick outline minimap of user prompts along the active branch.
 */
export function getThreadOutline(activePath: readonly MessageNode[]): OutlineItem[] {
  return activePath
    .filter((m) => m.role === "user")
    .map((m) => ({
      messageId: m.id,
      preview: m.content.replace(/\s+/g, " ").trim().slice(0, 72) || "Attachment message",
      createdAt: m.createdAt,
    }));
}

/**
 * Convert an array of MessageNode records into an O(1) lookup dictionary.
 */
export function indexMessagesById(messages: readonly MessageNode[]): Record<string, MessageNode> {
  const map: Record<string, MessageNode> = {};
  for (const m of messages) {
    map[m.id] = m;
  }
  return map;
}
