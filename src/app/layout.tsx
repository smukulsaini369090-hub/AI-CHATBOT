import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_Devanagari } from "next/font/google";
import { Toaster } from "sonner";
import "katex/dist/katex.min.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Nexus AI 3D — Engineered by Mukul Saini",
    template: "%s — Nexus AI 3D",
  },
  description:
    "Local-first multimodal AI workspace with DeepThink reasoning traces, Live Interactive Artifacts, and Google Search grounding. Powered by the official Google Gemini API.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/nexus-logo.svg",
    apple: "/icons/nexus-logo.svg",
  },
  openGraph: {
    title: "Nexus AI 3D — Multimodal AI Workspace",
    description:
      "DeepThink reasoning, Live Interactive Artifacts, Google Search citations, and multilingual English/Hinglish/Hindi fluency. Engineered by Mukul Saini.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0B0F19" },
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

/** Zero-flash SSR theme hydration script reading user's persisted theme before first paint. */
const THEME_BOOT_SCRIPT = `
(function () {
  try {
    var raw = localStorage.getItem("nexus.theme.v2");
    if (!raw) return;
    var cfg = JSON.parse(raw);
    var root = document.documentElement;
    if (cfg.theme) root.setAttribute("data-theme", cfg.theme);
    if (cfg.accent) root.setAttribute("data-accent", cfg.accent);
    if (cfg.fontPreset) root.setAttribute("data-font-preset", cfg.fontPreset);
    if (cfg.density) root.setAttribute("data-density", cfg.density);
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="obsidian"
      data-accent="indigo"
      data-font-preset="sans"
      data-density="comfortable"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} ${notoDevanagari.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="noise-overlay antialiased">
        <a href="#nexus-main-stream" className="skip-link">
          Skip to conversation
        </a>
        <a href="#nexus-composer-input" className="skip-link">
          Skip to prompt composer
        </a>
        {children}
        <Toaster
          position="bottom-right"
          visibleToasts={3}
          closeButton
          richColors
          toastOptions={{
            style: {
              background: "var(--bg-surface-2)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-strong)",
            },
          }}
        />
      </body>
    </html>
  );
}
