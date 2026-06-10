import { useState, useRef, useMemo, useEffect } from 'react'
import { format, subDays, startOfMonth } from 'date-fns'
import { FileBarChart, Download, Loader2, CalendarDays, Database, ClipboardList, Send, Sparkles, RefreshCw, WifiOff, Minimize2, Maximize2 } from 'lucide-react'
import type { ReportPeriode, ReportBebanRecord, ReportThresholds, GiNode } from '../types'
import { renderBebanFlyer, type BebanFlyerData } from '../lib/beban-flyer'
import { Button } from './ui/Button'
import { SearchableSelect } from './ui/SearchableSelect'
import { fetchReportBeban, fetchReportBebanBatch } from '../lib/report-api'
import { computeReport, type ReportComputed } from '../lib/reports/compute'
import { DEFAULT_THRESHOLDS } from '../lib/reports/thresholds'
import { computeRekap, generateRekapNarrative, generateRekapRecommendations, generateRekapDailyWaMessage, type RekapData } from '../lib/reports/rekap'
import { generateNarrative } from '../lib/reports/narrative'
import { generateRecommendations } from '../lib/reports/recommendation'
import { generateReportPdf, generateReportPdfBlob } from '../lib/reports/pdf'
import { generateDailyRingkasan, generateDailyWaMessage, sesiLabel, fmtJam } from '../lib/reports/daily'
import { waBullets } from '../lib/reports/format'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { ReportDocument } from './report/ReportDocument'
import { RekapDocument } from './report/RekapDocument'
import { DailyDocument, DailyDetailDocument, type DailyItem } from './report/DailyDocument'
import { DetailAllDocument, type DetailItem } from './report/DetailAllDocument'
import { PekerjaanFlyerReport } from './report/PekerjaanFlyerReport'
import { GlobalSldDiagram, fetchGlobalGis, type GiFlow } from './AliranDayaPage'
import { authHeaders } from '../lib/gangguan-api'
import { fmtDateLong } from './report/ui'

interface ReportPageProps {
  giOptions: string[]
  lockedGi?: string
  scopeName?: string   // nama ULTG/UPT untuk rekap (default "Semua GI")
  uptName?: string     // nama UPT (untuk cover rekap/detail)
  ultgName?: string    // nama ULTG (untuk cover rekap/detail)
  giMeta?: GiNode[]    // hierarki GI → {upt, ultg} untuk turunkan UPT/ULTG dari GI yang dilaporkan
  thresholds?: ReportThresholds
  gatewayOnline?: boolean | null
  gatewayConfigured?: boolean
  onSendViaGateway?: (message: string, imageUrl?: string, videoUrl?: string, documentUrl?: string, fileName?: string) => void
}

type ReportMode = 'per-gi' | 'rekap' | 'detail-all'
type ReportKind = 'harian' | 'periodik'

interface SingleData { computed: ReportComputed; narrative: string[]; recommendations: string[] }

type Result =
  | { kind: 'per-gi'; gi: string; data: SingleData }
  | { kind: 'rekap'; rekap: RekapData; narrative: string[]; recommendations: string[] }
  | { kind: 'detail-all'; items: DetailItem[] }
  | { kind: 'daily'; gi: string; tanggal: string; records: ReportBebanRecord[]; recommendations: string[] }
  | { kind: 'daily-rekap'; tanggal: string; waktu?: string; rekap: RekapData; aliran: { masuk: number; keluar: number; trafo: number }; narrative: string[]; recommendations: string[] }
  | { kind: 'daily-detail'; tanggal: string; items: DailyItem[] }

function buildSingle(gi: string, records: ReportBebanRecord[], thr: ReportThresholds): SingleData {
  const computed = computeReport(records, gi, thr)
  return { computed, narrative: generateNarrative(computed), recommendations: generateRecommendations(computed) }
}

/** Record representatif per GI: cocok jam representatif, jika tidak ambil yang terakhir. */
function pickRep(records: ReportBebanRecord[], waktuRep?: string): ReportBebanRecord | undefined {
  if (!records.length) return undefined
  if (waktuRep) { const m = records.find(r => (r.waktu || '').slice(0, 5) === waktuRep); if (m) return m }
  return [...records].sort((a, b) => (a.waktu || '').localeCompare(b.waktu || ''))[records.length - 1]
}

/**
 * Total aliran daya snapshot lintas GI untuk flyer: per GI ambil 1 record representatif.
 * Konvensi MW penghantar: − = MASUK (dari transmisi), + = KELUAR (ke transmisi).
 * Trafo = total daya ke distribusi (magnitudo).
 */
function computeAliranTotals(batch: { gi: string; records: ReportBebanRecord[] }[], waktuRep?: string) {
  let masuk = 0, keluar = 0, trafo = 0
  for (const { records } of batch) {
    const rep = pickRep(records, waktuRep)
    if (!rep) continue
    for (const p of rep.penghantar) {
      const d = Number(p.daya) || 0
      if (d < 0) masuk += -d; else keluar += d
    }
    for (const t of rep.trafo) trafo += Math.abs(Number(t.daya) || 0)
  }
  const r1 = (n: number) => Math.round(n * 10) / 10
  return { masuk: r1(masuk), keluar: r1(keluar), trafo: r1(trafo) }
}

const inputCls = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors'

export function ReportPage({ giOptions, lockedGi, scopeName = 'Semua GI', uptName, ultgName, giMeta, thresholds, gatewayOnline, gatewayConfigured, onSendViaGateway }: ReportPageProps) {
  const thr = thresholds ?? DEFAULT_THRESHOLDS
  const today = format(new Date(), 'yyyy-MM-dd')
  const multiAllowed = giOptions.length > 1
  const [category, setCategory] = useState<'beban' | 'pekerjaan'>('beban')
  const [reportKind, setReportKind] = useState<ReportKind>('harian')
  const [mode, setMode] = useState<ReportMode>('per-gi')
  const [gi, setGi] = useState(lockedGi ?? giOptions[0] ?? '')
  const [periode, setPeriode] = useState<ReportPeriode>('weekly')
  const [from, setFrom] = useState(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
  const [to, setTo] = useState(today)
  const [tanggalHarian, setTanggalHarian] = useState(today)
  const [sesiFilter, setSesiFilter] = useState<'semua' | 'pagi' | 'malam'>('semua')

  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [waPreparing, setWaPreparing] = useState(false)
  const [waPhase, setWaPhase] = useState<'pdf' | 'upload' | 'opening'>('pdf')
  const [flyerUrl, setFlyerUrl] = useState<string | null>(null)
  const [flyerBusy, setFlyerBusy] = useState(false)
  const [flyerErr, setFlyerErr] = useState('')
  const [attachPdf, setAttachPdf] = useState(true)
  const [attachMp4, setAttachMp4] = useState(false)
  const [rekapSending, setRekapSending] = useState(false)
  const [rekapPhase, setRekapPhase] = useState<'pdf' | 'mp4' | 'flyer' | 'opening'>('flyer')
  const sldHiddenRef = useRef<HTMLDivElement>(null)
  const [reportSldGis, setReportSldGis] = useState<GiFlow[]>([])   // SLD utk tanggal report (sumber MP4)

  // Ambil data SLD untuk tanggal report — endpoint yang SAMA dgn halaman Aliran Daya
  // (filter tanggal), agar grafik MP4 identik dengan tampilan Aliran Daya tanggal itu.
  useEffect(() => {
    if (result?.kind !== 'daily-rekap') { setReportSldGis([]); return }
    let alive = true
    fetchGlobalGis(result.tanggal).then(gis => { if (alive) setReportSldGis(gis) }).catch(() => { if (alive) setReportSldGis([]) })
    return () => { alive = false }
  }, [result])

  const docRef = useRef<HTMLDivElement>(null)
  const previewOuterRef = useRef<HTMLDivElement>(null)
  const [previewScale, setPreviewScale] = useState(1)
  const [previewOpen, setPreviewOpen] = useState(true)   // preview PDF bisa di-minimize

  useEffect(() => {
    const el = previewOuterRef.current
    if (!el) return
    const obs = new ResizeObserver(([entry]) => {
      const availW = entry.contentRect.width - 32  // kurangi padding p-4 (16px × 2)
      setPreviewScale(Math.min(1, availW / 794))
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [result])

  const periodeLabel = periode === 'weekly' ? 'Mingguan' : 'Bulanan'

  // Nama file PDF sesuai jenis laporan
  const pdfFileName = useMemo(() => {
    if (reportKind === 'harian') {
      const tag = mode === 'per-gi' ? gi : mode === 'rekap' ? `Rekap_${scopeName}` : `Detail_${scopeName}`
      return `Jurnal_Beban_Harian_${tag.replace(/\s+/g, '_')}_${tanggalHarian}.pdf`
    }
    const tag = mode === 'per-gi' ? gi : mode === 'rekap' ? `Rekap_${scopeName}` : `Detail_${scopeName}`
    return `Laporan_Beban_${tag.replace(/\s+/g, '_')}_${from}_sd_${to}.pdf`
  }, [reportKind, mode, gi, scopeName, from, to, tanggalHarian])

  // Teks WhatsApp — Periodik: dari Analisa Operasional · Harian: dari Ringkasan Operasi
  const waMessage = useMemo(() => {
    if (!result) return ''
    if (result.kind === 'daily') {
      return generateDailyWaMessage(result.gi, result.tanggal, result.records, thr, ultgName, result.recommendations, uptName)
    }
    if (result.kind === 'daily-rekap') {
      return generateRekapDailyWaMessage(result.rekap, result.tanggal, result.recommendations, scopeName, ultgName, result.waktu)
    }
    if (result.kind === 'daily-detail') {
      const body = result.items.map(it => {
        const sesi = it.records.map(rec => `_${sesiLabel(rec)}${rec.waktu ? ` ${fmtJam(rec.waktu)} WIB` : ''}:_\n${waBullets(generateDailyRingkasan(rec, it.gi, thr))}`).join('\n\n')
        return `*${it.gi}*\n${sesi}`
      }).join('\n\n')
      return `*JURNAL BEBAN HARIAN — ${scopeName}*\n📅 ${fmtDateLong(result.tanggal)}\n\n${body}\n\n📎 Detail tabel lengkap ada pada PDF terlampir.`
    }
    const head = (scope: string) =>
      `*LAPORAN BEBAN — ${scope}*\n📅 Periode ${periodeLabel}: ${from} s/d ${to}`
    const footer = '\n\n📎 Laporan lengkap (grafik & tabel) ada pada PDF terlampir.'
    if (result.kind === 'per-gi') {
      const rec = result.data.recommendations
      const rekomStr = rec.length ? `\n\n*Rekomendasi:*\n${waBullets(rec)}` : ''
      return `${head(result.gi)}\n\n*Analisa Operasional:*\n${waBullets(result.data.narrative)}${rekomStr}${footer}`
    }
    if (result.kind === 'rekap') {
      const rekomStr = result.recommendations.length ? `\n\n*Rekomendasi:*\n${waBullets(result.recommendations)}` : ''
      return `${head(`Rekap ${scopeName}`)}\n\n*Analisa Operasional:*\n${waBullets(result.narrative)}${rekomStr}${footer}`
    }
    const body = result.items.map(it => {
      const rekomStr = it.recommendations.length ? `\n*Rekomendasi:*\n${waBullets(it.recommendations)}` : ''
      return `*${it.gi}*\n${waBullets(it.narrative)}${rekomStr}`
    }).join('\n\n')
    return `${head(`Detail ${scopeName}`)}\n\n*Analisa Operasional per GI:*\n${body}${footer}`
  }, [result, periodeLabel, from, to, scopeName, thr])

  const setPeriodeAndRange = (p: ReportPeriode) => {
    setPeriode(p)
    if (p === 'weekly') setFrom(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
    else setFrom(format(startOfMonth(new Date()), 'yyyy-MM-dd'))
    setTo(today)
  }

  const handleGenerate = async () => {
    setError(''); setResult(null); setLoading(true); setFlyerUrl(null); setFlyerErr('')
    try {
      if (reportKind === 'harian') {
        const filterSesi = <T extends { sesi: 'pagi' | 'malam' | null }>(recs: T[]) =>
          sesiFilter === 'semua' ? recs : recs.filter(r => r.sesi === sesiFilter)

        if (mode === 'per-gi') {
          if (!gi) { setError('Pilih GI dulu'); return }
          const all = await fetchReportBeban(gi, tanggalHarian, tanggalHarian)
          const records = filterSesi(all)
          if (!records.length) {
            setError(sesiFilter === 'semua'
              ? 'Tidak ada jurnal beban pada tanggal & GI ini.'
              : `Tidak ada jurnal beban sesi ${sesiFilter} pada tanggal & GI ini.`)
            return
          }
          setResult({ kind: 'daily', gi, tanggal: tanggalHarian, records, recommendations: buildSingle(gi, records, thr).recommendations })
        } else {
          const allBatch = await fetchReportBebanBatch(giOptions, tanggalHarian, tanggalHarian)
          const batch = allBatch
            .map(({ gi, records }) => ({ gi, records: filterSesi(records) }))
            .filter(({ records }) => records.length > 0)
          if (!batch.length) {
            setError(sesiFilter === 'semua'
              ? 'Tidak ada jurnal beban pada tanggal ini di GI manapun.'
              : `Tidak ada jurnal beban sesi ${sesiFilter} pada tanggal ini di GI manapun.`)
            return
          }
          if (mode === 'rekap') {
            const items = batch.map(({ gi, records }) => ({ gi, computed: computeReport(records, gi, thr) }))
            const rekap = computeRekap(items)
            // Jam representatif: waktu yang paling sering muncul lintas semua record
            const freq = new Map<string, number>()
            for (const { records } of batch)
              for (const r of records)
                if (r.waktu) freq.set(r.waktu, (freq.get(r.waktu) ?? 0) + 1)
            const waktuRep = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]?.slice(0, 5)
            const aliran = computeAliranTotals(batch, waktuRep)
            setResult({ kind: 'daily-rekap', tanggal: tanggalHarian, waktu: waktuRep, rekap, aliran, narrative: generateRekapNarrative(rekap, scopeName), recommendations: generateRekapRecommendations(rekap) })
          } else {
            setResult({ kind: 'daily-detail', tanggal: tanggalHarian, items: batch })
          }
        }
        return
      }
      const applyFilter = <T extends { sesi: 'pagi' | 'malam' | null }>(recs: T[]) =>
        sesiFilter === 'semua' ? recs : recs.filter(r => r.sesi === sesiFilter)
      const sesiErrSuffix = sesiFilter !== 'semua' ? ` sesi ${sesiFilter}` : ''

      if (mode === 'per-gi') {
        if (!gi) { setError('Pilih GI dulu'); return }
        const all = await fetchReportBeban(gi, from, to)
        const records = applyFilter(all)
        if (!records.length) { setError(`Tidak ada data jurnal beban${sesiErrSuffix} pada periode & GI ini.`); return }
        setResult({ kind: 'per-gi', gi, data: buildSingle(gi, records, thr) })
      } else {
        const allBatch = await fetchReportBebanBatch(giOptions, from, to)
        const batch = allBatch
          .map(({ gi, records }) => ({ gi, records: applyFilter(records) }))
          .filter(({ records }) => records.length > 0)
        if (!batch.length) { setError(`Tidak ada data jurnal beban${sesiErrSuffix} pada periode ini di GI manapun.`); return }
        const items: DetailItem[] = batch.map(({ gi, records }) => {
          const d = buildSingle(gi, records, thr)
          return { gi, computed: d.computed, narrative: d.narrative, recommendations: d.recommendations }
        })
        if (mode === 'rekap') {
          const rekap = computeRekap(items.map(i => ({ gi: i.gi, computed: i.computed })))
          setResult({ kind: 'rekap', rekap, narrative: generateRekapNarrative(rekap, scopeName), recommendations: generateRekapRecommendations(rekap) })
        } else {
          setResult({ kind: 'detail-all', items })
        }
      }
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = async () => {
    if (!docRef.current) return
    setGenerating(true); setProgress(0)
    try {
      await generateReportPdf(docRef.current, pdfFileName, setProgress)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat PDF')
    }
    setGenerating(false); setProgress(0)
  }

  // Generate PDF → unggah → buka pemilih penerima WA (PDF + teks analisa)
  const handleSendWa = async () => {
    if (!docRef.current || !result || !onSendViaGateway || waPreparing) return
    setWaPreparing(true); setError(''); setProgress(0); setWaPhase('pdf')
    try {
      // Fase 1 — membuat PDF dari preview
      const blob = await generateReportPdfBlob(docRef.current, setProgress)
      // Fase 2 — unggah PDF ke server
      setWaPhase('upload'); setProgress(0)
      const file = new File([blob], pdfFileName, { type: 'application/pdf' })
      const url = await uploadWithProgress(file, setProgress)
      // Fase 3 — buka pemilih penerima
      setWaPhase('opening'); setProgress(100)
      // Gateway butuh URL absolut agar bisa men-download file
      const absoluteUrl = url.startsWith('http') ? url : `${window.location.origin}${url}`
      onSendViaGateway(waMessage, undefined, undefined, absoluteUrl, pdfFileName)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyiapkan PDF untuk WhatsApp')
    }
    setWaPreparing(false); setProgress(0)
  }

  const waPhaseLabel = waPhase === 'pdf'
    ? 'Membuat PDF laporan…'
    : waPhase === 'upload'
    ? 'Mengunggah PDF ke server…'
    : 'Membuka daftar penerima…'

  // ── Flyer Rekap Beban (Harian · Rekap Semua GI) ──
  const buildBebanFlyerData = (r: Extract<Result, { kind: 'daily-rekap' }>): BebanFlyerData => {
    const rows = r.rekap.rows
    const tp = r.rekap.topPenghantar[0]
    const tt = r.rekap.topTrafo[0]
    const suhuTop = rows.filter(x => x.suhu && x.suhu.value > 0).sort((a, b) => b.suhu!.value - a.suhu!.value)[0]
    // Turunkan UPT/ULTG dari GI yang benar-benar masuk rekap (berlaku utk admin juga).
    const giNames = new Set(rows.map(x => x.gi))
    const nodes = (giMeta ?? []).filter(g => giNames.has(g.nama))
    const upts  = [...new Set(nodes.map(g => g.upt).filter(Boolean))]
    const ultgs = [...new Set(nodes.map(g => g.ultg).filter(Boolean))]
    const withPrefix = (name: string, kind: 'UPT' | 'ULTG') =>
      new RegExp('^' + kind + '\\b', 'i').test(name.trim()) ? name.trim() : `${kind} ${name.trim()}`
    const uptText  = upts.map(u => withPrefix(u, 'UPT')).join(' · ')
    const ultgText = ultgs.length === 1 ? withPrefix(ultgs[0], 'ULTG') : ''
    // Baris utama: ULTG bila tunggal; jika lintas-ULTG (mis. superadmin "Semua GI") pakai UPT.
    const mainLine = ultgText || uptText || ultgName || scopeName || ''
    const uptLine  = ultgText && uptText && uptText.toUpperCase() !== mainLine.toUpperCase() ? uptText : ''
    return {
      subtitle: mainLine.toUpperCase(),
      upt: uptLine.toUpperCase() || undefined,
      tanggalText: fmtDateLong(r.tanggal).toUpperCase(),
      waktuText: r.waktu ? `${r.waktu} WIB` : '',
      giCount: r.rekap.giCount,
      dataCount: r.rekap.totalEntries,
      aliran: r.aliran,
      tertinggi: {
        penghantar: tp ? { nama: tp.nama, gi: tp.gi, persen: tp.value, daya: tp.daya, warn: tp.status !== 'normal' } : undefined,
        trafo: tt ? { nama: tt.nama, gi: tt.gi, persen: tt.value, daya: tt.daya, warn: tt.status !== 'normal' } : undefined,
        suhu: suhuTop?.suhu ? { nama: suhuTop.suhu.nama, gi: suhuTop.gi, metric: suhuTop.suhu.metric, value: suhuTop.suhu.value } : undefined,
      },
      recommendations: r.recommendations,
      lampiran: attachPdf && attachMp4 ? 'Detail PDF & Data SLD Terlampir'
        : attachPdf ? 'Detail di PDF Terlampir'
        : attachMp4 ? 'Data SLD Terlampir'
        : '',
    }
  }

  const handleGenerateFlyer = async () => {
    if (!result || result.kind !== 'daily-rekap' || flyerBusy) return
    setFlyerBusy(true); setFlyerErr('')
    try {
      const url = await renderBebanFlyer(buildBebanFlyerData(result))
      setFlyerUrl(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`)
    } catch (e) {
      setFlyerErr(e instanceof Error ? e.message : 'Gagal membuat flyer')
    } finally {
      setFlyerBusy(false)
    }
  }

  const handleDownloadFlyer = async () => {
    if (!flyerUrl) return
    try {
      const resp = await fetch(flyerUrl)
      const blob = await resp.blob()
      const u = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = u
      a.download = `Flyer_Rekap_Beban_${result?.kind === 'daily-rekap' ? result.tanggal : ''}.png`
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(u)
    } catch {
      setFlyerErr('Gagal mengunduh gambar')
    }
  }

  // Kirim flyer ke WA (gambar utama) + opsi lampiran PDF & MP4 SLD tanggal terkait.
  const handleSendRekapWa = async () => {
    if (!flyerUrl || !onSendViaGateway || result?.kind !== 'daily-rekap' || rekapSending) return
    setRekapSending(true); setFlyerErr(''); setProgress(0)
    try {
      let pdfUrl: string | undefined
      let mp4Url: string | undefined
      const abs = (u: string) => (u.startsWith('http') ? u : `${window.location.origin}${u}`)

      if (attachPdf && docRef.current) {
        setRekapPhase('pdf')
        const blob = await generateReportPdfBlob(docRef.current, setProgress)
        const u = await uploadWithProgress(new File([blob], pdfFileName, { type: 'application/pdf' }), setProgress)
        pdfUrl = abs(u)
      }
      if (attachMp4) {
        setRekapPhase('mp4'); setProgress(0)
        // Ambil SVG diagram SLD utama (bukan ikon lucide di header) via penanda data-sld.
        const svgEl = sldHiddenRef.current?.querySelector('svg[data-sld="global"]')
        if (!svgEl) throw new Error('SLD untuk tanggal ini belum siap. Coba lagi sebentar.')
        const svgStr = new XMLSerializer().serializeToString(svgEl)
        const res = await fetch('/api/sld/mp4', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({ svg: svgStr, frames: 24, scale: 2, maxWidth: 2600, duration: 6, save: true }),
        })
        if (!res.ok) throw new Error('Gagal membuat MP4 SLD.')
        const j = await res.json().catch(() => null) as { url?: string } | null
        if (!j?.url) throw new Error('Server tidak mengembalikan MP4.')
        mp4Url = abs(j.url)
      }
      setRekapPhase('opening'); setProgress(100)
      // Tanpa teks/caption — flyer sudah memuat semua info.
      onSendViaGateway('', flyerUrl, mp4Url, pdfUrl, attachPdf ? pdfFileName : undefined)
    } catch (e) {
      setFlyerErr(e instanceof Error ? e.message : 'Gagal menyiapkan kiriman WhatsApp')
    } finally {
      setRekapSending(false); setProgress(0)
    }
  }

  const rekapPhaseLabel = rekapPhase === 'pdf' ? 'Membuat & mengunggah PDF…'
    : rekapPhase === 'mp4' ? 'Membuat & mengunggah MP4 SLD…'
    : rekapPhase === 'flyer' ? 'Menyiapkan flyer…'
    : 'Membuka daftar penerima…'

  const gwReady = (gatewayConfigured ?? false) && gatewayOnline === true
  const gwLabel = !gatewayConfigured ? 'Konfigurasi Gateway dulu'
    : gatewayOnline === false ? 'Gateway offline'
    : gatewayOnline === null ? 'Mengecek gateway…'
    : 'Kirim ke WhatsApp'

  const categoryToggle = (
    <div className="card-section">
      <div className="card-section-body">
        <label className="field-label">Kategori Laporan</label>
        <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold">
          {([['beban', 'Beban GI', Database], ['pekerjaan', 'Progress Pekerjaan', ClipboardList]] as [typeof category, string, typeof Database][]).map(([c, label, Icon]) => (
            <button key={c} type="button" onClick={() => setCategory(c)}
              className={`flex-1 py-2 flex items-center justify-center gap-1.5 transition-colors ${category === c ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  if (category === 'pekerjaan') {
    return (
      <div className="space-y-4">
        {categoryToggle}
        <PekerjaanFlyerReport
          lockedGis={lockedGi ? [lockedGi] : undefined}
          gatewayOnline={gatewayOnline}
          gatewayConfigured={gatewayConfigured}
          onSendViaGateway={onSendViaGateway}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {categoryToggle}
      <div className="card-section">
        <div className="card-section-header">
          <div className="section-dot bg-emerald-50"><FileBarChart className="h-3.5 w-3.5 text-emerald-600" /></div>
          <span className="text-sm font-semibold text-gray-700">Generate Laporan Beban</span>
        </div>
        <div className="card-section-body">

          {/* Jenis laporan — Harian (snapshot) vs Periodik (tren) */}
          <div className="mb-3">
            <label className="field-label">Jenis Laporan</label>
            <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold">
              {([['harian', 'Harian'], ['periodik', 'Periodik (Tren)']] as [ReportKind, string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => { setReportKind(k); setResult(null) }}
                  className={`flex-1 py-2 transition-colors ${reportKind === k ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* ── HARIAN: (opsional cakupan) + GI/Cakupan + 1 tanggal ── */}
          {reportKind === 'harian' && (
            <>
              {multiAllowed && (
                <div className="mb-3">
                  <label className="field-label">Cakupan Laporan</label>
                  <div className="grid grid-cols-3 rounded-xl border border-pln-border overflow-hidden text-[11px] sm:text-xs font-semibold">
                    {([['per-gi', 'Per GI'], ['rekap', 'Rekap Semua GI'], ['detail-all', 'Detail Semua GI']] as [ReportMode, string][]).map(([m, label]) => (
                      <button key={m} type="button" onClick={() => { setMode(m); setResult(null) }}
                        className={`py-2 px-1 text-center leading-tight transition-colors ${mode === m ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mode === 'per-gi' ? (
                  <div>
                    <label className="field-label">GI</label>
                    <SearchableSelect value={gi} onChange={setGi}
                      options={[{ value: '', label: '— Pilih GI —' }, ...giOptions.map(g => ({ value: g, label: g }))]}
                      disabled={!!lockedGi} placeholder="Pilih GI..." />
                  </div>
                ) : (
                  <div>
                    <label className="field-label">Cakupan</label>
                    <div className="h-9 rounded-xl border border-pln-border px-3 flex items-center text-sm bg-pln-surface text-gray-600">
                      {scopeName} · {giOptions.length} GI
                    </div>
                  </div>
                )}
                <div>
                  <label className="field-label">Tanggal</label>
                  <input type="date" value={tanggalHarian} max={today} onChange={e => setTanggalHarian(e.target.value)} className={inputCls} />
                </div>
              </div>
            </>
          )}

          {/* ── PERIODIK: mode + periode + rentang ── */}
          {reportKind === 'periodik' && (
            <>
              {multiAllowed && (
                <div className="mb-3">
                  <label className="field-label">Cakupan Laporan</label>
                  <div className="grid grid-cols-3 rounded-xl border border-pln-border overflow-hidden text-[11px] sm:text-xs font-semibold">
                    {([['per-gi', 'Per GI'], ['rekap', 'Rekap Semua GI'], ['detail-all', 'Detail Semua GI']] as [ReportMode, string][]).map(([m, label]) => (
                      <button key={m} type="button" onClick={() => { setMode(m); setResult(null) }}
                        className={`py-2 px-1 text-center leading-tight transition-colors ${mode === m ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mode === 'per-gi' && (
                  <div>
                    <label className="field-label">GI</label>
                    <SearchableSelect value={gi} onChange={setGi}
                      options={[{ value: '', label: '— Pilih GI —' }, ...giOptions.map(g => ({ value: g, label: g }))]}
                      disabled={!!lockedGi} placeholder="Pilih GI..." />
                  </div>
                )}
                {mode !== 'per-gi' && (
                  <div>
                    <label className="field-label">Cakupan</label>
                    <div className="h-9 rounded-xl border border-pln-border px-3 flex items-center text-sm bg-pln-surface text-gray-600">
                      {scopeName} · {giOptions.length} GI
                    </div>
                  </div>
                )}
                <div>
                  <label className="field-label">Periode</label>
                  <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold">
                    {(['weekly', 'monthly'] as ReportPeriode[]).map(p => (
                      <button key={p} type="button" onClick={() => setPeriodeAndRange(p)}
                        className={`flex-1 py-2 transition-colors ${periode === p ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                        {p === 'weekly' ? 'Mingguan' : 'Bulanan'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="field-label">Dari Tanggal</label>
                  <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="field-label">Sampai Tanggal</label>
                  <input type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} className={inputCls} />
                </div>
              </div>
            </>
          )}

          {/* ── Filter Sesi — berlaku untuk semua jenis laporan ── */}
          <div className="mt-3">
            <label className="field-label">Sesi</label>
            <div className="grid grid-cols-3 rounded-xl border border-pln-border overflow-hidden text-xs font-semibold">
              {([['semua', 'Semua Sesi'], ['pagi', 'Pagi'], ['malam', 'Malam']] as ['semua' | 'pagi' | 'malam', string][]).map(([s, label]) => (
                <button key={s} type="button" onClick={() => { setSesiFilter(s); setResult(null) }}
                  className={`py-2 transition-colors ${sesiFilter === s ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" onClick={handleGenerate} disabled={loading || (mode === 'per-gi' && !gi)}
              className="h-10 px-4 rounded-xl bg-pln-blue text-white text-sm font-semibold flex items-center gap-2 hover:bg-pln-blue-dark disabled:opacity-40">
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Memuat...</> : <><CalendarDays className="h-4 w-4" /> Tampilkan Report</>}
            </button>
            {result && (
              <button type="button" onClick={handleDownload} disabled={generating}
                className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold flex items-center gap-2 hover:bg-emerald-700 disabled:opacity-40">
                {generating ? <><Loader2 className="h-4 w-4 animate-spin" /> Membuat PDF {progress}%</> : <><Download className="h-4 w-4" /> Download PDF</>}
              </button>
            )}
          </div>
          {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
        </div>
      </div>

      {/* Hasil — 2 kolom: kiri Preview PDF, kanan aksi (flyer / WhatsApp) */}
      {result && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:items-start">
        {/* KIRI — Preview PDF (bisa di-minimize; dokumen tetap di DOM agar PDF/WA tetap jalan) */}
        <div ref={previewOuterRef} className="bg-gray-100 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-gray-400">Preview PDF</p>
            <button type="button" onClick={() => setPreviewOpen(o => !o)}
              className="flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-pln-blue transition-colors">
              {previewOpen ? <><Minimize2 className="h-3.5 w-3.5" /> Minimize</> : <><Maximize2 className="h-3.5 w-3.5" /> Tampilkan</>}
            </button>
          </div>
          <div style={{ maxHeight: previewOpen ? undefined : 0, overflow: 'hidden' }}>
          <div style={{ zoom: previewScale < 1 ? previewScale : undefined }}>
          <div ref={docRef}>
            {result.kind === 'daily' && (
              <DailyDocument gi={result.gi} tanggal={result.tanggal} records={result.records} thresholds={thr} />
            )}
            {result.kind === 'daily-rekap' && (
              <RekapDocument scopeName={scopeName} periode={periode} from={result.tanggal} to={result.tanggal}
                rekap={result.rekap} narrative={result.narrative} recommendations={result.recommendations} periodeLabel="Harian"
                coverTitle="Rekap Jurnal Beban Harian"
                coverSubtitle={uptName || undefined}
                coverScopeLine={ultgName || undefined} />
            )}
            {result.kind === 'daily-detail' && (
              <DailyDetailDocument scopeName={scopeName} uptName={uptName} ultgName={ultgName}
                tanggal={result.tanggal} items={result.items} thresholds={thr} />
            )}
            {result.kind === 'per-gi' && (
              <ReportDocument gi={result.gi} periode={periode} from={from} to={to}
                computed={result.data.computed} narrative={result.data.narrative} recommendations={result.data.recommendations} thresholds={thr} />
            )}
            {result.kind === 'rekap' && (
              <RekapDocument scopeName={scopeName} periode={periode} from={from} to={to}
                rekap={result.rekap} narrative={result.narrative} recommendations={result.recommendations}
                coverSubtitle={uptName || undefined}
                coverScopeLine={ultgName || undefined} />
            )}
            {result.kind === 'detail-all' && (
              <DetailAllDocument scopeName={scopeName} uptName={uptName} ultgName={ultgName}
                periode={periode} from={from} to={to} items={result.items} thresholds={thr} />
            )}
          </div>
          </div>
          </div>
          {!previewOpen && <p className="text-[11px] text-gray-400 italic">Preview diminimize — dokumen tetap dipakai untuk PDF & WhatsApp.</p>}
        </div>

        {/* KANAN — Aksi (Rekap: flyer + kirim · lainnya: WhatsApp PDF) */}
        <div className="space-y-4">
          {result.kind === 'daily-rekap' ? (
            <div className="card-section relative lg:sticky lg:top-6 lg:self-start">
              <div className="card-section-header">
                <div className="section-dot bg-violet-50"><Sparkles className="h-3.5 w-3.5 text-violet-600" /></div>
                <span className="text-sm font-semibold text-gray-700">Flyer Rekap Beban</span>
                <span className="ml-auto text-[10px] text-gray-400">Render HTML · presisi</span>
              </div>
              <div className="card-section-body space-y-3">
                {/* Lampiran — muncul di footer flyer & dikirim ke WhatsApp */}
                <div className="rounded-xl border border-pln-border bg-pln-surface/50 p-3 space-y-2">
                  <p className="text-[11px] text-gray-500">Lampiran (muncul di footer flyer & dikirim ke WhatsApp):</p>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={attachPdf} onChange={e => setAttachPdf(e.target.checked)}
                      className="h-4 w-4 rounded border-pln-border text-pln-blue" />
                    Lampirkan PDF laporan <span className="text-gray-400">— "Detail di PDF Terlampir"</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={attachMp4} onChange={e => setAttachMp4(e.target.checked)}
                      disabled={reportSldGis.length === 0}
                      className="h-4 w-4 rounded border-pln-border text-pln-blue disabled:opacity-40" />
                    <span>Lampirkan MP4 SLD <span className="text-gray-400">{reportSldGis.length === 0 ? '— (SLD tanggal ini tidak tersedia)' : '— "Data SLD Terlampir"'}</span></span>
                  </label>
                </div>

                {/* Preview flyer */}
                {flyerBusy ? (
                  <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface/50 py-12 text-center text-sm text-gray-400">
                    <Loader2 className="h-8 w-8 mx-auto mb-2 text-pln-blue animate-spin" />
                    Merender flyer…
                  </div>
                ) : flyerUrl ? (
                  <div className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                    <img src={flyerUrl} alt="Flyer Rekap Beban" className="w-full block" />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface/50 py-12 text-center text-sm text-gray-400">
                    <Sparkles className="h-9 w-9 mx-auto mb-2 text-gray-300" />
                    Belum ada flyer. Klik tombol di bawah untuk generate.
                  </div>
                )}

                {flyerErr && <p className="text-xs text-red-500 text-center">{flyerErr}</p>}

                <Button
                  variant="outline" size="md" fullWidth disabled={flyerBusy}
                  icon={flyerBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : flyerUrl ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                  onClick={handleGenerateFlyer}>
                  {flyerBusy ? 'Merender…' : flyerUrl ? 'Generate Ulang' : 'Generate Flyer'}
                </Button>

                {flyerUrl && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="md" className="flex-1" disabled={rekapSending}
                      icon={<Download className="h-4 w-4" />} onClick={handleDownloadFlyer}>
                      Unduh PNG
                    </Button>
                    {onSendViaGateway && (
                      <Button variant={gwReady ? 'secondary' : 'ghost'} size="md"
                        className={`flex-1 ${!gwReady ? 'border border-dashed border-pln-border text-gray-400' : ''}`}
                        disabled={rekapSending}
                        icon={rekapSending ? <Loader2 className="h-4 w-4 animate-spin" /> : gwReady ? <Send className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                        onClick={handleSendRekapWa}>
                        {rekapSending ? 'Menyiapkan…' : gwLabel}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Overlay progress saat menyiapkan kiriman WhatsApp */}
              {rekapSending && (
                <div className="absolute inset-0 z-20 rounded-2xl bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center px-6 text-center">
                  <Loader2 className="h-8 w-8 text-pln-blue animate-spin mb-3" />
                  <p className="text-sm font-semibold text-gray-800">Menyiapkan kiriman WhatsApp</p>
                  <p className="text-xs text-gray-500 mt-1">{rekapPhaseLabel}</p>
                  {progress > 0 && (
                    <div className="w-full max-w-xs mt-4">
                      <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden">
                        <div className="h-full rounded-full bg-pln-blue transition-all duration-150" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-gray-400 mt-3">Mohon tunggu, jangan tutup atau pindah halaman…</p>
                </div>
              )}
            </div>
          ) : (
            onSendViaGateway && (
              <div className="card-section relative">
                <WhatsAppPreview
                  message={waMessage}
                  title="Kirim Laporan ke WhatsApp"
                  gatewayOnline={gatewayOnline ?? null}
                  gatewayConfigured={gatewayConfigured ?? false}
                  onSendViaGateway={handleSendWa}
                />
                <div className="px-4 pb-4 -mt-2">
                  <div className="flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    <span className="text-base">📄</span>
                    <span className="flex-1 truncate">{pdfFileName} akan dilampirkan sebagai PDF.</span>
                  </div>
                </div>

                {/* Overlay progress — blokir interaksi & tampilkan tahapan dengan jelas */}
                {waPreparing && (
                  <div className="absolute inset-0 z-20 rounded-2xl bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center px-6 text-center">
                    <Loader2 className="h-8 w-8 text-pln-blue animate-spin mb-3" />
                    <p className="text-sm font-semibold text-gray-800">Menyiapkan laporan untuk WhatsApp</p>
                    <p className="text-xs text-gray-500 mt-1">{waPhaseLabel}</p>
                    <div className="w-full max-w-xs mt-4">
                      <div className="flex items-center justify-between text-[11px] font-medium text-gray-500 mb-1">
                        <span>{waPhase === 'pdf' ? 'Langkah 1/2 — PDF' : waPhase === 'upload' ? 'Langkah 2/2 — Unggah' : 'Selesai'}</span>
                        <span className="tabular-nums">{progress}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden">
                        <div className="h-full rounded-full bg-pln-blue transition-all duration-150" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-3">Mohon tunggu, jangan tutup atau pindah halaman…</p>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
      )}

      {/* SLD tersembunyi — sumber render MP4 aliran daya pada tanggal report */}
      {result?.kind === 'daily-rekap' && reportSldGis.length > 0 && (
        <div ref={sldHiddenRef} aria-hidden className="pointer-events-none"
          style={{ position: 'absolute', left: -99999, top: 0, width: 1100, opacity: 0 }}>
          <GlobalSldDiagram gis={reportSldGis} />
        </div>
      )}
    </div>
  )
}
