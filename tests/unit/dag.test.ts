import { describe, expect, it } from "vitest";
import {
  collectSubtreeIds,
  getActivePath,
  getSiblingInfo,
  getThreadOutline,
  indexMessagesById,
  selfHealTree,
} from "@/lib/db/dag";
import type { MessageNode } from "@/types";

function makeMsg(overrides: Partial<MessageNode> & { id: string }): MessageNode {
  return {
    chatId: "chat-1",
    parentId: null,
    childrenIds: [],
    activeChildIndex: 0,
    role: "user",
    content: overrides.id,
    status: "complete",
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe("DAG conversation tree", () => {
  it("walks active path following activeChildIndex across forks", () => {
    const msgs = [
      makeMsg({ id: "u1", childrenIds: ["a1", "a2"], activeChildIndex: 1 }),
      makeMsg({ id: "a1", parentId: "u1", role: "assistant", content: "branch 1" }),
      makeMsg({ id: "a2", parentId: "u1", role: "assistant", content: "branch 2", childrenIds: ["u2"] }),
      makeMsg({ id: "u2", parentId: "a2", role: "user", content: "follow up" }),
    ];
    const byId = indexMessagesById(msgs);
    const path = getActivePath(byId, "u1");
    expect(path.map((m) => m.id)).toEqual(["u1", "a2", "u2"]);
  });

  it("reports sibling branch metadata correctly", () => {
    const msgs = [
      makeMsg({ id: "u1", childrenIds: ["a1", "a2", "a3"], activeChildIndex: 2 }),
      makeMsg({ id: "a1", parentId: "u1", role: "assistant" }),
      makeMsg({ id: "a2", parentId: "u1", role: "assistant" }),
      makeMsg({ id: "a3", parentId: "u1", role: "assistant" }),
    ];
    const info = getSiblingInfo(indexMessagesById(msgs), "a2");
    expect(info.currentIndex).toBe(1);
    expect(info.total).toBe(3);
  });

  it("collects subtree IDs cleanly for delete + undo", () => {
    const msgs = [
      makeMsg({ id: "u1", childrenIds: ["a1"] }),
      makeMsg({ id: "a1", parentId: "u1", role: "assistant", childrenIds: ["u2"] }),
      makeMsg({ id: "u2", parentId: "a1", role: "user" }),
    ];
    const ids = collectSubtreeIds(indexMessagesById(msgs), "a1").sort();
    expect(ids).toEqual(["a1", "u2"]);
  });

  it("self-heals dangling child references and out-of-bounds activeChildIndex", () => {
    const byId = indexMessagesById([
      makeMsg({ id: "u1", childrenIds: ["missing", "a1"], activeChildIndex: 5 }),
      makeMsg({ id: "a1", parentId: "u1", role: "assistant" }),
    ]);
    const { patched } = selfHealTree(byId);
    expect(patched).toHaveLength(1);
    expect(byId.u1?.childrenIds).toEqual(["a1"]);
    expect(byId.u1?.activeChildIndex).toBe(0);
  });

  it("builds user prompt outline minimap", () => {
    const path = [
      makeMsg({ id: "u1", role: "user", content: "First question" }),
      makeMsg({ id: "a1", role: "assistant", content: "Answer" }),
      makeMsg({ id: "u2", role: "user", content: "Second question" }),
    ];
    expect(getThreadOutline(path).map((o) => o.messageId)).toEqual(["u1", "u2"]);
  });
});
