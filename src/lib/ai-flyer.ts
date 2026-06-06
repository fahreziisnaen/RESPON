import { authHeaders } from './gangguan-api'
import type { LaporanPekerjaanFormData } from '../types'

const abs = (url: string) => (url.startsWith('http') ? url : `${window.location.origin}${url}`)

/**
 * Render flyer laporan pekerjaan secara DETERMINISTIK di server
 * (HTML/CSS + Puppeteer). Foto asli, teks, angka, dan layout 100% identik —
 * tidak ada AI image generation. Mengembalikan URL absolut PNG.
 */
export async function renderFlyer(form: LaporanPekerjaanFormData, recordId: number): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/flyer/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ ...form, recordId }),
    })
  } catch {
    throw new Error('Tidak bisa terhubung ke server. Cek koneksi.')
  }
  if (!res.ok) {
    const e = await res.json().catch(() => null) as { error?: string } | null
    if (e?.error) throw new Error(e.error)
    if (res.status === 404) throw new Error('Endpoint render belum tersedia. Backend perlu di-redeploy.')
    throw new Error(`Gagal membuat flyer (HTTP ${res.status}).`)
  }
  const data = await res.json().catch(() => null) as { url?: string } | null
  if (!data?.url) throw new Error('Server tidak mengembalikan gambar.')
  return abs(data.url)
}
