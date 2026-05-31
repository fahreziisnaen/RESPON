/**
 * Aturan penebalan untuk teks Analisa Operasional & Ringkasan Operasi.
 * Dipakai bersama oleh render layar (ui.tsx → AnalisaText/AnalisaBullets)
 * dan teks WhatsApp (boldifyWa) agar konsisten.
 *
 * Yang ditebalkan:
 *  - Nama peralatan  → teks setelah "pada …" sebelum "mencapai" / "sebesar"
 *  - Persentase      → mis. 36.1%, 34,5%
 *  - Status          → Normal/Waspada/Siaga/Alarm/Overload/Trip/Kritis (+ versi KAPITAL)
 */
export const ANALISA_RE =
  /(pada\s+)(.+?)(\s+(?:mencapai|sebesar))|(\d+(?:[.,]\d+)?\s*%)|(Trip\/Kritis|TRIP\/KRITIS|Normal|Waspada|Siaga|Alarm|Overload|Trip|Kritis|NORMAL|WASPADA|SIAGA|ALARM|OVERLOAD|TRIP|KRITIS)/g

/** Bungkus bagian penting dengan *bold* gaya WhatsApp. */
export function boldifyWa(text: string): string {
  return text.replace(ANALISA_RE, (full, p1, name, p3, pct, status) => {
    if (name !== undefined) return `${p1}*${name}*${p3}`
    if (pct !== undefined) return `*${pct}*`
    if (status !== undefined) return `*${status}*`
    return full
  })
}

/** Ubah array kalimat menjadi bullet list WhatsApp ("• " + bold). */
export function waBullets(lines: string[]): string {
  return lines.map(l => `• ${boldifyWa(l)}`).join('\n')
}
