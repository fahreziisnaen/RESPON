/**
 * Aturan penebalan untuk teks Analisa Operasional & Ringkasan Operasi.
 * Dipakai bersama oleh render layar (ui.tsx → AnalisaText/AnalisaBullets)
 * dan teks WhatsApp (boldifyWa) agar konsisten.
 *
 * Yang ditebalkan:
 *  - Nama peralatan  → teks setelah "pada …" sebelum "mencapai"/"sebesar"/"dengan"
 *  - Persentase      → mis. 36.1%, 34,5%
 *  - Daya (MW)       → mis. 0,1 MW, -121 MW
 *  - Suhu berlabel   → mis. OTI 105°C, WTI HV 62°C, WTI LV 49°C (label + nilai)
 *  - Tegangan (kV)   → mis. 149 kV, 147–149 kV
 *  - Suhu (°C)       → nilai °C polos, mis. 58°C
 *  - Status          → Normal/Waspada/Siaga/Alarm/Overload/Trip/Kritis (kapital & kecil)
 *
 * Grup: 1=p1 "pada " · 2=nama · 3=terminator · 4=persen · 5=MW · 6=suhu-berlabel · 7=kV · 8=°C · 9=status
 */
export const ANALISA_RE =
  /(\*[^*]+\*)|(pada\s+)(.+?)(\s+(?:mencapai|sebesar|dengan))|(-?\d+(?:[.,]\d+)?\s*%)|(-?\d+(?:[.,]\d+)?\s*MW)|((?:OTI|WTI HV|WTI LV)\s*-?\d+(?:[.,]\d+)?\s*°C)|(\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*kV)|(-?\d+(?:[.,]\d+)?\s*°C)|(Trip\/Kritis|TRIP\/KRITIS|Normal|Waspada|Siaga|Alarm|Overload|Trip|Kritis|NORMAL|WASPADA|SIAGA|ALARM|OVERLOAD|TRIP|KRITIS|normal|waspada|siaga|alarm|overload|trip|kritis)/g

/**
 * Bungkus bagian penting dengan *bold* gaya WhatsApp.
 * Grup: 1=*marked* · 2=p1"pada" · 3=nama · 4=term · 5=% · 6=MW · 7=suhu · 8=kV · 9=°C · 10=status
 */
export function boldifyWa(text: string): string {
  return text.replace(ANALISA_RE, (full, marked, p1, name, p3, pct, mw, suhu, kv, degc, status) => {
    if (marked !== undefined) return marked        // sudah *ditandai* — biarkan
    if (name  !== undefined) return `${p1}*${name}*${p3}`
    if (pct   !== undefined) return `*${pct}*`
    if (mw    !== undefined) return `*${mw}*`
    if (suhu  !== undefined) return `*${suhu}*`
    if (kv    !== undefined) return `*${kv}*`
    if (degc  !== undefined) return `*${degc}*`
    if (status !== undefined) return `*${status}*`
    return full
  })
}

/** Ubah array kalimat menjadi bullet list WhatsApp ("• " + bold). */
export function waBullets(lines: string[]): string {
  return lines.map(l => `• ${boldifyWa(l)}`).join('\n')
}
