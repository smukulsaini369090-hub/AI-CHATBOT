import { buildSandboxCspMeta, escapeHtml, sanitizeSvgBasic } from "@/lib/utils/security";
import type { ArtifactKind, ResolvedTheme } from "@/types";

export interface DetectedArtifact {
  key: string;
  kind: ArtifactKind;
  title: string;
  language: string;
  filename: string;
  code: string;
}

const LANGUAGE_TO_EXT: Record<string, string> = {
  html: "html",
  htm: "html",
  tsx: "tsx",
  jsx: "jsx",
  typescript: "ts",
  ts: "ts",
  javascript: "js",
  js: "js",
  svg: "svg",
  mermaid: "mmd",
  css: "css",
  json: "json",
  csv: "csv",
  markdown: "md",
  md: "md",
  python: "py",
  py: "py",
  sql: "sql",
  rust: "rs",
  go: "go",
  java: "java",
  cpp: "cpp",
  sh: "sh",
  bash: "sh",
  yaml: "yaml",
};

export function inferArtifactKind(language: string, code: string): ArtifactKind {
  const lang = language.toLowerCase().trim();
  if (lang === "html" || lang === "htm") return "html";
  if (lang === "tsx" || lang === "jsx" || (lang === "javascript" && /export\s+default\s+function|React\./.test(code))) {
    return "react";
  }
  if (lang === "svg" || (lang === "xml" && /<svg[\s>]/i.test(code))) return "svg";
  if (lang === "mermaid") return "mermaid";
  if (lang === "csv") return "csv";
  if (lang === "json") {
    try {
      const parsed = JSON.parse(code) as unknown;
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "chartType" in parsed &&
        "datasets" in parsed
      ) {
        return "chart";
      }
    } catch {
      // Fall through to plain JSON
    }
    return "json";
  }
  if (lang === "markdown" || lang === "md") return "markdown";
  return "code";
}

export function inferArtifactTitle(kind: ArtifactKind, language: string, code: string, index: number): string {
  const titleMatch = code.match(/<title>([^<]{1,60})<\/title>/i);
  if (titleMatch?.[1]) return titleMatch[1].trim();

  const fnMatch = code.match(/export\s+(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)/);
  if (fnMatch?.[1]) return fnMatch[1];

  const headingMatch = code.match(/^#\s+([^\n]{1,50})/m);
  if (headingMatch?.[1]) return headingMatch[1].trim();

  const kindNames: Record<ArtifactKind, string> = {
    html: "Interactive HTML App",
    react: "React Component",
    svg: "Vector Graphic (SVG)",
    mermaid: "Architecture Diagram",
    markdown: "Document Canvas",
    json: "Structured JSON",
    csv: "Data Table (CSV)",
    chart: "Interactive Chart",
    code: `${language.toUpperCase() || "Code"} Artifact`,
  };
  return index === 0 ? kindNames[kind] : `${kindNames[kind]} #${index + 1}`;
}

export function buildArtifactFilename(title: string, language: string, kind: ArtifactKind): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || `artifact-${kind}`;
  const ext = LANGUAGE_TO_EXT[language.toLowerCase()] ?? (kind === "react" ? "tsx" : kind === "svg" ? "svg" : kind === "mermaid" ? "mmd" : kind === "csv" ? "csv" : kind === "json" || kind === "chart" ? "json" : kind === "markdown" ? "md" : "txt");
  return `${slug}.${ext}`;
}

/**
 * Scan assistant markdown for substantial previewable code blocks or explicit
 * `<nexus-artifact>` tags so users get automatic clickable cards & Live Canvas.
 */
export function detectArtifactsInMarkdown(markdown: string): DetectedArtifact[] {
  const results: DetectedArtifact[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)(?:[^\n]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = (match[1] ?? "").toLowerCase().trim();
    const code = (match[2] ?? "").trim();
    if (!code) continue;

    const kind = inferArtifactKind(lang, code);
    const lines = code.split("\n").length;

    const isSubstantial =
      (kind === "html" && code.length > 100) ||
      (kind === "react" && code.length > 120) ||
      (kind === "svg" && /<svg[\s>]/i.test(code) && code.length > 80) ||
      (kind === "mermaid" && code.length > 24) ||
      (kind === "csv" && lines >= 3) ||
      (kind === "chart" && code.length > 40) ||
      (kind === "json" && lines >= 8 && code.length > 220) ||
      (kind === "markdown" && lines >= 10 && code.length > 400);

    if (!isSubstantial) continue;

    const title = inferArtifactTitle(kind, lang, code, idx);
    results.push({
      key: `${kind}-${idx}-${code.length}`,
      kind,
      title,
      language: lang || kind,
      filename: buildArtifactFilename(title, lang, kind),
      code,
    });
    idx += 1;
  }

  return results;
}

/**
 * Build an isolated sandboxed `srcDoc` HTML string with strict CSP and a
 * `postMessage` error/resize bridge. Never grants `allow-same-origin`.
 */
export function buildSandboxSrcDoc(params: {
  kind: ArtifactKind;
  code: string;
  theme: ResolvedTheme;
  allowExternalCdn?: boolean;
}): string {
  const { kind, code, theme, allowExternalCdn = true } = params;
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b0f19";
  const fg = isLight ? "#0f172a" : "#e2e8f0";
  const cspMeta = buildSandboxCspMeta(allowExternalCdn);

  const errorBridgeScript = `
<script>
  (function () {
    function send(type, payload) {
      try {
        window.parent.postMessage({ source: "nexus-artifact-sandbox", type: type, payload: payload }, "*");
      } catch (e) {}
    }
    window.addEventListener("error", function (ev) {
      send("error", { message: ev.message || "Runtime error", line: ev.lineno || 0 });
    });
    window.addEventListener("unhandledrejection", function (ev) {
      send("error", { message: String(ev.reason || "Unhandled promise rejection"), line: 0 });
    });
    var origConsoleError = console.error;
    console.error = function () {
      try {
        var msg = Array.prototype.slice.call(arguments).map(String).join(" ");
        send("error", { message: msg, line: 0 });
      } catch (e) {}
      origConsoleError.apply(console, arguments);
    };
  })();
</script>`;

  if (kind === "svg") {
    const cleanSvg = sanitizeSvgBasic(code);
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  ${cspMeta}
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; display: grid; place-items: center; background: ${bg}; color: ${fg}; font-family: system-ui, sans-serif; padding: 16px; }
    svg { max-width: 100%; max-height: 100%; height: auto; }
  </style>
</head>
<body>${cleanSvg}${errorBridgeScript}</body>
</html>`;
  }

  if (kind === "html") {
    if (/<html[\s>]/i.test(code)) {
      const withCsp = code.includes("<head>")
        ? code.replace("<head>", `<head>\n${cspMeta}\n${errorBridgeScript}`)
        : `${cspMeta}\n${errorBridgeScript}\n${code}`;
      return withCsp;
    }
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${cspMeta}
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; background: ${bg}; color: ${fg}; font-family: system-ui, -apple-system, sans-serif; }
  </style>
  ${errorBridgeScript}
</head>
<body>
${code}
</body>
</html>`;
  }

  if (kind === "react") {
    const escapedSource = JSON.stringify(code);
    if (!allowExternalCdn) {
      return `<!doctype html><html><head>${cspMeta}</head><body style="background:${bg};color:${fg};font-family:system-ui;padding:24px;"><p>Enable external CDN scripts in the Canvas toolbar to render React/JSX previews live.</p></body></html>`;
    }
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${cspMeta}
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: ${bg}; color: ${fg}; font-family: system-ui, -apple-system, sans-serif; }
  </style>
  ${errorBridgeScript}
</head>
<body>
  <div id="root"></div>
  <script>
    try {
      const userCode = ${escapedSource}
        .replace(/import\\s+[^;]+from\\s+['"][^'"]+['"];?/g, "")
        .replace(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/, "function __NexusDefault")
        .replace(/export\\s+default\\s+([A-Za-z0-9_]+);?/, "const __NexusDefault = $1;");
      const wrapped = userCode + "\\n;const __Root = (typeof __NexusDefault !== 'undefined' ? __NexusDefault : (typeof App !== 'undefined' ? App : null)); if (__Root) { ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(__Root)); } else { document.getElementById('root').innerText = 'Export a default React component to preview.'; }";
      const transformed = Babel.transform(wrapped, { presets: ["react", "typescript"] }).code;
      const fn = new Function("React", "ReactDOM", "useState", "useEffect", "useMemo", "useRef", "useCallback", transformed);
      fn(React, ReactDOM, React.useState, React.useEffect, React.useMemo, React.useRef, React.useCallback);
    } catch (err) {
      window.parent.postMessage({ source: "nexus-artifact-sandbox", type: "error", payload: { message: err && err.message ? err.message : String(err), line: 0 } }, "*");
      document.getElementById("root").innerHTML = '<pre style="color:#f87171;white-space:pre-wrap;font-size:13px;">' + String(err) + '</pre>';
    }
  </script>
</body>
</html>`;
  }

  return `<!doctype html>
<html>
<head><meta charset="utf-8" />${cspMeta}</head>
<body style="margin:0;padding:20px;background:${bg};color:${fg};font-family:monospace;white-space:pre-wrap;">${escapeHtml(code)}</body>
</html>`;
}

export function isPreviewableKind(kind: ArtifactKind): boolean {
  return (
    kind === "html" ||
    kind === "react" ||
    kind === "svg" ||
    kind === "mermaid" ||
    kind === "csv" ||
    kind === "json" ||
    kind === "markdown"
  );
}
