import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { DeklarasiFormData, LaporanFormData, IndikasiSectionData } from '../types'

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

const formatRelayLines = (relayText: string): string => {
  const lines = relayText.split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.length) return '-'
  return lines.map(l => `*${l}*`).join('\n')
}

const formatIndikasiBlock = (items: string[]): string => {
  const filtered = items.filter(Boolean)
  return filtered.length ? filtered.join('\n') : '-'
}

export const generateDeklarasi = (data: DeklarasiFormData): string => {
  const {
    tanggal, tujuan, dispatcher, jenisGangguan,
    tipeJaringan, dari, ke, nomorCircuit, waktu,
    indikasiDari, relayDari, flDari,
    sameIndikasi, indikasiKe, relayKe, flKe,
    keterangan,
  } = data

  const penghantar = `${tipeJaringan} ${dari}-${ke}#${nomorCircuit}`
  const bayDari = `${ke}#${nomorCircuit}`
  const bayKe = `${dari}#${nomorCircuit}`

  const effIndikasiKe = sameIndikasi ? indikasiDari : indikasiKe
  const effRelayKe = sameIndikasi ? relayDari : relayKe
  const effFlKe = sameIndikasi ? flDari : flKe

  const relayDariFmt = formatRelayLines(relayDari)
  const relayKeFmt = formatRelayLines(effRelayKe)

  return `A. Deklarasi gangguan :

Deklarasi Gangguan penghantar
${formatIndonesianDate(tanggal)}

Deklarasi gangguan
Yth. ${tujuan}
${dispatcher}

Sehubungan dengan gangguan ${jenisGangguan}
${penghantar} pada pukul ${waktu} WIB,
GI ${dari} bay ${bayDari}:

Indikasi:

${formatIndikasiBlock(indikasiDari)}

Relay:

${relayDariFmt}

FL

${flDari ? flDari + ' km' : '-'}

GI ${ke} bay ${bayKe}:

Indikasi:

${formatIndikasiBlock(effIndikasiKe)}

Relay:

${relayKeFmt}

FL

${effFlKe ? effFlKe + ' km' : '-'}

Keterangan :
Analisa awal: ${keterangan || 'Proses Investigasi'}`
}

const renderIndikasiSection = (sec: IndikasiSectionData): string => {
  const indikasiLines = sec.indikasiList.filter(Boolean).map(i => `  - ${i}`).join('\n')
  const relayLines = sec.relayList
    .filter(r => r.name.trim())
    .map(r => `    - *${r.name}*${r.value ? ': ' + r.value : ''}`)
    .join('\n')

  return `• GI ${sec.gi} bay ${sec.bay}:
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
