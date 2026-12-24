"use client";

import { useCallback, useEffect, useState } from "react";
import { containsDevanagari, stripMarkdownForSpeech } from "@/lib/utils/tokens";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Text-to-Speech (Read Aloud) hook using Web Speech Synthesis.
 * Automatically strips markdown and code blocks so narration sounds natural.
 */
export function useVoiceOutput() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const stop = useCallback(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setIsPaused(false);
  }, []);

  const speak = useCallback(
    (messageId: string, markdown: string) => {
      if (typeof window === "undefined" || !window.speechSynthesis) return;

      if (speakingId === messageId) {
        if (isPaused) {
          window.speechSynthesis.resume();
          setIsPaused(false);
        } else {
          stop();
        }
        return;
      }

      stop();
      const plain = stripMarkdownForSpeech(markdown);
      if (!plain) return;

      const { ttsRate, ttsPitch, voiceLang } = useSettingsStore.getState().settings;
      const utter = new SpeechSynthesisUtterance(plain);
      utter.rate = ttsRate;
      utter.pitch = ttsPitch;
      utter.lang = containsDevanagari(plain) ? "hi-IN" : voiceLang;

      utter.onend = () => {
        setSpeakingId(null);
        setIsPaused(false);
      };
      utter.onerror = () => {
        setSpeakingId(null);
        setIsPaused(false);
      };

      setSpeakingId(messageId);
      setIsPaused(false);
      window.speechSynthesis.speak(utter);
    },
    [isPaused, speakingId, stop],
  );

  const togglePause = useCallback(() => {
    if (typeof window === "undefined" || !window.speechSynthesis || !speakingId) return;
    if (isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } else {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  }, [isPaused, speakingId]);

  useEffect(() => () => stop(), [stop]);

  return {
    speakingId,
    isPaused,
    speak,
    stop,
    togglePause,
  };
}
