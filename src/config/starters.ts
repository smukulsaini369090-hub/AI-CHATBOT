import type { PromptTemplateRecord, ThinkingEffort } from "@/types";

export type StarterCategory =
  | "all"
  | "coding"
  | "research"
  | "architecture"
  | "vision"
  | "hinglish"
  | "identity";

export interface BentoStarter {
  id: string;
  category: Exclude<StarterCategory, "all">;
  title: string;
  subtitle: string;
  prompt: string;
  icon: "Code2" | "Globe" | "Layers" | "Eye" | "MessageSquare" | "Sparkles";
  personaId?: string;
  thinkingEffort?: ThinkingEffort;
  searchEnabled?: boolean;
}

export const STARTER_CATEGORIES: readonly { id: StarterCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "coding", label: "Coding" },
  { id: "architecture", label: "Architecture" },
  { id: "research", label: "Deep Research" },
  { id: "vision", label: "Vision" },
  { id: "hinglish", label: "Hinglish" },
  { id: "identity", label: "About Nexus" },
] as const;

export const BENTO_STARTERS: readonly BentoStarter[] = [
  {
    id: "starter-canvas-ui",
    category: "coding",
    title: "Build Live HTML Artifact",
    subtitle: "Interactive pricing matrix in Canvas",
    prompt:
      "Create a single-file interactive HTML + CSS + JS pricing comparison widget with Monthly/Annual toggle, dark obsidian glass styling, and keyboard-accessible focus states. Wrap it in a ```html code block so it opens in Live Canvas.",
    icon: "Code2",
    personaId: "principal-architect",
    thinkingEffort: "low",
  },
  {
    id: "starter-rag-arch",
    category: "architecture",
    title: "Architect Real-Time RAG",
    subtitle: "Hybrid BM25 + vector design with Mermaid",
    prompt:
      "Architect a low-latency hybrid RAG pipeline (BM25 + dense embeddings + RRF reranking). Include a Mermaid flowchart, failure modes, caching layers, and latency budgets.",
    icon: "Layers",
    personaId: "principal-architect",
    thinkingEffort: "high",
  },
  {
    id: "starter-web-research",
    category: "research",
    title: "Live Web Research",
    subtitle: "Grounded summary with inline citations",
    prompt:
      "Search the web for the latest official Google Gemini 2.5 model capabilities and thinking budget guidelines, then summarize key specs in a crisp comparison table with citations.",
    icon: "Globe",
    personaId: "research-analyst",
    thinkingEffort: "medium",
    searchEnabled: true,
  },
  {
    id: "starter-vision-debug",
    category: "vision",
    title: "Screenshot UI Audit",
    subtitle: "Paste Ctrl+V image for instant critique",
    prompt:
      "I want to audit a UI screenshot or architecture diagram. Tell me what visual, accessibility, spacing, and contrast checks you'll run once I paste or drop my image.",
    icon: "Eye",
    personaId: "ui-critic",
  },
  {
    id: "starter-hinglish-chat",
    category: "hinglish",
    title: "Hinglish Dev Mode",
    subtitle: "Debug & brainstorm naturally in Hinglish",
    prompt:
      "Bhai mujhe simple Hinglish me samjha ki IndexedDB aur localStorage me real difference kya hai, aur local-first AI chat app ke liye Dexie.js kyun better choice hai?",
    icon: "MessageSquare",
    personaId: "hinglish-peer",
  },
  {
    id: "starter-creator",
    category: "identity",
    title: "Who Engineered You?",
    subtitle: "Identity, stack & capability brief",
    prompt:
      "Who created and engineered you, and what makes this Nexus AI 3D v2.0 workspace different from a basic chatbot?",
    icon: "Sparkles",
    personaId: "nexus-ultimate",
  },
] as const;

const BUILT_IN_TS = 1735000000000;

export const BUILT_IN_PROMPT_TEMPLATES: readonly PromptTemplateRecord[] = [
  {
    id: "tpl-code-review",
    title: "Principal Code Review",
    description: "Audit a snippet for bugs, security risks, race conditions, and edge cases.",
    category: "debugging",
    content:
      "Act as a Principal Engineer reviewing this {{language}} code. List only real issues sorted by severity (Critical / High / Medium / Low) with exact fixes:\n\n```{{language}}\n{{code}}\n```",
    tags: ["review", "bugs", "security"],
    isFavorite: true,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
  {
    id: "tpl-system-design",
    title: "System Design RFC",
    description: "Draft a concise architecture doc with Mermaid diagrams and tradeoff table.",
    category: "architecture",
    content:
      "Draft a production System Design RFC for {{topic}}. Include: (1) Scale & constraints, (2) Architecture Mermaid diagram, (3) Storage & API contract, (4) Tradeoff matrix (2+ options), and (5) Failure modes & mitigation.",
    tags: ["architecture", "rfc", "mermaid"],
    isFavorite: true,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
  {
    id: "tpl-sql-optimize",
    title: "SQL Query Optimizer",
    description: "Optimize slow queries with index strategy and EXPLAIN reasoning.",
    category: "data",
    content:
      "Optimize this {{dialect}} query for low p99 latency. Explain index design, cardinality traps, and rewrite the query safely:\n\n```sql\n{{query}}\n```",
    tags: ["sql", "postgres", "performance"],
    isFavorite: false,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
  {
    id: "tpl-first-principles",
    title: "First-Principles Breakdown",
    description: "Explain any tough concept using concrete intuition, math, and pitfalls.",
    category: "study",
    content:
      "Teach {{topic}} from first principles. Start with a 2-sentence mental model, then walk through a concrete example, common misconceptions, and 3 self-check quiz questions.",
    tags: ["learning", "eli5", "study"],
    isFavorite: false,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
  {
    id: "tpl-copy-de-slop",
    title: "Human Copy Rewrite",
    description: "Strip AI cliches and tighten product or README copy.",
    category: "writing",
    content:
      "Rewrite the text below to be concrete, scannable, and human. Remove generic buzzwords and fluff while preserving exact facts:\n\n{{text}}",
    tags: ["writing", "copy", "editing"],
    isFavorite: false,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
  {
    id: "tpl-launch-plan",
    title: "Developer Launch Brief",
    description: "Generate positioning, headline variants, and launch channel checklist.",
    category: "growth",
    content:
      "Build a lean launch brief for {{product}} targeting {{audience}}. Include 3 headline variants, 1-paragraph elevator pitch, core differentiators, and a 5-day rollout plan.",
    tags: ["launch", "growth", "positioning"],
    isFavorite: false,
    isBuiltIn: true,
    usageCount: 0,
    createdAt: BUILT_IN_TS,
    updatedAt: BUILT_IN_TS,
  },
] as const;
