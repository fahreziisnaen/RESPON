import { authHeaders } from './gangguan-api'
import type { LaporanPekerjaanFormData } from '../types'

/** Minta server membuat flyer via OpenAI (gpt-image-1) → kembalikan URL absolut gambar. */
export async function generateAiFlyer(form: LaporanPekerjaanFormData): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/flyer/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(form),
    })
  } catch {
    throw new Error('Tidak bisa terhubung ke server. Cek koneksi.')
  }
  if (!res.ok) {
    // Coba ambil pesan error JSON dari server; kalau bukan JSON (mis. 404 HTML), beri petunjuk
    const e = await res.json().catch(() => null) as { error?: string } | null
    if (e?.error) throw new Error(e.error)
    if (res.status === 404) {
      throw new Error('Endpoint AI belum tersedia. Backend perlu di-redeploy: docker compose up -d --build api')
    }
    throw new Error(`Gagal membuat flyer (HTTP ${res.status}).`)
  }
  const data = await res.json() as { url: string }
  return data.url.startsWith('http') ? data.url : `${window.location.origin}${data.url}`
}
