#!/usr/bin/env node
/**
 * Offline Owner CLI for Nexus AI 3D Studio Licenses (Ed25519).
 * ZERO secrets are ever stored inside this repository.
 *
 * 1) Generate keypair once locally:
 *      node scripts/mint-license.mjs --init
 *    Keep `nexus-private.pem` strictly offline (NEVER commit it!).
 *    Paste the single-line `NEXUS_LICENSE_PUBLIC_KEY` into Vercel Env Vars.
 *
 * 2) Issue a signed license key after a Razorpay / UPI payment:
 *      node scripts/mint-license.mjs --key nexus-private.pem --tier power --email buyer@example.com
 */
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
};

if (args.includes("--init")) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  writeFileSync("nexus-private.pem", privPem, { encoding: "utf8", mode: 0o600 });
  const envSafePub = pubPem.trim().replace(/\n/g, "\\n");
  process.stdout.write(
    [
      "Generated offline Ed25519 keypair.",
      "KEEP nexus-private.pem STRICTLY OFFLINE (never commit to git!).",
      "",
      "Add this env var on Vercel (Project Settings -> Environment Variables):",
      `NEXUS_LICENSE_PUBLIC_KEY=${envSafePub}`,
      "",
    ].join("\n"),
  );
  process.exit(0);
}

const keyPath = flag("--key");
const tier = flag("--tier");
const email = flag("--email");

if (!keyPath || (tier !== "power" && tier !== "commercial") || !email) {
  process.stderr.write(
    "Usage:\n  node scripts/mint-license.mjs --init\n  node scripts/mint-license.mjs --key nexus-private.pem --tier <power|commercial> --email buyer@example.com\n",
  );
  process.exit(1);
}

const privatePem = readFileSync(keyPath, "utf8");
const payload = {
  tier,
  email: email.trim().toLowerCase(),
  issuedAt: new Date().toISOString(),
  licenseId: randomUUID(),
};
const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
const message = Buffer.from(`NXPRO.${payloadB64}`, "utf8");
const sigB64 = sign(null, message, privatePem).toString("base64url");

process.stdout.write(`NXPRO.${payloadB64}.${sigB64}\n`);
