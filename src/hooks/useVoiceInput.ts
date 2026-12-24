"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Web Speech API dictation (en-IN / hi-IN / en-US) paired with a live
 * Web Audio API frequency level meter for animated voice bars.
 */
export function useVoiceInput(
  lang: "en-IN" | "hi-IN" | "en-US",
  onTranscript: (text: string, isFinal: boolean) => void,
) {
  const [isListening, setIsListening] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(12).fill(0.15));
  const [isSupported, setIsSupported] = useState(false);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setIsSupported(Boolean(getSpeechRecognitionCtor()));
  }, []);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setLevels(Array(12).fill(0.15));
  }, []);

  const stopListening = useCallback(() => {
    recRef.current?.stop();
    recRef.current = null;
    stopMeter();
    setIsListening(false);
  }, [stopMeter]);

  const startListening = useCallback(async () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error("Voice dictation is not supported in this browser. Try Chrome, Edge, or Brave.");
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (ev) => {
        let interim = "";
        let finalText = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          if (!res) continue;
          const t = res[0]?.transcript ?? "";
          if (res.isFinal) finalText += t;
          else interim += t;
        }
        if (finalText) onTranscript(finalText.trim(), true);
        else if (interim) onTranscript(interim.trim(), false);
      };

      recognition.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          toast.error("Microphone permission denied. Allow mic access in browser settings and retry.");
        }
        stopListening();
      };

      recognition.onend = () => {
        stopMeter();
        setIsListening(false);
      };

      recRef.current = recognition;
      recognition.start();
      setIsListening(true);

      // Start lightweight audio visualizer
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 32;
        src.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          analyser.getByteFrequencyData(bins);
          const next = Array.from({ length: 12 }, (_, idx) => {
            const v = bins[idx % bins.length] ?? 0;
            return Math.max(0.14, Math.min(1, v / 200));
          });
          setLevels(next);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }
    } catch {
      stopListening();
    }
  }, [lang, onTranscript, stopListening, stopMeter]);

  useEffect(() => () => stopListening(), [stopListening]);

  return {
    isSupported,
    isListening,
    levels,
    startListening,
    stopListening,
    toggleListening: () => (isListening ? stopListening() : void startListening()),
  };
}
