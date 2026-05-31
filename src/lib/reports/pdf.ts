import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'

/**
 * Generate PDF:
 *  - `.report-cover` → halaman 1 (sendiri, di-tengah)
 *  - `.report-section` → mengalir mulai halaman 2, dipadatkan beberapa section per halaman,
 *    pindah halaman hanya bila section berikutnya tidak muat.
 * Async & non-blocking; lapor progress.
 */
async function buildReportPdf(
  rootEl: HTMLElement,
  onProgress?: (percent: number) => void,
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4')
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 10
  const usableW = pageW - margin * 2
  const usableH = pageH - margin * 2
  const gap = 5

  const cover = rootEl.querySelector<HTMLElement>('.report-cover')
  const sections = Array.from(rootEl.querySelectorAll<HTMLElement>('.report-section'))
  const total = (cover ? 1 : 0) + sections.length
  let done = 0
  const tick = () => { done++; onProgress?.(Math.round((done / total) * 100)) }

  const snap = async (el: HTMLElement) => {
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
    return { img: canvas.toDataURL('image/jpeg', 0.95), ratio: canvas.height / canvas.width }
  }

  // ── Cover = halaman 1 (di-tengah vertikal) ──
  if (cover) {
    const { img, ratio } = await snap(cover)
    let w = usableW, h = w * ratio
    if (h > usableH) { h = usableH; w = h / ratio }
    const x = (pageW - w) / 2
    const y = Math.max(margin, (pageH - h) / 2)
    pdf.addImage(img, 'JPEG', x, y, w, h)
    tick()
    await new Promise(r => setTimeout(r, 0))
  }

  // ── Sections mengalir mulai halaman 2 ──
  let y = margin
  let started = false
  for (const sec of sections) {
    const { img, ratio } = await snap(sec)
    let w = usableW
    let h = w * ratio
    // section terlalu tinggi utk 1 halaman → kecilkan agar muat
    if (h > usableH) { h = usableH; w = h / ratio }

    if (!started) {
      pdf.addPage(); y = margin; started = true
    } else if (y + h > pageH - margin) {
      pdf.addPage(); y = margin
    }
    const x = (pageW - w) / 2
    pdf.addImage(img, 'JPEG', x, y, w, h)
    y += h + gap
    tick()
    await new Promise(r => setTimeout(r, 0))
  }

  return pdf
}

/** Generate PDF lalu unduh ke perangkat. */
export async function generateReportPdf(
  rootEl: HTMLElement,
  filename: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const pdf = await buildReportPdf(rootEl, onProgress)
  pdf.save(filename)
}

/** Generate PDF dan kembalikan sebagai Blob (untuk diunggah / dikirim ke WhatsApp). */
export async function generateReportPdfBlob(
  rootEl: HTMLElement,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const pdf = await buildReportPdf(rootEl, onProgress)
  return pdf.output('blob')
}
