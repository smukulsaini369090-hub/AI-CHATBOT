/**
 * Optional Cloud Sync / Enterprise Persistence Status & Adapter Contract.
 *
 * Default mode is 100% local-first IndexedDB (zero server cost, zero login required).
 * When an operator configures `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
 * authenticated users can opt into cross-device encrypted sync backed by `supabase/schema.sql`
 * with strict Row-Level Security (`auth.uid() = user_id`).
 */
export interface CloudSyncConfig {
  enabled: boolean;
  provider: "none" | "supabase";
  supabaseUrl?: string;
}

export function getCloudSyncConfig(): CloudSyncConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (url && anonKey && /^https:\/\//i.test(url)) {
    return { enabled: true, provider: "supabase", supabaseUrl: url.replace(/\/+$/, "") };
  }
  return { enabled: false, provider: "none" };
}

export interface CloudSyncPushPayload {
  entity: "chats" | "messages" | "artifacts" | "folders" | "personas" | "memories" | "prompts";
  records: Record<string, unknown>[];
}

/**
 * Push tombstoned/updated records to Supabase PostgREST using the user's own JWT.
 * Fails closed when unconfigured or missing a bearer token.
 */
export async function pushCloudSyncBatch(
  accessToken: string,
  payload: CloudSyncPushPayload,
): Promise<{ ok: boolean; syncedCount: number; error?: string }> {
  const cfg = getCloudSyncConfig();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!cfg.enabled || !cfg.supabaseUrl || !anonKey) {
    return { ok: false, syncedCount: 0, error: "Cloud sync is not configured on this deployment." };
  }
  if (!accessToken.trim()) {
    return { ok: false, syncedCount: 0, error: "Sign in is required before pushing cloud sync records." };
  }
  if (payload.records.length === 0) {
    return { ok: true, syncedCount: 0 };
  }

  const allowedTables = new Set([
    "chats",
    "messages",
    "artifacts",
    "folders",
    "personas",
    "memories",
    "prompts",
  ]);
  if (!allowedTables.has(payload.entity)) {
    return { ok: false, syncedCount: 0, error: "Unsupported cloud sync entity." };
  }

  try {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${payload.entity}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(payload.records),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return { ok: false, syncedCount: 0, error: `Cloud sync failed (HTTP ${res.status}).` };
    }
    return { ok: true, syncedCount: payload.records.length };
  } catch {
    return { ok: false, syncedCount: 0, error: "Cloud sync endpoint unreachable." };
  }
}
