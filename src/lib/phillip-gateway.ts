import type { GatewayConfig, PhillipSendResult } from '../types'

const STORAGE_KEY = 'pln_gateway_config'
const RECIPIENTS_KEY = 'pln_gateway_recipients'

// ─── Config persistence ───────────────────────────────────────

export const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  url: '',
  apiKey: '',
  from: '',
}

export const loadGatewayConfig = (): GatewayConfig => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULT_GATEWAY_CONFIG, ...(JSON.parse(raw) as Partial<GatewayConfig>) }
  } catch { /* ignore */ }
  return DEFAULT_GATEWAY_CONFIG
}

export const saveGatewayConfig = (cfg: GatewayConfig): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg))
}

// ─── Recipients persistence ───────────────────────────────────

import type { GatewayRecipient } from '../types'

export const DEFAULT_RECIPIENTS: GatewayRecipient[] = [
  { id: '1', name: 'Dispatcher UP2B Jatim', destination: 'dispatcher-up2b', type: 'alias' },
  { id: '2', name: 'MUP2B Jatim',           destination: 'mup2b-jatim',     type: 'alias' },
  { id: '3', name: 'Grup Gangguan PLN',      destination: 'gangguan-pln',    type: 'alias' },
]

export const loadRecipients = (): GatewayRecipient[] => {
  try {
    const raw = localStorage.getItem(RECIPIENTS_KEY)
    if (raw) return JSON.parse(raw) as GatewayRecipient[]
  } catch { /* ignore */ }
  return DEFAULT_RECIPIENTS
}

export const saveRecipients = (list: GatewayRecipient[]): void => {
  localStorage.setItem(RECIPIENTS_KEY, JSON.stringify(list))
}

// ─── API calls ────────────────────────────────────────────────

function headers(apiKey: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  }
}

/** Test gateway connectivity — calls /health */
export async function testGatewayConnection(cfg: GatewayConfig): Promise<boolean> {
  if (!cfg.url) return false
  try {
    const res = await fetch(`${cfg.url.replace(/\/$/, '')}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Send one message to one destination via Phillip gateway */
export async function sendMessage(
  cfg: GatewayConfig,
  destination: string,
  message: string,
): Promise<PhillipSendResult> {
  const base = cfg.url.replace(/\/$/, '')

  const body: Record<string, string> = {
    message,
    id: destination,
  }
  if (cfg.from.trim()) {
    body.from = cfg.from.trim()
  }

  try {
    const res = await fetch(`${base}/send-message`, {
      method: 'POST',
      headers: headers(cfg.apiKey),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })

    const json = await res.json() as PhillipSendResult

    if (!res.ok) {
      return {
        success: false,
        error: (json as { error?: string }).error ?? `HTTP ${res.status}`,
      }
    }
    return json
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: message.includes('timed out') ? 'Timeout — gateway tidak merespons' : message,
    }
  }
}
