import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { DeklarasiFormData, LaporanFormData, IndikasiSectionData, ManuverFormData, ManuverTemplate, JurnalGangguanFormData, CounterFasa, LaporanPekerjaanFormData, JurnalBebanFormData, TemuanFormData, BriefingPdkbFormData } from '../types'

/** Header baku semua pesan WhatsApp RESPON (ditaruh di awal tiap format). */
export const WA_HEADER = '*RESPON*\n_Rekap Evaluasi Sistem & Pelaporan Operasional_\n\n'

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
  const ttdLine = ttd.trim() ? `\n\n*TTD*\n${ttd.trim()}` : ''
  const ccLines = cc.split('\n').map(l => l.trim()).filter(Boolean)
  const ccSection = ccLines.length ? `\n\n*CC :*\n${ccLines.join('\n')}` : ''
  return `\n\nDemikian disampaikan, mohon maaf atas gangguan yang terjadi.${ttdLine}${ccSection}`
}

export const generateDeklarasi = (data: DeklarasiFormData): string => {
  const body = TWO_ENDPOINT_ASSETS.includes(data.jenisDeklarasi)
    ? generateDeklarasiPenghantar(data)
    : generateDeklarasiAset(data)
  return WA_HEADER + body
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

  return `⚠️ *Deklarasi Gangguan ${asetType}*
${formatIndonesianDate(tanggal)}

*Deklarasi gangguan*
Yth. ${tujuan}
${dispatcher}

Sehubungan dengan gangguan ${jenisGangguan} ${penghantar} pada pukul ${waktu} WIB,
*📍 ${dari}* bay ${bayDari}:

*• Indikasi:*
${blockquoteText(indikasiDari)}

*• Relay:*
${blockquoteText(relayDari)}
• FL
${blockquoteFL(flDari)}

*📍 ${ke}* bay ${bayKe}:

*• Indikasi:*
${blockquoteText(effIndikasiKe)}

*• Relay:*
${blockquoteText(effRelayKe)}
• FL
${blockquoteFL(effFlKe)}

*🔍 Analisa awal:* ${keterangan || 'Proses Investigasi'}${generateFooter(data.ttd, data.cc)}`
}

function generateDeklarasiAset(data: DeklarasiFormData): string {
  const {
    jenisDeklarasi, tanggal, tujuan, dispatcher, jenisGangguan,
    waktu, lokasiGI, namaAset, indikasiAset, relayAset, flAset, keterangan,
  } = data

  const asetType = jenisDeklarasi.replace(/^Gangguan\s+/i, '')
  const flLine = flAset.trim() ? `\n• FL\n${blockquoteFL(flAset)}` : ''

  return `⚠️ *Deklarasi Gangguan ${asetType}*
${formatIndonesianDate(tanggal)}

*Deklarasi gangguan*
Yth. ${tujuan}
${dispatcher}

Sehubungan dengan gangguan ${jenisGangguan} ${namaAset} pada pukul ${waktu} WIB,
*📍 ${lokasiGI}:*

*• Indikasi:*
${blockquoteText(indikasiAset)}

*• Relay:*
${blockquoteText(relayAset)}${flLine}

*🔍 Analisa awal:* ${keterangan || 'Proses Investigasi'}${generateFooter(data.ttd, data.cc)}`
}

const renderIndikasiLaporan = (sec: IndikasiSectionData, _isPenghantar: boolean): string => {
  const parts: string[] = []

  if (sec.gi || sec.bay) {
    const nomorStr = sec.nomorArus ? ` *${sec.nomorArus}*` : ''
    parts.push(`*${sec.gi}${sec.bay ? ` ${sec.bay}` : ''}*${nomorStr}`)
  }
  if (sec.status) parts.push(`Status : ${sec.status}`)

  const annLines = sec.indikasiList.split('\n').map(l => l.trim()).filter(Boolean)
  if (annLines.length) {
    parts.push(`Indikasi Annunciator :\n${annLines.map(l => `- ${l}`).join('\n')}`)
  }

  const validRelays = sec.relayList.filter(r => r.name.trim())
  for (const r of validRelays) {
    const valLines = r.value.split('\n').map(l => l.trim()).filter(Boolean)
    const valText = valLines.length ? `\n${valLines.map(l => `- ${l}`).join('\n')}` : ''
    parts.push(`Indikasi Relay ${r.name} :${valText}`)
  }

  const fmtCounter = (c: unknown): string => {
    if (!c) return ''
    if (typeof c === 'string') return c
    const cd = c as { r?: { sebelum?: string; sesudah?: string }; s?: { sebelum?: string; sesudah?: string }; t?: { sebelum?: string; sesudah?: string } }
    return (['r', 's', 't'] as const).flatMap(k => {
      const f = cd[k]; if (!f?.sebelum && !f?.sesudah) return []
      const diff = parseInt(f.sesudah || '0') - parseInt(f.sebelum || '0')
      const sign = diff > 0 ? `+${diff}` : `${diff}`
      return [`${k.toUpperCase()}: ${f.sebelum} → ${f.sesudah} (${sign})`]
    }).join(' / ')
  }
  const pmtStr = fmtCounter(sec.counterPmt)
  const laStr = fmtCounter(sec.counterLa)
  if (pmtStr) parts.push(`Counter PMT : ${pmtStr}`)
  if (laStr) parts.push(`Counter LA : ${laStr}`)
  if (sec.fl) parts.push(`FL : ${sec.fl} km`)

  return parts.join('\n\n')
}

export const generateLaporan = (data: LaporanFormData): string => {
  const { lokasi, tanggal, sections } = data
  const lainLain = data.lainLain ?? data.keterangan ?? ''

  const sectionsText = sections.map((sec, idx) => {
    const isPenghantar = sec.jenis === 'penghantar'

    const kronologiLines = (sec.kronologi || '').split('\n').map(l => l.trim()).filter(Boolean)
    const kronologiText = kronologiLines.length > 1
      ? `* Pukul ${sec.waktu} WIB, ${kronologiLines[0]}\n${kronologiLines.slice(1).map(l => `* ${l}`).join('\n')}`
      : `Pukul ${sec.waktu} WIB ${kronologiLines[0] ?? ''}`

    const indikasiText = sec.indikasiSections
      .filter(s => s.gi.trim() || s.status || s.indikasiList.trim())
      .map(s => renderIndikasiLaporan(s, isPenghantar))
      .join('\n\n')

    const penyebab = sec.penyebab || '-'
    const dampak = sec.dampak || '-'
    const tindakLanjut = sec.tindakLanjut || sec.tindakan || '-'
    const penormalan = sec.penormalan || '-'

    return `*⚡ ${toRomawi(idx + 1)}. Gangguan ${sec.jenisGangguan}*
${sec.detailAset}
${sec.uptUltg}

*🕐 1. Kronologi Gangguan*
${kronologiText}

*🔍 2. Indikasi dan Relai*
${indikasiText || '-'}

*🔎 3. Penyebab Gangguan*
${penyebab}

*⚠️ 4. Dampak Gangguan*
${dampak}

*🔧 5. Tindak Lanjut Gangguan*
${tindakLanjut}

*✅ 6. Penormalan*
${penormalan}`
  }).join('\n\n' + '─'.repeat(34) + '\n\n')

  const lainLainText = `*📝 ${toRomawi(sections.length + 1)}. Lain-Lain*\n${lainLain || '* Nihil'}`

  return `${WA_HEADER}*📋 Laporan Gangguan ${lokasi}*
${formatIndonesianDate(tanggal)}

${sectionsText}

${lainLainText}

Demikian Kami Laporkan.
Semoga instalasi dan sistem senantiasa aman dan andal.
Aamin 🤲`
}

export const generateManuver = (
  data: ManuverFormData,
  template: ManuverTemplate,
  stepWaktu: string[],
  stepNameOverrides?: (string | null)[],
): string => {
  const isPenormalan = data.jenis === 'penormalan'
  const jenisLabel = isPenormalan ? 'Penormalan Tegangan' : 'Pembebasan Tegangan'
  const dateStr = data.tanggal
    ? format(parseISO(data.tanggal), 'd MMMM yyyy')
    : '—'

  const effectiveSteps = isPenormalan
    ? [...template.steps].reverse()
    : template.steps

  const aksiLabel = isPenormalan ? 'Masuk' : 'Lepas'
  const emoji = isPenormalan ? '🔴' : '🟢'

  const stepsText = effectiveSteps.map((step, i) => {
    const waktu = stepWaktu[i]?.trim() || '--:--'
    const namaAlat = stepNameOverrides?.[i] ?? step.namaAlat
    return `${emoji} ${waktu}  ${namaAlat} ${aksiLabel}`
  }).join('\n')

  const activeManual = (data.manualSteps ?? []).filter(s => s.namaAlat.trim())
  const manualText = activeManual.length
    ? '\n\n*📝 Langkah Tambahan:*\n' + activeManual.map(s => {
      const emo = s.aksi === 'Masuk' ? '🔴' : '🟢'
      const wkt = s.waktu?.trim() || '--:--'
      return `${emo} ${wkt}  ${s.namaAlat} ${s.aksi}`
    }).join('\n')
    : ''

  const namaTemplate = [template.nama, data.nomorUrut].filter(Boolean).join(' ')

  return `${WA_HEADER}*⚡ Jurnal Manuver ${jenisLabel} ${data.gi}*
📅 ${dateStr}
${'─'.repeat(30)}

*📋 Pekerjaan:*
${data.pekerjaan || '—'}

*👥 Personil:*
   🔧 P. Manuver: ${data.pManuver || '—'}
   👷 P. Pekerjaan: ${data.pPekerjaan || '—'}
   🦺 P. K3: ${data.pK3 || '—'}
   📡 Dispatcher: ${data.dispatcher || '—'}

*🔄 ${namaTemplate}:*
${stepsText}${manualText}

${data.penutup || '—'}`
}

/**
 * Surat Permohonan Perpanjangan Waktu Padam — format surat resmi ke Dispatcher UP2B.
 * Judul = "{judulPekerjaan} {gi}", langkah kerja + persentase, waktu perpanjangan, TTD, CC.
 */
export const generatePerpanjanganWaktu = (d: ManuverFormData): string => {
  const judul = [d.judulPekerjaan?.trim(), d.gi?.trim()].filter(Boolean).join(' ') || '—'
  const dateStr = d.tanggal ? formatIndonesianDate(d.tanggal) : '—'
  const langkah = (d.langkahKerja ?? []).filter(l => l.langkah.trim())
  const langkahText = langkah.length
    ? langkah.map(l => {
      const p = l.persentase?.trim()
      const suffix = p === '100' ? ' ✅' : p ? ` 🔄 *${p}%*` : ''
      return `• ${l.langkah.trim()}${suffix}`
    }).join('\n')
    : '• —'
  // Frasa waktu: bila perpanjangan melewati hari (tanggal > tanggal surat), sertakan tanggalnya.
  // Mendukung datetime-local ("YYYY-MM-DDTHH:MM") maupun format jam lama ("HH:MM").
  const waktuFrasa = (() => {
    const v = d.waktuPerpanjangan?.trim() || ''
    if (!v) return 'pukul — WIB'
    if (v.includes('T')) {
      const [datePart, timePart] = v.split('T')
      const jam = (timePart || '').slice(0, 5)
      if (datePart && d.tanggal && datePart > d.tanggal) {
        return `${formatIndonesianDate(datePart)} pukul ${jam} WIB`
      }
      return `pukul ${jam} WIB`
    }
    return `pukul ${v} WIB`
  })()
  const ttd = (d.ttd ?? []).map(s => s.trim()).filter(Boolean)
  const cc = (d.cc ?? []).map(s => s.trim()).filter(Boolean)
  const ttdText = ttd.length ? ttd.map(s => `• ${s}`).join('\n') : '• —'
  const ccBlock = cc.length ? `\n\n📨 *CC :*\n${cc.map(s => `• ${s}`).join('\n')}` : ''

  return `${WA_HEADER}📩 *Permohonan Perpanjangan Waktu Padam*

Yth.
Dispatcher UP2B Jawa Timur
MUP2B Jawa Timur

*📌 Perihal :* Permohonan Perpanjangan Waktu Padam *${judul}*

📅 ${dateStr}

Sehubungan dengan pelaksanaan pekerjaan pada *${judul}* sebagai berikut:

${langkahText}

Dengan mempertimbangkan progres pekerjaan yang masih berlangsung, kami memohon perpanjangan waktu padam hingga ⏰ *${waktuFrasa}* agar seluruh pekerjaan dapat diselesaikan dengan aman dan sesuai standar.

Kami mohon maaf atas keterlambatan penyelesaian pekerjaan ini. Demikian yang dapat kami sampaikan, atas perhatian dan kerja samanya kami ucapkan terima kasih. 🙏

Hormat kami,

✍️ *TTD :*
${ttdText}${ccBlock}`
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
  const after = f.sesudah || '—'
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
    `*⚡ JURNAL GANGGUAN ${d.jenis.toUpperCase()} ⚡*`,
    divider,
    `🏭 *${d.gi || '—'}*`,
    divider,
    '',
    `*📅 Tanggal :* ${formatTanggalJurnal(d.tanggal)}`,
    `*🕐 Waktu :* ${d.waktu || '—'}`,
    `*📌 Bay :* ${d.bay || '—'}${d.nomorArus ? ` ${d.nomorArus}` : ''}`,
    '',
    `*🔌 Status Peralatan*`,
    ...(() => {
      const m = /(\d+)\/(\d+)\s*kV/i.exec(d.bay)
      const s = /(\d+\s*kV)/i.exec(d.bay)
      if (m) return [
        `   • PMT ${m[1]} kV : ${d.statusPmt || '—'}`,
        `   • PMT ${m[2]} kV : ${d.statusPmt2 || '—'}`,
      ]
      return [`   • PMT ${s?.[1] ?? ''} : ${d.statusPmt || '—'}`]
    })(),
    '',
    `*🔔 Indikasi Annunciator*`,
    annBlock,
    '',
    `*🛡️ Indikasi Relay Proteksi*`,
    relayBlock,
  ]

  if (faultBlock) {
    lines.push('', faultBlock)
  }

  lines.push(
    '',
    `*🔢 Counter PMT*`,
    counterLine('Fasa R', d.pmtR),
    counterLine('Fasa S', d.pmtS),
    counterLine('Fasa T', d.pmtT),
    '',
    `*⚡ Counter LA*`,
    counterLine('Fasa R', d.laR),
    counterLine('Fasa S', d.laS),
    counterLine('Fasa T', d.laT),
    '',
    `*🌤️ Kondisi Cuaca* : ${d.cuaca || '—'}`,
  )

  if (d.petugasPiket || d.nomorHp) {
    lines.push(
      '',
      `*👤 Petugas Piket* : ${d.petugasPiket || '—'}`,
      `📱 No. HP        : ${d.nomorHp || '—'}`,
    )
  }

  return WA_HEADER + lines.join('\n')
}

// ─── Laporan Pekerjaan ───────────────────────────────────────

export function generateLaporanPekerjaan(d: LaporanPekerjaanFormData): string {
  let header: string
  if (d.isPdkb) {
    const [uptPart = '', subPart = ''] = d.uptUltg.split(' - ')
    const uptLine = uptPart.trim() ? `*${uptPart.trim().toUpperCase()}*` : ''
    const subLine = `*${(subPart.trim() || 'PDKB JARINGAN').toUpperCase()}*`
    const locLine = d.lokasi ? `*${d.lokasi.toUpperCase()}*` : ''
    header = [uptLine, subLine, locLine].filter(Boolean).join('\n')
  } else if (d.uptUltg) {
    const [uptPart = '', ultgPart = ''] = d.uptUltg.split(' - ')
    const uptLine = `*${uptPart.trim().toUpperCase()}*`
    const ultgLine = `*${ultgPart.trim().toUpperCase()}*`
    // admin_ultg: show bidang; admin_gi: show GI lokasi
    const thirdLine = d.bidangLaporan
      ? `*BID. ${d.bidangLaporan.toUpperCase()}*`
      : d.lokasi ? `*${d.lokasi.toUpperCase()}*` : ''
    header = [uptLine, ultgLine, thirdLine].filter(Boolean).join('\n')
  } else {
    header = d.lokasi ? `*${d.lokasi.toUpperCase()}*` : '—'
  }

  const validItems = d.items.filter(item => item.pekerjaan.trim())
  const progressLines = validItems
    .map((item, idx) => {
      const persen = String(item.persentase).trim()
      const suffix = persen === '100' ? ' ✅' : persen ? ` 🔄 *${persen}%*` : ''
      return `${idx + 1}. ${item.pekerjaan}${suffix}`
    }).join('\n')

  const totalPersen = validItems.length > 0
    ? Math.round(validItems.reduce((s, i) => s + Number(i.persentase || 0), 0) / validItems.length)
    : 0
  const totalLine = validItems.length > 0 ? `*📈 Total Progress : ${totalPersen}%*` : ''

  const personilLines = [
    `   👷 P. Pekerjaan: ${d.pPekerjaan?.trim() || '—'}`,
    `   👔 P. Supervisi: ${d.pSupervisi?.trim() || '—'}`,
    `   🦺 P. K3: ${d.pK3?.trim() || '—'}`,
    `   🏭 Piket GI: ${d.piketGi?.trim() || '—'}`,
  ].join('\n')

  const pdkbDocsBlock = (d.isPdkb || d.nomorProcedure?.trim() || d.nomorIk?.trim())
    ? `\n*📄 No Procedure :* ${d.nomorProcedure?.trim() || '—'}\n*📄 No IK :* ${d.nomorIk?.trim() || '—'}`
    : ''

  return `${WA_HEADER}${header}
${d.timestamp ? (/^\d{4}-\d{2}-\d{2}$/.test(d.timestamp) ? format(new Date(d.timestamp + 'T00:00:00'), "EEEE, d MMMM yyyy", { locale: idLocale }) : d.timestamp) : '—'}

*🔧 Pekerjaan :* ${d.namaPekerjaan.trim() || '—'}

*📄 No WP :* ${d.nomorWP?.trim() || '—'}${pdkbDocsBlock}

*🕐 Jam :* ${d.waktuLaporan?.trim() ? d.waktuLaporan.trim() + ' WIB' : '—'}

*👥 Personil:*
${personilLines}
${totalLine ? `\n${totalLine}\n` : ''}
*📊 Progress :*
${progressLines || '—'}

*📝 Note :* ${d.keterangan.trim() ? '\n' + d.keterangan.trim() : '—'}

*🌤️ Kondisi Cuaca :* ${d.cuaca.trim() || '—'}

${totalPersen >= 100 ? 'Alhamdulilah pekerjaan aman dan lancar.' : 'Semoga pekerjaan berjalan aman & lancar.\nAamiin 🤲'}`
}

// ─── Laporan Briefing PDKB ───────────────────────────────────

export function generateBriefingPdkb(d: BriefingPdkbFormData): string {
  const uptLine = `*${(d.upt?.trim() || 'UPT SURABAYA').toUpperCase()}*`
  const subUnitLine = `*${(d.subUnit?.trim() || 'PDKB JARINGAN').toUpperCase()}*`
  const dateStr = d.tanggal
    ? (/^\d{4}-\d{2}-\d{2}$/.test(d.tanggal)
      ? format(new Date(d.tanggal + 'T00:00:00'), 'EEEE, d MMMM yyyy', { locale: idLocale })
      : d.tanggal)
    : '—'
  const sessionTitle = d.judulSesi?.trim() || `Tailgate Session PDKB ${d.upt?.trim() || 'UPT'}`

  const personilLines = [
    `   👷 P. Pekerjaan: ${d.pPekerjaan?.trim() || '—'}`,
    `   👔 P. Supervisi: ${d.pSupervisi?.trim() || '—'}`,
    `   🦺 P. K3: ${d.pK3?.trim() || '—'}`,
    `   🏭 Piket GI: ${d.piketGi?.trim() || '—'}`,
  ].join('\n')

  const jml = d.jumlahPersonil?.trim() ? ` ${d.jumlahPersonil.trim()}` : ''
  const noteVal = d.keterangan?.trim() ? `\n${d.keterangan.trim()}` : ''

  return `${WA_HEADER}${uptLine}
${subUnitLine}
${dateStr}

*${sessionTitle}*

*🔧 Pekerjaan :* ${d.namaPekerjaan.trim() || '—'}

*📄 No Procedure :* ${d.nomorProcedure?.trim() || '—'}
*📄 No IK :* ${d.nomorIk?.trim() || '—'}

*🕐 Jam :* ${d.jam?.trim() ? d.jam.trim() + ' WIB' : '—'}

*👥 Personil:*
${personilLines}

*Jumlah Personil :*${jml}

*📝 Note :*${noteVal}

*🌤️ Kondisi Cuaca :* ${d.cuaca?.trim() || '—'}

Semoga pekerjaan berjalan dengan aman, lancar dan selamat ... Aamiin 🤲
Demikian terima kasih. 🙏🏼`
}

// ─── Jurnal Beban ────────────────────────────────────────────

export function generateJurnalBeban(d: JurnalBebanFormData): string {
  let dateStr = '—'
  if (d.tanggal) {
    try { dateStr = format(parseISO(d.tanggal), 'd MMMM yyyy', { locale: idLocale }) }
    catch { dateStr = d.tanggal }
  }
  const jamStr = d.jam || '--:--'
  const header = `*Jurnal Beban ${(d.lokasi || '—').toUpperCase()}*`

  const busbarLines = d.busbar.filter(b => b.nama.trim())
    .map(b => `${b.nama} | ${b.v1} kV | ${b.v2} kV | ${b.v3} kV`).join('\n')

  const pengantarLines = d.penghantar.filter(p => p.nama.trim())
    .map(p => `${p.nama} | ${p.arus} A | ${p.daya} MW | ${p.mvar} MVAR | *${p.persen}%*`).join('\n')

  const anotherBayLines = (d.anotherBay ?? []).filter((p: { nama: string }) => p.nama.trim())
    .map((p: { nama: string; arus: string; daya: string; mvar: string; persen: string }) =>
      `${p.nama} | ${p.arus} A | ${p.daya} MW | ${p.mvar} MVAR | *${p.persen}%*`).join('\n')

  const trafoLines = d.trafo.filter(t => t.nama.trim())
    .map(t => `${t.nama} | ${t.arus} A | ${t.daya} MW | ${t.mvar} MVAR | *${t.persen}%* | ${t.tegSekunder} kV`).join('\n')

  const suhuLines = d.suhuTrafo.filter(s => s.nama.trim())
    .map(s => `${s.nama} | OTI: ${s.suhu1}°C | WTI HV: ${s.suhu2}°C | WTI LV: ${s.suhu3}°C`).join('\n')

  return WA_HEADER + [
    header,
    `📅 ${dateStr} | 🕐 Jam ${jamStr} WIB`,
    '',
    '*⚡ Tegangan Busbar*',
    busbarLines || '—',
    '',
    '*🔌 Beban Penghantar*',
    pengantarLines || '—',
    '',
    ...(anotherBayLines ? ['*⚡ Beban Another Bay*', anotherBayLines, ''] : []),
    '',
    '*🔋 Beban Trafo*',
    trafoLines || '—',
    '',
    '*🌡️ Suhu Trafo*',
    suhuLines || '—',
    '',
    `*🌤️ Kondisi Cuaca :* ${d.cuaca || '—'}`,
    `*🏭 Instalasi :* ${d.instalasi || '—'}`,
    '',
    '*🔧 Pekerjaan Hari Ini :*',
    ...(d.pekHariIni.filter(s => s.trim()).length > 0
      ? d.pekHariIni.filter(s => s.trim()).map(s => `- ${s}`)
      : ['- Tidak Ada']),
    '*📋 Pekerjaan Besok :*',
    ...(d.pekBesok.filter(s => s.trim()).length > 0
      ? d.pekBesok.filter(s => s.trim()).map(s => `- ${s}`)
      : ['- Tidak Ada']),
    `*👤 Petugas Piket GI :*`,
    `${d.piketGi || '—'} | ${d.noHp || '—'}`,
  ].join('\n')
}

// ─── Temuan Anomali ──────────────────────────────────────────

export function generateTemuan(d: TemuanFormData): string {
  let header = ''
  if (d.uptUltg) {
    const [upt = '', ultg = ''] = d.uptUltg.split(' - ')
    const lines = [
      upt.trim() ? `*${upt.trim().toUpperCase()}*` : '',
      ultg.trim() ? `*${ultg.trim().toUpperCase()}*` : '',
      d.lokasi ? `*${d.lokasi.toUpperCase()}*` : '',
    ].filter(Boolean)
    header = lines.join('\n')
  } else {
    header = d.lokasi ? `*${d.lokasi.toUpperCase()}*` : '—'
  }

  const dateStr = d.tanggal
    ? (/^\d{4}-\d{2}-\d{2}$/.test(d.tanggal)
      ? format(new Date(d.tanggal + 'T00:00:00'), 'EEEE, d MMMM yyyy', { locale: idLocale })
      : d.tanggal)
    : '—'

  const validItems = d.tindakLanjut.filter(i => i.text.trim())
  const tindakLanjutLines = validItems.length > 0
    ? validItems.map((item, idx) => `${idx + 1}. ${item.text.trim()}${item.selesai ? ' ✅' : ''}`)
      .join('\n')
    : '—'

  const allDone = validItems.length > 0 && validItems.every(i => i.selesai)
  const penutup = allDone
    ? 'Alhamdulillah pekerjaan perbaikan anomali hari ini diberikan kelancaran dan kemudahan, aman peralatan dan personil'
    : 'Semoga pekerjaan perbaikan anomali diberikan kelancaran dan kemudahan, aman peralatan dan personil. Aamiin 🤲🏻'

  const petugasLine = (d.petugasGi || d.noHpPetugas)
    ? `\n*👤 Petugas GI :* ${d.petugasGi || '—'} | ${d.noHpPetugas || '—'}`
    : ''

  const keteranganBlock = d.keterangan?.trim()
    ? `\n\n*📝 Keterangan :*\n${d.keterangan.trim()}`
    : ''

  return `${WA_HEADER}${header}

📅 ${dateStr}
🕐 Jam ${d.jam || '—'} WIB

*🔍 Temuan :*
${d.temuan.trim() || '—'}

*🔧 Tindak Lanjut:*
${tindakLanjutLines}${keteranganBlock}

*🌤️ Kondisi Cuaca :* ${d.cuaca || '—'}${petugasLine}

${penutup}`
}
