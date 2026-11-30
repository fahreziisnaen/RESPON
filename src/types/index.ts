export interface ArusNominalItem {
  id: string
  gi: string
  nama: string         // nama bay/penghantar
  arusNominal: string  // dalam Ampere
}

export interface InfoBanner {
  judul: string
  deskripsi: string
  url: string
  aktif: boolean
}

// ─── Hierarki UPT → ULTG / PDKB → GI ─────────────────────────
export interface UltgNode { nama: string; upt: string }                // ULTG, induk UPT
export interface PdkbNode { nama: string; upt: string }                // PDKB, selevel ULTG, induk UPT
export interface GiNode   { nama: string; upt: string; ultg: string }  // GI, referensi penuh (upt+ultg)
export interface Hierarki {
  upt:  string[]
  ultg: UltgNode[]
  pdkb?: PdkbNode[]
  gi:   GiNode[]
}

export interface DataMaster {
  jenisGangguan: string[]
  tujuan: string[]
  dispatcher: string[]
  indikasi: string[]
  lokasi: string[]        // DERIVE dari hierarki.gi (read-only, untuk kompat dropdown lama)
  tipeJaringan: string[]
  uptUltg: string[]       // DERIVE dari hierarki.ultg (read-only, untuk kompat)
  uptPdkb?: string[]      // DERIVE dari hierarki.pdkb (read-only)
  jenisAset: string[]
  statusGangguan: string[]
  ttd: string[]
  cc: string[]
  manuverTemplates: ManuverTemplate[]
  arusNominalPenghantar: ArusNominalItem[]
  infoBanner?: InfoBanner
  hierarki?: Hierarki
  hierarkiBackup?: Hierarki | null   // versi hierarki sebelumnya (untuk Pulihkan)
  reportThresholds?: ReportThresholds
}

export interface RelayItem {
  id: string
  name: string
  value: string
}

export interface FasaCounter {
  sebelum: string
  sesudah: string
}

export interface CounterData {
  r: FasaCounter
  s: FasaCounter
  t: FasaCounter
}

export interface IndikasiSectionData {
  id: string
  gi: string
  bay: string
  nomorArus?: string
  status?: string
  indikasiList: string
  relayList: RelayItem[]
  counterPmt?: CounterData
  counterLa?: CounterData
  fl: string
}

export type HistoryType = 'deklarasi' | 'laporan' | 'manuver' | 'jurnal_gangguan' | 'laporan_pekerjaan' | 'laporan_beban' | 'temuan' | 'briefing_pdkb'

export interface GangguanRecord {
  id: number
  created_at: string
  type: HistoryType
  jenis_deklarasi: string
  tanggal: string
  waktu: string
  lokasi: string
  jenis_gangguan: string
  nama?: string   // namaPekerjaan (hanya untuk list type=laporan_pekerjaan)
  data?: unknown
}

export interface DeklarasiFormData {
  jenisDeklarasi: string   // from jenisAset data master
  tanggal: string
  tujuan: string
  dispatcher: string
  jenisGangguan: string
  waktu: string
  keterangan: string
  // ── Penghantar / Kabel (two-endpoint) ──
  tipeJaringan: string
  dari: string
  ke: string
  nomorCircuit: string
  indikasiDari: string
  relayDari: string
  flDari: string
  sameIndikasi: boolean
  indikasiKe: string
  relayKe: string
  flKe: string
  // ── Aset tunggal (Trafo, IBT, GI, Bus, dll.) ──
  lokasiGI: string
  namaAset: string
  indikasiAset: string
  relayAset: string
  flAset: string
  // ── Penutup ──
  ttd: string
  cc: string
}

export interface LaporanSectionData {
  id: string
  jenis: 'trafo' | 'penghantar'
  jenisGangguan: string
  detailAset: string
  uptUltg: string
  waktu: string
  kronologi: string
  indikasiSections: IndikasiSectionData[]
  penyebab: string
  dampak: string
  tindakLanjut: string
  penormalan: string
  // backward compat — old saved records may have these
  tindakan?: string
  status?: string
}

export interface LaporanFormData {
  lokasi: string
  tanggal: string
  sections: LaporanSectionData[]
  lainLain: string
  keterangan?: string  // backward compat
}

export type TabType = 'deklarasi' | 'laporan' | 'riwayat' | 'manuver'

export type ManuverAksi = 'Masuk' | 'Lepas'
export type ManuverJenis = 'pembebasan' | 'penormalan' | 'perpanjangan_waktu'

/** Item langkah kerja + persentase (dipakai surat Perpanjangan Waktu). */
export interface LangkahKerjaItem {
  id: string
  langkah: string
  persentase: string
}

export interface ManuverStep {
  id: string
  namaAlat: string
  aksi: ManuverAksi
}

export interface ArusNominalNomor {
  nomor: string
  nilai: string
}

export interface ManuverTemplate {
  id: string
  nama: string
  gi: string
  steps: ManuverStep[]
  arusNominals?: ArusNominalNomor[]
  // jenis removed: steps = pembebasan order; penormalan = reversed + aksi flipped
}

export interface ManualStep {
  id: string
  namaAlat: string
  aksi: ManuverAksi
  waktu: string
}

export interface ManuverFormData {
  jenis: ManuverJenis
  gi: string
  tanggal: string
  pekerjaan: string
  pManuver: string
  pPekerjaan: string
  pK3: string
  dispatcher: string
  templateId: string
  nomorUrut: string
  penutup: string
  manualSteps: ManualStep[]
  photoUrls: string[]
  photoGridUrl: string
  // ── Perpanjangan Waktu (opsional; hanya saat jenis === 'perpanjangan_waktu') ──
  judulPekerjaan?: string        // mis. "Bay Trafo #1" (prefill: nama template + #nomor)
  waktuPerpanjangan?: string     // mis. "18.00"
  langkahKerja?: LangkahKerjaItem[]
  ttd?: string[]
  cc?: string[]
}

// ─── Jurnal Gangguan ─────────────────────────────────────────

export const JENIS_PERALATAN_JURNAL = [
  'Penghantar', 'Kabel', 'Trafo', 'IBT', 'GI', 'Bus', 'Reaktor', 'Kapasitor Bank',
] as const

export type JenisPeralatanJurnal = typeof JENIS_PERALATAN_JURNAL[number]

export interface CounterFasa {
  sebelum: string
  sesudah: string
}

export interface JurnalGangguanFormData {
  jenis:           JenisPeralatanJurnal
  gi:              string
  tanggal:         string
  waktu:           string
  bay:             string
  nomorArus:       string
  statusPmt:       string
  statusPmt2:      string
  annunciator:     string   // one item per line
  relayProteksi:   string   // free-form, preserved as-is per numbered relay
  faultLocatorKm:  string
  faultLocatorGi:  string
  pmtR:            CounterFasa
  pmtS:            CounterFasa
  pmtT:            CounterFasa
  laR:             CounterFasa
  laS:             CounterFasa
  laT:             CounterFasa
  cuaca:           string
  petugasPiket:    string
  nomorHp:         string
  photoUrls:       string[]
  photoGridUrl:    string
}

// ─── Laporan Pekerjaan ───────────────────────────────────────

export type LaporanTipe = 'harian' | 'kritikal'
export type BidangType = 'Harpro' | 'Hargi' | 'Harjar' | 'K3LKam'
export const BIDANG_LIST = ['Harpro', 'Hargi', 'Harjar', 'K3LKam'] as const

export interface PekerjaanItem {
  id: string
  pekerjaan: string
  persentase: string
  bidang: string
}

export interface LaporanPekerjaanFormData {
  tipe: LaporanTipe
  uptUltg: string
  bidangLaporan: string
  isPdkb?: boolean
  timestamp: string
  lokasi: string
  namaPekerjaan: string
  nomorWP: string
  nomorProcedure?: string
  nomorIk?: string
  waktuLaporan: string
  pPekerjaan: string
  pSupervisi: string
  pK3: string
  piketGi: string
  items: PekerjaanItem[]
  cuaca: string
  photoUrls: string[]
  photoGridUrl: string
  videoUrl?: string     // video opsional (ikut dikirim ke WA), seperti di Laporan Anomali
  keterangan: string
  aiFlyerUrl?: string   // URL flyer hasil render (disimpan agar persist)
  photoFrames?: PhotoFrame[]   // framing (zoom/geser) per foto, sejajar photoUrls saat render
  hideThumbs?: boolean   // sembunyikan foto pojok kanan-bawah (thumbs); note melebar ke area itu
}

// ─── Briefing PDKB ───────────────────────────────────────────

export interface BriefingPdkbFormData {
  upt: string
  subUnit: string
  lokasi: string
  tanggal: string
  judulSesi: string
  namaPekerjaan: string
  nomorProcedure: string
  nomorIk: string
  jam: string
  pPekerjaan: string
  pSupervisi: string
  pK3: string
  piketGi: string
  jumlahPersonil: string
  keterangan: string
  cuaca: string
  photoUrls: string[]
  photoGridUrl: string
  videoUrl?: string
}

/** Framing foto di flyer: s=zoom(≥1), x/y=geser (% dari frame). */
export interface PhotoFrame { s: number; x: number; y: number }

// ─── Jurnal Beban ────────────────────────────────────────────

export interface BusbarItem {
  id: string
  nama: string
  v1: string
  v2: string
  v3: string
}

export interface PengantarItem {
  id: string
  nama: string
  arus: string
  daya: string
  mvar: string
  persen: string
}

export interface TrafoBebanItem {
  id: string
  nama: string
  arus: string
  daya: string
  mvar: string
  persen: string
  tegSekunder: string
}

export interface SuhuTrafoItem {
  id: string
  nama: string
  suhu1: string
  suhu2: string
  suhu3: string
}

export interface JurnalBebanFormData {
  lokasi: string
  tanggal: string
  jam: string
  busbar: BusbarItem[]
  penghantar: PengantarItem[]
  anotherBay: PengantarItem[]
  trafo: TrafoBebanItem[]
  suhuTrafo: SuhuTrafoItem[]
  cuaca: string
  instalasi: string
  pekHariIni: string[]
  pekBesok: string[]
  piketGi: string
  noHp: string
}

export type UserRole = 'superadmin' | 'admin_ultg' | 'admin_gi' | 'admin_pdkb'

export interface UserRecord {
  id: number
  username: string
  role: UserRole
  full_name: string
  jabatan:   string
  no_induk:  string
  no_hp:     string
  avatar:    string
  gi:        string
  ultg:      string
  totp_enabled?: boolean
  created_at: string
}

// ─── Temuan Anomali ──────────────────────────────────────────

export interface TemuanItem {
  id: string
  text: string
  selesai: boolean
}

export interface TemuanFormData {
  uptUltg: string
  lokasi: string
  tanggal: string
  jam: string
  temuan: string
  tindakLanjut: TemuanItem[]
  cuaca: string
  petugasGi: string
  noHpPetugas: string
  photoUrls: string[]
  photoGridUrl: string
  videoUrl: string
  keterangan: string
}

// ─── WA Gateway ──────────────────────────────────────────────

/** URL of the running WA gateway instance */
export interface GatewayConfig {
  url: string        // e.g. "http://192.168.1.10:3000"
  apiKey: string     // Bearer token / x-api-key
  from: string       // instance name e.g. "wa1" (optional, leave empty for default)
}

export type RecipientType = 'alias' | 'contact' | 'group'

/** A saved destination entry in localStorage */
export interface GatewayRecipient {
  id: string            // internal uuid (UI only)
  name: string          // display label e.g. "Dispatcher UP2B"
  destination: string   // WA Gateway `id` field: alias, phone number, or group JID
  type: RecipientType
  lokasi: string[]      // GI yang bisa akses — kosong = global (semua user)
}

/** Result from /send-message */
export interface WaSendResult {
  success: boolean
  jobId?: string
  message?: string
  destination?: string
  type?: string
  sentFrom?: string
  error?: string
}

/** Per-recipient send outcome (UI state) */
export interface SendOutcome {
  recipient: GatewayRecipient
  result: WaSendResult | null
  status: 'pending' | 'sending' | 'done' | 'error'
}

// ─── Report (Jurnal Beban) ───────────────────────────────────

export type ReportPeriode = 'weekly' | 'monthly'

/** Status 4-level untuk pewarnaan */
export type StatusLevel = 'normal' | 'waspada' | 'alarm' | 'trip'

/** Threshold report — angka batas (default di lib/reports/thresholds.ts) */
export interface ReportThresholds {
  penghantar: { waspada: number; alarm: number; trip: number } // % (SPLN 17:2014)
  trafo:      { waspada: number; alarm: number; trip: number } // %
  kapasitor:  { waspada: number; alarm: number; trip: number } // % (IEC — 80/100/130)
  teganganPct: { normalLo: number; normalHi: number; waspadaLo: number; waspadaHi: number } // % nominal
  oti:  { waspada: number; alarm: number; trip: number }    // °C
  wti:  { waspada: number; alarm: number; trip: number }    // °C
}

/** Satu record beban terparse dari API report */
export interface ReportBebanRecord {
  id: number
  tanggal: string
  waktu: string
  sesi: 'pagi' | 'malam' | null
  busbar:     { nama: string; v1: number; v2: number; v3: number }[]
  penghantar: { nama: string; arus: number; daya: number; mvar: number; persen: number }[]
  anotherBay: { nama: string; arus: number; daya: number; mvar: number; persen: number }[]
  trafo:      { nama: string; arus: number; daya: number; mvar: number; persen: number; tegSekunder: number }[]
  suhuTrafo:  { nama: string; oti: number; wtiHv: number; wtiLv: number }[]
  cuaca: string
  instalasi: string
  pekHariIni: string[]
  pekBesok: string[]
  piketGi: string
  noHp: string
}

export interface ReportFilter {
  gi: string
  periode: ReportPeriode
  from: string   // yyyy-MM-dd
  to: string     // yyyy-MM-dd
}
