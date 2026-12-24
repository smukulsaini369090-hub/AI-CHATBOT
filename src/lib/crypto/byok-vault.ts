import { STORAGE_KEYS } from "@/config/constants";
import { maskSecret } from "@/lib/utils/validators";

interface EncryptedVaultPayload {
  v: 2;
  iv: string; // base64
  cipher: string; // base64
  masked: string;
  updatedAt: number;
}

const VAULT_DB_NAME = "nexus-vault-keys-v2";
const VAULT_STORE_NAME = "keys";
const VAULT_ENTRY_ID = "byok-master-aes";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Retrieve or create a non-extractable AES-GCM 256-bit CryptoKey persisted in
 * a dedicated IndexedDB store so the raw BYOK key is never stored in plaintext.
 */
async function getOrCreateAesKey(): Promise<CryptoKey | null> {
  if (typeof window === "undefined" || !window.crypto?.subtle || !window.indexedDB) {
    return null;
  }

  return new Promise((resolve) => {
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME);
      }
    };
    req.onerror = () => resolve(null);
    req.onsuccess = async () => {
      const db = req.result;
      try {
        const readTx = db.transaction(VAULT_STORE_NAME, "readonly");
        const existing = await new Promise<CryptoKey | undefined>((res) => {
          const g = readTx.objectStore(VAULT_STORE_NAME).get(VAULT_ENTRY_ID);
          g.onsuccess = () => res(g.result as CryptoKey | undefined);
          g.onerror = () => res(undefined);
        });
        if (existing) {
          resolve(existing);
          return;
        }
        const generated = await crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        );
        const writeTx = db.transaction(VAULT_STORE_NAME, "readwrite");
        writeTx.objectStore(VAULT_STORE_NAME).put(generated, VAULT_ENTRY_ID);
        resolve(generated);
      } catch {
        resolve(null);
      }
    };
  });
}

let inMemoryKey: string | null = null;

/**
 * Encrypt and persist the user's personal Gemini API key in browser storage.
 */
export async function saveByokKey(apiKey: string): Promise<{ masked: string; encrypted: boolean }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await clearByokKey();
    return { masked: "", encrypted: false };
  }

  inMemoryKey = trimmed;
  const masked = maskSecret(trimmed);

  if (typeof window === "undefined") {
    return { masked, encrypted: false };
  }

  const cryptoKey = await getOrCreateAesKey();
  if (!cryptoKey) {
    return { masked, encrypted: false };
  }

  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(trimmed);
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoded);
    const payload: EncryptedVaultPayload = {
      v: 2,
      iv: toBase64(iv),
      cipher: toBase64(new Uint8Array(cipherBuf)),
      masked,
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEYS.BYOK_VAULT, JSON.stringify(payload));
    return { masked, encrypted: true };
  } catch {
    return { masked, encrypted: false };
  }
}

/**
 * Decrypt and retrieve the stored BYOK key (returns null if none saved).
 */
export async function loadByokKey(): Promise<{ key: string; masked: string } | null> {
  if (inMemoryKey) {
    return { key: inMemoryKey, masked: maskSecret(inMemoryKey) };
  }
  if (typeof window === "undefined") return null;

  const raw = localStorage.getItem(STORAGE_KEYS.BYOK_VAULT);
  if (!raw) return null;

  try {
    const payload = JSON.parse(raw) as Partial<EncryptedVaultPayload>;
    if (payload.v !== 2 || !payload.iv || !payload.cipher) return null;
    const cryptoKey = await getOrCreateAesKey();
    if (!cryptoKey) return null;
    const ivBytes = fromBase64(payload.iv);
    const cipherBytes = fromBase64(payload.cipher);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes.buffer as ArrayBuffer },
      cryptoKey,
      cipherBytes.buffer as ArrayBuffer,
    );
    const key = new TextDecoder().decode(plainBuf);
    inMemoryKey = key;
    return { key, masked: payload.masked ?? maskSecret(key) };
  } catch {
    return null;
  }
}

export function getByokMaskedSync(): string {
  if (inMemoryKey) return maskSecret(inMemoryKey);
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BYOK_VAULT);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Partial<EncryptedVaultPayload>;
    return parsed.masked ?? "";
  } catch {
    return "";
  }
}

export async function clearByokKey(): Promise<void> {
  inMemoryKey = null;
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.BYOK_VAULT);
}

/** Round-trip helper exported for unit tests (uses supplied CryptoKey directly). */
export async function encryptWithKey(plain: string, key: CryptoKey): Promise<{ iv: Uint8Array; cipher: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)),
  );
  return { iv, cipher };
}

export async function decryptWithKey(cipher: Uint8Array, iv: Uint8Array, key: CryptoKey): Promise<string> {
  const buf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    cipher.buffer as ArrayBuffer,
  );
  return new TextDecoder().decode(buf);
}
