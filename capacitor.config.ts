/**
 * Capacitor Mobile Packaging Configuration (Android & iOS).
 * Wraps the hosted production PWA or local Next.js deployment with zero UI rewrite.
 */
const config = {
  appId: "in.mukulsaini.nexusai3d",
  appName: "Nexus AI 3D",
  webDir: "public",
  server: {
    url: process.env.NEXUS_MOBILE_URL || "https://ai-chatbot-nu-wheat.vercel.app",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#05070B",
  },
  ios: {
    contentInset: "automatic",
    backgroundColor: "#05070B",
  },
} as const;

export default config;
