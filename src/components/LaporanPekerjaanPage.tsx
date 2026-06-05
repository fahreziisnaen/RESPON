import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import {
  ClipboardList, Plus, Trash2, Upload, Image, Save, CheckCircle2, Loader2, LayoutGrid, Pencil, CloudRain, Users, RotateCcw,
  Send, WifiOff, FileImage, MessageSquare, Sparkles, RefreshCw,
} from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type {
  DataMaster, LaporanPekerjaanFormData, PekerjaanItem,
} from '../types'
import { BIDANG_LIST } from '../types'
import { SearchableSelect } from './ui/SearchableSelect'
import { Button } from './ui/Button'
import { generateLaporanPekerjaan } from '../lib/templates'
import { saveRecord, updateRecord, isConflict, resolveConflict } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'
import { PekerjaanFlyer } from './report/PekerjaanFlyer'
import { renderFlyerImageUrl } from '../lib/reports/flyer-image'
import { generateAiFlyer } from '../lib/ai-flyer'

interface LaporanPekerjaanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string) => void
  lockedGis?: string[]
  showBidang?: boolean
  editingId?: number
  editingData?: LaporanPekerjaanFormData
  onEditComplete?: () => void
}

function makeItem(): PekerjaanItem {
  return { id: crypto.randomUUID(), pekerjaan: '', persentase: '', bidang: '' }
}

function nowTimestamp(): string {
  return format(new Date(), 'yyyy-MM-dd')
}


const MAX_PHOTOS = 4

const CUACA_OPTIONS = [
  'Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Sedang', 'Hujan Lebat',
  'Petir', 'Berkabut', 'Berangin',
]

export function LaporanPekerjaanPage({
  dataMaster,
  gatewayOnline,
  gatewayConfigured,
  onSendViaGateway,
  lockedGis,
  showBidang = false,
  editingId,
  editingData,
  onEditComplete,
}: LaporanPekerjaanPageProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const DRAFT_KEY = `draft_laporan_pekerjaan_${singleGi ?? 'all'}`
  const defaultForm: LaporanPekerjaanFormData = {
    tipe: 'harian', uptUltg: '', bidangLaporan: '', timestamp: nowTimestamp(),
    lokasi: lockedGis?.[0] ?? '', namaPekerjaan: '', nomorWP: '', waktuLaporan: '',
    pPekerjaan: '', pK3: '', piketGi: '', items: [makeItem()], cuaca: '',
    photoUrls: [], photoGridUrl: '', keterangan: '',
  }
  const [form, setForm] = useState<LaporanPekerjaanFormData>(() =>
    editingData ?? readDraft<LaporanPekerjaanFormData>(DRAFT_KEY) ?? defaultForm
  )

  useEffect(() => {
    if (editingData) { setForm(editingData); setSaveStatus('idle'); setSavedId(null) }
  }, [editingData])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  // id record yg sudah tersimpan → operasi berikutnya jadi update, cegah dobel
  const [savedId, setSavedId] = useState<number | null>(null)
  const currentId = editingId ?? savedId
  const saveInProgress = useRef(false)
  const { hasDraft, clearDraft } = useFormDraft(DRAFT_KEY, form, !editingData)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ index: number; total: number; percent: number } | null>(null)
  const [gridModalOpen, setGridModalOpen] = useState(false)
  const [modalInitialPhotos, setModalInitialPhotos] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const set = (patch: Partial<LaporanPekerjaanFormData>) =>
    setForm(prev => ({ ...prev, ...patch }))

  const addItem = () => set({ items: [...form.items, makeItem()] })

  const removeItem = (id: string) =>
    set({ items: form.items.filter(i => i.id !== id) })

  const updateItem = (id: string, patch: Partial<PekerjaanItem>) =>
    set({ items: form.items.map(i => i.id === id ? { ...i, ...patch } : i) })

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    const remaining = MAX_PHOTOS - form.photoUrls.length
    const toUpload = files.slice(0, remaining)
    if (!toUpload.length) return
    if (fileInputRef.current) fileInputRef.current.value = ''

    setUploading(true)
    const uploaded: string[] = []
    for (let i = 0; i < toUpload.length; i++) {
      setUploadProgress({ index: i + 1, total: toUpload.length, percent: 0 })
      try {
        const url = await uploadWithProgress(toUpload[i], percent => {
          setUploadProgress({ index: i + 1, total: toUpload.length, percent })
        })
        uploaded.push(url)
      } catch { /* skip single-file failure */ }
    }
    setUploading(false)
    setUploadProgress(null)

    if (uploaded.length > 0) {
      const allPhotos = [...form.photoUrls, ...uploaded]
      setModalInitialPhotos(allPhotos)
      setGridModalOpen(true)
    }
  }, [form.photoUrls])

  const openGridModal = () => {
    setModalInitialPhotos([...form.photoUrls])
    setGridModalOpen(true)
  }

  const handleGridConfirm = (photoUrls: string[], gridUrl: string) => {
    set({ photoUrls, photoGridUrl: gridUrl })
    setGridModalOpen(false)
  }

  const preview = useMemo(() => generateLaporanPekerjaan(form), [form])
  const gridUrl = form.photoGridUrl || undefined

  // ── Flyer (versi web → image untuk WA) ──────────────────────
  const [previewMode, setPreviewMode] = useState<'flyer' | 'ai' | 'wa'>('flyer')
  const [aiUrl, setAiUrl] = useState<string | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const flyerRef = useRef<HTMLDivElement>(null)
  const flyerBoxRef = useRef<HTMLDivElement>(null)
  const [flyerScale, setFlyerScale] = useState(0.45)
  const [flyerH, setFlyerH] = useState(0)
  const [flyerSending, setFlyerSending] = useState(false)
  const [flyerError, setFlyerError] = useState('')

  useEffect(() => {
    const measure = () => {
      const bw = flyerBoxRef.current?.clientWidth ?? 1024
      setFlyerScale(Math.min(1, bw / 1024))
      if (flyerRef.current) setFlyerH(flyerRef.current.offsetHeight)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (flyerBoxRef.current) ro.observe(flyerBoxRef.current)
    return () => ro.disconnect()
  }, [form, previewMode])

  const flyerCaption = useMemo(() => {
    const tgl = (() => { try { return format(parseISO(form.timestamp), 'd MMMM yyyy', { locale: idLocale }) } catch { return form.timestamp } })()
    const valid = form.items.filter(i => i.pekerjaan.trim())
    const total = valid.length ? Math.round(valid.reduce((s, i) => s + Number(i.persentase || 0), 0) / valid.length) : 0
    const lines = [
      '*LAPORAN PROGRESS PEKERJAAN*',
      form.namaPekerjaan || '',
      `📍 ${form.lokasi || '-'} · ${tgl}${form.waktuLaporan ? ` · ${form.waktuLaporan} WIB` : ''}`,
      `Progress: *${total}%*`,
    ].filter(Boolean)
    return lines.join('\n')
  }, [form])

  const gwReady = gatewayConfigured && gatewayOnline === true
  const gwLabel = !gatewayConfigured
    ? 'Konfigurasi Gateway dulu'
    : gatewayOnline === false ? 'Gateway offline'
    : gatewayOnline === null ? 'Mengecek gateway...'
    : 'Kirim Flyer ke WhatsApp — Pilih Kontak / Grup'

  const buildParams = (f: LaporanPekerjaanFormData) => ({
    type: 'laporan_pekerjaan' as const,
    data: f,
    meta: {
      label: `Laporan Pekerjaan ${f.tipe === 'kritikal' ? 'Kritikal' : 'Harian'}`,
      tanggal: format(new Date(), 'yyyy-MM-dd'),
      waktu: format(new Date(), 'HH:mm'),
      lokasi: showBidang ? (f.bidangLaporan || f.uptUltg) : f.lokasi,
      summary: `${f.items.filter(i => i.pekerjaan.trim()).length} pekerjaan`,
    },
  })

  const doSave = useCallback(async (): Promise<boolean> => {
    const canSave = showBidang ? (!!form.uptUltg && !!form.bidangLaporan) : (!!form.uptUltg && !!form.lokasi)
    if (!canSave) return false
    if (saveInProgress.current) return false
    saveInProgress.current = true
    try {
      const params = buildParams(form)
      const result = currentId ? await updateRecord(currentId, params) : await saveRecord(params)
      if (isConflict(result)) {
        setSaveStatus('idle')
        const resolved = await resolveConflict(result, params)
        if (resolved) { setSavedId(resolved.existingId); setSaveStatus('saved'); clearDraft(); if (editingId) onEditComplete?.(); return true }
        return false
      }
      setSaveStatus(result ? 'saved' : 'error')
      if (result) { clearDraft(); if (!currentId) setSavedId(result.id); if (editingId) onEditComplete?.() }
      return !!result
    } finally {
      saveInProgress.current = false
    }
  }, [form, showBidang, currentId, editingId, onEditComplete])

  const handleSave = useCallback(async () => {
    setSaveStatus('saving')
    await doSave()
  }, [doSave])

  const handleSendViaGateway = useCallback(async (message: string, imageUrl?: string) => {
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const ok = await doSave()
      if (!ok) return
    }
    onSendViaGateway(message, imageUrl)
  }, [saveStatus, doSave, onSendViaGateway])

  const handleSendFlyer = useCallback(async () => {
    if (!flyerRef.current || flyerSending) return
    setFlyerError('')
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const ok = await doSave()
      if (!ok) { setFlyerError('Gagal menyimpan laporan. Coba lagi.'); return }
    }
    setFlyerSending(true)
    try {
      const imageUrl = await renderFlyerImageUrl(flyerRef.current, `Flyer_Pekerjaan_${form.timestamp}.png`)
      onSendViaGateway(flyerCaption, imageUrl)
    } catch (e) {
      setFlyerError(e instanceof Error ? e.message : 'Gagal membuat gambar flyer')
    } finally {
      setFlyerSending(false)
    }
  }, [flyerSending, saveStatus, doSave, form.timestamp, flyerCaption, onSendViaGateway])

  const handleGenerateAi = useCallback(async () => {
    if (aiBusy) return
    setAiBusy(true); setAiError('')
    try {
      const url = await generateAiFlyer(form)
      setAiUrl(url)
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Gagal membuat flyer dengan AI')
    } finally {
      setAiBusy(false)
    }
  }, [aiBusy, form])

  const handleSendAi = useCallback(async () => {
    if (!aiUrl) return
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const ok = await doSave()
      if (!ok) { setAiError('Gagal menyimpan laporan. Coba lagi.'); return }
    }
    onSendViaGateway(flyerCaption, aiUrl)
  }, [aiUrl, saveStatus, doSave, flyerCaption, onSendViaGateway])

  const inputCls = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

      {/* ── Left: Form ─────────────────────────────────────────── */}
      <div className="space-y-3">

        {editingId && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm">
            <Pencil className="h-4 w-4 text-amber-600 flex-shrink-0" />
            <span className="text-amber-700 font-medium flex-1">Mode Edit — Catatan #{editingId}</span>
            <button type="button" onClick={onEditComplete} className="text-amber-500 hover:text-amber-700 text-xs font-semibold">Batal</button>
          </div>
        )}

        {hasDraft && !editingId && (
          <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm">
            <RotateCcw className="h-4 w-4 text-sky-600 flex-shrink-0" />
            <span className="text-sky-700 flex-1">Draft dipulihkan dari sesi sebelumnya.</span>
            <button type="button" onClick={() => { clearDraft(); setForm(defaultForm) }}
              className="text-sky-500 hover:text-sky-700 text-xs font-semibold">Hapus</button>
          </div>
        )}

        {/* Header info */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <ClipboardList className="h-3.5 w-3.5 text-pln-blue" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Informasi Laporan</span>
          </div>
          <div className="card-section-body">

            {/* UPT / ULTG + Bidang — hanya untuk user ULTG */}
            {showBidang && (
              <>
                <div>
                  <label className="field-label">UPT / ULTG</label>
                  <SearchableSelect
                    value={form.uptUltg}
                    onChange={v => set({ uptUltg: v })}
                    options={dataMaster.uptUltg}
                    placeholder="Pilih UPT / ULTG..."
                    className="!h-9"
                  />
                </div>
                <div>
                  <label className="field-label">Bidang</label>
                  <SearchableSelect
                    value={form.bidangLaporan}
                    onChange={v => set({ bidangLaporan: v })}
                    options={BIDANG_LIST}
                    placeholder="Pilih bidang..."
                    className="!h-9"
                  />
                </div>
              </>
            )}

            {/* UPT/ULTG + Lokasi — untuk admin GI */}
            {!showBidang && (
              <>
                <div>
                  <label className="field-label">UPT / ULTG</label>
                  <SearchableSelect
                    value={form.uptUltg}
                    onChange={v => set({ uptUltg: v })}
                    options={dataMaster.uptUltg}
                    placeholder="Pilih UPT / ULTG..."
                    className="!h-9"
                  />
                </div>
                <div>
                  <label className="field-label">Lokasi / GI</label>
                  <SearchableSelect
                    value={form.lokasi}
                    onChange={v => set({ lokasi: v })}
                    options={lockedGis ?? dataMaster.lokasi}
                    placeholder="Pilih lokasi..."
                    disabled={!!singleGi}
                    className="!h-9"
                  />
                </div>
              </>
            )}

            {/* Tanggal */}
            <div>
              <label className="field-label">Tanggal</label>
              <input
                type="date"
                value={/^\d{4}-\d{2}-\d{2}$/.test(form.timestamp) ? form.timestamp : nowTimestamp()}
                onChange={e => set({ timestamp: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Nama Pekerjaan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-amber-50">
              <ClipboardList className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Detail Pekerjaan</span>
          </div>
          <div className="card-section-body">
            <div>
              <label className="field-label">Nama / Judul Pekerjaan</label>
              <textarea
                rows={2}
                value={form.namaPekerjaan}
                onChange={e => set({ namaPekerjaan: e.target.value })}
                placeholder="Contoh: Pemeliharaan 2 Tahunan Relay Proteksi TL Bay New Porong #2 di GI Sidoarjo"
                className="rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors resize-none"
              />
            </div>
            <div>
              <label className="field-label">Nomor Working Permit</label>
              <input
                value={form.nomorWP}
                onChange={e => set({ nomorWP: e.target.value })}
                placeholder="Contoh: WP/2026/05/001"
                className={inputCls}
              />
            </div>
            <div>
              <label className="field-label">Waktu Laporan</label>
              <input
                type="time"
                value={form.waktuLaporan}
                onChange={e => set({ waktuLaporan: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Personil */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <Users className="h-3.5 w-3.5 text-blue-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Personil</span>
          </div>
          <div className="card-section-body">
            <div>
              <label className="field-label">P. Pekerjaan</label>
              <input
                value={form.pPekerjaan}
                onChange={e => set({ pPekerjaan: e.target.value })}
                placeholder="Nama penanggung jawab pekerjaan"
                className={inputCls}
              />
            </div>
            <div>
              <label className="field-label">P. K3</label>
              <input
                value={form.pK3}
                onChange={e => set({ pK3: e.target.value })}
                placeholder="Nama petugas K3"
                className={inputCls}
              />
            </div>
            <div>
              <label className="field-label">Piket GI</label>
              <input
                value={form.piketGi}
                onChange={e => set({ piketGi: e.target.value })}
                placeholder="Nama petugas piket GI"
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Progress items */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-green-50">
              <ClipboardList className="h-3.5 w-3.5 text-green-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Progress Pekerjaan</span>
          </div>
          <div className="card-section-body">
            <div className="space-y-3">
              {form.items.map((item, idx) => (
                <div key={item.id} className="rounded-xl border border-pln-border bg-pln-surface p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-500">Langkah {idx + 1}</span>
                    {form.items.length > 1 && (
                      <button type="button" onClick={() => removeItem(item.id)}
                        className="h-6 w-6 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    value={item.pekerjaan}
                    onChange={e => updateItem(item.id, { pekerjaan: e.target.value })}
                    placeholder="Nama langkah / aktivitas..."
                    className="h-9 w-full rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                  />
                  <div className="grid grid-cols-2 gap-2 items-end">
                    <div>
                      <label className="text-[10px] text-gray-400 mb-0.5 block">Progress (%)</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.persentase}
                        onChange={e => updateItem(item.id, { persentase: e.target.value })}
                        placeholder="0–100"
                        className="h-8 w-full rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                      />
                    </div>
                    <div className={[
                      'h-8 rounded-lg flex items-center justify-center text-xs font-semibold border',
                      String(item.persentase) === '100'
                        ? 'bg-green-50 border-green-200 text-green-700'
                        : 'bg-gray-50 border-pln-border text-gray-400',
                    ].join(' ')}>
                      {String(item.persentase) === '100' ? '✅ Selesai' : item.persentase ? `${item.persentase}%` : '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {/* Total progress summary */}
            {(() => {
              const validItems = form.items.filter(i => i.pekerjaan.trim())
              if (validItems.length === 0) return null
              const total = Math.round(
                validItems.reduce((s, i) => s + Number(i.persentase || 0), 0) / validItems.length,
              )
              return (
                <div className="rounded-xl border border-pln-border bg-blue-50 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-gray-600">Total Progress</span>
                    <span className={['font-bold tabular-nums', total === 100 ? 'text-green-600' : 'text-pln-blue'].join(' ')}>
                      {total}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white border border-pln-border overflow-hidden">
                    <div
                      className={['h-full rounded-full transition-all duration-300', total === 100 ? 'bg-green-500' : 'bg-pln-blue'].join(' ')}
                      style={{ width: `${total}%` }}
                    />
                  </div>
                </div>
              )
            })()}

            <button
              type="button"
              onClick={addItem}
              className="w-full h-9 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-1.5 mt-1"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Langkah
            </button>
          </div>
        </div>

        {/* Kondisi Cuaca */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-sky-50">
              <CloudRain className="h-3.5 w-3.5 text-sky-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Kondisi Cuaca</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CUACA_OPTIONS.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => set({ cuaca: form.cuaca === c ? '' : c })}
                  className={[
                    'h-9 rounded-xl border text-xs font-semibold transition-all duration-150',
                    form.cuaca === c
                      ? 'bg-pln-blue border-pln-blue text-white shadow-sm'
                      : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue hover:text-pln-blue',
                  ].join(' ')}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              value={form.cuaca}
              onChange={e => set({ cuaca: e.target.value })}
              placeholder="Atau ketik kondisi cuaca..."
              className={inputCls + ' mt-2'}
            />
          </div>
        </div>

        {/* Photo upload */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-purple-50">
              <Image className="h-3.5 w-3.5 text-purple-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Foto</span>
            <span className="ml-auto text-[10px] text-gray-400">maks {MAX_PHOTOS} foto</span>
          </div>
          <div className="card-section-body">

            {/* Grid preview (set after modal confirm) */}
            {form.photoGridUrl ? (
              <div className="rounded-xl overflow-hidden border border-pln-border mb-2">
                <img src={form.photoGridUrl} alt="Grid foto" className="w-full block" />
                <div className="flex items-center justify-between px-3 py-1.5">
                  <p className="text-[10px] text-gray-400">Grid foto yang akan dikirim ke WA</p>
                  <button
                    type="button"
                    onClick={openGridModal}
                    className="flex items-center gap-1 text-[10px] text-pln-blue font-semibold hover:underline"
                  >
                    <LayoutGrid className="h-3 w-3" />
                    Kelola Grid
                  </button>
                </div>
              </div>
            ) : form.photoUrls.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {form.photoUrls.map((url, idx) => (
                  <div key={url} className="rounded-lg overflow-hidden border border-pln-border aspect-square bg-gray-100">
                    <img src={url} alt={`foto ${idx + 1}`} className="h-full w-full object-cover" />
                  </div>
                ))}
              </div>
            )}

            {/* Upload progress bar */}
            {uploading && uploadProgress && (
              <div className="space-y-1.5 mb-2">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Mengunggah foto {uploadProgress.index}/{uploadProgress.total}...
                  </span>
                  <span className="font-medium tabular-nums">{uploadProgress.percent}%</span>
                </div>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-pln-blue transition-all duration-100"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Buttons row */}
            <div className="flex gap-2">
              {form.photoUrls.length < MAX_PHOTOS && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="flex-1 h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-2 disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Mengunggah...' : `Upload Foto (${form.photoUrls.length}/${MAX_PHOTOS})`}
                  </button>
                </>
              )}
              {form.photoUrls.length > 0 && !form.photoGridUrl && (
                <button
                  type="button"
                  onClick={openGridModal}
                  disabled={uploading}
                  className="h-10 px-3 rounded-xl border border-pln-border text-xs text-gray-500 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center gap-1.5 disabled:opacity-40"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Buat Grid
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Keterangan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-gray-50">
              <ClipboardList className="h-3.5 w-3.5 text-gray-400" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Keterangan</span>
            <span className="ml-auto text-[10px] text-gray-400">opsional</span>
          </div>
          <div className="card-section-body">
            <textarea
              rows={2}
              value={form.keterangan}
              onChange={e => set({ keterangan: e.target.value })}
              placeholder="Catatan tambahan..."
              className="rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors resize-none"
            />
          </div>
        </div>

        {/* Save */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={(showBidang ? (!form.uptUltg || !form.bidangLaporan) : (!form.uptUltg || !form.lokasi)) || saveStatus === 'saving'}
            className={[
              'w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40',
              saveStatus === 'saved'
                ? 'bg-green-500 text-white'
                : saveStatus === 'error'
                ? 'bg-red-500 text-white'
                : 'bg-pln-blue text-white hover:bg-pln-blue-dark',
            ].join(' ')}
          >
            {saveStatus === 'saving' ? <><Loader2 className="h-4 w-4 animate-spin" /> Menyimpan...</>
              : saveStatus === 'saved' ? <><CheckCircle2 className="h-4 w-4" /> Tersimpan</>
              : saveStatus === 'error' ? <><Save className="h-4 w-4" /> Gagal Simpan</>
              : editingId ? <><Save className="h-4 w-4" /> Perbarui Catatan</>
              : <><Save className="h-4 w-4" /> Simpan ke Riwayat</>}
          </button>
          {saveStatus === 'error' && (
            <p className="text-xs text-red-500 text-center">Gagal menyimpan ke database. Periksa koneksi dan coba lagi.</p>
          )}
          {saveStatus === 'saved' && (
            <p className="text-xs text-green-600 text-center">Data berhasil disimpan ke riwayat.</p>
          )}
        </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────── */}
      <div className="xl:sticky xl:top-6 xl:self-start space-y-3">

        {/* Mode toggle */}
        <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold">
          {([['flyer', 'Flyer', FileImage], ['ai', 'Flyer AI', Sparkles], ['wa', 'Pesan WA', MessageSquare]] as [typeof previewMode, string, typeof FileImage][]).map(([m, label, Icon]) => (
            <button key={m} type="button" onClick={() => setPreviewMode(m)}
              className={`flex-1 py-2 flex items-center justify-center gap-1.5 transition-colors ${previewMode === m ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {previewMode === 'flyer' ? (
          <div className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-blue-50"><FileImage className="h-3.5 w-3.5 text-pln-blue" /></div>
              <span className="text-sm font-semibold text-gray-700">Preview Flyer</span>
              <span className="ml-auto text-[10px] text-gray-400">dikirim ke WA sebagai gambar</span>
            </div>
            <div className="card-section-body space-y-3">
              {/* Flyer ter-skala agar muat di panel; ref menunjuk ke flyer ukuran penuh */}
              <div ref={flyerBoxRef} className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                <div style={{ height: flyerH ? flyerH * flyerScale : undefined, overflow: 'hidden' }}>
                  <div style={{ transform: `scale(${flyerScale})`, transformOrigin: 'top left', width: 1024 }}>
                    <div ref={flyerRef} style={{ width: 1024 }}>
                      <PekerjaanFlyer form={form} />
                    </div>
                  </div>
                </div>
              </div>

              {flyerError && <p className="text-xs text-red-500 text-center">{flyerError}</p>}

              <Button
                variant={gwReady ? 'secondary' : 'ghost'}
                size="md"
                fullWidth
                disabled={flyerSending}
                icon={flyerSending ? <Loader2 className="h-4 w-4 animate-spin" /> : gwReady ? <Send className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                onClick={handleSendFlyer}
                className={!gwReady ? 'border border-dashed border-pln-border text-gray-400 cursor-pointer' : ''}
              >
                {flyerSending ? 'Membuat gambar flyer…' : gwLabel}
              </Button>
            </div>
          </div>
        ) : previewMode === 'ai' ? (
          <div className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-violet-50"><Sparkles className="h-3.5 w-3.5 text-violet-600" /></div>
              <span className="text-sm font-semibold text-gray-700">Flyer AI</span>
              <span className="ml-auto text-[10px] text-gray-400">OpenAI gpt-image-1</span>
            </div>
            <div className="card-section-body space-y-3">
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-700">
                Hasil AI bisa kurang akurat pada teks/angka — verifikasi sebelum dikirim. Tiap generate dikenakan biaya OpenAI.
              </div>

              {aiUrl ? (
                <div className="rounded-xl overflow-hidden border border-pln-border shadow-sm">
                  <img src={aiUrl} alt="Flyer AI" className="w-full block" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface/50 py-12 text-center text-sm text-gray-400">
                  <Sparkles className="h-9 w-9 mx-auto mb-2 text-gray-300" />
                  Belum ada flyer AI. Klik tombol di bawah untuk membuat.
                </div>
              )}

              {aiError && <p className="text-xs text-red-500 text-center">{aiError}</p>}

              <Button
                variant="outline" size="md" fullWidth disabled={aiBusy}
                icon={aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : aiUrl ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                onClick={handleGenerateAi}
              >
                {aiBusy ? 'Membuat flyer AI… (10–40 dtk)' : aiUrl ? 'Generate Ulang' : 'Generate Flyer dengan AI'}
              </Button>

              {aiUrl && (
                <Button
                  variant={gwReady ? 'secondary' : 'ghost'} size="md" fullWidth disabled={aiBusy}
                  icon={gwReady ? <Send className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                  onClick={handleSendAi}
                  className={!gwReady ? 'border border-dashed border-pln-border text-gray-400 cursor-pointer' : ''}
                >
                  {gwLabel}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="card-section">
            <WhatsAppPreview
              message={preview}
              imageUrl={gridUrl}
              title="Preview Laporan Pekerjaan"
              gatewayOnline={gatewayOnline}
              gatewayConfigured={gatewayConfigured}
              onSendViaGateway={() => handleSendViaGateway(preview, gridUrl)}
            />
          </div>
        )}
      </div>

      {/* Photo grid modal */}
      <PhotoGridModal
        open={gridModalOpen}
        onClose={() => setGridModalOpen(false)}
        initialPhotos={modalInitialPhotos}
        maxPhotos={MAX_PHOTOS}
        onConfirm={handleGridConfirm}
      />
    </div>
  )
}
