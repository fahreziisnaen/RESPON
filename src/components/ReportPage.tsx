import { useState, useRef, useMemo } from 'react'
import { format, subDays, startOfMonth } from 'date-fns'
import { FileBarChart, Download, Loader2, CalendarDays } from 'lucide-react'
import type { ReportPeriode, ReportBebanRecord } from '../types'
import { SearchableSelect } from './ui/SearchableSelect'
import { fetchReportBeban } from '../lib/report-api'
import { computeReport, type ReportComputed } from '../lib/reports/compute'
import { generateNarrative } from '../lib/reports/narrative'
import { generateRecommendations } from '../lib/reports/recommendation'
import { generateReportPdf } from '../lib/reports/pdf'
import { ReportDocument } from './report/ReportDocument'

interface ReportPageProps {
  giOptions: string[]   // GI yang boleh diakses user (sesuai role)
  lockedGi?: string     // jika admin_gi dgn 1 GI
}

const inputCls = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors'

export function ReportPage({ giOptions, lockedGi }: ReportPageProps) {
  const today = format(new Date(), 'yyyy-MM-dd')
  const [gi, setGi] = useState(lockedGi ?? giOptions[0] ?? '')
  const [periode, setPeriode] = useState<ReportPeriode>('weekly')
  const [from, setFrom] = useState(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
  const [to, setTo] = useState(today)

  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{
    records: ReportBebanRecord[]; computed: ReportComputed; narrative: string[]; recommendations: string[]
  } | null>(null)

  const docRef = useRef<HTMLDivElement>(null)

  const setPeriodeAndRange = (p: ReportPeriode) => {
    setPeriode(p)
    if (p === 'weekly') setFrom(format(subDays(new Date(), 6), 'yyyy-MM-dd'))
    else setFrom(format(startOfMonth(new Date()), 'yyyy-MM-dd'))
    setTo(today)
  }

  const handleGenerate = async () => {
    if (!gi) { setError('Pilih GI dulu'); return }
    setLoading(true); setError(''); setResult(null)
    const records = await fetchReportBeban(gi, from, to)
    if (records.length === 0) {
      setError('Tidak ada data jurnal beban pada periode & GI ini.')
      setLoading(false); return
    }
    const computed = computeReport(records, gi)
    setResult({
      records, computed,
      narrative: generateNarrative(computed),
      recommendations: generateRecommendations(computed),
    })
    setLoading(false)
  }

  const handleDownload = async () => {
    if (!docRef.current) return
    setGenerating(true); setProgress(0)
    try {
      const fname = `Laporan_Beban_${gi.replace(/\s+/g, '_')}_${from}_sd_${to}.pdf`
      await generateReportPdf(docRef.current, fname, setProgress)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat PDF')
    }
    setGenerating(false); setProgress(0)
  }

  const periodeLabel = useMemo(() => periode === 'weekly' ? 'Mingguan' : 'Bulanan', [periode])

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="card-section">
        <div className="card-section-header">
          <div className="section-dot bg-emerald-50"><FileBarChart className="h-3.5 w-3.5 text-emerald-600" /></div>
          <span className="text-sm font-semibold text-gray-700">Generate Laporan</span>
        </div>
        <div className="card-section-body">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">GI</label>
              <SearchableSelect value={gi} onChange={setGi}
                options={[{ value: '', label: '— Pilih GI —' }, ...giOptions.map(g => ({ value: g, label: g }))]}
                disabled={!!lockedGi} placeholder="Pilih GI..." />
            </div>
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
            <button type="button" onClick={handleGenerate} disabled={loading || !gi}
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
          <p className="text-xs text-gray-400 mb-2">Preview — Laporan Beban {periodeLabel} · {gi}</p>
          <div ref={docRef} style={{ transform: 'scale(1)', transformOrigin: 'top left' }}>
            <ReportDocument gi={gi} periode={periode} from={from} to={to}
              computed={result.computed} narrative={result.narrative} recommendations={result.recommendations} />
          </div>
        </div>
      )}
    </div>
  )
}
