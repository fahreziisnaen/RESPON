import { authHeaders } from './gangguan-api'
import type { LaporanPekerjaanFormData } from '../types'

/** Minta server membuat flyer via OpenAI (gpt-image-1) → kembalikan URL absolut gambar. */
export async function generateAiFlyer(form: LaporanPekerjaanFormData): Promise<string> {
  const res = await fetch('/api/flyer/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(form),
  })
  if (!res.ok) {
    const e = await res.json().catch(() => ({} as { error?: string }))
    throw new Error(e.error || 'Gagal membuat flyer dengan AI')
  }
  const data = await res.json() as { url: string }
  return data.url.startsWith('http') ? data.url : `${window.location.origin}${data.url}`
}
