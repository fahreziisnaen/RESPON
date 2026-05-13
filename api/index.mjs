import express from 'express'
import { createRequire } from 'module'
import { createHash } from 'crypto'
import { dirname, join, extname } from 'path'
import { fileURLToPath } from 'url'
import { mkdirSync, existsSync } from 'fs'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3')
const multer   = require('multer')

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR    = process.env.DATA_DIR ?? join(__dirname, 'data')
const UPLOADS_DIR = join(DATA_DIR, 'uploads')

if (!existsSync(DATA_DIR))    mkdirSync(DATA_DIR,    { recursive: true })
if (!existsSync(UPLOADS_DIR)) mkdirSync(UPLOADS_DIR, { recursive: true })

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ts  = Date.now()
    const ext = extname(file.originalname).toLowerCase() || '.jpg'
    cb(null, `${ts}_${Math.random().toString(36).slice(2, 8)}${ext}`)
  },
})
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype))
  },
})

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
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user',
    created_at    TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    role       TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`)

// Migrate: add profile columns if not yet present
for (const col of [
  "ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN jabatan   TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN no_induk  TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN no_hp     TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN avatar    TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN gi        TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE gangguan ADD COLUMN type TEXT NOT NULL DEFAULT 'deklarasi'",
]) {
  try { db.exec(col) } catch { /* column already exists */ }
}

// ── Helpers ───────────────────────────────────────────────
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

// ── Prepared statements ───────────────────────────────────
const stmts = {
  // Settings
  getSetting:    db.prepare('SELECT value FROM settings WHERE key = ?'),
  upsertSetting: db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ),

  // Gangguan
  insertGangguan: db.prepare(`
    INSERT INTO gangguan (type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan, data_json)
    VALUES (@type, @jenis_deklarasi, @tanggal, @waktu, @lokasi, @jenis_gangguan, @data_json)
  `),
  listGangguan:   db.prepare(
    'SELECT id, created_at, type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan FROM gangguan ORDER BY id DESC'
  ),
  listGangguanByType: db.prepare(
    'SELECT id, created_at, type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan FROM gangguan WHERE type = ? ORDER BY id DESC'
  ),
  getGangguan:    db.prepare('SELECT * FROM gangguan WHERE id = ?'),
  updateGangguan: db.prepare(`
    UPDATE gangguan
    SET type=@type, jenis_deklarasi=@jenis_deklarasi, tanggal=@tanggal, waktu=@waktu,
        lokasi=@lokasi, jenis_gangguan=@jenis_gangguan, data_json=@data_json
    WHERE id=@id
  `),
  deleteGangguan: db.prepare('DELETE FROM gangguan WHERE id = ?'),

  // Auth / Users
  getUserByUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
  getUserById:       db.prepare('SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, created_at FROM users WHERE id = ?'),
  listUsers:         db.prepare('SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, created_at FROM users ORDER BY id'),
  createUser:        db.prepare("INSERT INTO users (username, password_hash, role, full_name, jabatan, no_induk, no_hp, avatar, gi) VALUES (@username, @password_hash, @role, @full_name, @jabatan, @no_induk, @no_hp, @avatar, @gi)"),
  updateUser:        db.prepare('UPDATE users SET username=@username, role=@role, full_name=@full_name, jabatan=@jabatan, no_induk=@no_induk, no_hp=@no_hp, avatar=@avatar, gi=@gi WHERE id=@id'),
  updateUserPw:      db.prepare('UPDATE users SET password_hash=@hash WHERE id=@id'),
  deleteUser:        db.prepare('DELETE FROM users WHERE id = ?'),
  countAdmins:       db.prepare("SELECT COUNT(*) as n FROM users WHERE role = 'admin'"),

  // Sessions
  createSession:      db.prepare('INSERT INTO sessions (token, user_id, role, expires_at) VALUES (?, ?, ?, ?)'),
  getSession:         db.prepare('SELECT * FROM sessions WHERE token = ? AND expires_at > ?'),
  deleteSession:      db.prepare('DELETE FROM sessions WHERE token = ?'),
  deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
}

// ── Seed admin if no users exist ──────────────────────────
{
  const { n } = db.prepare('SELECT COUNT(*) as n FROM users').get()
  if (n === 0) {
    const username = process.env.PLN_USERNAME ?? 'admin'
    const hash     = process.env.PLN_PASSWORD_HASH ?? sha256('admin123')
    stmts.createUser.run({ username, password_hash: hash, role: 'admin', full_name: '', jabatan: '', no_induk: '', no_hp: '', avatar: '', gi: '' })
    console.log(`[API] Seeded admin user: ${username}`)
  }
}

// Clean expired sessions on startup
db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())

// ── Auth middleware ───────────────────────────────────────
function getSession(req) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/, '')
  if (!token) return null
  return stmts.getSession.get(token, Date.now()) ?? null
}

function requireAdmin(req, res, next) {
  const s = getSession(req)
  if (!s) return res.status(401).json({ error: 'Unauthorized' })
  if (s.role !== 'admin') return res.status(403).json({ error: 'Forbidden' })
  req.authSession = s
  next()
}

function requireAnyAuth(req, res, next) {
  const s = getSession(req)
  if (!s) return res.status(401).json({ error: 'Unauthorized' })
  req.authSession = s
  next()
}

// ── Express app ───────────────────────────────────────────
const TWO_ENDPOINT = ['Gangguan Penghantar', 'Gangguan Kabel']

function gatewayBase(url) {
  return url.replace(/\/$/, '').replace(/\/(send-message|health)\/?$/, '')
}

const app = express()
app.use(express.json({ limit: '2mb' }))

// ── Health ────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true }))

// ── File uploads ──────────────────────────────────────────
app.use('/api/uploads', express.static(UPLOADS_DIR))

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' })
  res.json({ url: `/api/uploads/${req.file.filename}`, filename: req.file.filename })
})

app.delete('/api/uploads/:filename', (req, res) => {
  const { unlink } = require('fs')
  const safeName = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, '')
  unlink(join(UPLOADS_DIR, safeName), () => res.json({ ok: true }))
})

// ── Auth ──────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { username, password, remember } = req.body ?? {}
  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib' })
  }

  const user = stmts.getUserByUsername.get(username.trim())
  if (!user || sha256(password) !== user.password_hash) {
    return res.status(401).json({ error: 'Username atau password salah' })
  }

  const token = crypto.randomUUID()
  const ttl = remember ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000
  const expiresAt = Date.now() + ttl

  stmts.createSession.run(token, user.id, user.role, expiresAt)

  res.json({
    token, userId: user.id, username: user.username, role: user.role, expiresAt,
    full_name: user.full_name ?? '', jabatan: user.jabatan ?? '',
    no_induk: user.no_induk ?? '', no_hp: user.no_hp ?? '',
    avatar: user.avatar ?? '', gi: user.gi ?? '',
  })
})

app.post('/api/auth/logout', (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/, '')
  if (token) stmts.deleteSession.run(token)
  res.json({ ok: true })
})

// ── Settings (application-level config, not user-specific) ────
app.get('/api/settings/:key', (req, res) => {
  const row = stmts.getSetting.get(req.params.key)
  res.json({ value: row ? JSON.parse(row.value) : null })
})

app.put('/api/settings/:key', requireAdmin, (req, res) => {
  stmts.upsertSetting.run(req.params.key, JSON.stringify(req.body))
  res.json({ ok: true })
})

// ── Gangguan CRUD ─────────────────────────────────────────
app.get('/api/gangguan', (req, res) => {
  const { type } = req.query
  const rows = type ? stmts.listGangguanByType.all(type) : stmts.listGangguan.all()
  res.json(rows)
})

app.get('/api/gangguan/:id', (req, res) => {
  const row = stmts.getGangguan.get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Not found' })
  res.json({ ...row, data: JSON.parse(row.data_json) })
})

app.post('/api/gangguan', (req, res) => {
  const body = req.body
  // Detect format: new format has explicit 'type' field; legacy format has 'jenisDeklarasi' at root
  const type = body.type ?? (body.jenisDeklarasi ? 'deklarasi' : null)
  if (!type) return res.status(400).json({ error: 'data gangguan tidak valid' })

  let params
  if (type === 'deklarasi') {
    const data = body.data ?? body   // support both new and legacy format
    if (!data?.jenisDeklarasi) return res.status(400).json({ error: 'data gangguan tidak valid' })
    const isPenghantar = TWO_ENDPOINT.includes(data.jenisDeklarasi)
    const lokasi = isPenghantar ? `${data.dari} - ${data.ke}` : (data.lokasiGI ?? '')
    params = {
      type: 'deklarasi',
      jenis_deklarasi: data.jenisDeklarasi,
      tanggal:         data.tanggal ?? '',
      waktu:           data.waktu ?? '',
      lokasi,
      jenis_gangguan:  data.jenisGangguan ?? '',
      data_json:       JSON.stringify(data),
    }
  } else {
    const { data, meta } = body
    if (!data || !meta) return res.status(400).json({ error: 'data tidak valid' })
    params = {
      type,
      jenis_deklarasi: meta.label ?? type,
      tanggal:         meta.tanggal ?? '',
      waktu:           meta.waktu ?? '',
      lokasi:          meta.lokasi ?? '',
      jenis_gangguan:  meta.summary ?? '',
      data_json:       JSON.stringify(data),
    }
  }

  const result = stmts.insertGangguan.run(params)
  const created = stmts.getGangguan.get(result.lastInsertRowid)
  res.status(201).json({ ...created, data: JSON.parse(created.data_json) })
})

app.put('/api/gangguan/:id', (req, res) => {
  const existing = stmts.getGangguan.get(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Not found' })
  const body = req.body
  const type = body.type ?? existing.type ?? 'deklarasi'

  let params
  if (type === 'deklarasi') {
    const data = body.data ?? body
    if (!data?.jenisDeklarasi) return res.status(400).json({ error: 'data gangguan tidak valid' })
    const isPenghantar = TWO_ENDPOINT.includes(data.jenisDeklarasi)
    const lokasi = isPenghantar ? `${data.dari} - ${data.ke}` : (data.lokasiGI ?? '')
    params = {
      type: 'deklarasi',
      jenis_deklarasi: data.jenisDeklarasi,
      tanggal:         data.tanggal ?? '',
      waktu:           data.waktu ?? '',
      lokasi,
      jenis_gangguan:  data.jenisGangguan ?? '',
      data_json:       JSON.stringify(data),
      id:              req.params.id,
    }
  } else {
    const { data, meta } = body
    if (!data || !meta) return res.status(400).json({ error: 'data tidak valid' })
    params = {
      type,
      jenis_deklarasi: meta.label ?? type,
      tanggal:         meta.tanggal ?? '',
      waktu:           meta.waktu ?? '',
      lokasi:          meta.lokasi ?? '',
      jenis_gangguan:  meta.summary ?? '',
      data_json:       JSON.stringify(data),
      id:              req.params.id,
    }
  }

  stmts.updateGangguan.run(params)
  const updated = stmts.getGangguan.get(req.params.id)
  res.json({ ...updated, data: JSON.parse(updated.data_json) })
})

app.delete('/api/gangguan/:id', (req, res) => {
  stmts.deleteGangguan.run(req.params.id)
  res.json({ ok: true })
})

// ── User management (admin only) ──────────────────────────
app.get('/api/users', requireAdmin, (_req, res) => {
  res.json(stmts.listUsers.all())
})

app.post('/api/users', requireAdmin, (req, res) => {
  const { username, password, role, full_name = '', jabatan = '', no_induk = '', no_hp = '', avatar = '', gi = '' } = req.body ?? {}
  if (!username?.trim() || !password || !['admin', 'user', 'admin_gi'].includes(role)) {
    return res.status(400).json({ error: 'username, password, dan role wajib' })
  }
  try {
    const result = stmts.createUser.run({
      username: username.trim(), password_hash: sha256(password), role,
      full_name, jabatan, no_induk, no_hp, avatar, gi,
    })
    res.status(201).json(stmts.getUserById.get(result.lastInsertRowid))
  } catch (e) {
    if (e.message?.includes('UNIQUE')) return res.status(409).json({ error: 'Username sudah digunakan' })
    throw e
  }
})

app.put('/api/users/:id', requireAdmin, (req, res) => {
  const { username, role, password, full_name, jabatan, no_induk, no_hp, avatar, gi } = req.body ?? {}
  const user = stmts.getUserById.get(req.params.id)
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })

  try {
    stmts.updateUser.run({
      username:  username?.trim()  ?? user.username,
      role:      role              ?? user.role,
      full_name: full_name         ?? user.full_name,
      jabatan:   jabatan           ?? user.jabatan,
      no_induk:  no_induk          ?? user.no_induk,
      no_hp:     no_hp             ?? user.no_hp,
      avatar:    avatar            ?? user.avatar,
      gi:        gi                ?? user.gi ?? '',
      id:        req.params.id,
    })
  } catch (e) {
    if (e.message?.includes('UNIQUE')) return res.status(409).json({ error: 'Username sudah digunakan' })
    throw e
  }
  if (password) stmts.updateUserPw.run({ hash: sha256(password), id: req.params.id })

  res.json(stmts.getUserById.get(req.params.id))
})

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id)
  if (req.authSession.user_id === id) {
    return res.status(400).json({ error: 'Tidak dapat menghapus akun sendiri' })
  }
  const user = stmts.getUserById.get(id)
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })
  if (user.role === 'admin') {
    const { n } = stmts.countAdmins.get()
    if (n <= 1) return res.status(400).json({ error: 'Tidak dapat menghapus admin terakhir' })
  }
  stmts.deleteUserSessions.run(id)
  stmts.deleteUser.run(id)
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
