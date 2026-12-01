import express          from 'express'
import mysql            from 'mysql2/promise'
import multer           from 'multer'
import puppeteer        from 'puppeteer-core'
import QRCode           from 'qrcode'
import { createHash, randomUUID, createHmac, randomBytes } from 'crypto'
import { dirname, join, extname } from 'path'
import { fileURLToPath }  from 'url'
import { mkdirSync, existsSync, unlink, readdirSync, statSync, writeFileSync, readFileSync, mkdtempSync, rmSync } from 'fs'
import { spawn } from 'child_process'
import { tmpdir } from 'os'
import { buildFlyerHtml } from './flyer-template.mjs'
import { buildBebanFlyerHtml } from './beban-flyer-template.mjs'

const __dirname   = dirname(fileURLToPath(import.meta.url))
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? join(__dirname, 'uploads')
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

// Pastikan NOW()/CURRENT_TIMESTAMP (mis. created_at) memakai WIB (+07:00),
// bukan UTC bawaan kontainer MySQL. Diset tiap koneksi fisik pool dibuat.
pool.on('connection', conn => {
  conn.query("SET time_zone = '+07:00'", err => {
    if (err) console.error('Gagal set time_zone koneksi:', err.message)
  })
})

// ── Helpers ───────────────────────────────────────────────────
const sha256 = text => createHash('sha256').update(text).digest('hex')

const TWO_ENDPOINT = ['Gangguan Penghantar', 'Gangguan Kabel']

function gatewayBase(url) {
  return url.replace(/\/$/, '').replace(/\/(send-message|health)\/?$/, '')
}

// Wraps async route handlers so Express receives thrown errors
const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// ── TOTP / 2FA Helpers (RFC 6238 / RFC 4226) ───────────────────
const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Encode(buffer) {
  let bits = 0, value = 0, output = ''
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i]
    bits += 8
    while (bits >= 5) {
      output += B32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += B32_ALPHABET[(value << (5 - bits)) & 31]
  return output
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/=+$/, '').replace(/[^A-Z2-7]/g, '')
  let bits = 0, value = 0
  const out = []
  for (let i = 0; i < clean.length; i++) {
    const idx = B32_ALPHABET.indexOf(clean[i])
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

function generateTotpSecret(length = 20) {
  return base32Encode(randomBytes(length))
}

function generateTotp(secret, step = Math.floor(Date.now() / 1000 / 30)) {
  const key = base32Decode(secret)
  const buf = Buffer.alloc(8)
  buf.writeBigInt64BE(BigInt(step))
  const hmac = createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000
  return code.toString().padStart(6, '0')
}

function verifyTotp(code, secret, window = 1) {
  if (!code || !secret) return false
  const clean = String(code).trim().replace(/\s+/g, '')
  if (clean.length !== 6) return false
  const currentStep = Math.floor(Date.now() / 1000 / 30)
  for (let i = -window; i <= window; i++) {
    if (generateTotp(secret, currentStep + i) === clean) return true
  }
  return false
}

function getOtpauthUri(secret, accountName, issuer = 'RESPON') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
}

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
        created_by      VARCHAR(100) NOT NULL DEFAULT '',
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

    // Riwayat kirim WhatsApp — utk fitur tarik/hapus pesan (job_ids → gateway revoke).
    await conn.query(`
      CREATE TABLE IF NOT EXISTS wa_sent_log (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        created_at  DATETIME DEFAULT NOW(),
        job_ids     TEXT NOT NULL,
        destination VARCHAR(255) NOT NULL DEFAULT '',
        recipient   VARCHAR(255) NOT NULL DEFAULT '',
        preview     TEXT,
        media       VARCHAR(64)  NOT NULL DEFAULT 'text',
        lokasi      VARCHAR(255) NOT NULL DEFAULT '',
        sent_by     VARCHAR(100) NOT NULL DEFAULT '',
        revoked     TINYINT      NOT NULL DEFAULT 0,
        revoked_at  DATETIME NULL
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
    await addColumnIfMissing('users', 'totp_secret',  'VARCHAR(64) NULL DEFAULT NULL')
    await addColumnIfMissing('users', 'totp_enabled', 'TINYINT NOT NULL DEFAULT 0')
    await addColumnIfMissing('sessions', 'role',    "VARCHAR(20) NOT NULL DEFAULT 'admin_ultg'")
    await addColumnIfMissing('gangguan', 'created_by', "VARCHAR(100) NOT NULL DEFAULT ''")

    // Tabel token sementara untuk login 2FA (TTL 5 menit)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS temp_2fa_tokens (
        token      VARCHAR(36) PRIMARY KEY,
        user_id    INT NOT NULL,
        expires_at BIGINT NOT NULL,
        remember   TINYINT NOT NULL DEFAULT 0
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)

    // wa_sent_log: rincian per item kiriman (flyer/pesan/pdf/mp4) agar bisa ditarik satu-satu.
    // JSON: [{ jobId, kind, revoked }]. Baris lama tanpa parts → ditarik sebagai satu kesatuan.
    await addColumnIfMissing('wa_sent_log', 'parts', 'TEXT')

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
  if (!['admin_ultg', 'admin_pdkb'].includes(role) || !ultg?.trim()) return ''
  const keys = ultg.split(',').map(s => s.trim()).filter(Boolean)
  if (!keys.length) return ''

  // admin_pdkb: ultg berisi nama UPT (mis. "UPT Surabaya") -> semua GI dalam UPT tsb
  if (role === 'admin_pdkb') {
    const uptNames = [...new Set(keys.map(s => (s.split(' - ')[0] ?? '').trim()).filter(Boolean))]
    if (!uptNames.length) return ''
    const [[hier]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki'")
    if (hier) {
      const h = JSON.parse(hier.value)
      const gis = new Set()
      for (const g of (h.gi ?? [])) {
        if (uptNames.includes(String(g.upt ?? '').trim())) gis.add(g.nama)
      }
      return [...gis].join(',')
    }
    return ''
  }

  // admin_ultg: tiap item = "UPT - ULTG"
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
    `SELECT s.user_id, u.role, u.username, u.gi, u.ultg, u.totp_enabled
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`,
    [token, Date.now()],
  )
  if (!session) { res.status(401).json({ error: 'Session expired atau tidak valid' }); return null }
  session.totp_enabled = Boolean(session.totp_enabled)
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

// ── SLD Global → MP4 (loop di WA seperti GIF Giphy) ─────────────
// Render 1 siklus animasi (0,9 dtk) sbg frame PNG resolusi tinggi, lalu
// ffmpeg loop ke `duration` detik → H.264/yuv420p, mulus & auto-loop di WA.
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args)
    let err = ''
    ff.stderr.on('data', d => { err += d.toString() })
    ff.on('error', reject)
    ff.on('close', code => code === 0 ? resolve() : reject(new Error('ffmpeg exit ' + code + ': ' + err.slice(-600))))
  })
}

app.post('/api/sld/mp4', requireAnyAuth, h(async (req, res) => {
  const { svg, frames = 18, scale = 2, maxWidth = 2600, duration = 6, save = false } = req.body ?? {}
  if (!svg || typeof svg !== 'string') return res.status(400).json({ error: 'svg wajib diisi' })

  const N = Math.min(40, Math.max(6, Math.round(frames)))       // frame per siklus animasi
  const SC = Math.min(4, Math.max(1, Number(scale) || 2))
  const MAXW = Math.min(4000, Math.max(700, Math.round(maxWidth)))
  const DUROUT = Math.min(15, Math.max(1, Number(duration) || 6)) // panjang video (detik)
  const CYCLE = 0.9                                              // detik — satu siklus animasi dash
  const dt = CYCLE / N
  const fps = N / CYCLE                                          // ≈20 fps utk N=18

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{margin:0;padding:0;box-sizing:border-box} html,body{background:#fff}
    svg{display:block;background:#fff}
  </style></head><body>${svg}</body></html>`

  const browser = await getPdfBrowser()
  const page = await browser.newPage()
  const tmp = mkdtempSync(join(tmpdir(), 'sldmp4-'))
  try {
    await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 1 })
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    const dims = await page.evaluate((sc, maxW) => {
      const s = document.querySelector('svg')
      if (!s) return null
      const b = s.getBBox()
      const pad = 20
      const vbX = b.x - pad, vbY = b.y - pad, vbW = b.width + pad * 2, vbH = b.height + pad * 2
      s.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`)
      let outW = Math.max(700, Math.min(maxW, Math.round(vbW * sc)))
      const outH = Math.round(outW * vbH / vbW)
      s.setAttribute('width', String(outW))
      s.setAttribute('height', String(outH))
      s.pauseAnimations()
      return { outW, outH }
    }, SC, MAXW)
    if (!dims) { res.status(400).json({ error: 'SVG tidak valid' }); return }
    const { outW: W, outH: H } = dims
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })

    for (let i = 0; i < N; i++) {
      await page.evaluate(t => { const s = document.querySelector('svg'); if (s) s.setCurrentTime(t) }, i * dt)
      const shot = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } })
      writeFileSync(join(tmp, `frame_${String(i).padStart(3, '0')}.png`), shot)
    }

    const outPath = join(tmp, 'out.mp4')
    await runFfmpeg([
      '-y',
      '-framerate', String(fps),
      '-stream_loop', '-1',                 // ulang urutan frame 1 siklus
      '-i', join(tmp, 'frame_%03d.png'),
      '-t', String(DUROUT),                 // potong ke durasi total
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast',
      '-movflags', '+faststart',
      outPath,
    ])
    const buf = readFileSync(outPath)
    if (save) {
      // Simpan ke uploads & balikan URL (untuk dilampirkan ke WhatsApp via gateway).
      const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_sld.mp4`
      writeFileSync(join(UPLOADS_DIR, filename), buf)
      res.json({ url: `/api/uploads/${filename}` })
      return
    }
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="sld-global.mp4"',
      'Content-Length': buf.length,
    })
    res.send(buf)
  } catch (e) {
    console.error('[sld/mp4] gagal:', e?.message || e)
    if (!res.headersSent) res.status(500).json({ error: 'Gagal membuat MP4' })
  } finally {
    await page.close()
    try { rmSync(tmp, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}))

// ── Flyer render deterministik (HTML/CSS + Puppeteer) ─────────
// Foto ASLI ditempel sebagai data-URI base64; teks/angka/layout
// di-render apa adanya. TIDAK ada AI image generation.
function photoToDataUri(url) {
  const m = String(url || '').match(/\/api\/uploads\/([^/?#]+)$/)
  if (!m) return null
  try {
    const buf = readFileSync(join(UPLOADS_DIR, m[1]))
    const ext = extname(m[1]).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch { return null }
}

// Aset design (bg.png, logo, font Montserrat) — dibaca sekali, di-cache base64.
const ASSETS_DIR = join(__dirname, 'assets')
function fileDataUri(name, mime) {
  try { return `data:${mime};base64,${readFileSync(join(ASSETS_DIR, name)).toString('base64')}` }
  catch { return '' }
}
const FLYER_ASSETS = {
  bg:        fileDataUri('flyer-bg.png', 'image/png'),
  logo:      fileDataUri('flyer-logo.png', 'image/png'),
  danantara: fileDataUri('danantara-logo.png', 'image/png'),
  font:      fileDataUri('Montserrat.ttf', 'font/ttf'),
}
// Aset flyer Rekap Beban (background + logo PLN + logo RESPON + font Montserrat).
const BEBAN_ASSETS = {
  bg:        fileDataUri('beban-bg.png', 'image/png'),
  logo:      fileDataUri('flyer-logo.png', 'image/png'),
  danantara: fileDataUri('danantara-logo.png', 'image/png'),
  peta:      fileDataUri('peta.png', 'image/png'),
  respon:    fileDataUri('respon-logo.png', 'image/png'),
  font:      fileDataUri('Montserrat.ttf', 'font/ttf'),
}

async function renderFlyerPng(p) {
  // Selaraskan foto (yang valid) dengan framing-nya (zoom/geser) per indeks.
  const urls = Array.isArray(p.photoUrls) ? p.photoUrls : []
  const framesIn = Array.isArray(p.photoFrames) ? p.photoFrames : []
  const photoUris = []
  const frames = []
  urls.forEach((u, i) => {
    const uri = photoToDataUri(u)
    if (uri) { photoUris.push(uri); frames.push(framesIn[i] || { s: 1, x: 0, y: 0 }) }
  })
  const html = buildFlyerHtml(p, photoUris, FLYER_ASSETS, frames)
  const browser = await getPdfBrowser()
  const page = await browser.newPage()
  try {
    await page.setViewport({ width: 1024, height: 1536, deviceScaleFactor: 2 })
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    // Tunggu font embed siap, lalu jalankan layout final (auto-fit + progress).
    await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready })
    await page.evaluate(() => { if (window.__run) window.__run() })
    await page.evaluate(() => new Promise(r => setTimeout(r, 80)))
    const el = await page.$('#canvas')
    if (!el) throw new Error('Render gagal: elemen #canvas tidak ditemukan.')
    const buf = await el.screenshot({ type: 'png' })
    const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_flyer.png`
    writeFileSync(join(UPLOADS_DIR, filename), buf)
    return `/api/uploads/${filename}`
  } finally {
    await page.close()
  }
}

// Simpan URL flyer ke record (server-side, agar persist walau client tutup/refresh).
// Generate ulang → hapus file flyer LAMA record itu agar tidak jadi orphan.
async function persistFlyerUrl(recordId, url) {
  const [[row]] = await pool.execute('SELECT data_json FROM gangguan WHERE id = ?', [recordId])
  if (!row) return
  let data
  try { data = JSON.parse(row.data_json) } catch { data = {} }
  const oldUrl = data.aiFlyerUrl
  data.aiFlyerUrl = url
  await pool.execute('UPDATE gangguan SET data_json = ? WHERE id = ?', [JSON.stringify(data), recordId])
  // Hapus HANYA file flyer lama kita (pola *_flyer.png), tak pernah foto upload user.
  if (oldUrl && oldUrl !== url) {
    const m = String(oldUrl).match(/\/api\/uploads\/([^/?#]+)$/)
    if (m && /_flyer\.png$/.test(m[1])) {
      unlink(join(UPLOADS_DIR, m[1]), () => { /* abaikan bila sudah tak ada */ })
    }
  }
}

// Render flyer Rekap Beban (Harian · Rekap Semua GI) — deterministik, 1024×1536.
async function renderBebanFlyerPng(d) {
  const html = buildBebanFlyerHtml(d, BEBAN_ASSETS)
  const browser = await getPdfBrowser()
  const page = await browser.newPage()
  try {
    await page.setViewport({ width: 1024, height: 1536, deviceScaleFactor: 2 })
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready })
    await page.evaluate(() => { if (window.__run) window.__run() })
    await page.evaluate(() => new Promise(r => setTimeout(r, 80)))
    const el = await page.$('#canvas')
    if (!el) throw new Error('Render gagal: elemen #canvas tidak ditemukan.')
    const buf = await el.screenshot({ type: 'png' })
    const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_beban.png`
    writeFileSync(join(UPLOADS_DIR, filename), buf)
    return `/api/uploads/${filename}`
  } finally {
    await page.close()
  }
}

app.post('/api/flyer/beban/render', requireAnyAuth, h(async (req, res) => {
  const d = req.body ?? {}
  if (!d || typeof d !== 'object') return res.status(400).json({ error: 'data wajib diisi' })
  let url
  try {
    url = await renderBebanFlyerPng(d)
  } catch (e) {
    console.error('[flyer/beban] gagal:', e?.message || e)
    return res.status(500).json({ error: e?.message || 'Gagal membuat flyer.' })
  }
  res.json({ url })
}))

// Render flyer untuk sebuah record — sinkron, cepat & deterministik.
app.post('/api/flyer/render', requireAnyAuth, h(async (req, res) => {
  const p = req.body ?? {}
  const recordId = p.recordId

  // Scope check bila terkait record (admin_gi, admin_ultg, admin_pdkb)
  if (recordId) {
    const [[row]] = await pool.execute('SELECT id, type, lokasi, created_by, data_json FROM gangguan WHERE id = ?', [recordId])
    if (!row) return res.status(404).json({ error: 'Laporan tidak ditemukan.' })
    if (!isGangguanAccessible(req.authSession, row)) {
      return res.status(403).json({ error: 'Forbidden' })
    }
  }

  let url
  try {
    url = await renderFlyerPng(p)
  } catch (e) {
    console.error('[flyer/render] gagal:', e?.message || e)
    return res.status(500).json({ error: e?.message || 'Gagal membuat flyer.' })
  }
  if (recordId) {
    try { await persistFlyerUrl(recordId, url) }
    catch (e) { console.error('[flyer/render] persist gagal:', e?.message || e) }
  }
  res.json({ url })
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

  // Jika 2FA aktif untuk user ini, terbitkan tempToken untuk verifikasi TOTP
  if (user.totp_enabled && user.totp_secret) {
    const tempToken = randomUUID()
    const expiresAt = Date.now() + 5 * 60 * 1000 // Berlaku 5 menit
    await pool.execute(
      'INSERT INTO temp_2fa_tokens (token, user_id, expires_at, remember) VALUES (?, ?, ?, ?)',
      [tempToken, user.id, expiresAt, remember ? 1 : 0],
    )
    return res.json({
      require2fa: true,
      tempToken,
      username: user.username,
    })
  }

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
    totp_enabled: Boolean(user.totp_enabled),
    subordinateGis: await getSubordinateGis(user.role, user.ultg),
  })
}))

// ── Verifikasi 2FA saat Login ─────────────────────────────────
app.post('/api/auth/login-2fa', h(async (req, res) => {
  const { tempToken, code } = req.body ?? {}
  if (!tempToken || !code) {
    return res.status(400).json({ error: 'Kode 2FA wajib diisi' })
  }

  const [[tempRow]] = await pool.execute(
    'SELECT user_id, expires_at, remember FROM temp_2fa_tokens WHERE token = ?',
    [tempToken],
  )
  if (!tempRow || Date.now() > tempRow.expires_at) {
    if (tempRow) await pool.execute('DELETE FROM temp_2fa_tokens WHERE token = ?', [tempToken])
    return res.status(401).json({ error: 'Sesi verifikasi kadaluarsa. Silakan login kembali.' })
  }

  const [[user]] = await pool.execute('SELECT * FROM users WHERE id = ?', [tempRow.user_id])
  if (!user || !user.totp_enabled || !user.totp_secret) {
    return res.status(400).json({ error: '2FA tidak aktif untuk akun ini' })
  }

  const isValid = verifyTotp(code, user.totp_secret)
  if (!isValid) {
    return res.status(401).json({ error: 'Kode TOTP salah atau telah kadaluarsa' })
  }

  await pool.execute('DELETE FROM temp_2fa_tokens WHERE token = ?', [tempToken])

  const token     = randomUUID()
  const ttl       = tempRow.remember ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000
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
    totp_enabled: true,
    subordinateGis: await getSubordinateGis(user.role, user.ultg),
  })
}))

// ── 2FA Self-Service (Setup, Enable, Disable) ─────────────────
app.post('/api/auth/2fa/setup', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const secret = generateTotpSecret(20)
  const otpauthUri = getOtpauthUri(secret, session.username, 'RESPON PLN')
  const qrCode = await QRCode.toDataURL(otpauthUri, { width: 256, margin: 2 })
  res.json({ secret, qrCode, otpauthUri })
}))

app.post('/api/auth/2fa/enable', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const { secret, code } = req.body ?? {}
  if (!secret || !code) {
    return res.status(400).json({ error: 'Secret dan kode TOTP wajib diisi' })
  }
  if (!verifyTotp(code, secret)) {
    return res.status(400).json({ error: 'Kode verifikasi tidak valid. Pastikan jam pada perangkat Anda sinkron.' })
  }
  await pool.execute(
    'UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE id = ?',
    [secret, session.user_id],
  )
  res.json({ ok: true, message: '2FA berhasil diaktifkan' })
}))

app.post('/api/auth/2fa/disable', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const { password, code } = req.body ?? {}
  const [[user]] = await pool.execute('SELECT password_hash, totp_secret FROM users WHERE id = ?', [session.user_id])
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })

  let verified = false
  if (password && sha256(password) === user.password_hash) {
    verified = true
  } else if (code && user.totp_secret && verifyTotp(code, user.totp_secret)) {
    verified = true
  }

  if (!verified) {
    return res.status(400).json({ error: 'Password atau kode 2FA tidak sesuai untuk konfirmasi' })
  }

  await pool.execute(
    'UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?',
    [session.user_id],
  )
  res.json({ ok: true, message: '2FA berhasil dinonaktifkan' })
}))

app.post('/api/auth/change-password', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const { currentPassword, newPassword } = req.body ?? {}
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Password saat ini dan password baru wajib diisi' })
  }
  const nextPw = String(newPassword)
  if (nextPw.length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter' })
  }
  if (String(currentPassword) === nextPw) {
    return res.status(400).json({ error: 'Password baru tidak boleh sama dengan password saat ini' })
  }

  const [[user]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [session.user_id])
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })
  if (sha256(String(currentPassword)) !== user.password_hash) {
    return res.status(400).json({ error: 'Password saat ini tidak sesuai' })
  }

  await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [sha256(nextPw), session.user_id])

  // Putuskan sesi lain milik user ini selain sesi yang sedang aktif
  const currentToken = req.headers.authorization?.replace(/^Bearer\s+/, '').trim() ?? ''
  await pool.execute('DELETE FROM sessions WHERE user_id = ? AND token <> ?', [session.user_id, currentToken])

  res.json({ ok: true, message: 'Password berhasil diubah' })
}))

app.put('/api/auth/profile', requireAnyAuth, h(async (req, res) => {
  const session = req.authSession
  const [[user]] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg FROM users WHERE id = ?',
    [session.user_id],
  )
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })

  const { full_name, no_induk, no_hp, avatar } = req.body ?? {}
  await pool.execute(
    'UPDATE users SET full_name=?, no_induk=?, no_hp=?, avatar=? WHERE id=?',
    [
      full_name ?? user.full_name,
      no_induk  ?? user.no_induk,
      no_hp     ?? user.no_hp,
      avatar    ?? user.avatar,
      session.user_id,
    ],
  )

  const [[updated]] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, totp_enabled, created_at FROM users WHERE id = ?',
    [session.user_id],
  )
  res.json({ ...updated, totp_enabled: Boolean(updated.totp_enabled) })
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

  // Hierarki SELALU global; DERIVE lokasi, uptUltg & uptPdkb darinya
  const [[hier]] = await pool.execute("SELECT value FROM settings WHERE `key` = 'hierarki'")
  const h = hier ? JSON.parse(hier.value) : { upt: [], ultg: [], pdkb: [], gi: [] }
  if (!Array.isArray(h.pdkb)) h.pdkb = []
  result.hierarki = h
  result.lokasi   = (h.gi   ?? []).map(g => g.nama)
  result.uptUltg  = (h.ultg ?? []).map(u => `${u.upt} - ${u.nama}`)
  result.uptPdkb  = (h.pdkb ?? []).map(p => `${p.upt} - ${p.nama}`)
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
      uptPdkb: (h.pdkb ?? []).map(p => `${p.upt} - ${p.nama}`),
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

// Tata letak SLD global — boleh disimpan oleh semua user login (bukan setting sensitif).
// Harus didefinisikan SEBELUM route :key generik (yang requireAdmin).
app.put('/api/settings/sld_layout', requireAnyAuth, h(async (req, res) => {
  await pool.execute(
    "INSERT INTO settings (`key`, value) VALUES ('sld_layout', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
    [JSON.stringify(req.body)],
  )
  res.json({ ok: true })
}))

app.put('/api/settings/:key', requireAdmin, h(async (req, res) => {
  await pool.execute(
    'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
    [req.params.key, JSON.stringify(req.body)],
  )
  res.json({ ok: true })
}))

const PDKB_TYPES = new Set(['laporan_pekerjaan', 'temuan', 'briefing_pdkb'])

function parseCsvList(val) {
  return String(val || '').split(',').map(s => s.trim()).filter(Boolean)
}

function getSessionScope(session) {
  if (session.role === 'admin_gi') {
    return {
      allowedGis: new Set(parseCsvList(session.gi)),
      allowedUltgs: null,
      allowedUpt: getUserUpt(session),
    }
  }
  if (session.role === 'admin_ultg') {
    const ultgEntries = parseCsvList(session.ultg)
    const ultgNames = ultgEntries.flatMap(u => {
      const parts = u.split(' - ')
      return parts.length > 1 ? [u, parts.slice(1).join(' - ').trim()] : [u]
    })
    return {
      allowedGis: new Set(parseCsvList(session.subordinateGis)),
      allowedUltgs: new Set(ultgNames.filter(Boolean)),
      allowedUpt: getUserUpt(session),
    }
  }
  if (session.role === 'admin_pdkb') {
    return {
      allowedGis: new Set(parseCsvList(session.subordinateGis)),
      allowedUltgs: null,
      allowedUpt: getUserUpt(session),
    }
  }
  return { allowedGis: null, allowedUltgs: null, allowedUpt: null }
}

function isGangguanAccessible(session, row) {
  if (session.role === 'superadmin') return true
  const { allowedGis, allowedUltgs } = getSessionScope(session)
  const lokasi = String(row.lokasi ?? '').trim()

  if (session.role === 'admin_gi') {
    return Boolean(lokasi && allowedGis?.has(lokasi))
  }

  if (session.role === 'admin_pdkb') {
    if (!PDKB_TYPES.has(row.type)) return false
    const owner = String(row.created_by ?? '').trim()
    return Boolean(owner && owner === String(session.username ?? '').trim())
  }

  // admin_ultg: GI di bawah ULTG-nya, penghantar dengan ujung GI miliknya, atau laporan_pekerjaan bidang miliknya
  if (session.role === 'admin_ultg') {
    if (lokasi && allowedGis?.has(lokasi)) return true

    let data = null
    if (row.data_json) {
      try { data = typeof row.data_json === 'string' ? JSON.parse(row.data_json) : row.data_json } catch { data = null }
    }

    if (row.type === 'deklarasi' || row.type === 'laporan') {
      const dari = String(data?.dari ?? '').trim()
      const ke = String(data?.ke ?? '').trim()
      const lokasiGi = String(data?.lokasiGI ?? '').trim()
      if ((dari && allowedGis?.has(dari)) || (ke && allowedGis?.has(ke)) || (lokasiGi && allowedGis?.has(lokasiGi))) {
        return true
      }
      if (lokasi.includes(' - ')) {
        const endpoints = lokasi.split(' - ').map(s => s.trim()).filter(Boolean)
        if (endpoints.some(ep => allowedGis?.has(ep))) return true
      }
      return false
    }

    if (row.type === 'laporan_pekerjaan') {
      const uptUltg = String(data?.uptUltg ?? '').trim()
      const bidang = String(data?.bidangLaporan ?? '').trim()
      // Laporan per-GI: lokasi berisi nama GI, wajib termasuk subordinateGis
      const formLokasi = String(data?.lokasi ?? '').trim()
      if (!bidang && formLokasi) return Boolean(allowedGis?.has(formLokasi))
      // Laporan per-Bidang (admin_ultg): cocokkan uptUltg / lokasi terhadap ULTG user
      if (uptUltg && allowedUltgs?.has(uptUltg)) return true
      if (lokasi && allowedUltgs?.has(lokasi)) return true
      return false
    }

    return false
  }

  return false
}

// ── Gangguan CRUD ─────────────────────────────────────────────
app.get('/api/gangguan', requireAnyAuth, h(async (req, res) => {
  const { type, lokasi } = req.query
  const session = req.authSession

  const conditions = []
  const params = []
  if (type)   { conditions.push('type = ?');   params.push(type) }
  if (lokasi) { conditions.push('lokasi = ?'); params.push(lokasi) }

  if (session.role === 'admin_gi') {
    const giList = parseCsvList(session.gi)
    if (giList.length === 0) return res.json([])
    conditions.push(`lokasi IN (${giList.map(() => '?').join(',')})`)
    params.push(...giList)
  } else if (session.role === 'admin_pdkb') {
    conditions.push('created_by = ?')
    params.push(session.username)
    conditions.push("type IN ('laporan_pekerjaan','temuan','briefing_pdkb')")
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  // laporan_pekerjaan butuh data_json (namaPekerjaan + uptUltg); admin_ultg juga butuh data_json utk cek penghantar & bidang.
  const needNama = type === 'laporan_pekerjaan' || type === 'briefing_pdkb'
  const needDataJson = needNama || session.role === 'admin_ultg'
  const cols = 'id, created_at, created_by, type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan' + (needDataJson ? ', data_json' : '')
  const sql = `SELECT ${cols} FROM gangguan ${where} ORDER BY id DESC`
  const [rows] = await pool.execute(sql, params)

  const scopedRows = session.role === 'admin_ultg'
    ? rows.filter(r => isGangguanAccessible(session, r))
    : rows

  for (const r of scopedRows) {
    if (needNama) {
      try {
        const parsed = JSON.parse(r.data_json)
        r.nama = parsed?.namaPekerjaan || parsed?.pekerjaan || ''
      } catch { r.nama = '' }
    }
    if ('data_json' in r) delete r.data_json
  }
  res.json(scopedRows)
}))

app.get('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[row]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  if (!row) return res.status(404).json({ error: 'Tidak ditemukan' })
  if (!isGangguanAccessible(req.authSession, row)) {
    return res.status(403).json({ error: 'Forbidden' })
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

// Helper: cek apakah session boleh menulis (create/update/delete) record gangguan ini
function checkGiOwnership(session, record) {
  if (session.role === 'superadmin') return true
  if (typeof record === 'string') {
    const { allowedGis } = getSessionScope(session)
    return Boolean(record && allowedGis?.has(record))
  }
  if (session.role === 'admin_pdkb') {
    if ('id' in record || 'created_by' in record) {
      return isGangguanAccessible(session, record)
    }
    if (!PDKB_TYPES.has(record.type)) return false
    const { allowedGis, allowedUpt } = getSessionScope(session)
    const lokasi = String(record.lokasi ?? '').trim()
    if (record.type === 'briefing_pdkb' && (!lokasi || lokasi === 'PDKB JARINGAN' || (allowedUpt && lokasi === allowedUpt) || (session.ultg && lokasi === session.ultg.split(',')[0].trim()))) {
      return true
    }
    return Boolean(lokasi && allowedGis?.has(lokasi))
  }
  return isGangguanAccessible(session, record)
}

app.post('/api/gangguan', requireAnyAuth, h(async (req, res) => {
  const body = req.body
  const type = body.type ?? (body.jenisDeklarasi ? 'deklarasi' : null)
  if (!type) return res.status(400).json({ error: 'Data gangguan tidak valid' })

  const p = buildGangguanParams(type, body)
  const createdBy = String(req.authSession.username ?? '').trim()

  if (!checkGiOwnership(req.authSession, p)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik wilayah kerja Anda' })
  }

  const pdkbScopeSql = req.authSession.role === 'admin_pdkb' ? ' AND created_by = ?' : ''
  const pdkbScopeArgs = req.authSession.role === 'admin_pdkb' ? [createdBy] : []

  // Cek duplikat.
  // - laporan_pekerjaan: tanggal + lokasi + JUDUL pekerjaan (jam simpan diabaikan, krn selalu berubah).
  // - lainnya: type + tanggal + waktu + lokasi + jenis_gangguan (jenis_gangguan memisahkan
  //   manuver Pembebasan vs Penormalan; waktu NULL & '' dianggap sama).
  if (p.type === 'laporan_pekerjaan' && p.tanggal) {
    let nama = ''
    try { nama = String(JSON.parse(p.data_json)?.namaPekerjaan || '').trim().toLowerCase() } catch { /* ignore */ }
    if (nama) {
      const [rows] = await pool.execute(
        `SELECT id, created_at, data_json FROM gangguan WHERE type = 'laporan_pekerjaan' AND tanggal = ? AND lokasi = ?${pdkbScopeSql} ORDER BY id DESC`,
        [p.tanggal, p.lokasi, ...pdkbScopeArgs],
      )
      const dup = rows.find(r => {
        try { return String(JSON.parse(r.data_json)?.namaPekerjaan || '').trim().toLowerCase() === nama } catch { return false }
      })
      if (dup) {
        return res.status(409).json({
          conflict: true,
          existingId: dup.id,
          existingCreatedAt: dup.created_at,
          message: `Laporan pekerjaan dengan tanggal & judul yang sama sudah ada (ID #${dup.id})`,
        })
      }
    }
  } else if (p.tanggal) {
    const waktuVal = p.waktu || null
    const [[dup]] = await pool.execute(
      `SELECT id, created_at FROM gangguan
       WHERE type = ? AND tanggal = ? AND (waktu = ? OR (waktu IS NULL AND ? IS NULL))
         AND lokasi = ? AND jenis_gangguan = ?${pdkbScopeSql}
       ORDER BY id DESC LIMIT 1`,
      [p.type, p.tanggal, waktuVal, waktuVal, p.lokasi, p.jenis_gangguan ?? '', ...pdkbScopeArgs],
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
    'INSERT INTO gangguan (type, jenis_deklarasi, tanggal, waktu, lokasi, jenis_gangguan, created_by, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [p.type, p.jenis_deklarasi, p.tanggal, p.waktu, p.lokasi, p.jenis_gangguan, createdBy, p.data_json],
  )
  const [[created]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [result.insertId])
  res.status(201).json({ ...created, data: JSON.parse(created.data_json) })
}))

app.put('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[existing]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  if (!existing) return res.status(404).json({ error: 'Tidak ditemukan' })

  if (!checkGiOwnership(req.authSession, existing)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik wilayah kerja Anda' })
  }

  const body = req.body
  const type = body.type ?? existing.type ?? 'deklarasi'
  const p    = buildGangguanParams(type, body)

  if (!checkGiOwnership(req.authSession, p)) {
    return res.status(403).json({ error: 'Forbidden: lokasi baru bukan milik wilayah kerja Anda' })
  }

  await pool.execute(
    'UPDATE gangguan SET type=?, jenis_deklarasi=?, tanggal=?, waktu=?, lokasi=?, jenis_gangguan=?, data_json=? WHERE id=?',
    [p.type, p.jenis_deklarasi, p.tanggal, p.waktu, p.lokasi, p.jenis_gangguan, p.data_json, req.params.id],
  )
  const [[updated]] = await pool.execute('SELECT * FROM gangguan WHERE id = ?', [req.params.id])
  res.json({ ...updated, data: JSON.parse(updated.data_json) })
}))

app.delete('/api/gangguan/:id', requireAnyAuth, h(async (req, res) => {
  const [[existing]] = await pool.execute('SELECT id, type, lokasi, created_by, data_json FROM gangguan WHERE id = ?', [req.params.id])
  if (!existing) return res.status(404).json({ error: 'Tidak ditemukan' })
  if (!checkGiOwnership(req.authSession, existing)) {
    return res.status(403).json({ error: 'Forbidden: lokasi bukan milik wilayah kerja Anda' })
  }
  await pool.execute('DELETE FROM gangguan WHERE id = ?', [req.params.id])
  res.json({ ok: true })
}))

// ── Trending ──────────────────────────────────────────────────
app.get('/api/trending/activity', requireAnyAuth, h(async (req, res) => {
  const todayStr = new Date().toISOString().split('T')[0]
  const fromStr = req.query.from || todayStr
  const toStr   = req.query.to   || todayStr

  const session = req.authSession
  let giParam = req.query.gi || null

  if (session.role === 'admin_pdkb') {
    const { allowedGis } = getSessionScope(session)
    if (giParam && !allowedGis?.has(String(giParam).trim())) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    let sql = "SELECT type, tanggal, COUNT(*) as count FROM gangguan WHERE tanggal BETWEEN ? AND ? AND created_by = ? AND type IN ('laporan_pekerjaan','temuan','briefing_pdkb')"
    const params = [fromStr, toStr, session.username]
    if (giParam) { sql += ' AND lokasi = ?'; params.push(giParam) }
    sql += ' GROUP BY type, tanggal ORDER BY tanggal ASC'
    const [rows] = await pool.execute(sql, params)
    return res.json(rows)
  }

  if (session.role === 'admin_gi' || session.role === 'admin_ultg') {
    const { allowedGis } = getSessionScope(session)
    if (giParam && !allowedGis?.has(String(giParam).trim())) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    if (session.role === 'admin_gi' && !giParam && allowedGis?.size === 1) {
      giParam = [...allowedGis][0]
    }
    if (!giParam) {
      if (!allowedGis || allowedGis.size === 0) return res.json([])
      if (session.role === 'admin_ultg') {
        const [rows] = await pool.execute(
          'SELECT type, tanggal, lokasi, data_json FROM gangguan WHERE tanggal BETWEEN ? AND ? ORDER BY tanggal ASC',
          [fromStr, toStr],
        )
        const counts = new Map()
        for (const r of rows) {
          if (!isGangguanAccessible(session, r)) continue
          const key = `${r.type}\0${r.tanggal}`
          counts.set(key, (counts.get(key) ?? 0) + 1)
        }
        return res.json(
          [...counts.entries()].map(([k, count]) => {
            const [type, tanggal] = k.split('\0')
            return { type, tanggal, count }
          }),
        )
      }
      const list = [...allowedGis]
      const [rows] = await pool.execute(
        `SELECT type, tanggal, COUNT(*) as count FROM gangguan WHERE tanggal BETWEEN ? AND ? AND lokasi IN (${list.map(() => '?').join(',')}) GROUP BY type, tanggal ORDER BY tanggal ASC`,
        [fromStr, toStr, ...list],
      )
      return res.json(rows)
    }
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
  if (session.role === 'admin_pdkb') return res.json([])
  const { allowedGis } = getSessionScope(session)
  let giFilter = null
  if (allowedGis !== null) {
    giFilter = [...allowedGis]
    if (giFilter.length === 0) return res.json([])
  }

  // Opsional: ?tanggal=YYYY-MM-DD → record terbaru (MAX id) per GI PADA tanggal itu.
  // Tanpa tanggal → record terbaru keseluruhan per GI (perilaku lama).
  const tanggal = req.query.tanggal ? String(req.query.tanggal).slice(0, 10) : null

  const conds = ["type = 'laporan_beban'"]
  const params = []
  if (giFilter) { conds.push(`lokasi IN (${giFilter.map(() => '?').join(',')})`); params.push(...giFilter) }
  if (tanggal) { conds.push('tanggal = ?'); params.push(tanggal) }

  const [rows] = await pool.execute(
    `SELECT g.id, g.lokasi, g.tanggal, g.waktu, g.data_json
     FROM gangguan g
     INNER JOIN (
       SELECT lokasi, MAX(id) AS max_id
       FROM gangguan
       WHERE ${conds.join(' AND ')}
       GROUP BY lokasi
     ) latest ON g.id = latest.max_id
     ORDER BY g.lokasi`,
    params,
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

  const session = req.authSession
  if (session.role === 'admin_pdkb') return res.json([])
  let giParam = req.query.gi || null
  const { allowedGis } = getSessionScope(session)
  if (allowedGis !== null) {
    if (giParam && !allowedGis.has(String(giParam).trim())) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    if (!giParam && allowedGis.size === 1) giParam = [...allowedGis][0]
  }

  let sql = "SELECT id, tanggal, waktu, data_json FROM gangguan WHERE type = 'laporan_beban' AND tanggal BETWEEN ? AND ?"
  const params = [fromStr, toStr]
  if (giParam) {
    sql += ' AND lokasi = ?'
    params.push(giParam)
  } else if (allowedGis !== null) {
    const list = [...allowedGis]
    if (list.length === 0) return res.json([])
    sql += ` AND lokasi IN (${list.map(() => '?').join(',')})`
    params.push(...list)
  }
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
  } else if (session.role === 'admin_pdkb') {
    return res.status(403).json({ error: 'Forbidden: Admin PDKB tidak memiliki akses laporan beban GI' })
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
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, totp_enabled, created_at FROM users ORDER BY id',
  )
  res.json(rows.map(r => ({ ...r, totp_enabled: Boolean(r.totp_enabled) })))
}))

app.post('/api/users', requireAdmin, h(async (req, res) => {
  const {
    username, password, role,
    full_name = '', jabatan = '', no_induk = '', no_hp = '', avatar = '', gi = '', ultg = '',
  } = req.body ?? {}

  if (!username?.trim() || !password || !['superadmin', 'admin_ultg', 'admin_gi', 'admin_pdkb'].includes(role)) {
    return res.status(400).json({ error: 'username, password, dan role wajib diisi' })
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO users (username, password_hash, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [username.trim(), sha256(password), role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg],
    )
    const [[user]] = await pool.execute(
      'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, totp_enabled, created_at FROM users WHERE id = ?',
      [result.insertId],
    )
    res.status(201).json({ ...user, totp_enabled: Boolean(user.totp_enabled) })
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username sudah digunakan' })
    throw e
  }
}))

app.post('/api/users/import', requireAdmin, h(async (req, res) => {
  const { users, mode = 'skip' } = req.body ?? {}
  if (!Array.isArray(users) || users.length === 0) {
    return res.status(400).json({ error: 'Data user yang akan diimport kosong' })
  }
  if (users.length > 1000) {
    return res.status(400).json({ error: 'Maksimal 1000 user per sekali import' })
  }
  const importMode = mode === 'upsert' ? 'upsert' : 'skip'

  const conn = await pool.getConnection()
  try {
    const [existingRows] = await conn.execute('SELECT id, username, role FROM users')
    const existingMap = new Map()
    let superadminCount = 0
    for (const r of existingRows) {
      existingMap.set(String(r.username).trim().toLowerCase(), { id: r.id, username: r.username, role: r.role })
      if (r.role === 'superadmin') superadminCount++
    }

    const results = []
    let created = 0, updated = 0, skipped = 0, failed = 0

    for (let i = 0; i < users.length; i++) {
      const item = users[i] ?? {}
      const row = Number(item.rowNumber) || (i + 1)
      const username = String(item.username ?? '').trim()
      const password = String(item.password ?? '')
      const role = String(item.role ?? '').trim()
      const full_name = String(item.full_name ?? '').trim()
      const jabatan = String(item.jabatan ?? '').trim()
      const no_induk = String(item.no_induk ?? '').trim()
      const no_hp = String(item.no_hp ?? '').trim()
      const gi = role === 'admin_gi' ? String(item.gi ?? '').trim() : ''
      const ultg = (role === 'admin_ultg' || role === 'admin_gi' || role === 'admin_pdkb') ? String(item.ultg ?? '').trim() : ''

      const fail = reason => {
        failed++
        results.push({ row, username: username || '(kosong)', status: 'error', reason })
      }

      if (!username) { fail('Username wajib diisi'); continue }
      if (username.length > 100) { fail('Username maksimal 100 karakter'); continue }
      if (!['superadmin', 'admin_ultg', 'admin_gi', 'admin_pdkb'].includes(role)) { fail(`Role tidak valid: ${role || '(kosong)'}`); continue }
      if (role === 'admin_gi' && !gi) { fail('Role Admin GI wajib memiliki minimal 1 GI'); continue }
      if (role === 'admin_ultg' && !ultg) { fail('Role Admin ULTG wajib memiliki ULTG'); continue }
      if (role === 'admin_pdkb' && !ultg) { fail('Role Admin PDKB wajib memiliki UPT'); continue }
      if (full_name.length > 255) { fail('Nama lengkap maksimal 255 karakter'); continue }
      if (jabatan.length > 255) { fail('Jabatan maksimal 255 karakter'); continue }
      if (no_induk.length > 50) { fail('No. Induk / NIP maksimal 50 karakter'); continue }
      if (no_hp.length > 20) { fail('No. HP maksimal 20 karakter'); continue }
      if (gi.length > 500) { fail('Daftar GI terlalu panjang (maks 500 karakter)'); continue }
      if (ultg.length > 500) { fail('ULTG terlalu panjang (maks 500 karakter)'); continue }

      const key = username.toLowerCase()
      const existing = existingMap.get(key)

      try {
        if (existing) {
          if (importMode !== 'upsert') {
            skipped++
            results.push({ row, username, status: 'skipped', reason: 'Username sudah terdaftar' })
            continue
          }
          if (existing.id === req.authSession.user_id && role !== 'superadmin') {
            fail('Tidak dapat menurunkan role akun sendiri')
            continue
          }
          if (existing.role === 'superadmin' && role !== 'superadmin' && superadminCount <= 1) {
            fail('Tidak dapat mengubah role superadmin terakhir')
            continue
          }

          await conn.execute(
            'UPDATE users SET role=?, full_name=?, jabatan=?, no_induk=?, no_hp=?, gi=?, ultg=? WHERE id=?',
            [role, full_name, jabatan, no_induk, no_hp, gi, ultg, existing.id],
          )
          if (password) {
            await conn.execute('UPDATE users SET password_hash=? WHERE id=?', [sha256(password), existing.id])
          }
          if (existing.role === 'superadmin' && role !== 'superadmin') superadminCount--
          else if (existing.role !== 'superadmin' && role === 'superadmin') superadminCount++
          existing.role = role

          updated++
          results.push({ row, username: existing.username, status: 'updated' })
        } else {
          if (!password) {
            fail('Password wajib diisi untuk user baru')
            continue
          }
          const [ins] = await conn.execute(
            "INSERT INTO users (username, password_hash, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)",
            [username, sha256(password), role, full_name, jabatan, no_induk, no_hp, gi, ultg],
          )
          existingMap.set(key, { id: ins.insertId, username, role })
          if (role === 'superadmin') superadminCount++

          created++
          results.push({ row, username, status: 'created' })
        }
      } catch (e) {
        fail(e?.code === 'ER_DUP_ENTRY' ? 'Username sudah digunakan' : (e?.message || 'Gagal menyimpan baris'))
      }
    }

    res.json({
      ok: true,
      summary: { total: users.length, created, updated, skipped, failed },
      results,
    })
  } finally {
    conn.release()
  }
}))

app.put('/api/users/:id', requireAdmin, h(async (req, res) => {
  const [[user]] = await pool.execute(
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg FROM users WHERE id = ?',
    [req.params.id],
  )
  if (!user) return res.status(404).json({ error: 'User tidak ditemukan' })

  const { username, role, password, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg } = req.body ?? {}
  if (role !== undefined && !['superadmin', 'admin_ultg', 'admin_gi', 'admin_pdkb'].includes(role)) {
    return res.status(400).json({ error: 'Role tidak valid' })
  }
  const nextRole = role ?? user.role
  const nextGi   = nextRole === 'admin_gi' ? (gi ?? user.gi) : ''
  const nextUltg = nextRole === 'superadmin' ? '' : (ultg ?? user.ultg)
  try {
    await pool.execute(
      'UPDATE users SET username=?, role=?, full_name=?, jabatan=?, no_induk=?, no_hp=?, avatar=?, gi=?, ultg=? WHERE id=?',
      [
        username?.trim()  ?? user.username,
        nextRole,
        full_name         ?? user.full_name,
        jabatan           ?? user.jabatan,
        no_induk          ?? user.no_induk,
        no_hp             ?? user.no_hp,
        avatar            ?? user.avatar,
        nextGi,
        nextUltg,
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
    'SELECT id, username, role, full_name, jabatan, no_induk, no_hp, avatar, gi, ultg, totp_enabled, created_at FROM users WHERE id = ?',
    [req.params.id],
  )
  res.json({ ...updated, totp_enabled: Boolean(updated.totp_enabled) })
}))

app.post('/api/users/:id/reset-2fa', requireAdmin, h(async (req, res) => {
  await pool.execute(
    'UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?',
    [req.params.id],
  )
  res.json({ ok: true, message: '2FA berhasil di-reset' })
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
      const r = await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(5000) })
      if (!r.ok) continue
      let waStatus
      try {
        const sr = await fetch(`${base}/status`, { headers, signal: AbortSignal.timeout(3000) })
        if (sr.ok) {
          const sj = await sr.json()
          waStatus = sj?.status
        }
      } catch { /* abaikan jika /status gagal atau butuh instance */ }
      return res.json({ ok: true, ...(waStatus ? { waStatus } : {}) })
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

// ── Riwayat Kirim WhatsApp + Tarik (revoke) ───────────────────

// Catat satu kiriman (1 penerima, bisa berisi beberapa jobId utk multi-media).
app.post('/api/wa-sent', requireAnyAuth, h(async (req, res) => {
  const b = req.body ?? {}
  const jobIds = (Array.isArray(b.jobIds) ? b.jobIds : []).map(String).filter(Boolean)
  if (!jobIds.length) return res.status(400).json({ error: 'jobIds wajib diisi' })
  const sentBy = req.authSession?.username ?? ''
  // Rincian per item agar bisa ditarik satu-satu. Pakai b.parts bila ada; jika tidak, turunkan dari jobIds.
  const rawParts = Array.isArray(b.parts) ? b.parts : []
  const parts = (rawParts.length
    ? rawParts.map(p => ({ jobId: String(p.jobId ?? '').trim(), kind: String(p.kind ?? 'pesan').slice(0, 24) }))
    : jobIds.map(j => ({ jobId: String(j), kind: 'pesan' }))
  ).filter(p => p.jobId).map(p => ({ ...p, revoked: 0 }))
  const [r] = await pool.execute(
    `INSERT INTO wa_sent_log (job_ids, destination, recipient, preview, media, lokasi, sent_by, parts)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      JSON.stringify(jobIds),
      String(b.destination ?? '').slice(0, 255),
      String(b.recipient ?? '').slice(0, 255),
      String(b.preview ?? '').slice(0, 2000),
      String(b.media ?? 'text').slice(0, 64),
      String(b.lokasi ?? '').slice(0, 255),
      String(sentBy).slice(0, 100),
      JSON.stringify(parts),
    ],
  )
  res.json({ ok: true, id: r.insertId })
}))

// Username yang riwayat kirimnya boleh dilihat/ditarik seorang user:
//  - admin_ultg: dirinya + semua akun yang menangani GI di bawah ULTG-nya (subordinateGis).
//  - lainnya (admin_gi, dst): hanya dirinya.
// superadmin di-handle terpisah (tanpa filter).
async function allowedWaSenders(session) {
  const own = session.username ?? ''
  if (session.role !== 'admin_ultg') return [own]
  const subGis = (session.subordinateGis || '').split(',').map(s => s.trim()).filter(Boolean)
  if (!subGis.length) return [own].filter(Boolean)
  const [users] = await pool.execute("SELECT username, gi FROM users WHERE gi IS NOT NULL AND gi <> ''")
  const set = new Set([own])
  for (const u of users) {
    const ugis = String(u.gi).split(',').map(s => s.trim()).filter(Boolean)
    if (ugis.some(g => subGis.includes(g))) set.add(u.username)
  }
  return [...set].filter(Boolean)
}

// Daftar riwayat kirim (terbaru dulu). Default 3 hari terakhir, maks 300.
// Scope: superadmin lihat semua; admin_ultg lihat kiriman semua GI di bawahnya; lainnya hanya miliknya.
app.get('/api/wa-sent', requireAnyAuth, h(async (req, res) => {
  const days = Math.min(14, Math.max(1, parseInt(req.query.days) || 3))
  const session = req.authSession
  const conditions = ['created_at >= (NOW() - INTERVAL ? DAY)']
  const params = [days]
  if (session.role !== 'superadmin') {
    const senders = await allowedWaSenders(session)
    // Selalu ada minimal 1 (username sendiri); fallback aman bila kosong → tak ada hasil.
    conditions.push(senders.length ? `sent_by IN (${senders.map(() => '?').join(',')})` : '1=0')
    params.push(...senders)
  }
  const [rows] = await pool.execute(
    `SELECT id, created_at, job_ids, destination, recipient, preview, media, lokasi, sent_by, revoked, revoked_at, parts
       FROM wa_sent_log
      WHERE ${conditions.join(' AND ')}
      ORDER BY id DESC LIMIT 300`,
    params,
  )
  res.json(rows.map(r => ({
    ...r,
    job_ids: (() => { try { return JSON.parse(r.job_ids) } catch { return [] } })(),
    parts: (() => { try { return r.parts ? JSON.parse(r.parts) : [] } catch { return [] } })(),
  })))
}))

// Tarik/hapus pesan: revoke semua jobId baris ini lewat gateway, lalu tandai revoked.
app.post('/api/wa-sent/:id/revoke', requireAnyAuth, h(async (req, res) => {
  const { url, apiKey } = req.body ?? {}
  if (!url) return res.status(400).json({ ok: false, error: 'Konfigurasi gateway (url) wajib diisi' })
  const session = req.authSession
  const [[row]] = await pool.execute('SELECT id, job_ids, revoked, sent_by, parts FROM wa_sent_log WHERE id = ?', [req.params.id])
  if (!row) return res.status(404).json({ ok: false, error: 'Riwayat tidak ditemukan' })
  // Superadmin bebas; admin_ultg boleh menarik kiriman GI di bawahnya; lainnya hanya kiriman sendiri.
  if (session.role !== 'superadmin') {
    const senders = await allowedWaSenders(session)
    if (!senders.includes(row.sent_by)) {
      return res.status(403).json({ ok: false, error: 'Forbidden: bukan pesan kiriman Anda / GI naungan Anda' })
    }
  }

  let jobIds = []
  try { jobIds = JSON.parse(row.job_ids) } catch { jobIds = [] }
  // Normalisasi parts; baris lama tanpa parts diturunkan dari jobIds agar tetap bisa dilacak per item.
  let parts = []
  try { parts = row.parts ? JSON.parse(row.parts) : [] } catch { parts = [] }
  if (!parts.length) parts = jobIds.map(j => ({ jobId: String(j), kind: 'pesan', revoked: 0 }))

  // jobId opsional → tarik hanya item itu; tanpa jobId → tarik semua item yang belum ditarik.
  const targetJobId = req.body?.jobId ? String(req.body.jobId) : null
  if (targetJobId && !parts.some(p => String(p.jobId) === targetJobId)) {
    return res.status(404).json({ ok: false, error: 'Item kiriman tidak ditemukan' })
  }
  const toRevoke = parts.filter(p => !p.revoked && (!targetJobId || String(p.jobId) === targetJobId))
  if (!toRevoke.length) return res.status(400).json({ ok: false, error: 'Tidak ada item yang bisa ditarik' })

  const base = gatewayBase(url)
  const headers = { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) }

  const results = []
  for (const p of toRevoke) {
    try {
      const r = await fetch(`${base}/revoke-message`, {
        method: 'POST', headers, body: JSON.stringify({ jobId: p.jobId }), signal: AbortSignal.timeout(15000),
      })
      const j = await r.json().catch(() => ({}))
      const ok = r.ok && j.success !== false
      if (ok) p.revoked = 1
      results.push({ jobId: p.jobId, ok, error: j.error })
    } catch (err) {
      results.push({ jobId: p.jobId, ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  }

  const anyOk = results.some(r => r.ok)
  const allRevoked = parts.every(p => p.revoked)
  if (anyOk) {
    await pool.execute(
      `UPDATE wa_sent_log SET parts = ?, revoked = ?, revoked_at = CASE WHEN ? = 1 THEN NOW() ELSE revoked_at END WHERE id = ?`,
      [JSON.stringify(parts), allRevoked ? 1 : 0, allRevoked ? 1 : 0, row.id],
    )
  }
  res.json({ ok: anyOk, results, parts, revoked: allRevoked ? 1 : 0, error: anyOk ? undefined : (results[0]?.error ?? 'Gagal menarik pesan') })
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
    const [rows] = await pool.execute('SELECT data_json FROM gangguan WHERE data_json IS NOT NULL')
    const referenced = new Set()
    for (const row of rows) {
      try {
        const text = typeof row.data_json === 'string' ? row.data_json : JSON.stringify(row.data_json)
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
