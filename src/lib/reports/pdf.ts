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
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0 10px; background: #fff; font-family: Arial, Helvetica, sans-serif; }
    .report-cover {
      page-break-after: always; break-after: page;
      height: 297mm;
      display: flex !important; flex-direction: column !important;
      align-items: center !important; justify-content: center !important;
      padding: 40px !important;
    }
    .report-section { break-inside: avoid; page-break-inside: avoid; }
  </style>
</head>
<body>${clone.outerHTML}</body>
</html>`
}

async function fetchPdf(html: string, filename: string): Promise<Blob> {
  const resp = await fetch('/api/reports/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ html, filename }),
  })
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: resp.statusText }))
    throw new Error(err.error ?? 'Gagal membuat PDF')
  }
  return resp.blob()
}

export async function generateReportPdf(
  rootEl: HTMLElement,
  filename: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  onProgress?.(20)
  const html = await buildHtml(rootEl)
  onProgress?.(40)
  const blob = await fetchPdf(html, filename)
  onProgress?.(95)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  onProgress?.(100)
}

export async function generateReportPdfBlob(
  rootEl: HTMLElement,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  onProgress?.(20)
  const html = await buildHtml(rootEl)
  onProgress?.(40)
  const blob = await fetchPdf(html, 'laporan.pdf')
  onProgress?.(100)
  return blob
}
