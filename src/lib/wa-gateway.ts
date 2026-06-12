import type { GatewayConfig, GatewayRecipient, WaSendResult } from '../types'

// ─── Defaults ─────────────────────────────────────────────────

export const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  url: '',
  apiKey: '',
  from: '',
}

// Empty default — real data always comes from the API (SQLite).
export const DEFAULT_RECIPIENTS: GatewayRecipient[] = []


// ─── API calls (proxied via backend to avoid CORS) ────────────

function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('pln_auth_v2') ?? sessionStorage.getItem('pln_auth_v2')
    const token = raw ? (JSON.parse(raw) as { token?: string }).token : undefined
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch { return {} }
}

/** Test gateway connectivity — routed through /api/proxy/test (server-side) */
export async function testGatewayConnection(cfg: GatewayConfig): Promise<boolean> {
  if (!cfg.url) return false
  try {
    const res = await fetch('/api/proxy/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ url: cfg.url, apiKey: cfg.apiKey }),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json() as { ok: boolean }
    return data.ok === true
  } catch {
    return false
  }
}

/** Send one text message to one destination — proxied through /api/proxy/send */
export async function sendMessage(
  cfg: GatewayConfig,
  destination: string,
  message: string,
): Promise<WaSendResult> {
  try {
    const res = await fetch('/api/proxy/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        url: cfg.url,
        apiKey: cfg.apiKey,
        from: cfg.from,
        destination,
        message,
      }),
      signal: AbortSignal.timeout(20000),
    })
    const json = await res.json() as WaSendResult
    if (!res.ok) {
      return { success: false, error: (json as { error?: string }).error ?? `HTTP ${res.status}` }
    }
    return json
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg,
    }
  }
}

/** Send video (with caption) — proxied through /api/proxy/send-video */
export async function sendVideoMessage(
  cfg: GatewayConfig,
  destination: string,
  videoUrl: string,
  caption: string,
): Promise<WaSendResult> {
  try {
    const res = await fetch('/api/proxy/send-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        url: cfg.url,
        apiKey: cfg.apiKey,
        from: cfg.from,
        destination,
        videoUrl,
        caption,
      }),
      signal: AbortSignal.timeout(60000),
    })
    const json = await res.json() as WaSendResult
    if (!res.ok) {
      return { success: false, error: (json as { error?: string }).error ?? `HTTP ${res.status}` }
    }
    return json
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg,
    }
  }
}

/** Send a document (PDF) with caption — proxied through /api/proxy/send-document */
export async function sendDocumentMessage(
  cfg: GatewayConfig,
  destination: string,
  documentUrl: string,
  caption: string,
  fileName: string,
): Promise<WaSendResult> {
  try {
    const res = await fetch('/api/proxy/send-document', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        url: cfg.url,
        apiKey: cfg.apiKey,
        from: cfg.from,
        destination,
        documentUrl,
        fileName,
        caption,
      }),
      signal: AbortSignal.timeout(60000),
    })
    const json = await res.json() as WaSendResult
    if (!res.ok) {
      return { success: false, error: (json as { error?: string }).error ?? `HTTP ${res.status}` }
    }
    return json
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg,
    }
  }
}

// ─── Riwayat kirim + Tarik (revoke) ──────────────────────────

export interface WaSentPart {
  jobId: string
  kind: string        // 'image' | 'video' | 'document' | 'pesan'
  revoked: number
}

export interface WaSentLog {
  id: number
  created_at: string
  job_ids: string[]
  destination: string
  recipient: string
  preview: string
  media: string
  lokasi: string
  sent_by: string
  revoked: number
  revoked_at: string | null
  parts: WaSentPart[]
}

/** Catat satu kiriman ke riwayat (fire-and-forget). */
export async function logWaSent(payload: {
  jobIds: string[]; parts?: { jobId: string; kind: string }[]
  destination: string; recipient: string; preview: string; media: string; lokasi?: string
}): Promise<void> {
  try {
    await fetch('/api/wa-sent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify(payload),
    })
  } catch { /* abaikan — logging tidak boleh menggagalkan kirim */ }
}

/** Ambil riwayat kirim WhatsApp (terbaru dulu). */
export async function listWaSent(days = 3): Promise<WaSentLog[]> {
  try {
    const res = await fetch(`/api/wa-sent?days=${days}`, { headers: authHeader() })
    if (!res.ok) return []
    return await res.json() as WaSentLog[]
  } catch { return [] }
}

/** Tarik/hapus pesan. Tanpa jobId → semua item baris ini; dengan jobId → hanya item itu. */
export async function revokeWaSent(
  id: number, cfg: GatewayConfig, jobId?: string,
): Promise<{ ok: boolean; error?: string; parts?: WaSentPart[]; revoked?: number }> {
  try {
    const res = await fetch(`/api/wa-sent/${id}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ url: cfg.url, apiKey: cfg.apiKey, from: cfg.from, ...(jobId ? { jobId } : {}) }),
      signal: AbortSignal.timeout(30000),
    })
    const json = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; parts?: WaSentPart[]; revoked?: number }
    if (!res.ok || !json.ok) return { ok: false, error: json.error ?? `HTTP ${res.status}` }
    return { ok: true, parts: json.parts, revoked: json.revoked }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Send image (with caption) then text — proxied through /api/proxy/send-image */
export async function sendImageMessage(
  cfg: GatewayConfig,
  destination: string,
  imageUrl: string,
  caption: string,
): Promise<WaSendResult> {
  try {
    const res = await fetch('/api/proxy/send-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        url: cfg.url,
        apiKey: cfg.apiKey,
        from: cfg.from,
        destination,
        imageUrl,
        caption,
      }),
      signal: AbortSignal.timeout(30000),
    })
    const json = await res.json() as WaSendResult
    if (!res.ok) {
      return { success: false, error: (json as { error?: string }).error ?? `HTTP ${res.status}` }
    }
    return json
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg,
    }
  }
}
