import express from 'express'
import { createRequire } from 'module'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { mkdirSync, existsSync } from 'fs'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3')

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.DATA_DIR ?? join(__dirname, 'data')

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })

const db = new Database(join(DATA_DIR, 'app.db'))
db.pragma('journal_mode = WAL')

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS gangguan (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at      TEXT DEFAULT (datetime('now','localtime')),
    jenis_deklarasi TEXT,
    tanggal         TEXT,
    waktu           TEXT,
    lokasi          TEXT,
    jenis_gangguan  TEXT,
    data_json       TEXT NOT NULL
  );
`)

const stmts = {
  getSetting:     db.prepare('SELECT value FROM settings WHERE key = ?'),
  upsertSetting:  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ),
  insertGangguan: db.prepare(`
    INSERT INTO gangguan (jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan, data_json)
    VALUES (@jenis_deklarasi, @tanggal, @waktu, @lokasi, @jenis_gangguan, @data_json)
  `),
  listGangguan:   db.prepare(
    'SELECT id, created_at, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan FROM gangguan ORDER BY id DESC'
  ),
  getGangguan:    db.prepare('SELECT * FROM gangguan WHERE id = ?'),
  updateGangguan: db.prepare(`
    UPDATE gangguan
    SET jenis_deklarasi=@jenis_deklarasi, tanggal=@tanggal, waktu=@waktu,
        lokasi=@lokasi, jenis_gangguan=@jenis_gangguan, data_json=@data_json
    WHERE id=@id
  `),
  deleteGangguan: db.prepare('DELETE FROM gangguan WHERE id = ?'),
}

const TWO_ENDPOINT = ['Gangguan Penghantar', 'Gangguan Kabel']

function gatewayBase(url) {
  return url.replace(/\/$/, '').replace(/\/(send-message|health)\/?$/, '')
}

const app = express()
app.use(express.json({ limit: '2mb' }))

// ── Health ────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true }))

// ── Settings ──────────────────────────────────────────────
app.get('/api/settings/:key', (req, res) => {
  const row = stmts.getSetting.get(req.params.key)
  res.json({ value: row ? JSON.parse(row.value) : null })
})

app.put('/api/settings/:key', (req, res) => {
  stmts.upsertSetting.run(req.params.key, JSON.stringify(req.body))
  res.json({ ok: true })
})

// ── Gangguan CRUD ─────────────────────────────────────────
app.get('/api/gangguan', (_req, res) => {
  res.json(stmts.listGangguan.all())
})

app.get('/api/gangguan/:id', (req, res) => {
  const row = stmts.getGangguan.get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Not found' })
  res.json({ ...row, data: JSON.parse(row.data_json) })
})

app.post('/api/gangguan', (req, res) => {
  const data = req.body
  if (!data?.jenisDeklarasi) {
    return res.status(400).json({ error: 'data gangguan tidak valid' })
  }

  const isPenghantar = TWO_ENDPOINT.includes(data.jenisDeklarasi)
  const lokasi = isPenghantar
    ? `${data.dari} - ${data.ke}`
    : (data.lokasiGI ?? '')

  const result = stmts.insertGangguan.run({
    jenis_deklarasi: data.jenisDeklarasi,
    tanggal:         data.tanggal,
    waktu:           data.waktu,
    lokasi,
    jenis_gangguan:  data.jenisGangguan,
    data_json:       JSON.stringify(data),
  })

  const created = stmts.getGangguan.get(result.lastInsertRowid)
  res.status(201).json({ ...created, data: JSON.parse(created.data_json) })
})

app.put('/api/gangguan/:id', (req, res) => {
  const data = req.body
  if (!data?.jenisDeklarasi) {
    return res.status(400).json({ error: 'data gangguan tidak valid' })
  }

  const existing = stmts.getGangguan.get(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Not found' })

  const isPenghantar = TWO_ENDPOINT.includes(data.jenisDeklarasi)
  const lokasi = isPenghantar ? `${data.dari} - ${data.ke}` : (data.lokasiGI ?? '')

  stmts.updateGangguan.run({
    jenis_deklarasi: data.jenisDeklarasi,
    tanggal:         data.tanggal,
    waktu:           data.waktu,
    lokasi,
    jenis_gangguan:  data.jenisGangguan,
    data_json:       JSON.stringify(data),
    id:              req.params.id,
  })

  const updated = stmts.getGangguan.get(req.params.id)
  res.json({ ...updated, data: JSON.parse(updated.data_json) })
})

app.delete('/api/gangguan/:id', (req, res) => {
  stmts.deleteGangguan.run(req.params.id)
  res.json({ ok: true })
})

// ── Gateway proxy ─────────────────────────────────────────
app.post('/api/proxy/test', async (req, res) => {
  const { url, apiKey } = req.body ?? {}
  if (!url) return res.status(400).json({ ok: false, error: 'url required' })

  const base = gatewayBase(url)
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}

  for (const path of ['/health', '/']) {
    try {
      await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(5000) })
      return res.json({ ok: true })
    } catch { /* try next path */ }
  }

  res.json({ ok: false, error: 'Tidak dapat terhubung ke gateway' })
})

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
app.listen(PORT, () => console.log(`[API] listening on :${PORT}`))
