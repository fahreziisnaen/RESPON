import express from 'express'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.DATA_DIR ?? join(__dirname, 'data')
const DATA_FILE = join(DATA_DIR, 'settings.json')

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })

function readStore() {
  try { return JSON.parse(readFileSync(DATA_FILE, 'utf8')) } catch { return {} }
}

function writeStore(store) {
  writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8')
}

// Strip common endpoint paths so users can paste full URLs accidentally
function gatewayBase(url) {
  return url.replace(/\/$/, '').replace(/\/(send-message|health)\/?$/, '')
}

const app = express()
app.use(express.json({ limit: '2mb' }))

// ── Internal health ───────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true }))

// ── Settings store ────────────────────────────────────────────
app.get('/api/settings/:key', (req, res) => {
  const val = readStore()[req.params.key]
  res.json({ value: val ?? null })
})

app.put('/api/settings/:key', (req, res) => {
  const store = readStore()
  store[req.params.key] = req.body
  writeStore(store)
  res.json({ ok: true })
})

// ── Gateway proxy (server-side, no CORS) ─────────────────────

// Test gateway connectivity — any HTTP response = reachable
app.post('/api/proxy/test', async (req, res) => {
  const { url, apiKey } = req.body ?? {}
  if (!url) return res.status(400).json({ ok: false, error: 'url required' })

  const base = gatewayBase(url)
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}

  for (const path of ['/health', '/']) {
    try {
      await fetch(`${base}${path}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      })
      // Any HTTP response (even 4xx/5xx) means server is reachable
      return res.json({ ok: true })
    } catch {
      // Network error — try next path
    }
  }

  res.json({ ok: false, error: 'Tidak dapat terhubung ke gateway' })
})

// Send message via gateway
app.post('/api/proxy/send', async (req, res) => {
  const { url, apiKey, from, destination, message } = req.body ?? {}
  if (!url || !destination || !message) {
    return res.status(400).json({ success: false, error: 'url, destination, message wajib diisi' })
  }

  const base = gatewayBase(url)
  const body = { message, id: destination }
  if (from?.trim()) body.from = from.trim()

  try {
    const response = await fetch(`${base}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })

    const json = await response.json().catch(() => ({}))
    res.status(response.status).json(json)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.json({ success: false, error: msg.includes('timed out') ? 'Timeout' : msg })
  }
})

const PORT = process.env.PORT ?? 3001
app.listen(PORT, () => console.log(`[PLN API] listening on :${PORT}`))
