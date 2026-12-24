import { STORAGE_KEYS } from "@/config/constants";
import { createId } from "@/lib/utils/tokens";
import { maskSecret, parseBulkApiKeys } from "@/lib/utils/validators";
import type { ByokKeyMeta } from "@/types";

export interface VaultKeySecret {
  id: string;
  label: string;
  key: string;
  masked: string;
  enabled: boolean;
  addedAt: number;
  lastStatus: ByokKeyMeta["lastStatus"];
  lastLatencyMs?: number;
  lastModel?: string;
  lastError?: string;
  lastTestedAt?: number;
}

interface EncryptedVaultV2 {
  v: 2;
  iv: string;
  cipher: string;
  masked: string;
  updatedAt: number;
}

interface EncryptedVaultV3 {
  v: 3;
  iv: string;
  cipher: string;
  count: number;
  meta: ByokKeyMeta[];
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

function stripKey(entry: VaultKeySecret): ByokKeyMeta {
  const { key: _secret, ...meta } = entry;
  return meta;
}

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

let inMemoryPool: VaultKeySecret[] = [];

async function persistVaultPool(entries: VaultKeySecret[]): Promise<boolean> {
  inMemoryPool = entries;
  if (typeof window === "undefined") return false;

  if (entries.length === 0) {
    localStorage.removeItem(STORAGE_KEYS.BYOK_VAULT);
    return true;
  }

  const cryptoKey = await getOrCreateAesKey();
  if (!cryptoKey) return false;

  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify(entries));
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoded);
    const payload: EncryptedVaultV3 = {
      v: 3,
      iv: toBase64(iv),
      cipher: toBase64(new Uint8Array(cipherBuf)),
      count: entries.length,
      meta: entries.map(stripKey),
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEYS.BYOK_VAULT, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load all decrypted BYOK keys from the AES-GCM encrypted vault.
 * Seamlessly migrates legacy v2 single-key vaults to v3 multi-key format.
 */
export async function loadByokVault(): Promise<VaultKeySecret[]> {
  if (inMemoryPool.length > 0) return [...inMemoryPool];
  if (typeof window === "undefined") return [];

  const raw = localStorage.getItem(STORAGE_KEYS.BYOK_VAULT);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedVaultV2> | Partial<EncryptedVaultV3>;
    if (!parsed.iv || !parsed.cipher) return [];
    const cryptoKey = await getOrCreateAesKey();
    if (!cryptoKey) return [];

    const ivBytes = fromBase64(parsed.iv);
    const cipherBytes = fromBase64(parsed.cipher);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes.buffer as ArrayBuffer },
      cryptoKey,
      cipherBytes.buffer as ArrayBuffer,
    );
    const decoded = new TextDecoder().decode(plainBuf);

    if (parsed.v === 3) {
      const list = JSON.parse(decoded) as VaultKeySecret[];
      if (Array.isArray(list)) {
        inMemoryPool = list.filter((e) => e && typeof e.key === "string" && e.key.trim().length >= 10);
        return [...inMemoryPool];
      }
    }

    // Automatic v2 single-key -> v3 multi-key migration
    if (parsed.v === 2 && decoded.trim()) {
      const key = decoded.trim();
      const migrated: VaultKeySecret[] = [
        {
          id: createId(),
          label: "Key 1",
          key,
          masked: parsed.masked ?? maskSecret(key),
          enabled: true,
          addedAt: parsed.updatedAt ?? Date.now(),
          lastStatus: "untested",
        },
      ];
      await persistVaultPool(migrated);
      return migrated;
    }

    return [];
  } catch {
    return [];
  }
}

/** Add one or multiple (bulk-pasted) Gemini API keys to the encrypted vault. */
export async function addByokKeysToVault(
  rawInput: string,
): Promise<{ added: number; duplicates: number; rejected: number; encrypted: boolean; entries: VaultKeySecret[] }> {
  const { valid, rejectedCount } = parseBulkApiKeys(rawInput);
  const current = await loadByokVault();
  const existingSecrets = new Set(current.map((e) => e.key));
  const next = [...current];
  let added = 0;
  let duplicates = 0;

  for (const key of valid) {
    if (existingSecrets.has(key)) {
      duplicates += 1;
      continue;
    }
    existingSecrets.add(key);
    added += 1;
    next.push({
      id: createId(),
      label: `Key ${next.length + 1}`,
      key,
      masked: maskSecret(key),
      enabled: true,
      addedAt: Date.now(),
      lastStatus: "untested",
    });
  }

  const encrypted = added > 0 ? await persistVaultPool(next) : true;
  return { added, duplicates, rejected: rejectedCount, encrypted, entries: next };
}

export async function saveVaultEntries(entries: VaultKeySecret[]): Promise<boolean> {
  return persistVaultPool(entries);
}

export async function clearByokVault(): Promise<void> {
  inMemoryPool = [];
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.BYOK_VAULT);
}

export function getByokMetaSync(): ByokKeyMeta[] {
  if (inMemoryPool.length > 0) return inMemoryPool.map(stripKey);
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BYOK_VAULT);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<EncryptedVaultV2> | Partial<EncryptedVaultV3>;
    if (parsed.v === 3 && Array.isArray(parsed.meta)) return parsed.meta;
    if (parsed.v === 2 && parsed.masked) {
      return [
        {
          id: "legacy-v2",
          label: "Key 1",
          masked: parsed.masked,
          enabled: true,
          addedAt: parsed.updatedAt ?? Date.now(),
          lastStatus: "untested",
        },
      ];
    }
    return [];
  } catch {
    return [];
  }
}

/* Backwards-compatible single-key wrappers */
export async function saveByokKey(apiKey: string): Promise<{ masked: string; encrypted: boolean }> {
  const res = await addByokKeysToVault(apiKey);
  return { masked: res.entries[res.entries.length - 1]?.masked ?? "", encrypted: res.encrypted };
}

export async function loadByokKey(): Promise<{ key: string; masked: string } | null> {
  const pool = await loadByokVault();
  const active = pool.find((k) => k.enabled) ?? pool[0];
  return active ? { key: active.key, masked: active.masked } : null;
}

export function getByokMaskedSync(): string {
  const meta = getByokMetaSync();
  return meta.find((k) => k.enabled)?.masked ?? meta[0]?.masked ?? "";
}

export async function clearByokKey(): Promise<void> {
  await clearByokVault();
}

/** Round-trip helpers exported for unit tests. */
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
