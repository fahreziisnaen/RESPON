import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { format } from 'date-fns'
import {
  ClipboardList, Plus, Trash2, Upload, Image, Save, CheckCircle2, Loader2, LayoutGrid, Pencil, CloudRain, Users, RotateCcw, ChevronUp, ChevronDown, Sparkles, Maximize2, X, Video, Camera,
} from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type {
  DataMaster, LaporanPekerjaanFormData, PekerjaanItem,
} from '../types'
import { BIDANG_LIST } from '../types'
import { SearchableSelect } from './ui/SearchableSelect'
import { generateLaporanPekerjaan } from '../lib/templates'
import { ExpandableTextarea } from './ui/ExpandableTextarea'
import { saveRecord, updateRecord, isConflict, resolveConflict } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'

interface LaporanPekerjaanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string, videoUrl?: string) => void
  lockedGis?: string[]
  showBidang?: boolean
  isPdkb?: boolean
  defaultUpt?: string
  editingId?: number
  editingData?: LaporanPekerjaanFormData
  onEditComplete?: () => void
  /** Setelah tersimpan → redirect ke Generate Laporan dengan record terpilih otomatis. */
  onGenerateFlyer?: (preset: { category: 'pekerjaan'; pekerjaanId: number }) => void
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
  isPdkb = false,
  defaultUpt,
  editingId,
  editingData,
  onEditComplete,
  onGenerateFlyer,
}: LaporanPekerjaanPageProps) {
  const singleGi = !isPdkb && lockedGis?.length === 1 ? lockedGis[0] : undefined
  const DRAFT_KEY = `draft_laporan_pekerjaan_${isPdkb ? `pdkb_${defaultUpt ?? 'all'}` : (singleGi ?? 'all')}`
  const defaultForm: LaporanPekerjaanFormData = {
    tipe: 'harian',
    uptUltg: isPdkb ? (defaultUpt?.trim() ?? '') : '',
    bidangLaporan: '',
    timestamp: nowTimestamp(),
    lokasi: lockedGis?.[0] ?? '',
    namaPekerjaan: '',
    nomorWP: '',
    nomorProcedure: '',
    nomorIk: '',
    isPdkb: isPdkb || undefined,
    waktuLaporan: '',
    pPekerjaan: '', pSupervisi: '', pK3: '', piketGi: '', items: [makeItem()], cuaca: '',
    photoUrls: [], photoGridUrl: '', videoUrl: '', keterangan: '',
  }
  const [form, setForm] = useState<LaporanPekerjaanFormData>(() => {
    if (editingData) return editingData
    const draft = readDraft<LaporanPekerjaanFormData>(DRAFT_KEY)
    if (draft) {
      return isPdkb
        ? { ...defaultForm, ...draft, isPdkb: true, uptUltg: defaultUpt?.trim() || draft.uptUltg }
        : draft
    }
    return defaultForm
  })

  useEffect(() => {
    if (editingData) { setForm(editingData); setSaveStatus('idle'); setSavedId(null) }
  }, [editingData])

  useEffect(() => {
    if (isPdkb && !editingData && defaultUpt?.trim()) {
      setForm(prev => (prev.uptUltg === defaultUpt.trim() && prev.isPdkb)
        ? prev
        : { ...prev, isPdkb: true, uptUltg: defaultUpt.trim() })
    }
  }, [isPdkb, defaultUpt, editingData])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [gwError, setGwError] = useState('')
  // id record yg sudah tersimpan → operasi berikutnya jadi update, cegah dobel
  const [savedId, setSavedId] = useState<number | null>(null)
  const currentId = editingId ?? savedId
  const saveInProgress = useRef(false)
  const { hasDraft, clearDraft } = useFormDraft(DRAFT_KEY, form, !editingData)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ index: number; total: number; percent: number } | null>(null)
  const [gridModalOpen, setGridModalOpen] = useState(false)
  const [modalInitialPhotos, setModalInitialPhotos] = useState<string[]>([])
  const [ketModalOpen, setKetModalOpen] = useState(false)   // modal khusus isi Keterangan (teks panjang)
  const [videoUploading, setVideoUploading] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const [videoErr, setVideoErr] = useState('')
  const videoInputRef = useRef<HTMLInputElement>(null)
  const videoCamRef = useRef<HTMLInputElement>(null)   // input kamera (capture) — rekam langsung
  const videoAbortRef = useRef<AbortController | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const camInputRef = useRef<HTMLInputElement>(null)   // input kamera foto (capture)

  const set = (patch: Partial<LaporanPekerjaanFormData>) =>
    setForm(prev => ({ ...prev, ...patch }))

  const addItem = () => set({ items: [...form.items, makeItem()] })

  const removeItem = (id: string) =>
    set({ items: form.items.filter(i => i.id !== id) })

  const updateItem = (id: string, patch: Partial<PekerjaanItem>) =>
    set({ items: form.items.map(i => i.id === id ? { ...i, ...patch } : i) })

  const moveItem = (idx: number, dir: -1 | 1) => {
    const j = idx + dir
    if (j < 0 || j >= form.items.length) return
    const next = [...form.items]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    set({ items: next })
  }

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

  const handleVideoChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (videoInputRef.current) videoInputRef.current.value = ''
    const MAX_VIDEO_MB = 10
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setVideoErr(`Video maksimal ${MAX_VIDEO_MB} MB (file ini ${(file.size / 1024 / 1024).toFixed(1)} MB). Perpendek durasi atau kompres dulu.`)
      return
    }
    setVideoErr('')
    const controller = new AbortController()
    videoAbortRef.current = controller
    setVideoUploading(true)
    setVideoProgress(0)
    try {
      const url = await uploadWithProgress(file, pct => setVideoProgress(pct), controller.signal)
      set({ videoUrl: url })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // dibatalkan user — tidak perlu show error
      }
    }
    videoAbortRef.current = null
    setVideoUploading(false)
    setVideoProgress(0)
  }, [])

  const handleCancelVideo = useCallback(() => {
    videoAbortRef.current?.abort()
  }, [])

  const preview = useMemo(() => generateLaporanPekerjaan(form), [form])
  const gridUrl = form.photoGridUrl || undefined

  const buildParams = (f: LaporanPekerjaanFormData) => ({
    type: 'laporan_pekerjaan' as const,
    data: { ...f, isPdkb: isPdkb || f.isPdkb || undefined },
    meta: {
      label: isPdkb
        ? `Laporan Progress Pekerjaan PDKB (${f.tipe === 'kritikal' ? 'Kritikal' : 'Harian'})`
        : `Laporan Pekerjaan ${f.tipe === 'kritikal' ? 'Kritikal' : 'Harian'}`,
      tanggal: format(new Date(), 'yyyy-MM-dd'),
      waktu: format(new Date(), 'HH:mm'),
      lokasi: showBidang ? (f.bidangLaporan || f.uptUltg) : f.lokasi,
      summary: `${f.items.filter(i => i.pekerjaan.trim()).length} pekerjaan`,
    },
  })

  // doSave → kembalikan id record efektif (number) bila berhasil, null bila gagal.
  const doSave = useCallback(async (): Promise<number | null> => {
    const canSave = showBidang ? (!!form.uptUltg && !!form.bidangLaporan) : (!!form.uptUltg && !!form.lokasi)
    if (!canSave) {
      setSaveStatus('idle')
      setGwError(showBidang
        ? 'Pilih UPT / Unit dan Bidang Laporan terlebih dahulu.'
        : 'Pilih UPT / ULTG dan Lokasi GI terlebih dahulu.')
      return null
    }
    if (saveInProgress.current) return null
    saveInProgress.current = true
    try {
      const params = buildParams(form)
      const result = currentId ? await updateRecord(currentId, params) : await saveRecord(params)
      if (isConflict(result)) {
        setSaveStatus('idle')
        const resolved = await resolveConflict(result, params)
        if (resolved) { setGwError(''); setSavedId(resolved.existingId); setSaveStatus('saved'); clearDraft(); if (editingId) onEditComplete?.(); return resolved.existingId }
        return null
      }
      setSaveStatus(result ? 'saved' : 'error')
      if (result) { setGwError(''); clearDraft(); if (!currentId) setSavedId(result.id); if (editingId) onEditComplete?.() }
      else { setGwError('Gagal menyimpan ke riwayat. Periksa koneksi atau hak akses unit Anda.') }
      return result ? (currentId ?? result.id) : null
    } finally {
      saveInProgress.current = false
    }
  }, [form, showBidang, currentId, editingId, onEditComplete])

  const handleSave = useCallback(async () => {
    setGwError('')
    setSaveStatus('saving')
    await doSave()
  }, [doSave])

  const handleSendViaGateway = useCallback(async (message: string, imageUrl?: string, videoUrl?: string) => {
    setGwError('')
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const id = await doSave()
      if (!id) return
    }
    onSendViaGateway(message, imageUrl, videoUrl)
  }, [saveStatus, doSave, onSendViaGateway])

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

            {/* UPT/ULTG + Lokasi — untuk admin GI & PDKB */}
            {!showBidang && (
              <>
                <div>
                  <label className="field-label">{isPdkb ? 'UPT - Unit PDKB' : 'UPT / ULTG'}</label>
                  {isPdkb && defaultUpt?.trim() ? (
                    <input
                      value={form.uptUltg}
                      readOnly
                      className={inputCls + ' bg-gray-50 text-gray-600 cursor-not-allowed'}
                    />
                  ) : (
                    <SearchableSelect
                      value={form.uptUltg}
                      onChange={v => set({ uptUltg: v })}
                      options={isPdkb
                        ? ((dataMaster.uptPdkb && dataMaster.uptPdkb.length > 0)
                            ? dataMaster.uptPdkb
                            : [...new Set((dataMaster.hierarki?.upt ?? []).filter(Boolean))].sort())
                        : dataMaster.uptUltg}
                      placeholder={isPdkb ? 'Pilih UPT - Unit PDKB...' : 'Pilih UPT / ULTG...'}
                      className="!h-9"
                    />
                  )}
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
              <ExpandableTextarea
                label="Nama / Judul Pekerjaan"
                rows={2}
                value={form.namaPekerjaan}
                onChange={v => set({ namaPekerjaan: v })}
                placeholder="Contoh: Pemeliharaan 2 Tahunan Relay Proteksi TL Bay New Porong #2 di GI Sidoarjo"
                className="rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors"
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
            {(isPdkb || form.isPdkb || form.nomorProcedure || form.nomorIk) && (
              <>
                <div>
                  <label className="field-label">📄 No Procedure</label>
                  <input
                    value={form.nomorProcedure ?? ''}
                    onChange={e => set({ nomorProcedure: e.target.value })}
                    placeholder="Contoh: 7.001/PROS/TRS.00.003/KOMISI-PDKB PUSAT/2026"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="field-label">📄 No IK</label>
                  <input
                    value={form.nomorIk ?? ''}
                    onChange={e => set({ nomorIk: e.target.value })}
                    placeholder="Contoh: 8.003/IK/TRS.00.003/KOMISI-PDKB PUSAT/2025"
                    className={inputCls}
                  />
                </div>
              </>
            )}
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
              <label className="field-label">P. Supervisi</label>
              <input
                value={form.pSupervisi}
                onChange={e => set({ pSupervisi: e.target.value })}
                placeholder="Nama petugas supervisi"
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
                    <div className="flex items-center gap-0.5">
                      <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0}
                        title="Naikkan"
                        className="h-6 w-6 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-blue/10 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400">
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === form.items.length - 1}
                        title="Turunkan"
                        className="h-6 w-6 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-blue/10 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400">
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      {form.items.length > 1 && (
                        <button type="button" onClick={() => removeItem(item.id)}
                          title="Hapus"
                          className="h-6 w-6 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <ExpandableTextarea
                    multiline={false}
                    label={`Progress — Langkah ${idx + 1}`}
                    value={item.pekerjaan}
                    onChange={v => updateItem(item.id, { pekerjaan: v })}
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
                  <input ref={camInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="flex-1 h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-2 disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Mengunggah...' : `Upload Foto (${form.photoUrls.length}/${MAX_PHOTOS})`}
                  </button>
                  <button type="button" onClick={() => camInputRef.current?.click()} disabled={uploading}
                    title="Ambil foto dari kamera"
                    className="h-10 px-3 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center gap-1.5 disabled:opacity-40">
                    <Camera className="h-3.5 w-3.5" /> Kamera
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

        {/* Video */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-rose-50">
              <Video className="h-3.5 w-3.5 text-rose-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Video</span>
            <span className="ml-auto text-[10px] text-gray-400">opsional · maks 10 MB · mp4, webm, mov</span>
          </div>
          <div className="card-section-body">
            {videoErr && <p className="text-xs text-red-500 mb-2">{videoErr}</p>}
            {form.videoUrl ? (
              <div className="rounded-xl overflow-hidden border border-pln-border mb-2">
                <video src={form.videoUrl} controls className="w-full max-h-48 bg-black block" />
                <div className="flex items-center justify-between px-3 py-1.5">
                  <p className="text-[10px] text-gray-400">Video siap dikirim ke WA</p>
                  <button type="button" onClick={() => set({ videoUrl: '' })}
                    className="text-[10px] text-red-500 font-semibold hover:underline">
                    Hapus Video
                  </button>
                </div>
              </div>
            ) : null}
            {videoUploading && (
              <div className="space-y-1.5 mb-2">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span className="flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Mengunggah video...</span>
                  <div className="flex items-center gap-3">
                    <span className="font-medium tabular-nums">{videoProgress}%</span>
                    <button type="button" onClick={handleCancelVideo}
                      className="text-red-500 font-semibold hover:underline">
                      Batalkan
                    </button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full rounded-full bg-rose-500 transition-all duration-100" style={{ width: `${videoProgress}%` }} />
                </div>
              </div>
            )}
            {!form.videoUrl && (
              <div className="flex gap-2">
                <input ref={videoCamRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={handleVideoChange} />
                <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={handleVideoChange} />
                <button type="button" onClick={() => videoCamRef.current?.click()} disabled={videoUploading}
                  className="flex-1 h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-rose-400 hover:text-rose-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-40">
                  <Video className="h-3.5 w-3.5" />
                  {videoUploading ? 'Mengunggah...' : 'Rekam'}
                </button>
                <button type="button" onClick={() => videoInputRef.current?.click()} disabled={videoUploading}
                  className="flex-1 h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-rose-400 hover:text-rose-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-40">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih File
                </button>
              </div>
            )}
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
            <button type="button" onClick={() => setKetModalOpen(true)}
              className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-pln-blue transition-colors">
              <Maximize2 className="h-3.5 w-3.5" /> Perbesar
            </button>
          </div>
          <div className="card-section-body">
            {/* Klik untuk membuka modal khusus — agar teks panjang mudah ditulis & dibaca penuh */}
            <button type="button" onClick={() => setKetModalOpen(true)}
              className="w-full text-left rounded-xl border border-pln-border px-3 py-2 text-sm bg-white hover:border-pln-blue/50 transition-colors min-h-[3.5rem] flex">
              {form.keterangan
                ? <span className="whitespace-pre-wrap break-words line-clamp-3 text-gray-700">{form.keterangan}</span>
                : <span className="text-gray-400">Catatan tambahan… (klik untuk menulis)</span>}
            </button>
          </div>
        </div>

        {/* Modal khusus Keterangan — textarea besar agar teks panjang terlihat penuh */}
        {ketModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl flex flex-col max-h-[85vh]">
              <div className="flex items-center justify-between px-5 py-3 border-b border-pln-border">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-gray-400" />
                  <span className="text-sm font-semibold text-gray-700">Keterangan</span>
                </div>
                <button type="button" onClick={() => setKetModalOpen(false)}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-auto">
                <textarea
                  autoFocus
                  value={form.keterangan}
                  onChange={e => set({ keterangan: e.target.value })}
                  placeholder="Tulis catatan tambahan…"
                  className="w-full min-h-[45vh] rounded-xl border border-pln-border px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue resize-none leading-relaxed"
                />
              </div>
              <div className="flex items-center justify-between px-5 py-3 border-t border-pln-border">
                <span className="text-[11px] text-gray-400">{form.keterangan.length} karakter</span>
                <button type="button" onClick={() => setKetModalOpen(false)}
                  className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors">
                  Selesai
                </button>
              </div>
            </div>
          </div>
        )}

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
          {saveStatus === 'saved' && currentId && onGenerateFlyer && (
            <button type="button"
              onClick={() => onGenerateFlyer({ category: 'pekerjaan', pekerjaanId: currentId })}
              className="w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 bg-violet-600 text-white hover:bg-violet-700 transition-colors">
              <Sparkles className="h-4 w-4" /> Buat Flyer Pekerjaan →
            </button>
          )}
        </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────── */}
      <div className="xl:sticky xl:top-6 xl:self-start">
        <div className="card-section">
          <WhatsAppPreview
            message={preview}
            imageUrl={gridUrl}
            title="Preview Laporan Pekerjaan"
            gatewayOnline={gatewayOnline}
            gatewayConfigured={gatewayConfigured}
            errorMsg={gwError}
            busy={saveStatus === 'saving'}
            onSendViaGateway={() => handleSendViaGateway(preview, gridUrl, form.videoUrl || undefined)}
          />
        </div>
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
