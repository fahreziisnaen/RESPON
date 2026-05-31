import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'

/**
 * Generate PDF dari elemen report. Tiap `.report-page` jadi 1 halaman A4.
 * Async & non-blocking; lapor progress per section.
 */
export async function generateReportPdf(
  rootEl: HTMLElement,
  filename: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const pages = Array.from(rootEl.querySelectorAll<HTMLElement>('.report-page'))
  if (!pages.length) throw new Error('Tidak ada konten report')

  const pdf = new jsPDF('p', 'mm', 'a4')
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 8
  const usableW = pageW - margin * 2
  const usableH = pageH - margin * 2

  for (let i = 0; i < pages.length; i++) {
    const canvas = await html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
    let renderW = usableW
    let renderH = (canvas.height * renderW) / canvas.width
    if (renderH > usableH) { renderH = usableH; renderW = (canvas.width * renderH) / canvas.height }
    const x = (pageW - renderW) / 2
    if (i > 0) pdf.addPage()
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', x, margin, renderW, renderH)
    onProgress?.(Math.round(((i + 1) / pages.length) * 100))
    // beri napas ke event loop agar UI tidak freeze
    await new Promise(r => setTimeout(r, 0))
  }

  pdf.save(filename)
}
