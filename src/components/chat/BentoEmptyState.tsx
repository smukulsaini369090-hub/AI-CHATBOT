"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Code2,
  Eye,
  Globe,
  KeyRound,
  Layers,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import {
  BENTO_STARTERS,
  STARTER_CATEGORIES,
  type BentoStarter,
  type StarterCategory,
} from "@/config/starters";
import { APP_NAME } from "@/config/constants";
import { cn } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { NexusLogo } from "@/components/layout/NexusLogo";

interface BentoEmptyStateProps {
  onPickStarter: (starter: BentoStarter) => void;
}

const ICON_MAP = {
  Code2,
  Globe,
  Layers,
  Eye,
  MessageSquare,
  Sparkles,
} as const;

export function BentoEmptyState({ onPickStarter }: BentoEmptyStateProps) {
  const [category, setCategory] = useState<StarterCategory>("all");
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const byokMasked = useSettingsStore((s) => s.byokMasked);
  const openModal = useUiStore((s) => s.openModal);
  const composerPersonaId = useChatStore((s) => s.composerPersonaId);
  const getAllPersonas = useChatStore((s) => s.getAllPersonas);

  const hasApiKey = serverKeyConfigured || Boolean(byokMasked);

  // Compute local-timezone greeting strictly on the client to prevent SSR hydration mismatch (#418)
  const [greeting, setGreeting] = useState("Welcome");
  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting("Good morning");
    else if (hour < 17) setGreeting("Good afternoon");
    else setGreeting("Good evening");
  }, []);

  const activePersona = getAllPersonas().find((p) => p.id === composerPersonaId);

  const visibleStarters = useMemo(() => {
    if (category === "all") return BENTO_STARTERS;
    return BENTO_STARTERS.filter((s) => s.category === category);
  }, [category]);

  return (
    <div className="aurora-hero flex min-h-full flex-col items-center justify-start px-4 pt-8 pb-40 sm:justify-center md:px-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="flex w-full max-w-3xl flex-col items-center text-center"
      >
        <NexusLogo size={52} className="mb-4" />
        <p className="mb-1 text-xs font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
          {greeting} • {activePersona?.name ?? APP_NAME}
        </p>
        <h1 className="mb-2 text-[clamp(1.6rem,3.4vw,2.4rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          What should we build today?
        </h1>
        <p className="mb-5 max-w-xl text-sm text-[var(--text-secondary)]">
          Multimodal Gemini engine with DeepThink reasoning, Live Interactive Artifacts, and grounded web citations — local-first on your device.
        </p>

        {/* Unconfigured API key banner */}
        {!hasApiKey && (
          <button
            type="button"
            onClick={() => openModal("settings", "api-key")}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--status-amber)]/40 bg-[var(--status-amber-soft)] px-4 py-2 text-xs font-medium text-[var(--status-amber)] transition hover:border-[var(--status-amber)]"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Add your Gemini API key to start chatting (encrypted locally)
          </button>
        )}

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Starter prompt categories"
          className="mb-4 flex max-w-full flex-wrap items-center justify-center gap-1.5"
        >
          {STARTER_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              onClick={() => setCategory(cat.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                category === cat.id
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface-1)]/60 text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Interactive Bento Starter Grid */}
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleStarters.map((starter, idx) => {
            const Icon = ICON_MAP[starter.icon];
            return (
              <motion.button
                key={starter.id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => onPickStarter(starter)}
                onMouseMove={(ev) => {
                  const rect = ev.currentTarget.getBoundingClientRect();
                  ev.currentTarget.style.setProperty("--mx", `${ev.clientX - rect.left}px`);
                  ev.currentTarget.style.setProperty("--my", `${ev.clientY - rect.top}px`);
                }}
                className="group relative flex scroll-mb-44 flex-col items-start gap-2 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)]/80 p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface-2)] active:scale-[0.98]"
                style={{
                  backgroundImage:
                    "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), var(--accent-soft), transparent 70%)",
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--accent-base)] transition group-hover:border-[var(--accent-border)]">
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  {starter.searchEnabled && (
                    <span className="rounded-full bg-[var(--status-cyan-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--status-cyan)]">
                      WEB
                    </span>
                  )}
                  {!starter.searchEnabled && starter.thinkingEffort === "high" && (
                    <span className="rounded-full bg-[var(--status-violet-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--status-violet)]">
                      THINK
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {starter.title}
                  </div>
                  <div className="line-clamp-2 text-xs text-[var(--text-muted)]">
                    {starter.subtitle}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
