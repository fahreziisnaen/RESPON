import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { DeklarasiFormData, LaporanFormData, IndikasiSectionData, ManuverFormData, ManuverTemplate, JurnalGangguanFormData, CounterFasa, LaporanPekerjaanFormData, JurnalBebanFormData } from '../types'

export const formatIndonesianDate = (dateStr: string): string => {
  if (!dateStr) return '—'
  try {
    const date = parseISO(dateStr)
    return format(date, 'EEEE, d MMMM yyyy', { locale: idLocale })
  } catch {
    return dateStr
  }
}

const ROMAWI: Record<number, string> = {
  1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V',
  6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X',
}

export const toRomawi = (n: number): string => ROMAWI[n] ?? String(n)

// Converts plain text (1 line = 1 item) to blockquote lines
const blockquoteText = (text: string): string => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  return lines.length ? lines.map(l => `> ${l}`).join('\n') : '> -'
}

const blockquoteFL = (fl: string): string => fl.trim() ? `> ${fl.trim()} km` : '> -'

// Aset yang pakai form dua-endpoint (GI Dari ↔ GI Ke)
export const TWO_ENDPOINT_ASSETS = ['Gangguan Penghantar', 'Gangguan Kabel']

function generateFooter(ttd: string, cc: string): string {
  const ttdLine = ttd.trim() ? `\n\nTTD\n${ttd.trim()}` : ''
  const ccLines = cc.split('\n').map(l => l.trim()).filter(Boolean)
  const ccSection = ccLines.length ? `\n\nCC :\n${ccLines.join('\n')}` : ''
  return `\n\nDemikian disampaikan, mohon maaf atas gangguan yang terjadi.${ttdLine}${ccSection}`
}

export const generateDeklarasi = (data: DeklarasiFormData): string => {
  return TWO_ENDPOINT_ASSETS.includes(data.jenisDeklarasi)
    ? generateDeklarasiPenghantar(data)
    : generateDeklarasiAset(data)
}

function generateDeklarasiPenghantar(data: DeklarasiFormData): string {
  const {
    jenisDeklarasi, tanggal, tujuan, dispatcher, jenisGangguan,
    tipeJaringan, dari, ke, nomorCircuit, waktu,
    indikasiDari, relayDari, flDari,
    sameIndikasi, indikasiKe, relayKe, flKe,
    keterangan,
  } = data

  const asetType = jenisDeklarasi.replace(/^Gangguan\s+/i, '')
  const penghantar = `${tipeJaringan} ${dari}-${ke}#${nomorCircuit}`
  const bayDari = `${ke}#${nomorCircuit}`
  const bayKe = `${dari}#${nomorCircuit}`

  const effIndikasiKe = sameIndikasi ? indikasiDari : indikasiKe
  const effRelayKe = sameIndikasi ? relayDari : relayKe
  const effFlKe = sameIndikasi ? flDari : flKe

  return `Deklarasi Gangguan ${asetType}
${formatIndonesianDate(tanggal)}

Deklarasi gangguan
Yth. ${tujuan}
${dispatcher}

Sehubungan dengan gangguan ${jenisGangguan} ${penghantar} pada pukul ${waktu} WIB,
${dari} bay ${bayDari}:

• Indikasi:
${blockquoteText(indikasiDari)}

• Relay:
${blockquoteText(relayDari)}
• FL
${blockquoteFL(flDari)}

${ke} bay ${bayKe}:

• Indikasi:
${blockquoteText(effIndikasiKe)}

• Relay:
${blockquoteText(effRelayKe)}
• FL
${blockquoteFL(effFlKe)}

Analisa awal: ${keterangan || 'Proses Investigasi'}${generateFooter(data.ttd, data.cc)}`
}

function generateDeklarasiAset(data: DeklarasiFormData): string {
  const {
    jenisDeklarasi, tanggal, tujuan, dispatcher, jenisGangguan,
    waktu, lokasiGI, namaAset, indikasiAset, relayAset, flAset, keterangan,
  } = data

  const asetType = jenisDeklarasi.replace(/^Gangguan\s+/i, '')
  const flLine = flAset.trim() ? `\n• FL\n${blockquoteFL(flAset)}` : ''

  return `Deklarasi Gangguan ${asetType}
${formatIndonesianDate(tanggal)}

Deklarasi gangguan
Yth. ${tujuan}
${dispatcher}

Sehubungan dengan gangguan ${jenisGangguan} ${namaAset} pada pukul ${waktu} WIB,
${lokasiGI}:

• Indikasi:
${blockquoteText(indikasiAset)}

• Relay:
${blockquoteText(relayAset)}${flLine}

Analisa awal: ${keterangan || 'Proses Investigasi'}${generateFooter(data.ttd, data.cc)}`
}

const renderIndikasiSection = (sec: IndikasiSectionData): string => {
  const indikasiLines = sec.indikasiList.split('\n').map(l => l.trim()).filter(Boolean).map(i => `  - ${i}`).join('\n')
  const relayLines = sec.relayList
    .filter(r => r.name.trim())
    .map(r => `    - *${r.name}*${r.value ? ': ' + r.value : ''}`)
    .join('\n')

  return `• ${sec.gi} bay ${sec.bay}:
${indikasiLines || '  - -'}${relayLines ? '\n  - Relay:\n' + relayLines : ''}${sec.fl ? '\n  - FL: ' + sec.fl + ' km' : ''}`
}

export const generateLaporan = (data: LaporanFormData): string => {
  const { lokasi, tanggal, sections, keterangan } = data

  const sectionsText = sections.map((sec, idx) => {
    const indikasiText = sec.indikasiSections
      .filter(s => s.gi.trim())
      .map(renderIndikasiSection)
      .join('\n\n')

    return `${toRomawi(idx + 1)}. ${sec.jenisGangguan}
${sec.detailAset}
${sec.uptUltg}

Kronologi Gangguan
Pukul ${sec.waktu} WIB ${sec.kronologi}

Indikasi dan Relay
${indikasiText || '-'}

Tindakan
${sec.tindakan || '-'}

Status: ${sec.status}`
  }).join('\n\n' + '─'.repeat(40) + '\n\n')

  return `Laporan Gangguan ${lokasi}
${formatIndonesianDate(tanggal)}

${sectionsText}${keterangan ? '\n\nKeterangan:\n' + keterangan : ''}

Demikian Kami Laporkan.
Semoga instalasi dan sistem senantiasa aman dan danal.
Aamin 🤲`
}

export const generateManuver = (
  data: ManuverFormData,
  template: ManuverTemplate,
  stepWaktu: string[],
  manualWaktu: string[] = [],
): string => {
  const isPenormalan = data.jenis === 'penormalan'
  const jenisLabel = isPenormalan ? 'Penormalan Tegangan' : 'Pembebasan Tegangan'
  const dateStr = data.tanggal
    ? format(parseISO(data.tanggal), 'd MMMM yyyy')
    : '—'

  // Pembebasan = as-is (Lepas); Penormalan = reversed + Masuk
  const effectiveSteps = isPenormalan
    ? [...template.steps].reverse()
    : template.steps
  const aksi = isPenormalan ? 'Masuk' : 'Lepas'
  const emoji = isPenormalan ? '🔴' : '🟢'

  const stepsText = effectiveSteps.map((step, i) => {
    const waktu = stepWaktu[i]?.trim() || '--:--'
    return `${emoji} ${waktu}  ${step.namaAlat} ${aksi}`
  }).join('\n')

  const activeManual = (data.manualSteps ?? []).filter(s => s.enabled && s.namaAlat.trim())
  const manualText = activeManual.length
    ? '\n\n📝 Langkah Tambahan:\n' + activeManual.map((s, i) => {
        const emo = s.aksi === 'Masuk' ? '🔴' : '🟢'
        const wkt = manualWaktu[i]?.trim() || '--:--'
        return `${emo} ${wkt}  ${s.namaAlat} ${s.aksi}`
      }).join('\n')
    : ''

  const namaTemplate = [template.nama, data.nomorUrut].filter(Boolean).join(' ')

  return `⚡ Jurnal Manuver ${jenisLabel} ${data.gi}
📅 ${dateStr}
${'─'.repeat(30)}

📋 Pekerjaan:
${data.pekerjaan || '—'}

👥 Personil:
   🔧 P. Manuver: ${data.pManuver || '—'}
   📌 P. Pekerjaan: ${data.pPekerjaan || '—'}
   🦺 P. K3: ${data.pK3 || '—'}
   📡 Dispatcher: ${data.dispatcher || '—'}

🔄 ${namaTemplate}:
${stepsText}${manualText}

${data.penutup || '—'}`
}

// ─── Jurnal Gangguan ─────────────────────────────────────────

function formatTanggalJurnal(dateStr: string): string {
  if (!dateStr) return '—'
  try {
    const [y, m, d] = dateStr.split('-')
    return `${d}/${m}/${y}`
  } catch { return dateStr }
}

function counterLine(label: string, f: CounterFasa): string {
  const a = parseInt(f.sebelum || '0', 10)
  const b = parseInt(f.sesudah || '0', 10)
  const diff = b - a
  const indicator = diff > 0
    ? `🔺 +${diff}`
    : diff < 0
    ? `🔽 ${diff}`
    : '➖ tetap'
  const before = f.sebelum || '—'
  const after  = f.sesudah || '—'
  return `   ${label} : ${before} → ${after}  ${indicator}`
}

export function generateJurnalGangguan(d: JurnalGangguanFormData): string {
  const divider = '────────────────────────────────'

  // Annunciator — number each non-empty line
  const annLines = d.annunciator.split('\n').map(l => l.trim()).filter(Boolean)
  const annBlock = annLines.length
    ? annLines.map((l, i) => `   ${i + 1}. ${l}`).join('\n')
    : '   —'

  // Relay proteksi — preserve raw text, just indent lines that don't start with a number or dash
  const relayRaw = d.relayProteksi.trim()
  const relayBlock = relayRaw
    ? relayRaw.split('\n').map(l => {
        const t = l.trim()
        if (!t) return ''
        // lines starting with a digit = numbered relay, lines with '-' = sub-item
        return /^\d/.test(t) ? `   ${t}` : t
      }).join('\n')
    : '   —'

  const faultBlock = d.faultLocatorKm.trim()
    ? `📡 FAULT LOCATOR\n   📍 ${d.faultLocatorKm} km dari GI ${d.faultLocatorGi || d.gi}`
    : ''

  const lines = [
    `⚡ JURNAL GANGGUAN ${d.jenis.toUpperCase()} ⚡`,
    divider,
    `🏭 ${d.gi || '—'}`,
    divider,
    '',
    `📅 Tanggal  : ${formatTanggalJurnal(d.tanggal)}`,
    `🕐 Waktu    : ${d.waktu || '—'}`,
    `📌 Bay      : ${d.bay || '—'}`,
    '',
    `🔌 STATUS PERALATAN`,
    `   • PMT 150 kV : ${d.statusPmt || '—'}`,
    '',
    `🔔 INDIKASI ANNUNCIATOR`,
    annBlock,
    '',
    `🛡️ INDIKASI RELAY PROTEKSI`,
    relayBlock,
  ]

  if (faultBlock) {
    lines.push('', faultBlock)
  }

  lines.push(
    '',
    `🔢 COUNTER PMT`,
    counterLine('Fasa R', d.pmtR),
    counterLine('Fasa S', d.pmtS),
    counterLine('Fasa T', d.pmtT),
    '',
    `⚡ COUNTER LA`,
    counterLine('Fasa R', d.laR),
    counterLine('Fasa S', d.laS),
    counterLine('Fasa T', d.laT),
    '',
    `🌤️ Kondisi Cuaca : ${d.cuaca || '—'}`,
  )

  if (d.petugasPiket || d.nomorHp) {
    lines.push(
      '',
      `👤 Petugas Piket : ${d.petugasPiket || '—'}`,
      `📱 No. HP        : ${d.nomorHp || '—'}`,
    )
  }

  return lines.join('\n')
}

// ─── Laporan Pekerjaan ───────────────────────────────────────

export function generateLaporanPekerjaan(d: LaporanPekerjaanFormData): string {
  // Header: ULTG mode has UPT/ULTG/BID lines; admin GI mode just shows GI name
  let header: string
  if (d.uptUltg) {
    const [uptPart = '', ultgPart = ''] = d.uptUltg.split(' - ')
    const uptLine  = uptPart.trim().toUpperCase()
    const ultgLine = ultgPart.trim().toUpperCase()
    const bidLine  = d.bidangLaporan ? `BID. ${d.bidangLaporan.toUpperCase()}` : ''
    header = [uptLine, ultgLine, bidLine].filter(Boolean).join('\n')
  } else {
    // Admin GI — just the GI name
    header = d.lokasi ? `GI ${d.lokasi.toUpperCase()}` : '—'
  }

  const progressLines = d.items
    .filter(item => item.pekerjaan.trim())
    .map((item, idx) => {
      const persen = String(item.persentase).trim()
      const suffix = persen === '100' ? ' ✅' : persen ? ` *${persen}%*` : ''
      return `${idx + 1}. ${item.pekerjaan}${suffix}`
    }).join('\n')

  return `${header}
${d.timestamp || '—'}

Pekerjaan : ${d.namaPekerjaan.trim() || '—'}

Progress :
${progressLines || '—'}

Note : ${d.keterangan.trim() ? '\n' + d.keterangan.trim() : ''}

Cuaca : ${d.cuaca.trim() || '—'}

Alhamdulilah pekerjaan aman dan lancar. Semoga kondisi sistem dan peralatan senantiasa aman dan andal.`
}

// ─── Jurnal Beban ────────────────────────────────────────────

export function generateJurnalBeban(d: JurnalBebanFormData): string {
  let dateStr = '—'
  if (d.tanggal) {
    try { dateStr = format(parseISO(d.tanggal), 'd MMMM yyyy', { locale: idLocale }) }
    catch { dateStr = d.tanggal }
  }
  const jamStr = d.jam || '--:--'
  const header = `Laporan Beban GI ${d.tegangan} ${(d.lokasi || '—').toUpperCase()}`

  const busbarLines = d.busbar.filter(b => b.nama.trim())
    .map(b => `${b.nama} | ${b.v1} kV | ${b.v2} kV | ${b.v3} kV`).join('\n')

  const pengantarLines = d.penghantar.filter(p => p.nama.trim())
    .map(p => `${p.nama} | ${p.arus} A | ${p.daya} MW | ${p.mvar} MVAR | ${p.persen}%`).join('\n')

  const trafoLines = d.trafo.filter(t => t.nama.trim())
    .map(t => `${t.nama} | ${t.arus} A | ${t.daya} MW | ${t.mvar} MVAR | ${t.persen}% | ${t.tegSekunder} kV`).join('\n')

  const suhuLines = d.suhuTrafo.filter(s => s.nama.trim())
    .map(s => `${s.nama} | ${s.suhu1}°C | ${s.suhu2}°C | ${s.suhu3}°C`).join('\n')

  return [
    header,
    `${dateStr} | Jam ${jamStr} WIB`,
    '',
    'Tegangan Busbar',
    busbarLines || '—',
    '',
    'Beban Penghantar & SC',
    pengantarLines || '—',
    '',
    'Beban Trafo',
    trafoLines || '—',
    '',
    'Suhu Trafo',
    suhuLines || '—',
    '',
    `Cuaca : ${d.cuaca || '—'}`,
    `Instalasi : ${d.instalasi || '—'}`,
    '',
    `Pek Hari ini : ${d.pekHariIni || 'Tidak Ada'}`,
    `Pek Besok : ${d.pekBesok || 'Tidak Ada'}`,
    `Piket GI : ${d.piketGi || '—'}`,
    `No HP : ${d.noHp || '—'}`,
  ].join('\n')
}
