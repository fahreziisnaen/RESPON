import { useState, useRef, useMemo } from 'react'
import { format, subDays, startOfMonth } from 'date-fns'
import { FileBarChart, Download, Loader2, CalendarDays } from 'lucide-react'
import type { ReportPeriode, ReportBebanRecord, ReportThresholds } from '../types'
import { SearchableSelect } from './ui/SearchableSelect'
import { fetchReportBeban, fetchReportBebanBatch } from '../lib/report-api'
import { computeReport, type ReportComputed } from '../lib/reports/compute'
import { DEFAULT_THRESHOLDS } from '../lib/reports/thresholds'
import { computeRekap, generateRekapNarrative, type RekapData } from '../lib/reports/rekap'
import { generateNarrative } from '../lib/reports/narrative'
import { generateRecommendations } from '../lib/reports/recommendation'
import { generateReportPdf, generateReportPdfBlob } from '../lib/reports/pdf'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { ReportDocument } from './report/ReportDocument'
import { RekapDocument } from './report/RekapDocument'
import { DetailAllDocument, type DetailItem } from './report/DetailAllDocument'

interface ReportPageProps {
  giOptions: string[]
  lockedGi?: string
  scopeName?: string   // nama ULTG/UPT untuk rekap (default "Semua GI")
  thresholds?: ReportThresholds
  gatewayOnline?: boolean | null
  gatewayConfigured?: boolean
  onSendViaGateway?: (message: string, imageUrl?: string, videoUrl?: string, documentUrl?: string, fileName?: string) => void
}

type ReportMode = 'per-gi' | 'rekap' | 'detail-all'

interface SingleData { computed: ReportComputed; narrative: string[]; recommendations: string[] }

type Result =
  | { kind: 'per-gi'; gi: string; data: SingleData }
  | { kind: 'rekap'; rekap: RekapData; narrative: string[] }
  | { kind: 'detail-all'; items: DetailItem[] }

function buildSingle(gi: string, records: ReportBebanRecord[], thr: ReportThresholds): SingleData {
  const computed = computeReport(records, gi, thr)
  return { computed, narrative: generateNarrative(computed), recommendations: generateRecommendations(computed) }
}

const inputCls = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors'

export function ReportPage({ giOptions, lockedGi, scopeName = 'Semua GI', thresholds, gatewayOnline, gatewayConfigured, onSendViaGateway }: ReportPageProps) {
  const thr = thresholds ?? DEFAULT_THRESHOLDS
  const today = format(new Date(), 'yyyy-MM-dd')
  const multiAllowed = giOptions.length > 1
  const [mode, setMode] = useState<ReportMode>('per-gi')
  const [gi, setGi] = useState(lockedGi ?? giOptions[0] ?? '')
  const [periode, setPeriode] = useState<ReportPeriode>('weekly')
  const [from, setFrom] = useState(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
  const [to, setTo] = useState(today)

  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [waPreparing, setWaPreparing] = useState(false)

  const docRef = useRef<HTMLDivElement>(null)

  const periodeLabel = periode === 'weekly' ? 'Mingguan' : 'Bulanan'

  // Nama file PDF sesuai mode & periode
  const pdfFileName = useMemo(() => {
    const tag = mode === 'per-gi' ? gi : mode === 'rekap' ? `Rekap_${scopeName}` : `Detail_${scopeName}`
    return `Laporan_Beban_${tag.replace(/\s+/g, '_')}_${from}_sd_${to}.pdf`
  }, [mode, gi, scopeName, from, to])

  // Teks WhatsApp — diambil dari bagian Analisa Operasional (narasi)
  const waMessage = useMemo(() => {
    if (!result) return ''
    const head = (scope: string) =>
      `*LAPORAN BEBAN — ${scope}*\n📅 Periode ${periodeLabel}: ${from} s/d ${to}`
    const footer = '\n\n📎 Laporan lengkap (grafik & tabel) ada pada PDF terlampir.'
    if (result.kind === 'per-gi') {
      return `${head(result.gi)}\n\n*Analisa Operasional:*\n${result.data.narrative.join('\n\n')}${footer}`
    }
    if (result.kind === 'rekap') {
      return `${head(`Rekap ${scopeName}`)}\n\n*Analisa Operasional:*\n${result.narrative.join('\n\n')}${footer}`
    }
    const body = result.items.map(it => `*${it.gi}*\n${it.narrative.join('\n')}`).join('\n\n')
    return `${head(`Detail ${scopeName}`)}\n\n*Analisa Operasional per GI:*\n${body}${footer}`
  }, [result, periodeLabel, from, to, scopeName])

  const setPeriodeAndRange = (p: ReportPeriode) => {
    setPeriode(p)
    if (p === 'weekly') setFrom(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
    else setFrom(format(startOfMonth(new Date()), 'yyyy-MM-dd'))
    setTo(today)
  }

  const handleGenerate = async () => {
    setError(''); setResult(null); setLoading(true)
    try {
      if (mode === 'per-gi') {
        if (!gi) { setError('Pilih GI dulu'); return }
        const records = await fetchReportBeban(gi, from, to)
        if (!records.length) { setError('Tidak ada data jurnal beban pada periode & GI ini.'); return }
        setResult({ kind: 'per-gi', gi, data: buildSingle(gi, records, thr) })
      } else {
        const batch = await fetchReportBebanBatch(giOptions, from, to)
        if (!batch.length) { setError('Tidak ada data jurnal beban pada periode ini di GI manapun.'); return }
        const items: DetailItem[] = batch.map(({ gi, records }) => {
          const d = buildSingle(gi, records, thr)
          return { gi, computed: d.computed, narrative: d.narrative, recommendations: d.recommendations }
        })
        if (mode === 'rekap') {
          const rekap = computeRekap(items.map(i => ({ gi: i.gi, computed: i.computed })))
          setResult({ kind: 'rekap', rekap, narrative: generateRekapNarrative(rekap, scopeName) })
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
    if (!docRef.current || !result || !onSendViaGateway) return
    setWaPreparing(true); setError(''); setProgress(0)
    try {
      const blob = await generateReportPdfBlob(docRef.current, setProgress)
      const file = new File([blob], pdfFileName, { type: 'application/pdf' })
      const url = await uploadWithProgress(file, setProgress)
      // Gateway butuh URL absolut agar bisa men-download file
      const absoluteUrl = url.startsWith('http') ? url : `${window.location.origin}${url}`
      onSendViaGateway(waMessage, undefined, undefined, absoluteUrl, pdfFileName)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyiapkan PDF untuk WhatsApp')
    }
    setWaPreparing(false); setProgress(0)
  }

  return (
    <div className="space-y-4">
      <div className="card-section">
        <div className="card-section-header">
          <div className="section-dot bg-emerald-50"><FileBarChart className="h-3.5 w-3.5 text-emerald-600" /></div>
          <span className="text-sm font-semibold text-gray-700">Generate Laporan</span>
        </div>
        <div className="card-section-body">

          {/* Mode (hanya jika punya >1 GI) */}
          {multiAllowed && (
            <div className="mb-3">
              <label className="field-label">Jenis Laporan</label>
              <div className="flex rounded-xl border border-pln-border overflow-hidden text-xs font-semibold">
                {([['per-gi', 'Per GI'], ['rekap', 'Rekap Semua GI'], ['detail-all', 'Detail Semua GI']] as [ReportMode, string][]).map(([m, label]) => (
                  <button key={m} type="button" onClick={() => { setMode(m); setResult(null) }}
                    className={`flex-1 py-2 transition-colors ${mode === m ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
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

      {/* Preview */}
      {result && (
        <div className="overflow-x-auto bg-gray-100 rounded-2xl p-4">
          <p className="text-xs text-gray-400 mb-2">Preview</p>
          <div ref={docRef}>
            {result.kind === 'per-gi' && (
              <ReportDocument gi={result.gi} periode={periode} from={from} to={to}
                computed={result.data.computed} narrative={result.data.narrative} recommendations={result.data.recommendations} thresholds={thr} />
            )}
            {result.kind === 'rekap' && (
              <RekapDocument scopeName={scopeName} periode={periode} from={from} to={to}
                rekap={result.rekap} narrative={result.narrative} />
            )}
            {result.kind === 'detail-all' && (
              <DetailAllDocument scopeName={scopeName} periode={periode} from={from} to={to} items={result.items} thresholds={thr} />
            )}
          </div>
        </div>
      )}

      {/* Kirim ke WhatsApp — PDF + teks Analisa Operasional */}
      {result && onSendViaGateway && (
        <div className="card-section">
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
              {waPreparing && (
                <span className="flex items-center gap-1.5 text-gray-500 font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" /> Menyiapkan {progress}%
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
