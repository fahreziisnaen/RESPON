import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import { FileImage, Loader2, Download, Send, WifiOff, RefreshCw, ClipboardList } from 'lucide-react'
import type { GangguanRecord, LaporanPekerjaanFormData } from '../../types'
import { listGangguan, getGangguan } from '../../lib/gangguan-api'
import { PekerjaanFlyer } from './PekerjaanFlyer'
import { renderFlyerBlob, renderFlyerImageUrl } from '../../lib/reports/flyer-image'
import { Button } from '../ui/Button'

interface Props {
  lockedGis?: string[]
  gatewayOnline?: boolean | null
  gatewayConfigured?: boolean
  onSendViaGateway?: (message: string, imageUrl?: string) => void
}

const fmtShort = (s: string) => { try { return format(parseISO(s), 'd MMM yyyy', { locale: idLocale }) } catch { return s } }

export function PekerjaanFlyerReport({ lockedGis, gatewayOnline, gatewayConfigured, onSendViaGateway }: Props) {
  const [records, setRecords] = useState<GangguanRecord[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [form, setForm] = useState<LaporanPekerjaanFormData | null>(null)
  const [loadingForm, setLoadingForm] = useState(false)
  const [busy, setBusy] = useState<'png' | 'wa' | null>(null)
  const [error, setError] = useState('')

  const flyerRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.45)
  const [flyerH, setFlyerH] = useState(0)

  const loadList = useCallback(async () => {
    setLoadingList(true)
    const recs = await listGangguan('laporan_pekerjaan')
    const filtered = lockedGis?.length ? recs.filter(r => lockedGis.includes(r.lokasi)) : recs
    setRecords(filtered)
    setLoadingList(false)
  }, [lockedGis])

  useEffect(() => { loadList() }, [loadList])

  const selectRecord = useCallback(async (id: number) => {
    setSelectedId(id); setForm(null); setError(''); setLoadingForm(true)
    const rec = await getGangguan(id)
    setLoadingForm(false)
    if (rec?.data) setForm(rec.data as LaporanPekerjaanFormData)
    else setError('Gagal memuat data laporan.')
  }, [])

  useEffect(() => {
    const measure = () => {
      const bw = boxRef.current?.clientWidth ?? 1024
      setScale(Math.min(1, bw / 1024))
      if (flyerRef.current) setFlyerH(flyerRef.current.offsetHeight)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (boxRef.current) ro.observe(boxRef.current)
    return () => ro.disconnect()
  }, [form])

  const caption = useMemo(() => {
    if (!form) return ''
    const tgl = (() => { try { return format(parseISO(form.timestamp), 'd MMMM yyyy', { locale: idLocale }) } catch { return form.timestamp } })()
    const valid = form.items.filter(i => i.pekerjaan.trim())
    const total = valid.length ? Math.round(valid.reduce((s, i) => s + Number(i.persentase || 0), 0) / valid.length) : 0
    return [
      '*LAPORAN PROGRESS PEKERJAAN*',
      form.namaPekerjaan || '',
      `📍 ${form.lokasi || '-'} · ${tgl}${form.waktuLaporan ? ` · ${form.waktuLaporan} WIB` : ''}`,
      `Progress: *${total}%*`,
    ].filter(Boolean).join('\n')
  }, [form])

  const handleDownload = useCallback(async () => {
    if (!flyerRef.current || busy) return
    setBusy('png'); setError('')
    try {
      const blob = await renderFlyerBlob(flyerRef.current)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Flyer_Pekerjaan_${form?.timestamp ?? 'laporan'}.png`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat gambar flyer')
    } finally { setBusy(null) }
  }, [busy, form])

  const handleSend = useCallback(async () => {
    if (!flyerRef.current || busy || !onSendViaGateway) return
    setBusy('wa'); setError('')
    try {
      const imageUrl = await renderFlyerImageUrl(flyerRef.current, `Flyer_Pekerjaan_${form?.timestamp ?? 'laporan'}.png`)
      onSendViaGateway(caption, imageUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyiapkan gambar untuk WhatsApp')
    } finally { setBusy(null) }
  }, [busy, onSendViaGateway, caption, form])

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

      {/* Kanan — preview flyer + aksi */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50"><FileImage className="h-3.5 w-3.5 text-pln-blue" /></div>
            <span className="text-sm font-semibold text-gray-700">Preview Flyer</span>
            <span className="ml-auto text-[10px] text-gray-400">PNG untuk WhatsApp</span>
          </div>
          <div className="card-section-body space-y-3">
            {!selectedId ? (
              <div className="py-16 text-center text-sm text-gray-400">
                <FileImage className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                Pilih laporan di sebelah kiri untuk membuat flyer.
              </div>
            ) : loadingForm ? (
              <div className="flex items-center justify-center gap-2 py-16 text-gray-400 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat data…
              </div>
            ) : form ? (
              <>
                <div ref={boxRef} className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                  <div style={{ height: flyerH ? flyerH * scale : undefined, overflow: 'hidden' }}>
                    <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 1024 }}>
                      <div ref={flyerRef} style={{ width: 1024 }}>
                        <PekerjaanFlyer form={form} />
                      </div>
                    </div>
                  </div>
                </div>

                {error && <p className="text-xs text-red-500 text-center">{error}</p>}

                <div className="flex gap-2">
                  <Button variant="outline" size="md" className="flex-1" disabled={!!busy}
                    icon={busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    onClick={handleDownload}>
                    {busy === 'png' ? 'Membuat…' : 'Unduh PNG'}
                  </Button>
                  <Button variant={gwReady ? 'secondary' : 'ghost'} size="md" className={`flex-1 ${!gwReady ? 'border border-dashed border-pln-border text-gray-400' : ''}`} disabled={!!busy}
                    icon={busy === 'wa' ? <Loader2 className="h-4 w-4 animate-spin" /> : gwReady ? <Send className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                    onClick={handleSend}>
                    {busy === 'wa' ? 'Menyiapkan…' : gwLabel}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
