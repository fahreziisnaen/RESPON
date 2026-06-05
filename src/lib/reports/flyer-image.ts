// Render elemen flyer (DOM) menjadi gambar PNG via browser headless di server,
// lalu unggah agar dapat URL absolut untuk dikirim ke WhatsApp sebagai image.
import { uploadWithProgress } from '../upload'

/** Lebar render flyer (px). Harus sama dengan lebar komponen <PekerjaanFlyer>. */
export const FLYER_WIDTH = 1024

async function inlineImages(clone: HTMLElement): Promise<void> {
  const imgs = Array.from(clone.querySelectorAll('img'))
  await Promise.all(imgs.map(async img => {
    const src = img.getAttribute('src')
    if (!src || src.startsWith('data:')) return
    const absUrl = src.startsWith('http') ? src : `${window.location.origin}${src}`
    try {
      const resp = await fetch(absUrl)
      const blob = await resp.blob()
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
      img.setAttribute('src', b64)
    } catch {
      img.setAttribute('src', absUrl)
    }
  }))
}

function getAuthHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('pln_auth_v2') ?? sessionStorage.getItem('pln_auth_v2')
    const token = raw ? (JSON.parse(raw) as { token?: string }).token : undefined
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch { return {} }
}

async function buildHtml(rootEl: HTMLElement): Promise<string> {
  const clone = rootEl.cloneNode(true) as HTMLElement
  await inlineImages(clone)
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: transparent; font-family: Arial, Helvetica, sans-serif; }
  </style>
</head>
<body>${clone.outerHTML}</body>
</html>`
}

/** Render flyer → PNG blob (lewat /api/reports/image). */
export async function renderFlyerBlob(
  rootEl: HTMLElement,
  width = FLYER_WIDTH,
): Promise<Blob> {
  const html = await buildHtml(rootEl)
  const resp = await fetch('/api/reports/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ html, width }),
  })
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: resp.statusText }))
    throw new Error(err.error ?? 'Gagal membuat gambar flyer')
  }
  return resp.blob()
}

/** Render flyer → PNG → unggah → kembalikan URL absolut (untuk gateway WA). */
export async function renderFlyerImageUrl(
  rootEl: HTMLElement,
  filename = 'flyer-pekerjaan.png',
  width = FLYER_WIDTH,
): Promise<string> {
  const blob = await renderFlyerBlob(rootEl, width)
  const file = new File([blob], filename, { type: 'image/png' })
  const url = await uploadWithProgress(file, () => {})
  return url.startsWith('http') ? url : `${window.location.origin}${url}`
}
