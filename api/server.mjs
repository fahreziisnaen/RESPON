import express          from 'express'
import mysql            from 'mysql2/promise'
import multer           from 'multer'
import puppeteer        from 'puppeteer-core'
import { createHash, randomUUID } from 'crypto'
import { dirname, join, extname } from 'path'
import { fileURLToPath }  from 'url'
import { mkdirSync, existsSync, unlink, readdirSync, statSync, writeFileSync, readFileSync } from 'fs'

const __dirname   = dirname(fileURLToPath(import.meta.url))
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? join(__dirname, 'uploads')
const FLYER_TEMPLATE = join(__dirname, 'assets', 'template-ai.jpg')  // referensi layout flyer untuk AI
const PORT        = parseInt(process.env.PORT ?? '8080')
const MAX_UPLOAD  = parseInt(process.env.MAX_UPLOAD_BYTES ?? String(10 * 1024 * 1024))

if (!existsSync(UPLOADS_DIR)) mkdirSync(UPLOADS_DIR, { recursive: true })

// ── MySQL Connection Pool ─────────────────────────────────────
const pool = mysql.createPool({
  host:               process.env.MYSQL_HOST     ?? 'localhost',
  port:               parseInt(process.env.MYSQL_PORT ?? '3306'),
  database:           process.env.MYSQL_DATABASE ?? 'pln_db',
  user:               process.env.MYSQL_USER     ?? 'pln_user',
  password:           process.env.MYSQL_PASSWORD ?? '',
  waitForConnections: true,
  connectionLimit:    10,
  timezone:           '+07:00',
  dateStrings:        true,
})

// ── Helpers ───────────────────────────────────────────────────
const sha256 = text => createHash('sha256').update(text).digest('hex')

const TWO_ENDPOINT = ['Gangguan Penghantar', 'Gangguan Kabel']

function gatewayBase(url) {
  return url.replace(/\/$/, '').replace(/\/(send-message|health)\/?$/, '')
}

// Wraps async route handlers so Express receives thrown errors
const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// ── Multer ────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase() || '.jpg'
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`)
  },
})
const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD },
  fileFilter: (_req, file, cb) =>
    cb(null, /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime|3gpp)|application\/pdf)$/.test(file.mimetype)),
})

// ── DB Init & Seed ────────────────────────────────────────────
async function initDB() {
  const conn = await pool.getConnection()
  try {
    // ── Tables ────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS settings (
        \`key\`  VARCHAR(100) PRIMARY KEY,
        value    LONGTEXT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    await conn.query(`
      CREATE TABLE IF NOT EXISTS master_data (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        category   VARCHAR(100) NOT NULL,
        value      VARCHAR(500) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        UNIQUE KEY uq_cat_val (category, value(191))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    await conn.query(`
      CREATE TABLE IF NOT EXISTS gangguan (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        created_at      DATETIME DEFAULT NOW(),
        type            VARCHAR(50)  NOT NULL DEFAULT 'deklarasi',
        jenis_deklarasi VARCHAR(255),
        tanggal         DATE,
        waktu           TIME,
        lokasi          VARCHAR(255),
        jenis_gangguan  VARCHAR(255),
        data_json       LONGTEXT     NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        username      VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(64)  NOT NULL,
        role          VARCHAR(20)  NOT NULL DEFAULT 'admin_ultg',
        full_name     VARCHAR(255) NOT NULL DEFAULT '',
        jabatan       VARCHAR(255) NOT NULL DEFAULT '',
        no_induk      VARCHAR(50)  NOT NULL DEFAULT '',
        no_hp         VARCHAR(20)  NOT NULL DEFAULT '',
        avatar        MEDIUMTEXT,
        gi            VARCHAR(100) NOT NULL DEFAULT '',
        ultg          VARCHAR(500) NOT NULL DEFAULT '',
        created_at    DATETIME DEFAULT NOW()
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    await conn.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        token      VARCHAR(36) PRIMARY KEY,
        user_id    INT    NOT NULL,
        role       VARCHAR(20) NOT NULL,
        expires_at BIGINT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    // ── Column migrations (MySQL 8.0 compatible) ──────────────
    // MySQL 8.0 tidak mendukung "ADD COLUMN IF NOT EXISTS" (itu sintaks MariaDB),
    // jadi kita cek information_schema dulu sebelum ALTER.
    const addColumnIfMissing = async (table, column, definition) => {
      const [[{ cnt }]] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
        [table, column],
      )
      if (cnt === 0) {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`)
        console.log(`[migration] Added column ${table}.${column}`)
      }
    }
    await addColumnIfMissing('users', 'role',       "VARCHAR(20)  NOT NULL DEFAULT 'admin_ultg'")
    await addColumnIfMissing('users', 'full_name',  "VARCHAR(255) NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'jabatan',    "VARCHAR(255) NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'no_induk',   "VARCHAR(50)  NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'no_hp',      "VARCHAR(20)  NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'avatar',     'MEDIUMTEXT')
    await addColumnIfMissing('users', 'gi',         "VARCHAR(500) NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'ultg',       "VARCHAR(500) NOT NULL DEFAULT ''")
    await addColumnIfMissing('users', 'created_at', 'DATETIME DEFAULT NOW()')
    await addColumnIfMissing('sessions', 'role',    "VARCHAR(20) NOT NULL DEFAULT 'admin_ultg'")

    // ── Data Master per-UPT: kolom scope `upt` (kosong = Global Default) ──
    await addColumnIfMissing('master_data', 'upt', "VARCHAR(191) NOT NULL DEFAULT ''")
    // Ganti unique key (category,value) → (upt,category,value) agar value sama boleh ada di UPT berbeda
    {
      const indexExists = async name => {
        const [[{ cnt }]] = await conn.query(
          `SELECT COUNT(*) AS cnt FROM information_schema.statistics
           WHERE table_schema = DATABASE() AND table_name = 'master_data' AND index_name = ?`,
          [name],
        )
        return cnt > 0
      }
      if (await indexExists('uq_cat_val')) {
        await conn.query('ALTER TABLE master_data DROP INDEX uq_cat_val')
        console.log('[migration] master_data: dropped old unique key uq_cat_val')
      }
      if (!(await indexExists('uq_upt_cat_val'))) {
        await conn.query('ALTER TABLE master_data ADD UNIQUE KEY uq_upt_cat_val (upt, category, value(191))')
        console.log('[migration] master_data: added unique key uq_upt_cat_val')
      }
    }

    // ── Rename roles (idempotent) ─────────────────────────────
    await conn.query("UPDATE users    SET role = 'admin_ultg'  WHERE role = 'user'")
    await conn.query("UPDATE sessions SET role = 'admin_ultg'  WHERE role = 'user'")
    await conn.query("UPDATE users    SET role = 'superadmin'  WHERE role = 'admin'")
    await conn.query("UPDATE sessions SET role = 'superadmin'  WHERE role = 'admin'")
    // Ensure column DEFAULT is updated on existing tables
    await conn.query("ALTER TABLE users MODIFY COLUMN role VARCHAR(20) NOT NULL DEFAULT 'admin_ultg'")
    await conn.query("ALTER TABLE users MODIFY COLUMN gi   VARCHAR(500) NOT NULL DEFAULT ''")

    // ── Migrate old settings.data_master JSON → master_data table ──
    // Runs once: if master_data is empty but old JSON blob exists, import it.
    const [[{ mdCnt }]] = await conn.query('SELECT COUNT(*) AS mdCnt FROM master_data')
    if (mdCnt === 0) {
      const [[oldRow]] = await conn.query("SELECT value FROM settings WHERE `key` = 'data_master'")
      if (oldRow) {
        const old = JSON.parse(oldRow.value)
        for (const [cat, items] of Object.entries(old)) {
          if (!Array.isArray(items)) continue
          for (let i = 0; i < items.length; i++) {
            if (typeof items[i] !== 'string') continue
            await conn.query(
              'INSERT IGNORE INTO master_data (category, value, sort_order) VALUES (?, ?, ?)',
              [cat, items[i], i],
            )
          }
        }
        // Move manuverTemplates to its own settings key
        if (Array.isArray(old.manuverTemplates)) {
          await conn.query(
            "INSERT IGNORE INTO settings (`key`, value) VALUES ('manuver_templates', ?)",
            [JSON.stringify(old.manuverTemplates)],
          )
        }
        await conn.query("DELETE FROM settings WHERE `key` = 'data_master'")
        console.log('[migration] data_master JSON → master_data table done')
      }
    }

    // ── Seed master_data ──────────────────────────────────────────
    // First deploy: seed all. Subsequent deploys: only seed brand-new categories.
    // Items deleted by the user are never re-added.
    const MASTER_SEEDS = {
      jenisGangguan: [
        'Reclose Sukses', 'Reclose Gagal',
        'Trip Distance Zone 1', 'Trip Distance Zone 2', 'Trip Distance Zone 3',
        'Trip OCR', 'Trip GFR', 'Trip Differential', 'Trip Overcurrent',
        'Trip Buchholz', 'Trip Winding Temperature', 'Trip Oil Temperature',
        'Manual Trip', 'PMT Trip',
        'Gangguan Trafo', 'Gangguan Penghantar', 'Gangguan GI',
        'Gangguan Bus', 'Gangguan Kabel',
      ],
      tujuan: [
        'MUP2B Jatim', 'UP2B Jatim', 'UPT Surabaya', 'UPT Malang',
        'UPT Madiun', 'UPT Gresik', 'Bapak Manager UP2B Jatim',
      ],
      dispatcher: [
        'Dispatcher UP2B Jatim', 'Dispatcher UP2B Jawa-Madura-Bali',
        'Dispatcher UPT Surabaya', 'Dispatcher UPT Malang',
        'Dispatcher UPT Madiun', 'Dispatcher UPT Gresik',
      ],
      indikasi: [
        'AR Operated', 'AR Success', 'AR Failed',
        'Distance Trip Zone 1', 'Distance Trip Zone 2', 'Distance Trip Zone 3',
        'OCR Trip', 'GFR Trip', 'Differential Trip', 'Overcurrent Trip',
        'Buchholz Trip', 'Winding Temperature Trip', 'Oil Temperature Trip',
        'LCD Fault phase R', 'LCD Fault phase S', 'LCD Fault phase T',
        'LCD Fault phase RS', 'LCD Fault phase ST', 'LCD Fault phase RT',
        'LCD Fault phase RST', 'Ground Fault', 'Manual Trip', 'No Relay Indication',
      ],
      lokasi: [
        'UIT JBM', 'GI Lawang', 'GI Situbondo', 'GI Banyuwangi',
        'GI Probolinggo', 'GI Jember', 'GI Lumajang', 'GI Kediri',
        'GI Malang', 'GI Surabaya Selatan', 'GI Surabaya Barat',
        'GI Gresik', 'GI Krian', 'GI Mojokerto', 'GI Madiun',
        'GI Ngawi', 'GI Bojonegoro', 'GI Lamongan', 'GI Paiton', 'GI Besuki',
      ],
      tipeJaringan: ['SUTT', 'SKTT', 'SUTET', 'SUTTAS'],
      uptUltg: [
        'UPT Surabaya - ULTG Surabaya Selatan', 'UPT Surabaya - ULTG Surabaya Barat',
        'UPT Surabaya - ULTG Gresik', 'UPT Surabaya - ULTG Krian',
        'UPT Malang - ULTG Malang', 'UPT Malang - ULTG Jember',
        'UPT Malang - ULTG Banyuwangi', 'UPT Malang - ULTG Situbondo',
        'UPT Malang - ULTG Probolinggo',
        'UPT Madiun - ULTG Madiun', 'UPT Madiun - ULTG Kediri',
        'UPT Madiun - ULTG Ngawi', 'UPT Madiun - ULTG Bojonegoro',
      ],
      jenisAset: [
        'Gangguan Trafo', 'Gangguan Penghantar', 'Gangguan GI', 'Gangguan IBT',
        'Gangguan Kabel', 'Gangguan Bus', 'Gangguan Reaktor', 'Gangguan Kapasitor Bank',
      ],
      statusGangguan: [
        'Energize', 'Proses Investigasi', 'Proses Perbaikan',
        'Proses Uji Coba', 'Selesai', 'Dalam Proses', 'Standby',
      ],
      ttd: ['MULTG Surabaya'],
      cc:  ['SRM HarTrans UIT JBM', 'MUPT MALANG'],
    }

    const [[seededRow]] = await conn.query("SELECT 1 AS x FROM settings WHERE `key` = 'master_data_seeded'")
    if (!seededRow) {
      // Check if data already exists (e.g. migrated from old JSON blob)
      const [[{ total }]] = await conn.query('SELECT COUNT(*) AS total FROM master_data')
      if (total > 0) {
        // Data already present — just mark as seeded, don't re-add anything
        await conn.query("INSERT IGNORE INTO settings (`key`, value) VALUES ('master_data_seeded', '1')")
        console.log('[seed] master_data_seeded flag set (data already exists, skipped re-seed)')
      } else {
        // Fresh install — seed everything
        for (const [category, items] of Object.entries(MASTER_SEEDS)) {
          for (let i = 0; i < items.length; i++) {
            await conn.query(
              'INSERT IGNORE INTO master_data (category, value, sort_order) VALUES (?, ?, ?)',
              [category, items[i], i],
            )
          }
        }
        await conn.query("INSERT IGNORE INTO settings (`key`, value) VALUES ('master_data_seeded', '1')")
        console.log('[seed] master_data seeded (fresh install)')
      }
    } else {
      // Subsequent deploys — only seed categories that don't exist yet (new features)
      for (const [category, items] of Object.entries(MASTER_SEEDS)) {
        const [[{ cnt }]] = await conn.query(
          'SELECT COUNT(*) AS cnt FROM master_data WHERE category = ?', [category],
        )
        if (cnt > 0) continue
        for (let i = 0; i < items.length; i++) {
          await conn.query(
            'INSERT IGNORE INTO master_data (category, value, sort_order) VALUES (?, ?, ?)',
            [category, items[i], i],
          )
        }
        console.log(`[seed] master_data.${category} seeded (new category)`)
      }
    }

    // ── Seed settings (config only, not master data) ──────────
    const SETTINGS_SEEDS = {
      recipients: [
        { id: '1', name: 'Dispatcher UP2B Jatim', destination: 'dispatcher-up2b', type: 'alias' },
        { id: '2', name: 'MUP2B Jatim',           destination: 'mup2b-jatim',     type: 'alias' },
        { id: '3', name: 'Grup Gangguan PLN',      destination: 'gangguan-pln',    type: 'alias' },
      ],
      gateway_config:    { url: '', apiKey: '', from: '' },
      ai_config:         { apiKey: '', quality: 'medium', textModel: 'gpt-5.5' },
      manuver_templates: [],
    }
    for (const [key, value] of Object.entries(SETTINGS_SEEDS)) {
      const [r] = await conn.query(
        'INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)',
        [key, JSON.stringify(value)],
      )
      if (r.affectedRows > 0) console.log(`[seed] settings.${key} inserted`)
    }

    // ── Migrasi hierarki UPT → ULTG → GI (idempotent) ─────────
    // Bangun struktur tree dari data flat lama. Hanya jalan sekali (kalau key belum ada).
    const [[hierRow]] = await conn.query("SELECT value FROM settings WHERE `key` = 'hierarki'")
    if (!hierRow) {
      const [uptUltgRows] = await conn.query("SELECT value FROM master_data WHERE category='uptUltg' ORDER BY sort_order, id")
      const [lokasiRows]  = await conn.query("SELECT value FROM master_data WHERE category='lokasi' ORDER BY sort_order, id")

      const uptSet = new Set()
      const ultgArr = []
      const ultgSeen = new Set()
      for (const r of uptUltgRows) {
        const [uptPart = '', ultgPart = ''] = String(r.value).split(' - ')
        const upt = uptPart.trim(), ultg = ultgPart.trim()
        if (upt) uptSet.add(upt)
        const key = `${upt} - ${ultg}`
        if (ultg && !ultgSeen.has(key)) { ultgSeen.add(key); ultgArr.push({ nama: ultg, upt }) }
      }

      // Pre-fill GI→ULTG dari data user admin_gi
      const [userRows] = await conn.query("SELECT gi, ultg FROM users WHERE role='admin_gi' AND ultg <> ''")
      const giMap = {}  // nama GI -> { upt, ultg }
      for (const u of userRows) {
        const [uptPart = '', ultgPart = ''] = String(u.ultg).split(' - ')
        const upt = uptPart.trim(), ultg = ultgPart.trim()
        for (const g of String(u.gi || '').split(',').map(s => s.trim()).filter(Boolean)) giMap[g] = { upt, ultg }
      }

      // Kalau cuma 1 ULTG, semua GI otomatis ke ULTG itu (akurat)
      const onlyUltg = ultgArr.length === 1 ? ultgArr[0] : null
      const giArr = lokasiRows.map(r => {
        const nama = String(r.value)
        const from = giMap[nama] ?? (onlyUltg ? { upt: onlyUltg.upt, ultg: onlyUltg.nama } : { upt: '', ultg: '' })
        return { nama, upt: from.upt, ultg: from.ultg }
      })

      const hierarki = { upt: [...uptSet], ultg: ultgArr, gi: giArr }
      await conn.query("INSERT INTO settings (`key`, value) VALUES ('hierarki', ?)", [JSON.stringify(hierarki)])
      console.log(`[migration] hierarki dibangun: ${hierarki.upt.length} UPT, ${hierarki.ultg.length} ULTG, ${hierarki.gi.length} GI`)
    }

    // ── Bootstrap Data Master per-UPT (sekali jalan) ──────────
    // Salin data global (upt='') ke tiap UPT yang sudah ada, agar UPT existing tidak kosong
    // setelah fitur per-UPT aktif. UPT baru tetap kosong (pakai tombol "Salin dari Global").
    const [[upMig]] = await conn.query("SELECT 1 AS x FROM settings WHERE `key` = 'data_master_upt_bootstrapped'")
    if (!upMig) {
      const [[hb]] = await conn.query("SELECT value FROM settings WHERE `key` = 'hierarki'")
      const upts = hb ? [...new Set((JSON.parse(hb.value).upt ?? []).map(u => String(u).trim()).filter(Boolean))] : []
      const SCOPED_CATS = ['jenisGangguan', 'tujuan', 'dispatcher', 'indikasi', 'tipeJaringan', 'jenisAset', 'statusGangguan', 'ttd', 'cc']
      const SCOPED_SETTINGS = ['report_thresholds', 'info_banner', 'manuver_templates']
      for (const upt of upts) {
        // master_data global → UPT (lewati yang sudah ada)
        await conn.query(
          `INSERT IGNORE INTO master_data (category, value, sort_order, upt)
           SELECT category, value, sort_order, ? FROM master_data WHERE upt = '' AND category IN (${SCOPED_CATS.map(() => '?').join(',')})`,
          [upt, ...SCOPED_CATS],
        )
        // settings global → key:UPT (lewati yang sudah ada)
        for (const key of SCOPED_SETTINGS) {
          const [[g]] = await conn.query('SELECT value FROM settings WHERE `key` = ?', [key])
          if (g) {
            await conn.query('INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)', [`${key}:${upt}`, g.value])
          }
        }
      }
      await conn.query("INSERT IGNORE INTO settings (`key`, value) VALUES ('data_master_upt_bootstrapped', '1')")
      console.log(`[migration] Data Master per-UPT bootstrapped untuk ${upts.length} UPT`)
    }

    // ── Create default admin if users table is empty ──────────
    const [[{ cnt }]] = await conn.query('SELECT COUNT(*) AS cnt FROM users')
    if (cnt === 0) {
      const username = process.env.ADMIN_USERNAME || 'admin'
      const hash     = process.env.ADMIN_PASSWORD_HASH || sha256(process.env.ADMIN_PASSWORD || 'admin123')
      await conn.query(
        "INSERT INTO users (username, password_hash, role, full_name) VALUES (?, ?, 'superadmin', 'Administrator')",
        [username, hash],
      )
      console.log(`[init] Admin user '${username}' created`)
    }

    // Clean up expired sessions
    await conn.query('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()])

    console.log('[db] MySQL ready')
  } finally {
    conn.release()
  }
}

// ── Auth Middleware ───────────────────────────────────────────

// Kumpulkan GI yang berada di bawah ULTG seorang admin_ultg.
// Sumber utama: hierarki tree (akurat). Fallback: data user admin_gi (kompat lama).
async function getSubordinateGis(role, ultg) {
  if (role !== 'admin_ultg' || !ultg?.trim()) return ''
  const keys = ultg.split(',').map(s => s.trim()).filter(Boolean)  // tiap item = "UPT - ULTG"
  if (!keys.length) return ''

  // Sumber utama: hierarki
  const [[hier]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki'")
  if (hier) {
    const h = JSON.parse(hier.value)
    const gis = new Set()
    for (const g of (h.gi ?? [])) {
      if (keys.includes(`${g.upt} - ${g.ultg}`)) gis.add(g.nama)
    }
    return [...gis].join(',')
  }

  // Fallback lama: tebak dari user admin_gi
  const placeholders = keys.map(() => '?').join(',')
  const [rows] = await pool.execute(
    `SELECT gi FROM users WHERE role = 'admin_gi' AND ultg IN (${placeholders})`,
    keys,
  )
  const gis = new Set()
  for (const row of rows) {
    if (!row.gi) continue
    for (const g of row.gi.split(',').map(s => s.trim()).filter(Boolean)) gis.add(g)
  }
  return [...gis].join(',')
}

// UPT seorang user (untuk scope Data Master). superadmin → null (Global Default).
// admin_gi/admin_ultg: ambil UPT dari `ultg` (format "UPT - ULTG", bisa banyak; pakai yang pertama).
function getUserUpt(session) {
  if (session.role === 'superadmin') return null
  const raw = session.ultg || ''
  const upts = [...new Set(
    raw.split(',').map(s => (s.split(' - ')[0] ?? '').trim()).filter(Boolean),
  )]
  return upts[0] ?? ''   // '' = jatuh ke Global Default bila UPT tak diketahui
}

async function authenticate(req, res) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/, '').trim()
  if (!token) { res.status(401).json({ error: 'Unauthorized' }); return null }

  const [[session]] = await pool.execute(
    `SELECT s.user_id, s.role, u.gi, u.ultg
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`,
    [token, Date.now()],
  )
  if (!session) { res.status(401).json({ error: 'Session expired atau tidak valid' }); return null }
  session.subordinateGis = await getSubordinateGis(session.role, session.ultg)
  return session
}

const requireAnyAuth = h(async (req, res, next) => {
  const session = await authenticate(req, res)
  if (!session) return
  req.authSession = session
  next()
})

const requireAdmin = h(async (req, res, next) => {
  const session = await authenticate(req, res)
  if (!session) return
  if (session.role !== 'superadmin') return res.status(403).json({ error: 'Forbidden' })
  req.authSession = session
  next()
})

// ── Express App ───────────────────────────────────────────────
const app = express()
app.use(express.json({ limit: '8mb' }))
app.use('/api/uploads', express.static(UPLOADS_DIR))

// ── Health ────────────────────────────────────────────────────
app.get('/api/health', h(async (_req, res) => {
  await pool.execute('SELECT 1')
  res.json({ ok: true })
}))

// ── File Uploads ──────────────────────────────────────────────
app.post('/api/upload', requireAnyAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Tidak ada file yang diunggah' })
  res.json({ url: `/api/uploads/${req.file.filename}`, filename: req.file.filename })
})

app.delete('/api/uploads/:filename', requireAnyAuth, (req, res) => {
  const safeName = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, '')
  unlink(join(UPLOADS_DIR, safeName), (err) => {
    if (err && err.code !== 'ENOENT') return res.status(500).json({ error: 'Gagal menghapus file' })
    res.json({ ok: true })
  })
})

// ── PDF Generation (Puppeteer) ────────────────────────────────
let pdfBrowser = null
async function getPdfBrowser() {
  if (!pdfBrowser || !pdfBrowser.connected) {
    pdfBrowser = await puppeteer.launch({
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium-browser',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      headless: true,
    })
  }
  return pdfBrowser
}

app.post('/api/reports/pdf', requireAnyAuth, h(async (req, res) => {
  const { html, filename } = req.body ?? {}
  if (!html) return res.status(400).json({ error: 'html wajib diisi' })

  const browser = await getPdfBrowser()
  const page = await browser.newPage()
  try {
    await page.setViewport({ width: 794, height: 1122 })
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '10mm', bottom: '10mm', left: '0', right: '0' },
    })
    const safeName = (filename || 'laporan.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': pdf.length,
    })
    res.send(Buffer.from(pdf))
  } finally {
    await page.close()
  }
}))

// ── Flyer via AI (OpenAI gpt-image-1) ─────────────────────────
async function getAiConfig() {
  const [[row]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'ai_config'")
  if (!row) return null
  try { return JSON.parse(row.value) } catch { return null }
}

function buildAiFlyerPrompt(p, hasTemplate, hasPhotos) {
  const items = (p.items || []).filter(i => i && String(i.pekerjaan || '').trim())
  const total = items.length ? Math.round(items.reduce((s, i) => s + Number(i.persentase || 0), 0) / items.length) : 0
  const steps = items.map((i, idx) => {
    const pct = Number(i.persentase || 0)
    return `${idx + 1}. ${i.pekerjaan} — ${pct >= 100 ? 'Completed (green checkmark)' : `${pct}% in progress`}`
  }).join('\n')
  const footer = total >= 100 ? 'ALHAMDULILLAH PEKERJAAN AMAN DAN LANCAR' : 'PEKERJAAN BERLANGSUNG — UTAMAKAN K3'
  const unitBox = [p.uptUltg || '', p.bidangLaporan ? `BID. ${String(p.bidangLaporan).toUpperCase()}` : ''].filter(Boolean).join('\n') || '-'

  return `Create a highly professional corporate maintenance progress flyer for PLN (Perusahaan Listrik Negara Indonesia).

IMPORTANT:
${hasTemplate
  ? '- The FIRST provided image is the official PLN flyer TEMPLATE. Replicate its visual layout, composition, spacing, alignment, hierarchy, proportions, color usage, and overall design language AS CLOSELY AS POSSIBLE.\n- Use the template ONLY as a design/layout reference. Do NOT copy its text or its photos — REPLACE every text field and every photo with the new data and reference photos given below.'
  : '- Replicate a professional PLN corporate flyer layout with strong grid, spacing, alignment, hierarchy and proportions.'}
- Keep the same professional corporate appearance and the same visual structure / grid system.
- Use PLN corporate branding colors. Use clean modern typography. Realistic corporate infographic styling.
- Maintain the same placement style for logo, title, progress information, maintenance details, status indicators, and footer sections.
- High readability. Print-ready quality. Professional Indonesian utility company design.
- Portrait orientation (match the reference template proportions). Ultra sharp text rendering. High resolution.

TEMPLATE LAYOUT TO REPLICATE:
- Top-left: PLN lightning-bolt logo with wordmark "PLN UIT JBM".
- Top-right (dark blue band): right-aligned unit information box.
- Title block (left): small uppercase kicker, very large bold dark-navy headline, a YELLOW highlight banner line, then a blue location sub-line.
- Right of the title: a date & time panel with calendar and clock icons.
- Upper area: large maintenance activity photo(s).
- Lower-left: vertical maintenance info panel — rows, each with a round blue icon (Pekerjaan, No WP, Jam, Personil, a big Total Progress number, Kondisi Cuaca).
- Lower-right: a "PROGRESS PEKERJAAN" card with a blue header bar and a numbered checklist; each completed step shows a green circular checkmark on the right.
- Bottom: a 3-photo gallery strip and a NOTE box.
- Footer: a full-width dark blue banner with a shield icon and a centered closing statement.

COLOR PALETTE: PLN Blue (#0b4da2 / #005BAA), dark navy, white, yellow accents, green completion indicators.

DATA TO PLACE — Indonesian text, keep EXACTLY as written, correct spelling, no typos, no overlapping text:
HEADER UNIT BOX (top-right):
${unitBox}
TITLE (large bold headline): "${p.namaPekerjaan || '-'}"
LOCATION SUB-LINE: "${p.lokasi || '-'}"
DATE: ${p.timestamp || '-'}    TIME: ${p.waktuLaporan ? `${p.waktuLaporan} WIB` : '-'}

INFO PANEL (lower-left):
- Pekerjaan: ${p.namaPekerjaan || '-'}
- No Working Permit: ${p.nomorWP || '-'}
- Jam: ${p.waktuLaporan ? `${p.waktuLaporan} WIB` : '-'}
- Personil: P. Pekerjaan ${p.pPekerjaan || '-'}; P. K3 ${p.pK3 || '-'}; Piket GI ${p.piketGi || '-'}
- Total Progress: ${total}%
- Kondisi Cuaca: ${p.cuaca || '-'}

PROGRESS PEKERJAAN checklist (numbered; green checkmark when completed):
${steps || '-'}

NOTE BOX: ${p.keterangan || '-'}

FOOTER BANNER TEXT: "${footer}"

PHOTOS:
${hasPhotos
  ? 'Real field photos are provided as additional input images (after the template). Place those exact real photos into the photo areas (large hero photo + bottom 3-photo gallery strip). Do NOT invent or alter them.'
  : 'Generate realistic documentary photos of PLN technicians wearing orange coverall uniforms and safety helmets, working on a relay protection panel inside a GIS / electrical substation; industrial cabinet, sharp focus, professional lighting.'}

Avoid: generic AI poster, random decorations, cartoon appearance, unbalanced layout, text misalignment, misspelled text, low-quality typography. The final result must look like a flyer created by an experienced corporate graphic designer working for PLN.`
}

// Job store async — generate flyer dijalankan di background lalu di-polling,
// supaya koneksi tidak ditahan lama (hindari timeout Cloudflare 524 / proxy).
const flyerJobs = new Map()  // jobId -> { status:'pending'|'done'|'error', url?, prompt?, error?, ts }
const flyerCleanup = setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000
  for (const [id, j] of flyerJobs) if (j.ts < cutoff) flyerJobs.delete(id)
}, 5 * 60 * 1000)
flyerCleanup.unref?.()

async function runFlyerJob(p, cfg, setStage) {
  const quality = ['low', 'medium', 'high', 'auto'].includes(cfg.quality) ? cfg.quality : 'medium'
  const size = '1024x1536'
  const photos = Array.isArray(p.photoUrls) ? p.photoUrls.slice(0, 4) : []

  // Kumpulkan gambar input: template (referensi layout) lebih dulu, lalu foto asli
  const inputImages = []
  let hasTemplate = false
  try {
    inputImages.push({ buf: readFileSync(FLYER_TEMPLATE), type: 'image/jpeg', name: 'template.jpg' })
    hasTemplate = true
  } catch { /* template tidak tersedia → lanjut tanpa referensi */ }
  for (const url of photos) {
    try {
      const local = String(url).match(/\/api\/uploads\/([^/?#]+)$/)
      if (local) {
        inputImages.push({ buf: readFileSync(join(UPLOADS_DIR, local[1])), type: 'image/jpeg', name: local[1] })
      } else {
        const r = await fetch(url)
        if (!r.ok) continue
        inputImages.push({ buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'image/jpeg', name: 'photo.jpg' })
      }
    } catch { /* skip foto bermasalah */ }
  }

  const draftPrompt = buildAiFlyerPrompt(p, hasTemplate, photos.length > 0)
  const textModel = (cfg.textModel && String(cfg.textModel).trim()) || 'gpt-5.5'

  // ── Step 1: Prompt Builder — LLM (vision) lihat template + draft → prompt optimal ──
  setStage?.('analyzing')
  let finalPrompt = draftPrompt
  try {
    const builderContent = [{
      type: 'text',
      text: `You are an expert prompt engineer for the image model gpt-image-1. The attached image is the reference PLN flyer TEMPLATE that must be replicated. Rewrite the DRAFT below into ONE cohesive, highly-detailed English image-generation prompt that makes gpt-image-1 reproduce the template's exact layout, composition, spacing, alignment, hierarchy, colors and typography, while REPLACING all text with the given data and using the provided real photos. Keep every Indonesian word and number EXACTLY. Output ONLY the final prompt text — no preamble, no quotes, no explanations.\n\nDRAFT:\n${draftPrompt}`,
    }]
    if (hasTemplate) {
      builderContent.push({ type: 'image_url', image_url: { url: `data:${inputImages[0].type};base64,${inputImages[0].buf.toString('base64')}` } })
    }
    const r1 = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: textModel, messages: [{ role: 'user', content: builderContent }] }),
    })
    const d1 = await r1.json()
    if (!r1.ok) throw new Error(d1?.error?.message || `OpenAI error ${r1.status}`)
    const built = d1?.choices?.[0]?.message?.content
    if (built && String(built).trim()) finalPrompt = String(built).trim()
  } catch (e) {
    console.error('[flyer/ai] Prompt builder gagal, pakai draft:', e?.message || e)
    // tetap lanjut dengan draftPrompt
  }

  // ── Step 2: gpt-image-1 — template + foto sebagai referensi gambar ──
  setStage?.('generating')
  let b64
  if (inputImages.length) {
    const fd = new FormData()
    fd.append('model', 'gpt-image-1')
    fd.append('prompt', finalPrompt)
    fd.append('size', size)
    fd.append('quality', quality)
    for (const im of inputImages) fd.append('image[]', new Blob([im.buf], { type: im.type }), im.name)
    const r2 = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: fd,
    })
    const d2 = await r2.json()
    if (!r2.ok) throw new Error(d2?.error?.message || `OpenAI error ${r2.status}`)
    b64 = d2?.data?.[0]?.b64_json
  } else {
    const r2 = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-image-1', prompt: finalPrompt, size, quality, n: 1 }),
    })
    const d2 = await r2.json()
    if (!r2.ok) throw new Error(d2?.error?.message || `OpenAI error ${r2.status}`)
    b64 = d2?.data?.[0]?.b64_json
  }
  if (!b64) throw new Error('OpenAI tidak mengembalikan gambar.')

  const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_aiflyer.png`
  writeFileSync(join(UPLOADS_DIR, filename), Buffer.from(b64, 'base64'))
  return { url: `/api/uploads/${filename}`, prompt: finalPrompt }
}

// Mulai job (balas cepat dengan jobId) — kerja berat jalan di background
// Simpan URL flyer ke record (server-side, agar persist walau client tutup/refresh)
async function persistFlyerUrl(recordId, url) {
  const [[row]] = await pool.execute('SELECT data_json FROM gangguan WHERE id = ?', [recordId])
  if (!row) return
  let data
  try { data = JSON.parse(row.data_json) } catch { data = {} }
  data.aiFlyerUrl = url
  await pool.execute('UPDATE gangguan SET data_json = ? WHERE id = ?', [JSON.stringify(data), recordId])
}

// Mulai job per-record. Kalau sudah ada job berjalan untuk record itu → pakai yang ada.
app.post('/api/flyer/ai', requireAnyAuth, h(async (req, res) => {
  const p = req.body ?? {}
  const recordId = p.recordId
  if (!recordId) return res.status(400).json({ error: 'recordId wajib diisi.' })
  const cfg = await getAiConfig()
  if (!cfg?.apiKey) return res.status(400).json({ error: 'AI belum dikonfigurasi. Isi OpenAI API Key di Pengaturan.' })

  // Scope check (admin_gi)
  const [[row]] = await pool.execute('SELECT lokasi FROM gangguan WHERE id = ?', [recordId])
  if (!row) return res.status(404).json({ error: 'Laporan tidak ditemukan.' })
  const session = req.authSession
  if (session.role === 'admin_gi' && session.gi) {
    const giList = session.gi.split(',').map(s => s.trim()).filter(Boolean)
    if (!giList.includes(row.lokasi)) return res.status(403).json({ error: 'Forbidden' })
  }

  const key = String(recordId)
  const existing = flyerJobs.get(key)
  if (existing && existing.status === 'pending') {
    return res.json({ status: 'pending', stage: existing.stage })  // sudah ada job berjalan
  }

  flyerJobs.set(key, { status: 'pending', stage: 'starting', ts: Date.now() })
  const setStage = (stage) => {
    const j = flyerJobs.get(key)
    if (j && j.status === 'pending') flyerJobs.set(key, { ...j, stage, ts: Date.now() })
  }
  runFlyerJob(p, cfg, setStage)
    .then(async r => {
      try { await persistFlyerUrl(recordId, r.url) } catch (e) { console.error('[flyer/ai] persist gagal:', e?.message || e) }
      flyerJobs.set(key, { status: 'done', stage: 'done', url: r.url, prompt: r.prompt, ts: Date.now() })
    })
    .catch(e => {
      console.error('[flyer/ai] gagal:', e?.message || e)
      flyerJobs.set(key, { status: 'error', stage: 'error', error: e?.message || 'Gagal membuat flyer', ts: Date.now() })
    })
  res.json({ status: 'pending', stage: 'starting' })
}))

// Status job per-record (untuk resume progress setelah refresh)
app.get('/api/flyer/ai/status/:recordId', requireAnyAuth, h(async (req, res) => {
  const job = flyerJobs.get(String(req.params.recordId))
  if (job) return res.json({ status: job.status, stage: job.stage, url: job.url, error: job.error })
  // tidak ada job aktif → cek apakah record sudah punya flyer tersimpan
  const [[row]] = await pool.execute('SELECT data_json FROM gangguan WHERE id = ?', [req.params.recordId])
  if (row) {
    try { const d = JSON.parse(row.data_json); if (d.aiFlyerUrl) return res.json({ status: 'done', url: d.aiFlyerUrl }) } catch { /* ignore */ }
  }
  res.json({ status: 'idle' })
}))

// ── Auth ──────────────────────────────────────────────────────
app.post('/api/auth/login', h(async (req, res) => {
  const { username, password, remember } = req.body ?? {}
  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi' })
  }

  const [[user]] = await pool.execute(
    'SELECT * FROM users WHERE username = ? AND password_hash = ?',
    [username.trim(), sha256(password)],
  )
  if (!user) return res.status(401).json({ error: 'Username atau password salah' })

  const token     = randomUUID()
  const ttl       = remember ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000
  const expiresAt = Date.now() + ttl

  await pool.execute(
    'INSERT INTO sessions (token, user_id, role, expires_at) VALUES (?, ?, ?, ?)',
    [token, user.id, user.role, expiresAt],
  )

  res.json({
    token, expiresAt,
    userId:    user.id,
    username:  user.username,
    role:      user.role,
    full_name: user.full_name,
    jabatan:   user.jabatan,
    no_induk:  user.no_induk,
    no_hp:     user.no_hp,
    avatar:    user.avatar ?? '',
    gi:        user.gi,
    ultg:      user.ultg,
    subordinateGis: await getSubordinateGis(user.role, user.ultg),
  })
}))

app.post('/api/auth/logout', h(async (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/, '').trim()
  if (token) await pool.execute('DELETE FROM sessions WHERE token = ?', [token])
  res.json({ ok: true })
}))

// ── Settings ──────────────────────────────────────────────────

// GET data_master: baca dari tabel master_data (relasional), SCOPED per UPT.
//  - superadmin: default Global (upt=''); bisa minta UPT lain via ?upt=NamaUPT
//  - admin_gi/admin_ultg: otomatis UPT mereka (derive dari hierarki)
// Kategori string + threshold + info banner = per-UPT (terpisah penuh).
// Manuver templates = sumber global tunggal, ter-scope alami via GI.
//  - admin_gi    : hanya template GI miliknya
//  - admin_ultg  : hanya template GI di ULTG-nya (per-ULTG)
//  - superadmin  : sesuai UPT dipilih (kelola), atau semua di Global
app.get('/api/settings/data_master', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const upt = session.role === 'superadmin'
    ? String(req.query.upt ?? '').trim()
    : (getUserUpt(session) ?? '')
  const sfx = upt ? `:${upt}` : ''

  const [rows] = await pool.execute(
    'SELECT category, value FROM master_data WHERE upt = ? ORDER BY category, sort_order, id',
    [upt],
  )
  const result = {}
  for (const row of rows) {
    if (!result[row.category]) result[row.category] = []
    result[row.category].push(row.value)
  }
  // Info banner & threshold — per-UPT (key ber-namespace)
  const [[banner]] = await pool.execute('SELECT value FROM settings WHERE `key` = ?', [`info_banner${sfx}`])
  result.infoBanner = banner ? JSON.parse(banner.value) : null
  const [[thr]] = await pool.execute('SELECT value FROM settings WHERE `key` = ?', [`report_thresholds${sfx}`])
  result.reportThresholds = thr ? JSON.parse(thr.value) : null

  // Hierarki SELALU global; DERIVE lokasi & uptUltg darinya
  const [[hier]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki'")
  const h = hier ? JSON.parse(hier.value) : { upt: [], ultg: [], gi: [] }
  result.hierarki = h
  result.lokasi   = (h.gi   ?? []).map(g => g.nama)
  result.uptUltg  = (h.ultg ?? []).map(u => `${u.upt} - ${u.nama}`)
  // Backup hierarki sebelumnya (untuk tombol Pulihkan)
  const [[hierBak]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki_backup'")
  result.hierarkiBackup = hierBak ? JSON.parse(hierBak.value) : null

  // Manuver templates: blob global tunggal, ter-scope alami lewat GI tiap template.
  const [[tmpl]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'manuver_templates'")
  const allTemplates = tmpl ? JSON.parse(tmpl.value) : []
  if (session.role === 'superadmin') {
    // Global = semua; pilih UPT tertentu = template GI di UPT itu (untuk kelola)
    if (upt) {
      const giOfUpt = new Set((h.gi ?? []).filter(g => g.upt === upt).map(g => g.nama))
      result.manuverTemplates = allTemplates.filter(t => giOfUpt.has(t.gi))
    } else {
      result.manuverTemplates = allTemplates
    }
  } else {
    // admin_gi → GI sendiri; admin_ultg → GI di ULTG-nya (subordinateGis). Per-ULTG.
    const ownGis = new Set(
      (session.role === 'admin_gi' ? (session.gi || '') : (session.subordinateGis || ''))
        .split(',').map(s => s.trim()).filter(Boolean),
    )
    result.manuverTemplates = allTemplates.filter(t => ownGis.has(t.gi))
  }

  res.json({ value: result })
}))

// PUT data_master: simpan per-category ke master_data, SCOPED per UPT (?upt=NamaUPT, kosong = Global).
// Manuver templates & hierarki HANYA disimpan pada scope Global (upt kosong).
app.put('/api/settings/data_master', requireAdmin, h(async (req, res) => {
  const data = req.body
  const upt = String(req.query.upt ?? '').trim()
  const isGlobal = !upt
  const sfx = upt ? `:${upt}` : ''
  // lokasi & uptUltg TIDAK di sini — keduanya derive dari hierarki (lihat blok hierarki di bawah)
  const STRING_CATEGORIES = [
    'jenisGangguan', 'tujuan', 'dispatcher', 'indikasi',
    'tipeJaringan', 'jenisAset', 'statusGangguan', 'ttd', 'cc',
  ]
  for (const category of STRING_CATEGORIES) {
    const items = data[category]
    if (!Array.isArray(items)) continue
    await pool.execute('DELETE FROM master_data WHERE category = ? AND upt = ?', [category, upt])
    for (let i = 0; i < items.length; i++) {
      if (typeof items[i] !== 'string' || !items[i].trim()) continue
      await pool.execute(
        'INSERT INTO master_data (category, value, sort_order, upt) VALUES (?, ?, ?, ?)',
        [category, items[i].trim(), i, upt],
      )
    }
  }
  // Manuver templates = sumber global tunggal; hanya tulis dari scope Global agar tidak terpotong filter.
  if (isGlobal && Array.isArray(data.manuverTemplates)) {
    await pool.execute(
      "INSERT INTO settings (`key`, value) VALUES ('manuver_templates', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
      [JSON.stringify(data.manuverTemplates)],
    )
  }
  if (data.infoBanner !== undefined) {
    await pool.execute(
      'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
      [`info_banner${sfx}`, JSON.stringify(data.infoBanner)],
    )
  }
  if (data.reportThresholds !== undefined) {
    await pool.execute(
      'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
      [`report_thresholds${sfx}`, JSON.stringify(data.reportThresholds)],
    )
  }
  // Hierarki = sumber kebenaran (global-only). Simpan, lalu DERIVE lokasi & uptUltg ke master_data global.
  if (isGlobal && data.hierarki !== undefined) {
    // Backup otomatis: simpan hierarki LAMA sebelum ditimpa (jaring pengaman delete-by-accident)
    const [[prevHier]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki'")
    if (prevHier && prevHier.value !== JSON.stringify(data.hierarki)) {
      await pool.execute(
        "INSERT INTO settings (`key`, value) VALUES ('hierarki_backup', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
        [prevHier.value],
      )
    }
    await pool.execute(
      "INSERT INTO settings (`key`, value) VALUES ('hierarki', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
      [JSON.stringify(data.hierarki)],
    )
    const h = data.hierarki ?? {}
    const derived = {
      lokasi:  (h.gi   ?? []).map(g => g.nama),
      uptUltg: (h.ultg ?? []).map(u => `${u.upt} - ${u.nama}`),
    }
    for (const [category, items] of Object.entries(derived)) {
      await pool.execute("DELETE FROM master_data WHERE category = ? AND upt = ''", [category])
      for (let i = 0; i < items.length; i++) {
        const v = String(items[i] ?? '').trim()
        if (!v) continue
        await pool.execute(
          "INSERT INTO master_data (category, value, sort_order, upt) VALUES (?, ?, ?, '')",
          [category, v, i],
        )
      }
    }

    // ── Cleanup data yatim: UPT/GI yang sudah tidak ada di hierarki ──
    const validUpts = new Set((h.upt ?? []).map(u => String(u).trim()).filter(Boolean))
    const validGis  = new Set((h.gi ?? []).map(g => String(g.nama).trim()).filter(Boolean))

    // 1. master_data per-UPT untuk UPT yang sudah dihapus (selain Global '')
    const [scopedRows] = await pool.execute("SELECT DISTINCT upt FROM master_data WHERE upt <> ''")
    for (const r of scopedRows) {
      if (!validUpts.has(r.upt)) {
        await pool.execute('DELETE FROM master_data WHERE upt = ?', [r.upt])
      }
    }

    // 2. settings ber-namespace (info_banner:UPT, report_thresholds:UPT) untuk UPT yang dihapus
    for (const prefix of ['info_banner:', 'report_thresholds:']) {
      const [keyRows] = await pool.execute('SELECT `key` FROM settings WHERE `key` LIKE ?', [`${prefix}%`])
      for (const row of keyRows) {
        const uptName = row.key.slice(prefix.length)
        if (!validUpts.has(uptName)) {
          await pool.execute('DELETE FROM settings WHERE `key` = ?', [row.key])
        }
      }
    }

    // 3. manuver_templates: buang template milik GI yang sudah dihapus
    const [[tmplRow]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'manuver_templates'")
    if (tmplRow) {
      const all = JSON.parse(tmplRow.value)
      const kept = all.filter(t => validGis.has(String(t.gi ?? '').trim()))
      if (kept.length !== all.length) {
        await pool.execute(
          "INSERT INTO settings (`key`, value) VALUES ('manuver_templates', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
          [JSON.stringify(kept)],
        )
      }
    }
  }
  res.json({ ok: true })
}))

// Salin Data Master dari satu scope ke scope lain (Global ↔ UPT). superadmin only.
app.post('/api/settings/data_master/copy', requireAdmin, h(async (req, res) => {
  const from = String(req.body?.from ?? '').trim()
  const to   = String(req.body?.to ?? '').trim()
  if (from === to) return res.status(400).json({ error: 'Scope sumber dan tujuan sama' })
  const SCOPED_CATS = ['jenisGangguan', 'tujuan', 'dispatcher', 'indikasi', 'tipeJaringan', 'jenisAset', 'statusGangguan', 'ttd', 'cc']
  // master_data: hapus tujuan, salin dari sumber
  for (const category of SCOPED_CATS) {
    await pool.execute('DELETE FROM master_data WHERE category = ? AND upt = ?', [category, to])
    await pool.execute(
      'INSERT INTO master_data (category, value, sort_order, upt) SELECT category, value, sort_order, ? FROM master_data WHERE category = ? AND upt = ?',
      [to, category, from],
    )
  }
  // settings ber-namespace: report_thresholds, info_banner
  const fromSfx = from ? `:${from}` : ''
  const toSfx   = to ? `:${to}` : ''
  for (const key of ['report_thresholds', 'info_banner']) {
    const [[g]] = await pool.execute('SELECT value FROM settings WHERE `key` = ?', [`${key}${fromSfx}`])
    if (g) {
      await pool.execute(
        'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
        [`${key}${toSfx}`, g.value],
      )
    }
  }
  res.json({ ok: true })
}))

app.get('/api/settings/:key', requireAnyAuth, h(async (req, res) => {
  const [[row]] = await pool.execute(
    'SELECT value FROM settings WHERE `key` = ?',
    [req.params.key],
  )
  res.json({ value: row ? JSON.parse(row.value) : null })
}))

app.put('/api/settings/:key', requireAdmin, h(async (req, res) => {
  await pool.execute(
    'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
    [req.params.key, JSON.stringify(req.body)],
  )
  res.json({ ok: true })
}))

// ── Gangguan CRUD ─────────────────────────────────────────────
app.get('/api/gangguan', requireAnyAuth, h(async (req, res) => {
  const { type, lokasi } = req.query
  const session = req.authSession
  // admin_gi: paksa filter ke GI miliknya
  const giFilter = session.role === 'admin_gi' && session.gi
    ? session.gi.split(',').map(s => s.trim()).filter(Boolean)
    : lokasi ? [lokasi] : null

  const conditions = []
  const params = []
  if (type)     { conditions.push('type = ?');   params.push(type) }
  if (giFilter) { conditions.push(`lokasi IN (${giFilter.map(() => '?').join(',')})`); params.push(...giFilter) }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const sql = `SELECT id, created_at, type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan FROM gangguan ${where} ORDER BY id DESC`
  const [rows] = await pool.execute(sql, params)
  res.json(rows)
}))

app.get('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[row]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  if (!row) return res.status(404).json({ error: 'Tidak ditemukan' })
  // admin_gi: hanya boleh akses record milik GI-nya
  const session = req.authSession
  if (session.role === 'admin_gi' && session.gi) {
    const giList = session.gi.split(',').map(s => s.trim()).filter(Boolean)
    if (!giList.includes(row.lokasi)) return res.status(403).json({ error: 'Forbidden' })
  }
  res.json({ ...row, data: JSON.parse(row.data_json) })
}))

function buildGangguanParams(type, body) {
  if (type === 'deklarasi') {
    const data        = body.data ?? body
    const isPenghantar = TWO_ENDPOINT.includes(data.jenisDeklarasi)
    const lokasi       = isPenghantar ? `${data.dari} - ${data.ke}` : (data.lokasiGI ?? '')
    return {
      type:            'deklarasi',
      jenis_deklarasi: data.jenisDeklarasi ?? '',
      tanggal:         data.tanggal  || null,
      waktu:           data.waktu    || null,
      lokasi,
      jenis_gangguan:  data.jenisGangguan ?? '',
      data_json:       JSON.stringify(data),
    }
  }
  const { data, meta } = body
  return {
    type,
    jenis_deklarasi: meta.label    ?? type,
    tanggal:         meta.tanggal  || null,
    waktu:           meta.waktu    || null,
    lokasi:          meta.lokasi   ?? '',
    jenis_gangguan:  meta.summary  ?? '',
    data_json:       JSON.stringify(data),
  }
}

// Helper: cek apakah session admin_gi boleh akses lokasi ini
function checkGiOwnership(session, lokasi) {
  if (session.role !== 'admin_gi') return true
  if (!session.gi) return false
  const giList = session.gi.split(',').map(s => s.trim()).filter(Boolean)
  return giList.includes(lokasi)
}

app.post('/api/gangguan', requireAnyAuth, h(async (req, res) => {
  const body = req.body
  const type = body.type ?? (body.jenisDeklarasi ? 'deklarasi' : null)
  if (!type) return res.status(400).json({ error: 'Data gangguan tidak valid' })

  const p = buildGangguanParams(type, body)

  if (!checkGiOwnership(req.authSession, p.lokasi)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik GI Anda' })
  }

  // Cek duplikat: type + tanggal + waktu + lokasi + jenis_gangguan harus unik
  // jenis_gangguan membedakan manuver Pembebasan vs Penormalan (keduanya valid di hari yang sama)
  // Normalise waktu: NULL dan '' keduanya dianggap "tanpa waktu" agar perbandingan konsisten
  if (p.tanggal) {
    const waktuVal = p.waktu || null
    const [[dup]] = await pool.execute(
      `SELECT id, created_at FROM gangguan
       WHERE type = ? AND tanggal = ? AND (waktu = ? OR (waktu IS NULL AND ? IS NULL))
         AND lokasi = ? AND jenis_gangguan = ?
       ORDER BY id DESC LIMIT 1`,
      [p.type, p.tanggal, waktuVal, waktuVal, p.lokasi, p.jenis_gangguan ?? ''],
    )
    if (dup) {
      return res.status(409).json({
        conflict: true,
        existingId: dup.id,
        existingCreatedAt: dup.created_at,
        message: `Data dengan tanggal, jam, dan lokasi yang sama sudah ada (ID #${dup.id})`,
      })
    }
  }

  const [result] = await pool.execute(
    'INSERT INTO gangguan (type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [p.type, p.jenis_deklarasi, p.tanggal, p.waktu, p.lokasi, p.jenis_gangguan, p.data_json],
  )
  const [[created]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [result.insertId])
  res.status(201).json({ ...created, data: JSON.parse(created.data_json) })
}))

app.put('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[existing]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  if (!existing) return res.status(404).json({ error: 'Tidak ditemukan' })

  if (!checkGiOwnership(req.authSession, existing.lokasi)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik GI Anda' })
  }

  const body = req.body
  const type = body.type ?? existing.type ?? 'deklarasi'
  const p    = buildGangguanParams(type, body)

  if (!checkGiOwnership(req.authSession, p.lokasi)) {
    return res.status(403).json({ error: 'Forbidden: lokasi baru bukan milik GI Anda' })
  }

  await pool.execute(
    'UPDATE gangguan SET type=?, jenis_deklarasi=?, tanggal=?, waktu=?, lokasi=?, jenis_gangguan=?, data_json=? WHERE id=?',
    [p.type, p.jenis_deklarasi, p.tanggal, p.waktu, p.lokasi, p.jenis_gangguan, p.data_json, req.params.id],
  )
  const [[updated]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  res.json({ ...updated, data: JSON.parse(updated.data_json) })
}))

app.delete('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[existing]] = await pool.execute('SELECT id, lokasi FROM gangguan WHERE id = ?', [req.params.id])
  if (!existing) return res.status(404).json({ error: 'Tidak ditemukan' })
  if (!checkGiOwnership(req.authSession, existing.lokasi)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik GI Anda' })
  }
  await pool.execute('DELETE FROM gangguan WHERE id = ?', [req.params.id])
  res.json({ ok: true })
}))

// ── Trending ──────────────────────────────────────────────────
app.get('/api/trending/activity', requireAnyAuth, h(async (req, res) => {
  const todayStr = new Date().toISOString().split('T')[0]
  const fromStr = req.query.from || todayStr
  const toStr   = req.query.to   || todayStr

  // admin_gi: paksa gi ke miliknya; validasi jika gi param dikirim user lain
  const session = req.authSession
  let giParam = req.query.gi || null
  if (session.role === 'admin_gi') {
    const giList = session.gi ? session.gi.split(',').map(s => s.trim()).filter(Boolean) : []
    if (giParam && !giList.includes(giParam)) return res.status(403).json({ error: 'Forbidden' })
    if (!giParam && giList.length === 1) giParam = giList[0]
  }

  let sql = 'SELECT type, tanggal, COUNT(*) as count FROM gangguan WHERE tanggal BETWEEN ? AND ?'
  const params = [fromStr, toStr]
  if (giParam) { sql += ' AND lokasi = ?'; params.push(giParam) }
  sql += ' GROUP BY type, tanggal ORDER BY tanggal ASC'

  const [rows] = await pool.execute(sql, params)
  res.json(rows)
}))

// ── Aliran Daya: record jurnal_beban terbaru per GI ─────────────────────────
app.get('/api/beban/latest', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const giFilter = session.role === 'admin_gi' && session.gi
    ? session.gi.split(',').map(s => s.trim()).filter(Boolean)
    : null

  const filterClause = giFilter ? `AND lokasi IN (${giFilter.map(() => '?').join(',')})` : ''

  const [rows] = await pool.execute(
    `SELECT g.id, g.lokasi, g.tanggal, g.waktu, g.data_json
     FROM gangguan g
     INNER JOIN (
       SELECT lokasi, MAX(id) AS max_id
       FROM gangguan
       WHERE type = 'laporan_beban' ${filterClause}
       GROUP BY lokasi
     ) latest ON g.id = latest.max_id
     ORDER BY g.lokasi`,
    giFilter ?? [],
  )

  res.json(rows.map(r => ({
    id: r.id,
    gi: r.lokasi,
    tanggal: r.tanggal,
    waktu: r.waktu,
    data: JSON.parse(r.data_json),
  })))
}))

app.get('/api/trending/beban', requireAnyAuth, h(async (req, res) => {
  const todayStr = new Date().toISOString().split('T')[0]
  const fromStr = req.query.from || todayStr
  const toStr   = req.query.to   || todayStr

  // admin_gi: paksa gi ke miliknya; validasi jika gi param dikirim user lain
  const session = req.authSession
  let giParam = req.query.gi || null
  if (session.role === 'admin_gi') {
    const giList = session.gi ? session.gi.split(',').map(s => s.trim()).filter(Boolean) : []
    if (giParam && !giList.includes(giParam)) return res.status(403).json({ error: 'Forbidden' })
    if (!giParam && giList.length === 1) giParam = giList[0]
  }

  let sql = "SELECT id, tanggal, waktu, data_json FROM gangguan WHERE type = 'laporan_beban' AND tanggal BETWEEN ? AND ?"
  const params = [fromStr, toStr]
  if (giParam) { sql += ' AND lokasi = ?'; params.push(giParam) }
  sql += ' ORDER BY tanggal ASC, waktu ASC'

  const [rows] = await pool.execute(sql, params)
  const result = rows.map(r => {
    const d = JSON.parse(r.data_json)
    const hour = r.waktu ? parseInt(String(r.waktu).split(':')[0]) : -1
    const sesi = hour >= 5 && hour < 13 ? 'pagi' : hour >= 13 && hour < 23 ? 'malam' : null
    return {
      id:         r.id,
      tanggal:    r.tanggal,
      waktu:      r.waktu,
      sesi,
      busbar:     (d.busbar     ?? []).map(b => ({ nama: b.nama, v1: parseFloat(b.v1)||0, v2: parseFloat(b.v2)||0, v3: parseFloat(b.v3)||0 })),
      penghantar: (d.penghantar ?? []).map(p => ({ nama: p.nama, persen: parseFloat(p.persen)||0 })),
      trafo:      (d.trafo      ?? []).map(t => ({ nama: t.nama, persen: parseFloat(t.persen)||0 })),
      suhuTrafo:  (d.suhuTrafo  ?? []).map(s => ({ nama: s.nama, suhu1: parseFloat(s.suhu1)||0, suhu2: parseFloat(s.suhu2)||0, suhu3: parseFloat(s.suhu3)||0 })),
    }
  })
  res.json(result)
}))

// ── Report (Jurnal Beban) ─────────────────────────────────────
app.get('/api/reports/beban', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const gi = req.query.gi
  const from = req.query.from
  const to   = req.query.to
  if (!gi || !from || !to) {
    return res.status(400).json({ error: 'gi, from, dan to wajib diisi' })
  }

  // ── RBAC: pastikan user boleh akses GI ini ──
  if (session.role === 'admin_gi') {
    const giList = session.gi ? session.gi.split(',').map(s => s.trim()).filter(Boolean) : []
    if (!giList.includes(gi)) return res.status(403).json({ error: 'Forbidden: bukan GI Anda' })
  } else if (session.role === 'admin_ultg') {
    const subs = (session.subordinateGis || '').split(',').map(s => s.trim()).filter(Boolean)
    if (!subs.includes(gi)) return res.status(403).json({ error: 'Forbidden: GI di luar ULTG Anda' })
  }
  // superadmin: bebas

  const [rows] = await pool.execute(
    "SELECT id, tanggal, waktu, data_json FROM gangguan WHERE type = 'laporan_beban' AND lokasi = ? AND tanggal BETWEEN ? AND ? ORDER BY tanggal ASC, waktu ASC",
    [gi, from, to],
  )

  const num = v => parseFloat(v) || 0
  const records = rows.map(r => {
    const d = JSON.parse(r.data_json)
    const hour = r.waktu ? parseInt(String(r.waktu).split(':')[0]) : -1
    const sesi = hour >= 5 && hour < 13 ? 'pagi' : hour >= 13 && hour < 23 ? 'malam' : null
    return {
      id: r.id, tanggal: r.tanggal, waktu: r.waktu, sesi,
      busbar:     (d.busbar     ?? []).filter(b => b.nama?.trim()).map(b => ({ nama: b.nama, v1: num(b.v1), v2: num(b.v2), v3: num(b.v3) })),
      penghantar: (d.penghantar ?? []).filter(p => p.nama?.trim()).map(p => ({ nama: p.nama, arus: num(p.arus), daya: num(p.daya), mvar: num(p.mvar), persen: num(p.persen) })),
      anotherBay: (d.anotherBay ?? []).filter(p => p.nama?.trim()).map(p => ({ nama: p.nama, arus: num(p.arus), daya: num(p.daya), mvar: num(p.mvar), persen: num(p.persen) })),
      trafo:      (d.trafo      ?? []).filter(t => t.nama?.trim()).map(t => ({ nama: t.nama, arus: num(t.arus), daya: num(t.daya), mvar: num(t.mvar), persen: num(t.persen), tegSekunder: num(t.tegSekunder) })),
      suhuTrafo:  (d.suhuTrafo  ?? []).filter(s => s.nama?.trim()).map(s => ({ nama: s.nama, oti: num(s.suhu1), wtiHv: num(s.suhu2), wtiLv: num(s.suhu3) })),
      cuaca: d.cuaca ?? '', instalasi: d.instalasi ?? '',
      pekHariIni: Array.isArray(d.pekHariIni) ? d.pekHariIni.filter(x => x && String(x).trim()) : [],
      pekBesok:   Array.isArray(d.pekBesok)   ? d.pekBesok.filter(x => x && String(x).trim())   : [],
      piketGi:    d.piketGi ?? '',
      noHp:       d.noHp ?? '',
    }
  })
  res.json(records)
}))

// ── User Management (admin only) ──────────────────────────────
app.get('/api/users', requireAdmin, h(async (_req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, created_at FROM users ORDER BY id',
  )
  res.json(rows)
}))

app.post('/api/users', requireAdmin, h(async (req, res) => {
  const {
    username, password, role,
    full_name = '', jabatan = '', no_induk = '', no_hp = '', avatar = '', gi = '',
  } = req.body ?? {}

  if (!username?.trim() || !password || !['superadmin', 'admin_ultg', 'admin_gi'].includes(role)) {
    return res.status(400).json({ error: 'username, password, dan role wajib diisi' })
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO users (username, password_hash, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [username.trim(), sha256(password), role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg ?? ''],
    )
    const [[user]] = await pool.execute(
      'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, created_at FROM users WHERE id = ?',
      [result.insertId],
    )
    res.status(201).json(user)
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username sudah digunakan' })
    throw e
  }
}))

app.put('/api/users/:id', requireAdmin, h(async (req, res) => {
  const [[user]] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg FROM users WHERE id = ?',
    [req.params.id],
  )
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })

  const { username, role, password, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg } = req.body ?? {}
  if (role !== undefined && !['superadmin', 'admin_ultg', 'admin_gi'].includes(role)) {
    return res.status(400).json({ error: 'Role tidak valid' })
  }
  try {
    await pool.execute(
      'UPDATE users SET username=?, role=?, full_name=?, jabatan=?, no_induk=?, no_hp=?, avatar=?, gi=?, ultg=? WHERE id=?',
      [
        username?.trim()  ?? user.username,
        role              ?? user.role,
        full_name         ?? user.full_name,
        jabatan           ?? user.jabatan,
        no_induk          ?? user.no_induk,
        no_hp             ?? user.no_hp,
        avatar            ?? user.avatar,
        gi                ?? user.gi,
        ultg              ?? user.ultg,
        req.params.id,
      ],
    )
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username sudah digunakan' })
    throw e
  }

  if (password) {
    await pool.execute('UPDATE users SET password_hash=? WHERE id=?', [sha256(password), req.params.id])
  }

  const [[updated]] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, created_at FROM users WHERE id = ?',
    [req.params.id],
  )
  res.json(updated)
}))

app.delete('/api/users/:id', requireAdmin, h(async (req, res) => {
  const id = Number(req.params.id)
  if (req.authSession.user_id === id) {
    return res.status(400).json({ error: 'Tidak dapat menghapus akun sendiri' })
  }
  const [[user]] = await pool.execute('SELECT role FROM users WHERE id = ?', [id])
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })
  if (user.role === 'superadmin') {
    const [[{ cnt }]] = await pool.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'superadmin'")
    if (cnt <= 1) return res.status(400).json({ error: 'Tidak dapat menghapus admin terakhir' })
  }
  await pool.execute('DELETE FROM sessions WHERE user_id = ?', [id])
  await pool.execute('DELETE FROM users WHERE id = ?', [id])
  res.json({ ok: true })
}))

// ── WhatsApp Gateway Proxy ────────────────────────────────────

// Konversi URL relatif (/api/uploads/...) ke URL absolut agar gateway eksternal bisa download.
// Mendukung reverse-proxy (x-forwarded-proto / x-forwarded-host).
function resolveMediaUrl(urlPath, req) {
  if (!urlPath || urlPath.startsWith('http')) return urlPath
  const proto = (req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() || req.protocol || 'https'
  const host  = req.headers['x-forwarded-host'] || req.headers.host
  return `${proto}://${host}${urlPath}`
}

app.post('/api/proxy/test', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey } = req.body ?? {}
  if (!url) return res.status(400).json({ ok: false, error: 'url wajib diisi' })

  const base    = gatewayBase(url)
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}

  for (const path of ['/health', '/']) {
    try {
      await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(5000) })
      return res.json({ ok: true })
    } catch { /* coba path berikutnya */ }
  }
  res.json({ ok: false, error: 'Tidak dapat terhubung ke gateway' })
}))

app.post('/api/proxy/send', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey, from, destination, message } = req.body ?? {}
  if (!url || !destination || !message) {
    return res.status(400).json({ success: false, error: 'url, destination, dan message wajib diisi' })
  }

  const base    = gatewayBase(url)
  const payload = { message, id: destination }
  if (from?.trim()) payload.from = from.trim()

  try {
    const response = await fetch(`${base}/send-message`, {
      method:  'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body:   JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    })
    const json = await response.json().catch(() => ({}))
    res.status(response.status).json(json)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.json({ success: false, error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg })
  }
}))

app.post('/api/proxy/send-image', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey, from, destination, imageUrl, caption } = req.body ?? {}
  if (!url || !destination || !imageUrl) {
    return res.status(400).json({ success: false, error: 'url, destination, dan imageUrl wajib diisi' })
  }

  const base    = gatewayBase(url)
  const payload = { message: caption ?? '', image: resolveMediaUrl(imageUrl, req), id: destination }
  if (from?.trim()) payload.from = from.trim()

  try {
    const response = await fetch(`${base}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body:   JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
    })
    const json = await response.json().catch(() => ({}))
    res.status(response.status).json(json)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.json({ success: false, error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg })
  }
}))

app.post('/api/proxy/send-video', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey, from, destination, videoUrl, caption } = req.body ?? {}
  if (!url || !destination || !videoUrl) {
    return res.status(400).json({ success: false, error: 'url, destination, dan videoUrl wajib diisi' })
  }

  const base    = gatewayBase(url)
  const payload = { message: caption ?? '', video: resolveMediaUrl(videoUrl, req), id: destination }
  if (from?.trim()) payload.from = from.trim()

  try {
    const response = await fetch(`${base}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body:   JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    })
    const json = await response.json().catch(() => ({}))
    res.status(response.status).json(json)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.json({ success: false, error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg })
  }
}))

app.post('/api/proxy/send-document', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey, from, destination, documentUrl, fileName, caption } = req.body ?? {}
  if (!url || !destination || !documentUrl) {
    return res.status(400).json({ success: false, error: 'url, destination, dan documentUrl wajib diisi' })
  }

  const base    = gatewayBase(url)
  const payload = { message: caption ?? '', document: resolveMediaUrl(documentUrl, req), fileName: fileName ?? 'document.pdf', id: destination }
  if (from?.trim()) payload.from = from.trim()

  try {
    const response = await fetch(`${base}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body:   JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    })
    const json = await response.json().catch(() => ({}))
    res.status(response.status).json(json)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.json({ success: false, error: msg.includes('timed out') ? 'Timeout — gateway tidak merespons' : msg })
  }
}))

// ── Global Error Handler ──────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error(`[error] ${req.method} ${req.path}:`, err)
  res.status(500).json({ error: 'Internal server error' })
})

// ── Orphan Upload Cleanup ────────────────────────────────────
async function cleanupOrphanUploads() {
  try {
    const SAFE_AGE_MS = 24 * 60 * 60 * 1000 // 24 jam

    // Kumpulkan semua filename yang direferensikan di database
    const [rows] = await pool.execute('SELECT data FROM gangguan WHERE data IS NOT NULL')
    const referenced = new Set()
    for (const row of rows) {
      try {
        const text = typeof row.data === 'string' ? row.data : JSON.stringify(row.data)
        const matches = text.matchAll(/\/api\/uploads\/([^"'\s]+)/g)
        for (const m of matches) referenced.add(m[1])
      } catch { /* skip malformed */ }
    }

    // Scan folder uploads
    const files = readdirSync(UPLOADS_DIR)
    let deleted = 0
    const now = Date.now()

    for (const filename of files) {
      if (referenced.has(filename)) continue
      try {
        const filePath = join(UPLOADS_DIR, filename)
        const age = now - statSync(filePath).mtimeMs
        if (age < SAFE_AGE_MS) continue
        unlink(filePath, err => {
          if (!err) console.log(`[cleanup] Hapus orphan: ${filename}`)
        })
        deleted++
      } catch { /* skip */ }
    }

    if (deleted > 0) console.log(`[cleanup] ${deleted} file orphan dihapus`)
    else console.log(`[cleanup] Tidak ada file orphan`)
  } catch (err) {
    console.error('[cleanup] Error:', err.message)
  }
}

// ── Start (with retry) ───────────────────────────────────────
async function start(retries = 10, delayMs = 5000) {
  for (let i = 1; i <= retries; i++) {
    try {
      await initDB()
      app.listen(PORT, () => console.log(`[server] Berjalan di port ${PORT}`))

      // Jalankan cleanup pertama setelah 5 menit (beri waktu server stabil)
      // lalu setiap 6 jam
      setTimeout(() => {
        cleanupOrphanUploads()
        setInterval(cleanupOrphanUploads, 6 * 60 * 60 * 1000)
      }, 5 * 60 * 1000)

      return
    } catch (err) {
      console.error(`[fatal] Gagal start server (percobaan ${i}/${retries}):`, err.message)
      if (i < retries) {
        console.log(`[server] Mencoba lagi dalam ${delayMs / 1000}s...`)
        await new Promise(r => setTimeout(r, delayMs))
      } else {
        process.exit(1)
      }
    }
  }
}

start()
