import { authHeaders } from './gangguan-api'
import type { LaporanPekerjaanFormData } from '../types'

const POLL_INTERVAL = 4000          // jeda antar polling (ms)
const MAX_WAIT = 8 * 60 * 1000      // batas total tunggu (8 menit)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const abs = (url: string) => (url.startsWith('http') ? url : `${window.location.origin}${url}`)

export interface FlyerStatus {
  status: 'pending' | 'done' | 'error' | 'idle'
  stage?: string
  url?: string
  error?: string
}

/** Cek status job flyer untuk sebuah record (untuk resume setelah refresh). */
export async function checkAiFlyerStatus(recordId: number): Promise<FlyerStatus> {
  try {
    const r = await fetch(`/api/flyer/ai/status/${recordId}`, { headers: authHeaders() })
    if (!r.ok) return { status: 'idle' }
    return await r.json() as FlyerStatus
  } catch {
    return { status: 'idle' }
  }
}

/** Polling sampai job selesai/gagal. Mengembalikan URL absolut gambar. */
export async function pollAiFlyer(recordId: number, onStage?: (stage: string) => void): Promise<string> {
  const deadline = Date.now() + MAX_WAIT
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL)
    const s = await checkAiFlyerStatus(recordId)
    if (s.status === 'done' && s.url) return abs(s.url)
    if (s.status === 'error') throw new Error(s.error || 'Gagal membuat flyer.')
    if (s.status === 'idle') throw new Error('Job tidak ditemukan (mungkin server restart). Coba generate lagi.')
    onStage?.(s.stage || 'pending')
  }
  throw new Error('Waktu tunggu habis. Coba lagi atau turunkan kualitas di Pengaturan.')
}

/**
 * Mulai generate flyer untuk sebuah record lalu polling sampai selesai.
 * Job berjalan di server — kalau halaman di-refresh, panggil pollAiFlyer(recordId)
 * lagi untuk melanjutkan memantau proses yang sama.
 */
export async function generateAiFlyer(
  form: LaporanPekerjaanFormData,
  recordId: number,
  onStage?: (stage: string) => void,
): Promise<string> {
  onStage?.('starting')
  let startRes: Response
  try {
    startRes = await fetch('/api/flyer/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ ...form, recordId }),
    })
  } catch {
    throw new Error('Tidak bisa terhubung ke server. Cek koneksi.')
  }
  if (!startRes.ok) {
    const e = await startRes.json().catch(() => null) as { error?: string } | null
    if (e?.error) throw new Error(e.error)
    if (startRes.status === 404) throw new Error('Endpoint AI belum tersedia. Backend perlu di-redeploy.')
    throw new Error(`Gagal memulai generate (HTTP ${startRes.status}).`)
  }
  return pollAiFlyer(recordId, onStage)
}
