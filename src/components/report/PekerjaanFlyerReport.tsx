import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import { Sparkles, Loader2, Download, Send, WifiOff, RefreshCw, ClipboardList } from 'lucide-react'
import type { GangguanRecord, LaporanPekerjaanFormData } from '../../types'
import { listGangguan, getGangguan } from '../../lib/gangguan-api'
import { generateAiFlyer, checkAiFlyerStatus, pollAiFlyer } from '../../lib/ai-flyer'
import { Button } from '../ui/Button'

const STAGE_LABEL: Record<string, string> = {
  starting:   'Memulai…',
  pending:    'Memproses…',
  analyzing:  'Menganalisis template & menyusun prompt…',
  generating: 'Membuat gambar flyer…',
}

interface Props {
  lockedGis?: string[]
  gatewayOnline?: boolean | null
  gatewayConfigured?: boolean
  onSendViaGateway?: (message: string, imageUrl?: string) => void
}

const fmtShort = (s: string) => { try { return format(parseISO(s), 'd MMM yyyy', { locale: idLocale }) } catch { return s } }
const fmtLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

export function PekerjaanFlyerReport({ lockedGis, gatewayOnline, gatewayConfigured, onSendViaGateway }: Props) {
  const [records, setRecords] = useState<GangguanRecord[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [form, setForm] = useState<LaporanPekerjaanFormData | null>(null)
  const [loadingForm, setLoadingForm] = useState(false)
  const [aiUrl, setAiUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState<'gen' | 'png' | null>(null)
  const [aiStage, setAiStage] = useState('')
  const [error, setError] = useState('')
  const selRef = useRef<number | null>(null)   // record yang sedang dipilih (guard async)

  const loadList = useCallback(async () => {
    setLoadingList(true)
    const recs = await listGangguan('laporan_pekerjaan')
    const filtered = lockedGis?.length ? recs.filter(r => lockedGis.includes(r.lokasi)) : recs
    setRecords(filtered)
    setLoadingList(false)
  }, [lockedGis])

  useEffect(() => { loadList() }, [loadList])

  const selectRecord = useCallback(async (id: number) => {
    selRef.current = id
    setSelectedId(id); setForm(null); setAiUrl(null); setError(''); setAiStage(''); setBusy(null); setLoadingForm(true)
    const rec = await getGangguan(id)
    if (selRef.current !== id) return
    setLoadingForm(false)
    if (!rec?.data) { setError('Gagal memuat data laporan.'); return }
    const d = rec.data as LaporanPekerjaanFormData
    setForm(d)

    // Cek server: ada job berjalan (resume progress) / hasil sudah tersimpan?
    const st = await checkAiFlyerStatus(id)
    if (selRef.current !== id) return
    if (st.status === 'pending') {
      setBusy('gen'); setAiStage(st.stage || 'pending')
      pollAiFlyer(id, s => { if (selRef.current === id) setAiStage(s) })
        .then(url => { if (selRef.current === id) setAiUrl(url) })
        .catch(e => { if (selRef.current === id) setError(e instanceof Error ? e.message : 'Gagal membuat flyer') })
        .finally(() => { if (selRef.current === id) { setBusy(null); setAiStage('') } })
    } else if (st.status === 'done' && st.url) {
      setAiUrl(st.url)
    } else if (d.aiFlyerUrl) {
      setAiUrl(d.aiFlyerUrl)
    }
  }, [])

  const totalProgress = useMemo(() => {
    if (!form) return 0
    const valid = form.items.filter(i => i.pekerjaan.trim())
    return valid.length ? Math.round(valid.reduce((s, i) => s + Number(i.persentase || 0), 0) / valid.length) : 0
  }, [form])

  const caption = useMemo(() => {
    if (!form) return ''
    return [
      '*LAPORAN PROGRESS PEKERJAAN*',
      form.namaPekerjaan || '',
      `📍 ${form.lokasi || '-'} · ${fmtLong(form.timestamp)}${form.waktuLaporan ? ` · ${form.waktuLaporan} WIB` : ''}`,
      `Progress: *${totalProgress}%*`,
    ].filter(Boolean).join('\n')
  }, [form, totalProgress])

  const handleGenerate = useCallback(async () => {
    if (!form || busy || !selectedId) return
    const id = selectedId
    setBusy('gen'); setError(''); setAiStage('starting')
    try {
      const url = await generateAiFlyer(form, id, s => { if (selRef.current === id) setAiStage(s) })
      if (selRef.current === id) setAiUrl(url)
    } catch (e) {
      if (selRef.current === id) setError(e instanceof Error ? e.message : 'Gagal membuat flyer dengan AI')
    } finally {
      if (selRef.current === id) { setBusy(null); setAiStage('') }
    }
  }, [form, busy, selectedId])

  const handleDownload = useCallback(async () => {
    if (!aiUrl || busy) return
    setBusy('png'); setError('')
    try {
      const resp = await fetch(aiUrl)
      const blob = await resp.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Flyer_AI_${form?.timestamp ?? 'pekerjaan'}.png`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengunduh gambar')
    } finally { setBusy(null) }
  }, [aiUrl, busy, form])

  const gwReady = gatewayConfigured && gatewayOnline === true
  const gwLabel = !gatewayConfigured ? 'Konfigurasi Gateway dulu'
    : gatewayOnline === false ? 'Gateway offline'
    : gatewayOnline === null ? 'Mengecek gateway...'
    : 'Kirim ke WhatsApp'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Kiri — daftar laporan tersimpan */}
      <div className="card-section">
        <div className="card-section-header">
          <div className="section-dot bg-indigo-50"><ClipboardList className="h-3.5 w-3.5 text-indigo-600" /></div>
          <span className="text-sm font-semibold text-gray-700">Pilih Laporan Pekerjaan</span>
          <button type="button" onClick={loadList} disabled={loadingList}
            className="ml-auto h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-surface hover:text-pln-blue transition-colors disabled:opacity-40" title="Muat ulang">
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="card-section-body">
          {loadingList ? (
            <div className="flex items-center justify-center gap-2 py-10 text-gray-400 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat laporan…
            </div>
          ) : records.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400">Belum ada laporan pekerjaan tersimpan.</div>
          ) : (
            <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
              {records.map(r => {
                const active = r.id === selectedId
                return (
                  <button key={r.id} type="button" onClick={() => selectRecord(r.id)}
                    className={[
                      'w-full text-left rounded-xl border px-3 py-2.5 transition-colors',
                      active ? 'border-pln-blue bg-blue-50' : 'border-pln-border bg-white hover:border-pln-blue/50 hover:bg-pln-surface',
                    ].join(' ')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-gray-800 truncate">{r.lokasi || '—'}</span>
                      <span className="text-[11px] text-gray-400 flex-shrink-0">{fmtShort(r.tanggal)}</span>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5 truncate">
                      {r.jenis_deklarasi}{r.jenis_gangguan ? ` · ${r.jenis_gangguan}` : ''}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Kanan — generate AI + hasil */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-violet-50"><Sparkles className="h-3.5 w-3.5 text-violet-600" /></div>
            <span className="text-sm font-semibold text-gray-700">Flyer AI</span>
            <span className="ml-auto text-[10px] text-gray-400">OpenAI gpt-image-1</span>
          </div>
          <div className="card-section-body space-y-3">
            {!selectedId ? (
              <div className="py-16 text-center text-sm text-gray-400">
                <Sparkles className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                Pilih laporan di sebelah kiri untuk membuat flyer.
              </div>
            ) : loadingForm ? (
              <div className="flex items-center justify-center gap-2 py-16 text-gray-400 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat data…
              </div>
            ) : form ? (
              <>
                {/* Ringkasan data terpilih */}
                <div className="rounded-xl border border-pln-border bg-pln-surface/50 p-3 text-xs space-y-1">
                  <p className="font-semibold text-gray-800 text-sm">{form.namaPekerjaan || '—'}</p>
                  <p className="text-gray-500">📍 {form.lokasi || '-'} · {fmtLong(form.timestamp)}{form.waktuLaporan ? ` · ${form.waktuLaporan} WIB` : ''}</p>
                  <p className="text-gray-500">Progress <b className="text-gray-700">{totalProgress}%</b> · {form.items.filter(i => i.pekerjaan.trim()).length} langkah · {form.photoUrls.length} foto</p>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-700">
                  Hasil AI bisa kurang akurat pada teks/angka — verifikasi sebelum dikirim. Tiap generate dikenakan biaya OpenAI.
                </div>

                {busy === 'gen' ? (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/60 py-10 px-4 text-center">
                    <Loader2 className="h-8 w-8 mx-auto mb-3 text-violet-500 animate-spin" />
                    <p className="text-sm font-semibold text-violet-700">{STAGE_LABEL[aiStage] || 'Memproses…'}</p>
                    <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-violet-400">
                      <span className={aiStage === 'analyzing' ? 'font-bold text-violet-600' : ''}>1. Analisis</span>
                      <span>→</span>
                      <span className={aiStage === 'generating' ? 'font-bold text-violet-600' : ''}>2. Generate gambar</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-3">Bisa makan beberapa menit. Jangan tutup halaman.</p>
                  </div>
                ) : aiUrl ? (
                  <div className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                    <img src={aiUrl} alt="Flyer AI" className="w-full block" />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface/50 py-12 text-center text-sm text-gray-400">
                    <Sparkles className="h-9 w-9 mx-auto mb-2 text-gray-300" />
                    Belum ada flyer. Klik tombol di bawah untuk generate.
                  </div>
                )}

                {error && <p className="text-xs text-red-500 text-center">{error}</p>}

                <Button
                  variant="outline" size="md" fullWidth disabled={!!busy}
                  icon={busy === 'gen' ? <Loader2 className="h-4 w-4 animate-spin" /> : aiUrl ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                  onClick={handleGenerate}>
                  {busy === 'gen' ? (STAGE_LABEL[aiStage] || 'Memproses…') : aiUrl ? 'Generate Ulang' : 'Generate Flyer dengan AI'}
                </Button>

                {aiUrl && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="md" className="flex-1" disabled={!!busy}
                      icon={busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      onClick={handleDownload}>
                      {busy === 'png' ? 'Mengunduh…' : 'Unduh PNG'}
                    </Button>
                    <Button variant={gwReady ? 'secondary' : 'ghost'} size="md" className={`flex-1 ${!gwReady ? 'border border-dashed border-pln-border text-gray-400' : ''}`} disabled={!!busy}
                      icon={gwReady ? <Send className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                      onClick={() => onSendViaGateway?.(caption, aiUrl)}>
                      {gwLabel}
                    </Button>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
