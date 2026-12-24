export interface KeyboardShortcutDef {
  id: string;
  label: string;
  category: "Navigation" | "Conversation" | "AI Modes" | "Workspace";
  macKeys: string[];
  winKeys: string[];
}

export const KEYBOARD_SHORTCUTS: readonly KeyboardShortcutDef[] = [
  {
    id: "command-palette",
    label: "Open Command Palette",
    category: "Navigation",
    macKeys: ["⌘", "K"],
    winKeys: ["Ctrl", "K"],
  },
  {
    id: "quick-switch",
    label: "Quick-switch recent chats",
    category: "Navigation",
    macKeys: ["⌘", "J"],
    winKeys: ["Ctrl", "J"],
  },
  {
    id: "new-chat",
    label: "New chat",
    category: "Conversation",
    macKeys: ["⌘", "⇧", "O"],
    winKeys: ["Ctrl", "Shift", "O"],
  },
  {
    id: "temp-chat",
    label: "New Temporary (Incognito) chat",
    category: "Conversation",
    macKeys: ["⌘", "⇧", "I"],
    winKeys: ["Ctrl", "Shift", "I"],
  },
  {
    id: "copy-last",
    label: "Copy last AI response",
    category: "Conversation",
    macKeys: ["⌘", "⇧", "C"],
    winKeys: ["Ctrl", "Shift", "C"],
  },
  {
    id: "export-chat",
    label: "Export current chat (Markdown)",
    category: "Conversation",
    macKeys: ["⌘", "⇧", "E"],
    winKeys: ["Ctrl", "Shift", "E"],
  },
  {
    id: "toggle-think",
    label: "Toggle DeepThink reasoning",
    category: "AI Modes",
    macKeys: ["⌥", "T"],
    winKeys: ["Alt", "T"],
  },
  {
    id: "toggle-web",
    label: "Toggle Live Google Search",
    category: "AI Modes",
    macKeys: ["⌥", "W"],
    winKeys: ["Alt", "W"],
  },
  {
    id: "toggle-sidebar",
    label: "Toggle sidebar",
    category: "Workspace",
    macKeys: ["⌘", "B"],
    winKeys: ["Ctrl", "B"],
  },
  {
    id: "toggle-canvas",
    label: "Toggle Live Artifacts Canvas",
    category: "Workspace",
    macKeys: ["⌘", "."],
    winKeys: ["Ctrl", "."],
  },
  {
    id: "stop-or-close",
    label: "Stop streaming / close top modal",
    category: "Workspace",
    macKeys: ["Esc"],
    winKeys: ["Esc"],
  },
  {
    id: "shortcuts-help",
    label: "Open keyboard shortcuts guide",
    category: "Workspace",
    macKeys: ["?"],
    winKeys: ["?"],
  },
] as const;

export interface SlashCommandDef {
  command: string;
  label: string;
  description: string;
  action:
    | "think"
    | "search"
    | "canvas"
    | "code"
    | "hinglish"
    | "hindi"
    | "english"
    | "remember"
    | "summarize"
    | "clear"
    | "export"
    | "prompts";
}

export const SLASH_COMMANDS: readonly SlashCommandDef[] = [
  { command: "/think", label: "DeepThink Mode", description: "Toggle step-by-step reasoning trace", action: "think" },
  { command: "/search", label: "Live Web Search", description: "Toggle Google Search grounding", action: "search" },
  { command: "/canvas", label: "Open in Live Canvas", description: "Ask AI to output an interactive artifact", action: "canvas" },
  { command: "/code", label: "Principal Code Architect", description: "Switch active persona to coding mode", action: "code" },
  { command: "/hinglish", label: "Hinglish Mode", description: "Respond in Latin-script Hinglish", action: "hinglish" },
  { command: "/hindi", label: "Hindi Mode", description: "Respond in Devanagari Hindi", action: "hindi" },
  { command: "/english", label: "English Mode", description: "Respond strictly in English", action: "english" },
  { command: "/remember", label: "Save Memory", description: "Persist a fact in your local Memory Vault", action: "remember" },
  { command: "/summarize", label: "Summarize Thread", description: "Generate a crisp summary of this chat", action: "summarize" },
  { command: "/prompts", label: "Prompt Library", description: "Insert a reusable prompt template", action: "prompts" },
  { command: "/export", label: "Export Chat", description: "Download conversation as Markdown", action: "export" },
  { command: "/clear", label: "New Chat", description: "Start a fresh conversation", action: "clear" },
] as const;
