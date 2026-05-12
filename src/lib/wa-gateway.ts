import type { GatewayConfig, GatewayRecipient, WaSendResult } from '../types'

// ─── Defaults ─────────────────────────────────────────────────

export const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  url: '',
  apiKey: '',
  from: '',
}

export const DEFAULT_RECIPIENTS: GatewayRecipient[] = [
  { id: '1', name: 'Dispatcher UP2B Jatim', destination: 'dispatcher-up2b', type: 'alias' },
  { id: '2', name: 'MUP2B Jatim',           destination: 'mup2b-jatim',     type: 'alias' },
  { id: '3', name: 'Grup Gangguan PLN',      destination: 'gangguan-pln',    type: 'alias' },
]


// ─── API calls (proxied via backend to avoid CORS) ────────────

/** Test gateway connectivity — routed through /api/proxy/test (server-side) */
export async function testGatewayConnection(cfg: GatewayConfig): Promise<boolean> {
  if (!cfg.url) return false
  try {
    const res = await fetch('/api/proxy/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cfg.url, apiKey: cfg.apiKey }),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json() as { ok: boolean }
    return data.ok === true
  } catch {
    return false
  }
}

/** Send one message to one destination — proxied through /api/proxy/send */
export async function sendMessage(
  cfg: GatewayConfig,
  destination: string,
  message: string,
): Promise<WaSendResult> {
  try {
    const res = await fetch('/api/proxy/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
