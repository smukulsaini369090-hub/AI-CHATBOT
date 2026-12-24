"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { resolveModel } from "@/config/models";
import { findPersona } from "@/config/personas";
import { compileSystemPrompt } from "@/lib/ai/prompt-compiler";
import { readSseStream } from "@/lib/ai/sse";
import { getActivePath } from "@/lib/db/dag";
import { getRepository } from "@/lib/db/repository";
import { detectArtifactsInMarkdown } from "@/lib/utils/artifacts";
import { detectPii, redactPii } from "@/lib/utils/pii";
import { createId, generateSmartTitle, suggestFollowUps } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { buildApiAuthHeaders, useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ArtifactRecord,
  AttachmentMeta,
  ChatPayloadMessage,
  FailoverAttempt,
  GroundingMetadata,
  MessageNode,
  ThinkingEffort,
  TokenUsage,
} from "@/types";

/** Module-level AbortController map enabling concurrent background streams. */
const streamControllers = new Map<string, AbortController>();

export interface SendMessageOptions {
  prompt: string;
  attachments?: AttachmentMeta[];
  overrideModelId?: string;
  overrideThinkingEffort?: ThinkingEffort;
  overrideSearchEnabled?: boolean;
  overridePersonaId?: string;
  /** Internal: fork from an existing parent node ID */
  parentNodeId?: string | null;
  /** Internal: skip adding a new user node (used for regenerate/continue) */
  existingUserNodeId?: string;
  /** Internal: prefix existing assistant text when continuing a truncated reply */
  continueFromMessage?: MessageNode;
}

function buildHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...buildApiAuthHeaders(),
  };
}

export function useChatStream() {
  const stopStream = useCallback((chatId?: string | null) => {
    const targetId = chatId ?? useChatStore.getState().activeChatId;
    if (!targetId) return;
    const ctrl = streamControllers.get(targetId);
    if (ctrl) {
      ctrl.abort("user_stop");
      streamControllers.delete(targetId);
    }
  }, []);

  const runAssistantStream = useCallback(
    async (params: {
      chatId: string;
      parentId: string;
      modelId: string;
      thinkingEffort: ThinkingEffort;
      searchEnabled: boolean;
      deepResearch: boolean;
      jsonMode: boolean;
      liveAttachments: AttachmentMeta[];
      continuePrefix?: string;
      originalUserPrompt: string;
    }) => {
      const {
        chatId,
        parentId,
        modelId,
        thinkingEffort,
        searchEnabled,
        deepResearch,
        jsonMode,
        liveAttachments,
        continuePrefix = "",
        originalUserPrompt,
      } = params;

      const chatStore = useChatStore.getState();
      const settingsState = useSettingsStore.getState();
      const uiStore = useUiStore.getState();
      const settings = settingsState.settings;

      const chatRecord =
        chatStore.temporaryChat?.id === chatId
          ? chatStore.temporaryChat
          : chatStore.chats.find((c) => c.id === chatId);
      if (!chatRecord) return;

      // Cancel any existing stream on this exact chat only
      const prevCtrl = streamControllers.get(chatId);
      if (prevCtrl) prevCtrl.abort("superseded");
      const abortController = new AbortController();
      streamControllers.set(chatId, abortController);

      const persona = findPersona(chatRecord.personaId, chatStore.customPersonas);
      const folder = chatRecord.folderId
        ? chatStore.folders.find((f) => f.id === chatRecord.folderId) ?? null
        : null;
      const modelDef = resolveModel(modelId, settings.customModels, settings.syncedModels);
      const overrides = chatRecord.overrides ?? {};

      const sysInstruction = compileSystemPrompt({
        persona,
        languageMode: overrides.languageMode ?? settings.defaultLanguage,
        customInstructions: settings.customInstructions,
        memories: overrides.pauseMemory ? [] : chatStore.memories,
        folder,
        searchEnabled,
        deepResearch,
        overrideSystemPrompt: overrides.systemPrompt,
        simulateThinkingPrompt: !modelDef.supportsThinking && thinkingEffort !== "off",
      });

      const assistantId = createId();
      const now = Date.now();
      const parentNode = chatStore.messagesByChat[chatId]?.[parentId];

      const assistantNode: MessageNode = {
        id: assistantId,
        chatId,
        parentId,
        childrenIds: [],
        activeChildIndex: 0,
        role: "assistant",
        content: continuePrefix,
        reasoningContent: "",
        thinkingEffort,
        model: modelId,
        personaId: persona.id,
        status: "streaming",
        failoverHistory: [],
        createdAt: now,
        updatedAt: now,
      };

      await chatStore.upsertMessage(assistantNode, !chatRecord.isTemporary);
      if (parentNode) {
        const nextChildren = [...parentNode.childrenIds, assistantId];
        await chatStore.upsertMessage(
          {
            ...parentNode,
            childrenIds: nextChildren,
            activeChildIndex: nextChildren.length - 1,
            updatedAt: now,
          },
          !chatRecord.isTemporary,
        );
      }

      chatStore.setStreamStatus(chatId, {
        phase: deepResearch ? "planning" : searchEnabled ? "searching" : thinkingEffort !== "off" ? "thinking" : "streaming",
        label: deepResearch ? "Planning research..." : searchEnabled ? "Searching web..." : "Thinking...",
        activeModel: modelId,
        messageId: assistantId,
        startedAt: now,
        failoverHistory: [],
      });

      // Build active path context up to parentId
      const currentMsgsById = useChatStore.getState().messagesByChat[chatId] ?? {};
      const activePath = getActivePath(currentMsgsById, chatRecord.rootMessageId);
      const historyUpToParent = activePath.filter((m) => m.id !== assistantId);

      const payloadMessages: ChatPayloadMessage[] = historyUpToParent.map((m) => {
        const isCurrentParent = m.id === parentId;
        const base: ChatPayloadMessage = {
          role: m.role === "user" ? "user" : "model",
          text: m.content,
        };
        if (isCurrentParent && liveAttachments.length > 0) {
          base.attachments = liveAttachments.map((att) => ({
            name: att.name,
            mimeType: att.mimeType,
            kind: att.kind,
            ...(att.base64Data ? { base64Data: att.base64Data } : {}),
            ...(att.previewText !== undefined && (att.kind === "code" || att.kind === "text" || att.kind === "data")
              ? { textContent: att.previewText }
              : {}),
          }));
        }
        return base;
      });

      if (continuePrefix) {
        payloadMessages.push({
          role: "user",
          text: "Continue your previous response seamlessly from where it stopped without repeating prior text.",
        });
      }

      // Smooth 60fps requestAnimationFrame token batching
      let accContent = continuePrefix;
      let accThought = "";
      let activeModel = modelId;
      let thinkingStartedAt: number | undefined;
      let reasoningDurationMs: number | undefined;
      let grounding: GroundingMetadata | undefined;
      let usage: TokenUsage | undefined;
      let finishReason: string | undefined;
      const failoverHistory: FailoverAttempt[] = [];
      let rafPending = false;
      let lastPersistAt = now;

      const flushFrame = (forcePersist = false) => {
        rafPending = false;
        const latest = useChatStore.getState().messagesByChat[chatId]?.[assistantId];
        if (!latest) return;
        const updated: MessageNode = {
          ...latest,
          content: accContent,
          reasoningContent: accThought,
          ...(reasoningDurationMs !== undefined ? { reasoningDurationMs } : {}),
          model: activeModel,
          ...(grounding ? { grounding } : {}),
          ...(usage ? { usage } : {}),
          failoverHistory: [...failoverHistory],
          updatedAt: Date.now(),
        };
        const shouldPersist = forcePersist || Date.now() - lastPersistAt > 2000;
        if (shouldPersist) lastPersistAt = Date.now();
        void useChatStore.getState().upsertMessage(updated, shouldPersist && !chatRecord.isTemporary);
      };

      const scheduleFlush = () => {
        if (rafPending) return;
        rafPending = true;
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => flushFrame(false));
        } else {
          setTimeout(() => flushFrame(false), 16);
        }
      };

      try {
        const requestBody = JSON.stringify({
          modelId,
          autoRouter: settings.autoRouterEnabled && !overrides.modelId,
          autoFailover: settings.autoFailover,
          keyRotation: settings.keyRotationEnabled,
          fallbackModelIds: settings.syncedModels.slice(0, 6).map((m) => m.id),
          messages: payloadMessages,
          systemInstruction: sysInstruction,
          temperature: overrides.temperature ?? settings.defaultTemperature,
          topP: overrides.topP ?? settings.defaultTopP,
          topK: overrides.topK ?? settings.defaultTopK,
          maxOutputTokens: overrides.maxOutputTokens ?? settings.defaultMaxOutputTokens,
          thinkingEffort,
          searchEnabled,
          deepResearch,
          jsonMode,
        });

        let receivedAnyEvent = false;
        let streamAttemptError: unknown = null;

        // One bounded automatic reconnect when transient network drops (e.g. ERR_CONNECTION_RESET)
        // happen BEFORE any token/thought output has arrived and user has not clicked Stop.
        for (let netAttempt = 0; netAttempt < 2; netAttempt += 1) {
          if (abortController.signal.aborted) break;
          try {
            const res = await fetch("/api/chat", {
              method: "POST",
              headers: buildHeaders(),
              signal: abortController.signal,
              body: requestBody,
            });

            if (!res.ok || !res.body) {
              let errMsg = `Request failed (${res.status}).`;
              let errCode = "REQUEST_ERROR";
              try {
                const errJson = (await res.json()) as { error?: { code?: string; message?: string } };
                if (errJson.error?.message) errMsg = errJson.error.message;
                if (errJson.error?.code) errCode = errJson.error.code;
              } catch {
                // Keep default message
              }

              if (errCode === "API_KEY_MISSING" || errCode === "INVALID_API_KEY") {
                useUiStore.getState().openModal("settings", "api-key");
              }
              throw new Error(errMsg);
            }

            await readSseStream(
              res.body,
              (ev) => {
                if (ev.type === "token" || ev.type === "thought") {
                  receivedAnyEvent = true;
                }
                switch (ev.type) {
                  case "meta":
                    activeModel = ev.model;
                    if (
                      ev.resolvedFromAutoRouter &&
                      useSettingsStore.getState().settings.autoSyncBestModel &&
                      useChatStore.getState().composerModelId !== ev.model
                    ) {
                      useChatStore.getState().setComposerModel(ev.model);
                    }
                    useChatStore.getState().setStreamStatus(chatId, {
                      phase: searchEnabled ? "searching" : thinkingEffort !== "off" ? "thinking" : "streaming",
                      label: ev.resolvedFromAutoRouter ? `Routed to ${ev.model}` : `Connected · ${ev.model}`,
                      activeModel: ev.model,
                      messageId: assistantId,
                      startedAt: now,
                      ...(thinkingStartedAt ? { thinkingStartedAt } : {}),
                      failoverHistory: [...failoverHistory],
                    });
                    break;

                  case "status":
                    useChatStore.getState().setStreamStatus(chatId, {
                      phase: ev.phase,
                      label: ev.label,
                      activeModel,
                      messageId: assistantId,
                      startedAt: now,
                      ...(thinkingStartedAt ? { thinkingStartedAt } : {}),
                      ...(grounding?.queries ? { queries: grounding.queries } : {}),
                      failoverHistory: [...failoverHistory],
                    });
                    break;

                  case "thought":
                    if (thinkingStartedAt === undefined) thinkingStartedAt = now;
                    accThought += ev.text;
                    reasoningDurationMs = Math.max(100, Date.now() - thinkingStartedAt);
                    useChatStore.getState().setStreamStatus(chatId, {
                      phase: "thinking",
                      label: "Thinking...",
                      activeModel,
                      messageId: assistantId,
                      startedAt: now,
                      thinkingStartedAt,
                      failoverHistory: [...failoverHistory],
                    });
                    scheduleFlush();
                    break;

                  case "token":
                    if (thinkingStartedAt !== undefined && reasoningDurationMs === undefined) {
                      reasoningDurationMs = Math.max(100, Date.now() - thinkingStartedAt);
                    }
                    accContent += ev.text;
                    useChatStore.getState().setStreamStatus(chatId, {
                      phase: "streaming",
                      label: "Streaming...",
                      activeModel,
                      messageId: assistantId,
                      startedAt: now,
                      ...(thinkingStartedAt ? { thinkingStartedAt } : {}),
                      ...(grounding?.queries ? { queries: grounding.queries } : {}),
                      failoverHistory: [...failoverHistory],
                    });
                    scheduleFlush();
                    break;

                  case "grounding":
                    grounding = ev.metadata;
                    scheduleFlush();
                    break;

                  case "reset":
                    // Transactional reset: discard partial output from failed model before retry
                    accContent = continuePrefix;
                    accThought = "";
                    thinkingStartedAt = undefined;
                    reasoningDurationMs = undefined;
                    grounding = undefined;
                    scheduleFlush();
                    break;

                  case "key_status":
                    useSettingsStore.getState().updateKeyHealthByMasked(ev.masked, {
                      status: ev.status,
                      ...(ev.reason ? { error: ev.reason } : {}),
                    });
                    break;

                  case "failover":
                    failoverHistory.push(ev.attempt);
                    activeModel = ev.nextModel;
                    useChatStore.getState().setStreamStatus(chatId, {
                      phase: "failover",
                      label: ev.nextKeyLabel
                        ? `Rotating → ${ev.nextKeyLabel} · ${ev.nextModel}`
                        : `Routing via backup engine (${ev.nextModel})...`,
                      activeModel: ev.nextModel,
                      messageId: assistantId,
                      startedAt: now,
                      failoverHistory: [...failoverHistory],
                    });
                    break;

                  case "usage":
                    usage = ev.usage;
                    if (ev.finishReason) finishReason = ev.finishReason;
                    break;

                  case "error":
                    throw new Error(ev.message);

                  case "done":
                    if (ev.finishReason) finishReason = ev.finishReason;
                    break;
                }
              },
              abortController.signal,
            );

            streamAttemptError = null;
            break;
          } catch (attemptErr) {
            streamAttemptError = attemptErr;
            const msg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr ?? "");
            const isTransientNetDrop =
              !abortController.signal.aborted &&
              !receivedAnyEvent &&
              /(network|fetch failed|connection reset|econnreset|terminated|socket)/i.test(msg);

            if (netAttempt === 0 && isTransientNetDrop) {
              useChatStore.getState().setStreamStatus(chatId, {
                phase: "failover",
                label: "Connection dropped — reconnecting once...",
                activeModel,
                messageId: assistantId,
                startedAt: now,
                failoverHistory: [...failoverHistory],
              });
              await new Promise((resolve) => setTimeout(resolve, 450));
              continue;
            }
            break;
          }
        }

        if (streamAttemptError) throw streamAttemptError;

        const wasAborted = abortController.signal.aborted;
        const detected = detectArtifactsInMarkdown(accContent);
        const createdArtifactIds: string[] = [];

        for (const art of detected) {
          const artId = createId();
          const record: ArtifactRecord = {
            id: artId,
            chatId,
            messageId: assistantId,
            kind: art.kind,
            title: art.title,
            language: art.language,
            filename: art.filename,
            versions: [
              {
                version: 1,
                code: art.code,
                title: art.title,
                language: art.language,
                createdAt: Date.now(),
                source: "ai",
              },
            ],
            activeVersion: 1,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          await useChatStore.getState().saveArtifact(record);
          createdArtifactIds.push(artId);
        }

        const followUps = wasAborted ? [] : suggestFollowUps(originalUserPrompt, accContent);
        const finalMsg: MessageNode = {
          ...(useChatStore.getState().messagesByChat[chatId]?.[assistantId] ?? assistantNode),
          content: accContent,
          reasoningContent: accThought,
          ...(reasoningDurationMs !== undefined ? { reasoningDurationMs } : {}),
          model: activeModel,
          ...(grounding ? { grounding } : {}),
          ...(usage ? { usage } : {}),
          ...(createdArtifactIds.length > 0 ? { artifactIds: createdArtifactIds } : {}),
          ...(followUps.length > 0 ? { followUps } : {}),
          failoverHistory,
          ...(finishReason ? { finishReason } : {}),
          status: wasAborted ? "aborted" : "complete",
          updatedAt: Date.now(),
        };

        await useChatStore.getState().upsertMessage(finalMsg, !chatRecord.isTemporary);

        // Auto-open Live Artifact Canvas on desktop when enabled
        if (
          !wasAborted &&
          createdArtifactIds.length > 0 &&
          settings.autoOpenArtifacts &&
          useChatStore.getState().activeChatId === chatId &&
          typeof window !== "undefined" &&
          window.innerWidth >= 1024
        ) {
          uiStore.openArtifact(createdArtifactIds[0]!, "preview");
        }

        const totalMsgs = Object.keys(useChatStore.getState().messagesByChat[chatId] ?? {}).length;
        await useChatStore.getState().updateChatMeta(chatId, {
          messageCount: totalMsgs,
          modelId: activeModel,
          hasGrounding: Boolean(chatRecord.hasGrounding || (grounding?.sources.length ?? 0) > 0),
          hasArtifacts: Boolean(chatRecord.hasArtifacts || createdArtifactIds.length > 0),
          lastMessagePreview: accContent.replace(/\s+/g, " ").trim().slice(0, 120),
          ...(totalMsgs <= 2 && !chatRecord.isTemporary
            ? { title: generateSmartTitle(originalUserPrompt) }
            : {}),
        });
      } catch (err) {
        const isAbort =
          abortController.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError");

        const latest = useChatStore.getState().messagesByChat[chatId]?.[assistantId] ?? assistantNode;
        await useChatStore.getState().upsertMessage(
          {
            ...latest,
            content: accContent,
            reasoningContent: accThought,
            status: isAbort ? "aborted" : "error",
            errorMessage: isAbort
              ? undefined
              : err instanceof Error
                ? err.message
                : "Generation failed.",
            updatedAt: Date.now(),
          },
          !chatRecord.isTemporary,
        );

        if (!isAbort) {
          toast.error(err instanceof Error ? err.message : "Failed to generate response.");
        }
      } finally {
        streamControllers.delete(chatId);
        useChatStore.getState().setStreamStatus(chatId, null);
      }
    },
    [],
  );

  const sendMessage = useCallback(
    async (opts: SendMessageOptions) => {
      const rawPrompt = opts.prompt.trim();
      const attachments = opts.attachments ?? [];
      if (!rawPrompt && attachments.length === 0) return;

      const settings = useSettingsStore.getState().settings;
      let outgoingPrompt = rawPrompt;

      // Pre-flight client-side PII redaction guard
      if (settings.piiRedactionMode !== "off" && outgoingPrompt) {
        const findings = detectPii(outgoingPrompt);
        if (findings.length > 0) {
          const labels = findings.map((f) => f.label).join(", ");
          if (settings.piiRedactionMode === "mask") {
            outgoingPrompt = redactPii(outgoingPrompt).sanitized;
            toast.info(`Masked sensitive data before send: ${labels}`);
          } else {
            toast.warning(`Possible sensitive info detected (${labels}). Enable auto-mask in Privacy settings if unintended.`);
          }
        }
      }

      const chatStore = useChatStore.getState();
      const chat = await chatStore.createPersistedChatIfNeeded(outgoingPrompt || attachments[0]?.name || "Attachment");
      const chatId = chat.id;

      // Clear draft and quoted context immediately (optimistic UX)
      chatStore.setComposerDraft("", chatId);
      useUiStore.getState().setQuotedContext(null);

      // Persist attachment blobs cleanly in IndexedDB (SHA-256 deduplicated)
      if (!chat.isTemporary && attachments.length > 0) {
        const repo = getRepository();
        for (const att of attachments) {
          if (!att.base64Data) continue;
          try {
            const binary = atob(att.base64Data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
            const { base64Data: _b64, ...meta } = att;
            await repo.saveAttachment({
              ...meta,
              blob: new Blob([bytes], { type: att.mimeType }),
              refCount: 1,
              createdAt: Date.now(),
            });
          } catch {
            // Non-blocking: message still sends
          }
        }
      }

      const currentById = useChatStore.getState().messagesByChat[chatId] ?? {};
      const activePath = getActivePath(currentById, chat.rootMessageId);
      const parentId =
        opts.parentNodeId !== undefined
          ? opts.parentNodeId
          : activePath[activePath.length - 1]?.id ?? null;

      const storedAtts = attachments.map(({ base64Data: _b64, ...rest }) => rest);
      const userId = createId();
      const now = Date.now();
      const userNode: MessageNode = {
        id: userId,
        chatId,
        parentId,
        childrenIds: [],
        activeChildIndex: 0,
        role: "user",
        content: outgoingPrompt,
        ...(storedAtts.length > 0 ? { attachments: storedAtts } : {}),
        status: "complete",
        createdAt: now,
        updatedAt: now,
      };

      await chatStore.upsertMessage(userNode, !chat.isTemporary);

      if (parentId && currentById[parentId]) {
        const parent = currentById[parentId]!;
        const nextChildren = [...parent.childrenIds, userId];
        await chatStore.upsertMessage(
          {
            ...parent,
            childrenIds: nextChildren,
            activeChildIndex: nextChildren.length - 1,
            updatedAt: now,
          },
          !chat.isTemporary,
        );
      } else if (!chat.rootMessageId) {
        await chatStore.updateChatMeta(chatId, { rootMessageId: userId });
      }

      if (storedAtts.length > 0) {
        await chatStore.updateChatMeta(chatId, { hasAttachments: true });
      }

      const overrides = chat.overrides ?? {};
      const modelId = opts.overrideModelId ?? overrides.modelId ?? chatStore.composerModelId;
      const thinkingEffort =
        opts.overrideThinkingEffort ?? overrides.thinkingEffort ?? chatStore.composerThinkingEffort;
      const searchEnabled =
        opts.overrideSearchEnabled ?? overrides.searchEnabled ?? chatStore.composerSearchEnabled;

      await runAssistantStream({
        chatId,
        parentId: userId,
        modelId,
        thinkingEffort,
        searchEnabled,
        deepResearch: Boolean(overrides.deepResearch ?? chatStore.composerDeepResearch),
        jsonMode: chatStore.composerJsonMode,
        liveAttachments: attachments,
        originalUserPrompt: outgoingPrompt,
      });
    },
    [runAssistantStream],
  );

  const editAndFork = useCallback(
    async (chatId: string, originalMessageId: string, newContent: string) => {
      const target = useChatStore.getState().messagesByChat[chatId]?.[originalMessageId];
      if (!target || target.role !== "user") return;
      const trimmed = newContent.trim();
      if (!trimmed) return;

      const chat =
        useChatStore.getState().temporaryChat?.id === chatId
          ? useChatStore.getState().temporaryChat
          : useChatStore.getState().chats.find((c) => c.id === chatId);
      if (!chat) return;

      const forkedId = createId();
      const now = Date.now();
      const forkedNode: MessageNode = {
        id: forkedId,
        chatId,
        parentId: target.parentId,
        childrenIds: [],
        activeChildIndex: 0,
        role: "user",
        content: trimmed,
        ...(target.attachments ? { attachments: target.attachments } : {}),
        status: "complete",
        createdAt: now,
        updatedAt: now,
      };

      await useChatStore.getState().upsertMessage(forkedNode, !chat.isTemporary);

      if (target.parentId) {
        const parent = useChatStore.getState().messagesByChat[chatId]?.[target.parentId];
        if (parent) {
          const nextChildren = [...parent.childrenIds, forkedId];
          await useChatStore.getState().upsertMessage(
            {
              ...parent,
              childrenIds: nextChildren,
              activeChildIndex: nextChildren.length - 1,
              updatedAt: now,
            },
            !chat.isTemporary,
          );
        }
      } else {
        await useChatStore.getState().updateChatMeta(chatId, { rootMessageId: forkedId });
      }

      const state = useChatStore.getState();
      await runAssistantStream({
        chatId,
        parentId: forkedId,
        modelId: chat.overrides?.modelId ?? state.composerModelId,
        thinkingEffort: chat.overrides?.thinkingEffort ?? state.composerThinkingEffort,
        searchEnabled: chat.overrides?.searchEnabled ?? state.composerSearchEnabled,
        deepResearch: Boolean(chat.overrides?.deepResearch ?? state.composerDeepResearch),
        jsonMode: state.composerJsonMode,
        liveAttachments: [],
        originalUserPrompt: trimmed,
      });
    },
    [runAssistantStream],
  );

  const regenerateMessage = useCallback(
    async (chatId: string, assistantMessageId: string, modelOverride?: string, thinkingOverride?: ThinkingEffort) => {
      const byId = useChatStore.getState().messagesByChat[chatId] ?? {};
      const msg = byId[assistantMessageId];
      if (!msg || msg.role !== "assistant" || !msg.parentId) return;
      const parentUser = byId[msg.parentId];
      if (!parentUser) return;

      const state = useChatStore.getState();
      const chat =
        state.temporaryChat?.id === chatId
          ? state.temporaryChat
          : state.chats.find((c) => c.id === chatId);
      if (!chat) return;

      await runAssistantStream({
        chatId,
        parentId: parentUser.id,
        modelId: modelOverride ?? msg.model ?? chat.overrides?.modelId ?? state.composerModelId,
        thinkingEffort: thinkingOverride ?? msg.thinkingEffort ?? state.composerThinkingEffort,
        searchEnabled: chat.overrides?.searchEnabled ?? state.composerSearchEnabled,
        deepResearch: Boolean(chat.overrides?.deepResearch ?? state.composerDeepResearch),
        jsonMode: state.composerJsonMode,
        liveAttachments: [],
        originalUserPrompt: parentUser.content,
      });
    },
    [runAssistantStream],
  );

  const continueMessage = useCallback(
    async (chatId: string, assistantMessageId: string) => {
      const byId = useChatStore.getState().messagesByChat[chatId] ?? {};
      const msg = byId[assistantMessageId];
      if (!msg || msg.role !== "assistant" || !msg.parentId) return;
      const parentUser = byId[msg.parentId];
      if (!parentUser) return;

      const state = useChatStore.getState();
      await runAssistantStream({
        chatId,
        parentId: parentUser.id,
        modelId: msg.model ?? state.composerModelId,
        thinkingEffort: "off",
        searchEnabled: false,
        deepResearch: false,
        jsonMode: false,
        liveAttachments: [],
        continuePrefix: msg.content,
        originalUserPrompt: parentUser.content,
      });
    },
    [runAssistantStream],
  );

  return {
    sendMessage,
    editAndFork,
    regenerateMessage,
    continueMessage,
    stopStream,
  };
}
