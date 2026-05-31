/**
 * Aturan penebalan untuk teks Analisa Operasional & Ringkasan Operasi.
 * Dipakai bersama oleh render layar (ui.tsx → AnalisaText/AnalisaBullets)
 * dan teks WhatsApp (boldifyWa) agar konsisten.
 *
 * Yang ditebalkan:
 *  - Nama peralatan  → teks setelah "pada …" sebelum "mencapai"/"sebesar"/"dengan"
 *  - Persentase      → mis. 36.1%, 34,5%
 *  - Tegangan (kV)   → mis. 149 kV, 147–149 kV
 *  - Suhu (°C)       → mis. 58°C, 62 °C
 *  - Status          → Normal/Waspada/Siaga/Alarm/Overload/Trip/Kritis (+ versi KAPITAL)
 *
 * Grup: 1=p1 "pada " · 2=nama · 3=p3 terminator · 4=persen · 5=kV · 6=°C · 7=status
 */
export const ANALISA_RE =
  /(pada\s+)(.+?)(\s+(?:mencapai|sebesar|dengan))|(\d+(?:[.,]\d+)?\s*%)|(\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*kV)|(\d+(?:[.,]\d+)?\s*°C)|(Trip\/Kritis|TRIP\/KRITIS|Normal|Waspada|Siaga|Alarm|Overload|Trip|Kritis|NORMAL|WASPADA|SIAGA|ALARM|OVERLOAD|TRIP|KRITIS)/g

/** Bungkus bagian penting dengan *bold* gaya WhatsApp. */
export function boldifyWa(text: string): string {
  return text.replace(ANALISA_RE, (full, p1, name, p3, pct, kv, degc, status) => {
    if (name !== undefined) return `${p1}*${name}*${p3}`
    if (pct !== undefined) return `*${pct}*`
    if (kv !== undefined) return `*${kv}*`
    if (degc !== undefined) return `*${degc}*`
    if (status !== undefined) return `*${status}*`
    return full
  })
}

/** Ubah array kalimat menjadi bullet list WhatsApp ("• " + bold). */
export function waBullets(lines: string[]): string {
  return lines.map(l => `• ${boldifyWa(l)}`).join('\n')
}
