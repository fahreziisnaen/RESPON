import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from 'react'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import { Sparkles, Loader2, Download, Send, WifiOff, RefreshCw, ClipboardList, ArrowUp, ArrowDown, Images, Crop, ChevronDown, Search, Eye, EyeOff } from 'lucide-react'
import type { GangguanRecord, LaporanPekerjaanFormData, PhotoFrame } from '../../types'
import { listGangguan, getGangguan } from '../../lib/gangguan-api'
import { renderFlyer } from '../../lib/ai-flyer'
import { Button } from '../ui/Button'

const DEFAULT_FRAME: PhotoFrame = { s: 1, x: 0, y: 0 }
const GEN_STAGES = ['Menyiapkan data laporan…', 'Menyusun tata letak flyer…', 'Menempelkan foto asli…', 'Merender gambar resolusi tinggi…', 'Menyelesaikan…']

/** Aspect rasio slot foto di flyer sesuai posisi (i) & jumlah (n). */
function slotAspect(i: number, n: number): number {
  if (n === 1) return 1008 / 670
  if (i === 0) return 448 / 670
  if (i === 1) return 550 / 670
  if (n === 3) return 550 / 127
  return 269 / 127
}

/** Cropper interaktif: seret untuk geser, slider untuk zoom (cover + pan/zoom). */
function PhotoFramer({ url, aspect, frame, onChange }: {
  url: string; aspect: number; frame: PhotoFrame; onChange: (f: PhotoFrame) => void
}) {
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null)
  const drag = useRef<{ px: number; py: number; fx: number; fy: number } | null>(null)

  let bw = 240, bh = bw / aspect
  if (bh > 190) { bh = 190; bw = bh * aspect }
  if (bw > 280) { bw = 280; bh = bw / aspect }
  bw = Math.round(bw); bh = Math.round(bh)

  const clampFrame = useCallback((f: PhotoFrame): PhotoFrame => {
    if (!nat) return f
    const base = Math.max(bw / nat.w, bh / nat.h), k = base * f.s
    const mx = Math.max(0, (nat.w * k / bw - 1) * 50)
    const my = Math.max(0, (nat.h * k / bh - 1) * 50)
    return { s: f.s, x: Math.max(-mx, Math.min(mx, f.x)), y: Math.max(-my, Math.min(my, f.y)) }
  }, [nat, bw, bh])

  const imgStyle = useMemo<CSSProperties>(() => {
    if (!nat) return { display: 'none' }
    const base = Math.max(bw / nat.w, bh / nat.h), k = base * frame.s
    return {
      position: 'absolute', left: `${50 + frame.x}%`, top: `${50 + frame.y}%`,
      width: `${nat.w * k}px`, height: `${nat.h * k}px`, maxWidth: 'none',
      transform: 'translate(-50%,-50%)', userSelect: 'none', pointerEvents: 'none',
    }
  }, [nat, frame, bw, bh])

  return (
    <div className="space-y-2 pt-1">
      <div
        onPointerDown={e => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, fx: frame.x, fy: frame.y } }}
        onPointerMove={e => { const d = drag.current; if (!d) return; onChange(clampFrame({ s: frame.s, x: d.fx + (e.clientX - d.px) / bw * 100, y: d.fy + (e.clientY - d.py) / bh * 100 })) }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
        style={{ width: bw, height: bh, touchAction: 'none' }}
        className="relative mx-auto overflow-hidden rounded-lg border border-pln-border bg-pln-surface cursor-grab active:cursor-grabbing select-none">
        <img src={url} alt="" draggable={false} style={imgStyle}
          onLoad={e => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/40" />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-gray-400 w-8">Zoom</span>
        <input type="range" min={1} max={4} step={0.05} value={frame.s}
          onChange={e => onChange(clampFrame({ s: parseFloat(e.target.value), x: frame.x, y: frame.y }))}
          className="flex-1 accent-pln-blue" />
        <button type="button" className="text-[10px] text-gray-400 hover:text-pln-blue" onClick={() => onChange({ ...DEFAULT_FRAME })}>Reset</button>
      </div>
      <p className="text-[10px] text-gray-400 text-center">Seret gambar untuk geser · slider untuk zoom</p>
    </div>
  )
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
  const [error, setError] = useState('')
  const [photoOrder, setPhotoOrder] = useState<string[]>([])   // urutan foto → menentukan slot di flyer
  const [frames, setFrames] = useState<Record<string, PhotoFrame>>({})   // framing (zoom/geser) per URL foto
  const [editIdx, setEditIdx] = useState<number | null>(null)   // foto yang sedang diatur framing-nya
  const [hideThumbs, setHideThumbs] = useState(false)   // sembunyikan foto pojok kanan-bawah
  const [ddOpen, setDdOpen] = useState(false)   // dropdown pemilihan laporan
  const [query, setQuery] = useState('')        // teks pencarian dropdown
  const [genStage, setGenStage] = useState(0)   // tahapan proses generate (indikator)
  const stageTimer = useRef<number | null>(null)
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
    setDdOpen(false); setQuery('')
    setSelectedId(id); setForm(null); setAiUrl(null); setError(''); setBusy(null); setLoadingForm(true)
    const rec = await getGangguan(id)
    if (selRef.current !== id) return
    setLoadingForm(false)
    if (!rec?.data) { setError('Gagal memuat data laporan.'); return }
    const d = rec.data as LaporanPekerjaanFormData
    setForm(d)
    setPhotoOrder(Array.isArray(d.photoUrls) ? d.photoUrls : [])
    setFrames({}); setEditIdx(null); setHideThumbs(!!d.hideThumbs)
    // Flyer tersimpan dari render sebelumnya → tampilkan (tahan refresh)
    if (d.aiFlyerUrl) setAiUrl(d.aiFlyerUrl)
  }, [])

  // Label slot foto sesuai jumlah (layout flyer adaptif).
  const slotLabel = (i: number, n: number): string => {
    if (n === 1) return 'Foto besar (atas)'
    if (i === 0) return 'Besar — kiri atas'
    if (i === 1) return 'Besar — kanan atas'
    if (n === 3) return 'Besar — bawah'
    if (i === 2) return 'Kecil — bawah 1'
    if (i === 3) return 'Kecil — bawah 2'
    return 'Tidak ditampilkan'
  }

  const movePhoto = (from: number, to: number) => {
    if (to < 0 || to >= photoOrder.length) return
    setPhotoOrder(prev => {
      const next = [...prev]
      const [m] = next.splice(from, 1)
      next.splice(to, 0, m)
      return next
    })
    setEditIdx(null)   // aspect slot berubah → tutup editor framing
  }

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
    setBusy('gen'); setError(''); setGenStage(0)
    // Indikator tahapan (render sinkron tanpa progress nyata → tampilkan tahap berjalan).
    let st = 0
    if (stageTimer.current) clearInterval(stageTimer.current)
    stageTimer.current = window.setInterval(() => { st = Math.min(st + 1, GEN_STAGES.length - 1); setGenStage(st) }, 1200)
    try {
      const photoFrames = photoOrder.map(u => frames[u] || DEFAULT_FRAME)
      const url = await renderFlyer({ ...form, photoUrls: photoOrder, photoFrames, hideThumbs }, id)
      if (selRef.current === id) setAiUrl(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`)
    } catch (e) {
      if (selRef.current === id) setError(e instanceof Error ? e.message : 'Gagal membuat flyer')
    } finally {
      if (stageTimer.current) { clearInterval(stageTimer.current); stageTimer.current = null }
      if (selRef.current === id) setBusy(null)
    }
  }, [form, busy, selectedId, photoOrder, frames, hideThumbs])

  const handleDownload = useCallback(async () => {
    if (!aiUrl || busy) return
    setBusy('png'); setError('')
    try {
      const resp = await fetch(aiUrl)
      const blob = await resp.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Flyer_${form?.timestamp ?? 'pekerjaan'}.png`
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

  const selectedRec = records.find(r => r.id === selectedId) || null
  const filtered = query.trim()
    ? records.filter(r => `${r.nama || ''} ${r.lokasi || ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    : records

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:items-start">
      {/* Kiri — pemilihan laporan (dropdown searchable) */}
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
          <div className="relative">
            <button type="button" onClick={() => setDdOpen(o => !o)} disabled={loadingList}
              className="w-full flex items-center gap-2 rounded-xl border border-pln-border bg-white px-3 py-2.5 text-left hover:border-pln-blue/50 transition-colors disabled:opacity-50">
              <div className="flex-1 min-w-0">
                {selectedRec ? (
                  <>
                    <p className="text-sm font-semibold text-gray-800 truncate">{selectedRec.nama || selectedRec.lokasi || 'Laporan'}</p>
                    <p className="text-[11px] text-gray-500 truncate">{selectedRec.lokasi}{selectedRec.jenis_gangguan ? ` · ${selectedRec.jenis_gangguan}` : ''} · {fmtShort(selectedRec.tanggal)}</p>
                  </>
                ) : (
                  <span className="text-sm text-gray-400">{loadingList ? 'Memuat laporan…' : 'Pilih laporan…'}</span>
                )}
              </div>
              <ChevronDown className={`h-4 w-4 text-gray-400 flex-shrink-0 transition-transform ${ddOpen ? 'rotate-180' : ''}`} />
            </button>

            {ddOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setDdOpen(false)} />
                <div className="absolute z-20 mt-1 w-full rounded-xl border border-pln-border bg-white shadow-lg overflow-hidden">
                  <div className="p-2 border-b border-pln-border">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                      <input autoFocus value={query} onChange={e => setQuery(e.target.value)}
                        placeholder="Cari nama pekerjaan / lokasi…"
                        className="w-full rounded-lg border border-pln-border pl-8 pr-2 py-1.5 text-sm focus:border-pln-blue outline-none" />
                    </div>
                  </div>
                  <div className="max-h-[320px] overflow-y-auto">
                    {filtered.length === 0 ? (
                      <div className="py-8 text-center text-sm text-gray-400">{records.length === 0 ? 'Belum ada laporan pekerjaan.' : 'Tidak ada yang cocok.'}</div>
                    ) : filtered.map(r => (
                      <button key={r.id} type="button" onClick={() => selectRecord(r.id)}
                        className={`w-full text-left px-3 py-2 border-b border-pln-surface last:border-0 hover:bg-pln-surface transition-colors ${r.id === selectedId ? 'bg-blue-50' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-gray-800 truncate">{r.nama || r.lokasi || '—'}</span>
                          <span className="text-[11px] text-gray-400 flex-shrink-0">{fmtShort(r.tanggal)}</span>
                        </div>
                        <p className="text-[11px] text-gray-500 truncate">{r.lokasi || '-'}{r.jenis_gangguan ? ` · ${r.jenis_gangguan}` : ''}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Kanan — generate flyer + preview + edit (sticky di desktop) */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-violet-50"><Sparkles className="h-3.5 w-3.5 text-violet-600" /></div>
            <span className="text-sm font-semibold text-gray-700">Flyer Laporan</span>
            <span className="ml-auto text-[10px] text-gray-400">Render HTML · presisi</span>
          </div>
          <div className="card-section-body space-y-3">
            {!selectedId ? (
              <div className="py-16 text-center text-sm text-gray-400">
                <Sparkles className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                Pilih laporan untuk membuat flyer.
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
                  <p className="text-gray-500">Progress <b className="text-gray-700">{totalProgress}%</b> · {form.items.filter(i => i.pekerjaan.trim()).length} langkah · {photoOrder.length} foto</p>
                </div>

                {/* Editor posisi foto — urutan menentukan slot di flyer */}
                {photoOrder.length > 0 && (
                  <div className="rounded-xl border border-pln-border p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
                      <Images className="h-3.5 w-3.5 text-pln-blue" /> Atur posisi foto
                    </div>
                    <p className="text-[10px] text-gray-400 -mt-1">
                      Urutan menentukan slot. {photoOrder.length === 1 ? '1 foto besar.'
                        : photoOrder.length === 2 ? '2 foto besar di atas.'
                        : photoOrder.length === 3 ? '2 besar di atas, 1 besar di bawah.'
                        : '2 besar di atas, 2 kecil di bawah.'}
                    </p>

                    {/* Sembunyikan foto pojok kanan-bawah → note melebar ke area itu */}
                    {photoOrder.length >= 3 && (
                      <button type="button" disabled={!!busy} onClick={() => setHideThumbs(v => !v)}
                        className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${hideThumbs ? 'border-pln-blue bg-blue-50 text-pln-blue' : 'border-pln-border text-gray-500 hover:border-pln-blue/50'}`}>
                        {hideThumbs ? <EyeOff className="h-3.5 w-3.5 flex-shrink-0" /> : <Eye className="h-3.5 w-3.5 flex-shrink-0" />}
                        <span className="flex-1 text-left">
                          {hideThumbs ? `Foto ${photoOrder.length >= 4 ? '3 & 4' : '3'} disembunyikan — note mengisi area itu` : `Sembunyikan foto ${photoOrder.length >= 4 ? '3 & 4' : '3'} (pojok kanan-bawah)`}
                        </span>
                      </button>
                    )}
                    <div className="space-y-1.5">
                      {photoOrder.map((url, i) => {
                        const framed = frames[url] && (frames[url].s !== 1 || frames[url].x !== 0 || frames[url].y !== 0)
                        const hidden = hideThumbs && i >= 2   // foto pojok kanan-bawah yg disembunyikan
                        return (
                        <div key={url} className={`rounded-lg border bg-white overflow-hidden ${hidden ? 'border-dashed border-gray-300 opacity-60' : 'border-pln-border'}`}>
                          <div className="flex items-center gap-2 p-1.5">
                            <img src={url} alt="" className="h-11 w-11 rounded object-cover flex-shrink-0 bg-pln-surface" />
                            <div className="flex-1 min-w-0">
                              <p className="text-[11px] font-semibold text-gray-700">Foto {i + 1}{framed && <span className="text-pln-blue"> · diatur</span>}</p>
                              <p className={`text-[10px] font-medium ${hidden ? 'text-gray-400' : 'text-pln-blue'}`}>{hidden ? 'Disembunyikan — note mengisi area' : slotLabel(i, photoOrder.length)}</p>
                            </div>
                            <button type="button" disabled={!!busy} onClick={() => setEditIdx(editIdx === i ? null : i)}
                              className={`h-7 w-7 flex items-center justify-center rounded-lg transition-colors flex-shrink-0 ${editIdx === i ? 'bg-pln-blue text-white' : 'text-gray-400 hover:bg-pln-surface hover:text-pln-blue'}`}
                              title="Atur posisi & zoom">
                              <Crop className="h-3.5 w-3.5" />
                            </button>
                            <div className="flex flex-col gap-0.5 flex-shrink-0">
                              <button type="button" disabled={i === 0 || !!busy} onClick={() => movePhoto(i, i - 1)}
                                className="h-5 w-7 flex items-center justify-center rounded text-gray-400 hover:bg-pln-surface hover:text-pln-blue transition-colors disabled:opacity-25" title="Naik">
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" disabled={i === photoOrder.length - 1 || !!busy} onClick={() => movePhoto(i, i + 1)}
                                className="h-5 w-7 flex items-center justify-center rounded text-gray-400 hover:bg-pln-surface hover:text-pln-blue transition-colors disabled:opacity-25" title="Turun">
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          {editIdx === i && (
                            <div className="border-t border-pln-border bg-pln-surface/40 p-2">
                              <PhotoFramer url={url} aspect={slotAspect(i, photoOrder.length)}
                                frame={frames[url] || DEFAULT_FRAME}
                                onChange={f => setFrames(prev => ({ ...prev, [url]: f }))} />
                            </div>
                          )}
                        </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {busy === 'gen' ? (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-6 w-6 text-violet-500 animate-spin flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-violet-700">{GEN_STAGES[genStage]}</p>
                        <div className="mt-2 h-1.5 rounded-full bg-violet-100 overflow-hidden">
                          <div className="h-full bg-violet-500 rounded-full transition-all duration-700"
                            style={{ width: `${((genStage + 1) / GEN_STAGES.length) * 100}%` }} />
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-2.5">Foto &amp; teks ditempel apa adanya — mohon tunggu sebentar.</p>
                  </div>
                ) : aiUrl ? (
                  <div className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                    <img src={aiUrl} alt="Flyer Laporan" className="w-full block" />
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
                  {busy === 'gen' ? 'Merender…' : aiUrl ? 'Generate Ulang' : 'Generate Flyer'}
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
