"use client";

import dynamic from "next/dynamic";
import { useUiStore } from "@/stores/ui-store";

const CommandPalette = dynamic(
  () => import("@/components/modals/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false },
);
const SettingsModal = dynamic(
  () => import("@/components/modals/SettingsModal").then((m) => m.SettingsModal),
  { ssr: false },
);
const PersonaBuilderModal = dynamic(
  () => import("@/components/modals/PersonaBuilderModal").then((m) => m.PersonaBuilderModal),
  { ssr: false },
);
const MemoryVaultModal = dynamic(
  () => import("@/components/modals/MemoryVaultModal").then((m) => m.MemoryVaultModal),
  { ssr: false },
);
const PromptLibraryModal = dynamic(
  () => import("@/components/modals/PromptLibraryModal").then((m) => m.PromptLibraryModal),
  { ssr: false },
);
const ImportExportModal = dynamic(
  () => import("@/components/modals/ImportExportModal").then((m) => m.ImportExportModal),
  { ssr: false },
);
const ShortcutsModal = dynamic(
  () => import("@/components/modals/ShortcutsModal").then((m) => m.ShortcutsModal),
  { ssr: false },
);
const DiagnosticsHUD = dynamic(
  () => import("@/components/diagnostics/DiagnosticsHUD").then((m) => m.DiagnosticsHUD),
  { ssr: false },
);
const LightboxModal = dynamic(
  () => import("@/components/modals/LightboxModal").then((m) => m.LightboxModal),
  { ssr: false },
);
const PlansModal = dynamic(
  () => import("@/components/modals/PlansModal").then((m) => m.PlansModal),
  { ssr: false },
);

export function OverlayHost() {
  const activeModal = useUiStore((s) => s.activeModal);

  switch (activeModal) {
    case "command-palette":
      return <CommandPalette />;
    case "settings":
      return <SettingsModal />;
    case "persona-builder":
      return <PersonaBuilderModal />;
    case "memory-vault":
      return <MemoryVaultModal />;
    case "prompt-library":
      return <PromptLibraryModal />;
    case "import-export":
      return <ImportExportModal />;
    case "shortcuts":
      return <ShortcutsModal />;
    case "diagnostics":
      return <DiagnosticsHUD />;
    case "lightbox":
      return <LightboxModal />;
    case "plans":
      return <PlansModal />;
    default:
      return null;
  }
}
