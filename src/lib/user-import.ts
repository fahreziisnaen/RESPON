import type { Hierarki, UserRecord, UserRole } from '../types'

export type ImportConflictMode = 'skip' | 'upsert'

export interface ParsedImportRow {
  rowNumber: number
  username: string
  password: string
  role: UserRole | null
  roleRaw: string
  uptRaw: string
  ultgRaw: string
  giRaw: string
  resolvedUltg: string
  resolvedGi: string
  full_name: string
  jabatan: string
  no_induk: string
  no_hp: string
  errors: string[]
  warnings: string[]
  existingUser?: UserRecord
  action: 'create' | 'update' | 'skip' | 'error'
}

type CanonicalField =
  | 'username'
  | 'password'
  | 'role'
  | 'upt'
  | 'ultg'
  | 'pdkb'
  | 'gi'
  | 'full_name'
  | 'jabatan'
  | 'no_induk'
  | 'no_hp'

const HEADER_ALIASES: Record<CanonicalField, string[]> = {
  username: ['username', 'user', 'userid', 'akun', 'idpengguna', 'namauser'],
  password: ['password', 'pass', 'passwd', 'katasandi', 'sandi', 'pwd'],
  role: ['role', 'peran', 'level', 'hakakses'],
  upt: ['upt', 'indukupt', 'namaupt'],
  ultg: ['ultg', 'uptultg', 'indukultg', 'namaultg', 'unitultg'],
  pdkb: ['pdkb', 'uptpdkb', 'unitpdkb', 'namapdkb'],
  gi: ['gi', 'garduinduk', 'lokasi', 'lokasigi', 'namagi', 'daftargi'],
  full_name: ['fullname', 'namalengkap', 'nama', 'namapengguna', 'name'],
  jabatan: ['jabatan', 'posisi', 'position', 'title'],
  no_induk: ['noinduk', 'nip', 'nik', 'nomorinduk', 'idpegawai'],
  no_hp: ['nohp', 'hp', 'handphone', 'telepon', 'telp', 'notelp', 'wa', 'nowa', 'whatsapp', 'phone'],
}

function normalizeHeaderKey(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function resolveCanonicalField(header: string): CanonicalField | null {
  const norm = normalizeHeaderKey(header)
  if (!norm) return null
  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [CanonicalField, string[]][]) {
    if (aliases.includes(norm)) return field
  }
  return null
}

/** Parse CSV text handling RFC-4180 quotes and auto-detecting comma/semicolon/tab delimiter. */
function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/).find(l => l.trim().length > 0) ?? ''
  const countChar = (ch: string) => {
    let inQuotes = false
    let count = 0
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"') inQuotes = !inQuotes
      else if (!inQuotes && firstLine[i] === ch) count++
    }
    return count
  }
  const semi = countChar(';')
  const comma = countChar(',')
  const tab = countChar('\t')
  const delimiter = semi > comma && semi >= tab ? ';' : tab > comma && tab >= semi ? '\t' : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

export interface RawSheetData {
  detectedFields: CanonicalField[]
  unrecognizedHeaders: string[]
  rows: { rowNumber: number; fields: Partial<Record<CanonicalField, string>> }[]
}

/** Read an .xlsx, .xls, or .csv file into normalized row objects. */
export async function parseUserImportFile(file: File): Promise<RawSheetData> {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  let matrix: string[][] = []

  if (ext === 'csv' || ext === 'txt') {
    const text = await file.text()
    matrix = parseCsvText(text)
  } else if (ext === 'xlsx' || ext === 'xls') {
    const XLSX = await import('xlsx')
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const sheetName = wb.SheetNames[0]
    if (!sheetName) throw new Error('File Excel tidak memiliki sheet')
    const ws = wb.Sheets[sheetName]
    matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' })
      .map(r => (Array.isArray(r) ? r.map(c => String(c ?? '')) : []))
  } else {
    throw new Error('Format file harus .xlsx, .xls, atau .csv')
  }

  // Find first non-empty row as header
  const headerIdx = matrix.findIndex(r => r.some(c => c.trim() !== ''))
  if (headerIdx === -1) throw new Error('File kosong atau tidak memiliki baris header')

  const rawHeaders = matrix[headerIdx]
  const colToField: (CanonicalField | null)[] = rawHeaders.map(h => resolveCanonicalField(h))
  const detectedFields = [...new Set(colToField.filter((f): f is CanonicalField => f !== null))]
  const unrecognizedHeaders = rawHeaders
    .map((h, idx) => ({ h: h.trim(), field: colToField[idx] }))
    .filter(x => x.h && !x.field)
    .map(x => x.h)

  const rows: RawSheetData['rows'] = []
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const rawRow = matrix[i]
    if (!rawRow || rawRow.every(c => String(c ?? '').trim() === '')) continue
    const fields: Partial<Record<CanonicalField, string>> = {}
    for (let c = 0; c < colToField.length; c++) {
      const f = colToField[c]
      if (!f) continue
      const val = String(rawRow[c] ?? '').trim()
      if (val !== '' && fields[f] === undefined) {
        fields[f] = val
      }
    }
    rows.push({ rowNumber: i + 1, fields })
  }

  if (rows.length === 0) throw new Error('Tidak ada baris data pengguna di bawah header')

  return { detectedFields, unrecognizedHeaders, rows }
}

function normalizeRoleInput(raw: string): UserRole | null {
  const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (clean === 'superadmin' || clean === 'super_admin' || clean === 'admin') return 'superadmin'
  if (clean === 'admin_ultg' || clean === 'ultg') return 'admin_ultg'
  if (clean === 'admin_gi' || clean === 'gi') return 'admin_gi'
  if (clean === 'admin_pdkb' || clean === 'pdkb') return 'admin_pdkb'
  return null
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,;|]/)
    .map(s => s.trim())
    .filter(Boolean)
}

/** Validate raw parsed rows and resolve UPT/ULTG/GI references against Data Master hierarchy. */
export function validateAndResolveUserRows(
  rawRows: RawSheetData['rows'],
  hierarki: Hierarki,
  existingUsers: UserRecord[],
  conflictMode: ImportConflictMode,
  defaultPassword: string,
): ParsedImportRow[] {
  const uptMap = new Map<string, string>()
  for (const u of hierarki.upt ?? []) {
    const t = u.trim()
    if (t) uptMap.set(t.toLowerCase(), t)
  }

  const ultgByFull = new Map<string, { upt: string; nama: string; full: string }>()
  const ultgByNama = new Map<string, { upt: string; nama: string; full: string }[]>()
  for (const u of hierarki.ultg ?? []) {
    const upt = u.upt.trim()
    const nama = u.nama.trim()
    const full = `${upt} - ${nama}`
    const item = { upt, nama, full }
    ultgByFull.set(full.toLowerCase(), item)
    const list = ultgByNama.get(nama.toLowerCase()) ?? []
    list.push(item)
    ultgByNama.set(nama.toLowerCase(), list)
  }

  const pdkbByFull = new Map<string, { upt: string; nama: string; full: string }>()
  const pdkbByNama = new Map<string, { upt: string; nama: string; full: string }[]>()
  for (const p of hierarki.pdkb ?? []) {
    const upt = p.upt.trim()
    const nama = p.nama.trim()
    const full = `${upt} - ${nama}`
    const item = { upt, nama, full }
    pdkbByFull.set(full.toLowerCase(), item)
    const list = pdkbByNama.get(nama.toLowerCase()) ?? []
    list.push(item)
    pdkbByNama.set(nama.toLowerCase(), list)
  }

  const giByNama = new Map<string, { nama: string; upt: string; ultg: string; fullUltg: string }>()
  for (const g of hierarki.gi ?? []) {
    const nama = g.nama.trim()
    const upt = g.upt.trim()
    const ultg = g.ultg.trim()
    giByNama.set(nama.toLowerCase(), {
      nama,
      upt,
      ultg,
      fullUltg: upt && ultg ? `${upt} - ${ultg}` : '',
    })
  }

  const existingMap = new Map<string, UserRecord>()
  for (const u of existingUsers) {
    existingMap.set(u.username.trim().toLowerCase(), u)
  }

  const resolveSingleUltg = (
    token: string,
    uptHint: string,
  ): { full?: string; error?: string } => {
    const key = token.trim().toLowerCase()
    const exactFull = ultgByFull.get(key)
    if (exactFull) return { full: exactFull.full }

    // Support format "UPT - ULTG" with flexible spacing around dash
    if (token.includes(' - ')) {
      const [uPart, ...rest] = token.split(' - ')
      const combined = `${uPart.trim()} - ${rest.join(' - ').trim()}`.toLowerCase()
      const matched = ultgByFull.get(combined)
      if (matched) return { full: matched.full }
    }

    if (uptHint) {
      const exactUpt = uptMap.get(uptHint.trim().toLowerCase()) ?? uptHint.trim()
      const combined = `${exactUpt} - ${token.trim()}`.toLowerCase()
      const matched = ultgByFull.get(combined)
      if (matched) return { full: matched.full }
      return { error: `ULTG "${token}" di "${uptHint}" tidak ditemukan di Hierarki Data Master` }
    }

    const candidates = ultgByNama.get(key) ?? []
    if (candidates.length === 1) return { full: candidates[0].full }
    if (candidates.length > 1) {
      return {
        error: `ULTG "${token}" ada di ${candidates.length} UPT (${candidates.map(c => c.upt).join(', ')}). Isi kolom UPT atau format "UPT - ULTG"`,
      }
    }
    return { error: `ULTG "${token}" tidak ditemukan di Hierarki Data Master` }
  }

  const resolveSinglePdkb = (
    token: string,
    uptHint: string,
  ): { full?: string; error?: string } => {
    const key = token.trim().toLowerCase()
    const exactFull = pdkbByFull.get(key)
    if (exactFull) return { full: exactFull.full }
    if (token.includes(' - ')) {
      const [uPart, ...rest] = token.split(' - ')
      const combined = `${uPart.trim()} - ${rest.join(' - ').trim()}`.toLowerCase()
      const matched = pdkbByFull.get(combined)
      if (matched) return { full: matched.full }
    }
    if (uptHint) {
      const exactUpt = uptMap.get(uptHint.trim().toLowerCase()) ?? uptHint.trim()
      const combined = `${exactUpt} - ${token.trim()}`.toLowerCase()
      const matched = pdkbByFull.get(combined)
      if (matched) return { full: matched.full }
      return { error: `PDKB "${token}" di "${uptHint}" tidak ditemukan di Hierarki Data Master` }
    }
    const candidates = pdkbByNama.get(key) ?? []
    if (candidates.length === 1) return { full: candidates[0].full }
    if (candidates.length > 1) {
      return { error: `PDKB "${token}" ada di ${candidates.length} UPT (${candidates.map(c => c.upt).join(', ')}). Isi kolom UPT atau format "UPT - PDKB"` }
    }
    return { error: `PDKB "${token}" tidak ditemukan di Hierarki Data Master` }
  }

  const seenUsernames = new Set<string>()

  return rawRows.map(({ rowNumber, fields }) => {
    const username = (fields.username ?? '').trim()
    const rawPassword = fields.password ?? ''
    const roleRaw = (fields.role ?? '').trim()
    const uptRaw = (fields.upt ?? '').trim()
    const ultgRaw = (fields.ultg ?? '').trim()
    const pdkbRaw = (fields.pdkb ?? '').trim()
    const giRaw = (fields.gi ?? '').trim()
    const full_name = (fields.full_name ?? '').trim()
    const jabatan = (fields.jabatan ?? '').trim()
    const no_induk = (fields.no_induk ?? '').trim()
    const no_hp = (fields.no_hp ?? '').trim()

    const errors: string[] = []
    const warnings: string[] = []

    if (!username) {
      errors.push('Username wajib diisi')
    } else {
      if (username.length > 100) errors.push('Username maksimal 100 karakter')
      if (/\s/.test(username)) warnings.push('Username mengandung spasi')
      const unameKey = username.toLowerCase()
      if (seenUsernames.has(unameKey)) {
        errors.push(`Username "${username}" duplikat di file ini`)
      } else {
        seenUsernames.add(unameKey)
      }
    }

    const role = normalizeRoleInput(roleRaw)
    if (!roleRaw) {
      errors.push('Role wajib diisi (superadmin / admin_ultg / admin_gi / admin_pdkb)')
    } else if (!role) {
      errors.push(`Role "${roleRaw}" tidak valid (gunakan: superadmin, admin_ultg, admin_gi, atau admin_pdkb)`)
    }

    const existingUser = username ? existingMap.get(username.toLowerCase()) : undefined
    const effectivePassword = rawPassword || (!existingUser ? defaultPassword : '')

    if (!existingUser && !effectivePassword) {
      errors.push('Password wajib diisi untuk user baru')
    }

    if (full_name.length > 255) errors.push('Nama lengkap maksimal 255 karakter')
    if (jabatan.length > 255) errors.push('Jabatan maksimal 255 karakter')
    if (no_induk.length > 50) errors.push('No. Induk / NIP maksimal 50 karakter')
    if (no_hp.length > 20) errors.push('No. HP maksimal 20 karakter')

    if (uptRaw && !uptMap.has(uptRaw.toLowerCase()) && role !== 'superadmin') {
      errors.push(`UPT "${uptRaw}" tidak ditemukan di Hierarki Data Master`)
    }

    let resolvedUltg = ''
    let resolvedGi = ''

    if (role === 'superadmin') {
      if (uptRaw || ultgRaw || giRaw) {
        warnings.push('Kolom UPT/ULTG/GI diabaikan untuk Superadmin')
      }
    } else if (role === 'admin_ultg') {
      if (giRaw) {
        warnings.push('Kolom GI diabaikan untuk Admin ULTG (otomatis mencakup semua GI di bawah ULTG)')
      }
      const tokens = splitList(ultgRaw)
      if (tokens.length === 0) {
        errors.push('Role Admin ULTG wajib mengisi kolom ULTG')
      } else {
        const resolvedList: string[] = []
        for (const t of tokens) {
          const res = resolveSingleUltg(t, uptRaw)
          if (res.error) errors.push(res.error)
          else if (res.full && !resolvedList.includes(res.full)) resolvedList.push(res.full)
        }
        resolvedUltg = resolvedList.join(',')
      }
    } else if (role === 'admin_gi') {
      // Resolve explicit ULTG if provided
      let explicitUltg = ''
      if (ultgRaw) {
        const res = resolveSingleUltg(ultgRaw, uptRaw)
        if (res.error) errors.push(res.error)
        else if (res.full) explicitUltg = res.full
      }

      const giTokens = splitList(giRaw)
      if (giTokens.length === 0) {
        errors.push('Role Admin GI wajib mengisi minimal 1 GI pada kolom GI')
      } else {
        const validGis: string[] = []
        const derivedUltgs = new Set<string>()
        for (const t of giTokens) {
          const matched = giByNama.get(t.toLowerCase())
          if (!matched) {
            errors.push(`GI "${t}" tidak ditemukan di Hierarki Data Master`)
            continue
          }
          if (explicitUltg && matched.fullUltg && matched.fullUltg.toLowerCase() !== explicitUltg.toLowerCase()) {
            errors.push(`GI "${matched.nama}" berada di bawah ${matched.fullUltg}, bukan ${explicitUltg}`)
            continue
          }
          if (!validGis.includes(matched.nama)) validGis.push(matched.nama)
          if (matched.fullUltg) derivedUltgs.add(matched.fullUltg)
        }
        resolvedGi = validGis.join(',')
        if (explicitUltg) {
          resolvedUltg = explicitUltg
        } else if (derivedUltgs.size > 0) {
          resolvedUltg = [...derivedUltgs].join(',')
          if (derivedUltgs.size > 1) {
            warnings.push(`GI berasal dari beberapa ULTG (${resolvedUltg})`)
          }
        }
      }
    } else if (role === 'admin_pdkb') {
      if (giRaw) {
        warnings.push('Kolom GI diabaikan untuk Admin PDKB (akses lintas semua GI dalam 1 UPT)')
      }
      const rawUnit = pdkbRaw || ultgRaw
      const pdkbTokens = splitList(rawUnit)
      if (pdkbTokens.length > 0) {
        const res = resolveSinglePdkb(pdkbTokens[0], uptRaw)
        if (res.error) errors.push(res.error)
        else if (res.full) resolvedUltg = res.full
      } else if (uptRaw) {
        const exactUpt = uptMap.get(uptRaw.toLowerCase())
        if (exactUpt) {
          const under = (hierarki.pdkb ?? []).filter(p => p.upt.trim() === exactUpt)
          if (under.length === 1) {
            resolvedUltg = `${exactUpt} - ${under[0].nama.trim()}`
          } else if (under.length === 0) {
            errors.push(`Belum ada unit PDKB untuk "${exactUpt}" di Hierarki Data Master`)
          } else {
            errors.push(`Terdapat ${under.length} unit PDKB di "${exactUpt}". Isi kolom pdkb / ultg untuk memilih salah satu`)
          }
        }
      } else {
        errors.push('Role Admin PDKB wajib mengisi kolom PDKB atau UPT')
      }
    }

    if (resolvedGi.length > 500) errors.push('Daftar GI melebihi batas 500 karakter')
    if (resolvedUltg.length > 500) errors.push('ULTG melebihi batas 500 karakter')

    let action: ParsedImportRow['action']
    if (errors.length > 0) action = 'error'
    else if (existingUser) action = conflictMode === 'upsert' ? 'update' : 'skip'
    else action = 'create'

    return {
      rowNumber,
      username,
      password: effectivePassword,
      role,
      roleRaw,
      uptRaw,
      ultgRaw,
      giRaw,
      resolvedUltg,
      resolvedGi,
      full_name,
      jabatan,
      no_induk,
      no_hp,
      errors,
      warnings,
      existingUser,
      action,
    }
  })
}

const TEMPLATE_HEADERS = [
  'username',
  'password',
  'role',
  'upt',
  'ultg',
  'gi',
  'full_name',
  'jabatan',
  'no_induk',
  'no_hp',
]

function buildExampleRows(hierarki: Hierarki): string[][] {
  const firstUltg = hierarki.ultg?.[0]
  const firstPdkb = hierarki.pdkb?.[0]
  const sampleUpt = firstUltg?.upt ?? firstPdkb?.upt ?? hierarki.upt?.[0] ?? 'UPT Surabaya'
  const sampleUltg = firstUltg?.nama ?? 'ULTG Surabaya Selatan'
  const samplePdkb = firstPdkb?.nama ?? 'PDKB Jaringan'
  const gisInUltg = (hierarki.gi ?? []).filter(g => g.upt === sampleUpt && g.ultg === sampleUltg).map(g => g.nama)
  const sampleGi1 = gisInUltg[0] ?? hierarki.gi?.[0]?.nama ?? 'GI Waru'
  const sampleGi2 = gisInUltg[1] ?? ''
  const multiGiExample = sampleGi2 ? `${sampleGi1}, ${sampleGi2}` : sampleGi1

  return [
    ['admin_ultg_contoh', 'Password123!', 'admin_ultg', sampleUpt, sampleUltg, '', 'Budi Santoso', 'Manager ULTG', '88123456', '081234567890'],
    ['admin_gi_contoh', 'Password123!', 'admin_gi', sampleUpt, sampleUltg, multiGiExample, 'Andi Pratama', 'Supervisor GI', '89123457', '081298765432'],
    ['admin_pdkb_contoh', 'Password123!', 'admin_pdkb', sampleUpt, samplePdkb, '', 'Fajar Santoso', 'Pengawas PDKB', '89123459', '081255667788'],
    ['superadmin_contoh', 'Password123!', 'superadmin', '', '', '', 'Siti Rahma', 'Admin Sistem', '90123458', '081311223344'],
  ]
}

/** Generate and download a 2-sheet Excel (.xlsx) import template including live Hierarki references. */
export async function downloadUserTemplateXlsx(hierarki: Hierarki) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  const exampleRows = buildExampleRows(hierarki)
  const sheet1Data = [TEMPLATE_HEADERS, ...exampleRows]
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data)
  ws1['!cols'] = [
    { wch: 20 }, // username
    { wch: 16 }, // password
    { wch: 14 }, // role
    { wch: 22 }, // upt
    { wch: 26 }, // ultg
    { wch: 30 }, // gi
    { wch: 24 }, // full_name
    { wch: 20 }, // jabatan
    { wch: 16 }, // no_induk
    { wch: 18 }, // no_hp
  ]
  // Force text format on NIP & No HP sample cells so Excel preserves leading zeros
  for (let r = 1; r <= exampleRows.length; r++) {
    for (const c of [8, 9]) {
      const ref = XLSX.utils.encode_cell({ r, c })
      if (ws1[ref]) ws1[ref].z = '@'
    }
  }
  XLSX.utils.book_append_sheet(wb, ws1, 'Import Users')

  // Sheet 2: Live Reference from Hierarki Data Master
  const refRows: string[][] = [
    ['REFERENSI ROLE VALID', 'Keterangan'],
    ['superadmin', 'Akses penuh seluruh UPT/ULTG/GI + Data Master + Manajemen User (kosongkan UPT/ULTG/GI)'],
    ['admin_ultg', 'Akses 1 ULTG & seluruh GI di bawahnya (isi kolom ULTG; GI kosongkan)'],
    ['admin_gi', 'Akses 1 atau beberapa GI tertentu, pisah koma (isi kolom GI; UPT/ULTG otomatis terdeteksi)'],
    ['admin_pdkb', 'Akses PDKB lintas seluruh GI di bawah UPT (isi kolom ultg/pdkb sesuai unit PDKB di Data Master)'],
    [],
    ['DAFTAR WILAYAH TERDAFTAR (HIERARKI DATA MASTER)'],
    ['UPT', 'ULTG', 'Format Gabungan (UPT - ULTG)', 'GI'],
  ]

  const giList = hierarki.gi ?? []
  const ultgList = hierarki.ultg ?? []
  if (giList.length > 0) {
    for (const g of giList) {
      refRows.push([g.upt, g.ultg, g.upt && g.ultg ? `${g.upt} - ${g.ultg}` : '', g.nama])
    }
    // Also include ULTGs that don't have any GI yet
    for (const u of ultgList) {
      const hasGi = giList.some(g => g.upt === u.upt && g.ultg === u.nama)
      if (!hasGi) refRows.push([u.upt, u.nama, `${u.upt} - ${u.nama}`, ''])
    }
  } else if (ultgList.length > 0) {
    for (const u of ultgList) {
      refRows.push([u.upt, u.nama, `${u.upt} - ${u.nama}`, ''])
    }
  } else {
    for (const upt of hierarki.upt ?? []) {
      refRows.push([upt, '', '', ''])
    }
  }

  const pdkbList = hierarki.pdkb ?? []
  if (pdkbList.length > 0) {
    refRows.push([], ['DAFTAR UNIT PDKB TERDAFTAR (SELEVEL ULTG)'], ['UPT', 'PDKB', 'Format Gabungan (UPT - PDKB)'])
    for (const p of pdkbList) {
      refRows.push([p.upt, p.nama, `${p.upt} - ${p.nama}`])
    }
  }

  const ws2 = XLSX.utils.aoa_to_sheet(refRows)
  ws2['!cols'] = [{ wch: 24 }, { wch: 28 }, { wch: 42 }, { wch: 28 }]
  XLSX.utils.book_append_sheet(wb, ws2, 'Referensi Wilayah & Role')

  XLSX.writeFile(wb, 'template-import-user-respon.xlsx')
}

/** Generate and download a UTF-8 BOM CSV import template. */
export function downloadUserTemplateCsv(hierarki: Hierarki) {
  const escapeCsv = (v: string) => (/[",;\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const rows = [TEMPLATE_HEADERS, ...buildExampleRows(hierarki)]
  const csv = '\uFEFF' + rows.map(r => r.map(escapeCsv).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'template-import-user-respon.csv'
  a.click()
  URL.revokeObjectURL(url)
}
