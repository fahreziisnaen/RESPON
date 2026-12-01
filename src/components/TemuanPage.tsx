import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { format } from 'date-fns'
import { AlertTriangle, Plus, Trash2, Save, CheckCircle2, Loader2, Upload, Image, LayoutGrid, CloudRain, Pencil, Video, Camera, UserCheck, RotateCcw, ChevronUp, ChevronDown, ClipboardList, Maximize2, X } from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type { DataMaster, TemuanFormData, TemuanItem } from '../types'
import { generateTemuan } from '../lib/templates'
import { ExpandableTextarea } from './ui/ExpandableTextarea'
import { saveRecord, updateRecord, isConflict, resolveConflict } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'
import { SearchableSelect } from './ui/SearchableSelect'

const MAX_PHOTOS = 4

const CUACA_OPTIONS = [
  'Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Sedang', 'Hujan Lebat',
  'Petir', 'Berkabut', 'Berangin',
]

function nowDate() { return format(new Date(), 'yyyy-MM-dd') }
function nowTime() { return format(new Date(), 'HH:mm') }
function makeItem(): TemuanItem { return { id: crypto.randomUUID(), text: '', selesai: false } }

interface TemuanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string, videoUrl?: string) => void
  lockedGis?: string[]
  defaultUptUltg?: string
  editingId?: number
  editingData?: TemuanFormData
  onEditComplete?: () => void
}

export function TemuanPage({
  dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway,
  lockedGis, defaultUptUltg, editingId, editingData, onEditComplete,
}: TemuanPageProps) {
  const DRAFT_KEY = `draft_temuan_${defaultUptUltg ? 'pdkb' : (lockedGis?.[0] ?? 'all')}`
  const defaultForm: TemuanFormData = {
    uptUltg: defaultUptUltg ?? '', lokasi: lockedGis?.[0] ?? '', tanggal: nowDate(), jam: nowTime(),
    temuan: '', tindakLanjut: [makeItem()], cuaca: '', petugasGi: '', noHpPetugas: '',
    photoUrls: [], photoGridUrl: '', videoUrl: '', keterangan: '',
  }
  const [form, setForm] = useState<TemuanFormData>(() => {
    if (editingData) return editingData
    const draft = readDraft<TemuanFormData>(DRAFT_KEY)
    if (draft) {
      return defaultUptUltg ? { ...defaultForm, ...draft, uptUltg: defaultUptUltg } : draft
    }
    return defaultForm
  })

  useEffect(() => {
    if (editingData) { setForm(editingData); setSaveStatus('idle'); setSavedId(null) }
  }, [editingData])

  useEffect(() => {
    if (defaultUptUltg && !editingData) {
      setForm(prev => prev.uptUltg === defaultUptUltg ? prev : { ...prev, uptUltg: defaultUptUltg })
    }
  }, [defaultUptUltg, editingData])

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
  const fileInputRef = useRef<HTMLInputElement>(null)
  const camInputRef = useRef<HTMLInputElement>(null)   // input kamera foto (capture)
  const [videoUploading, setVideoUploading] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const [videoErr, setVideoErr] = useState('')
  const [ketModalOpen, setKetModalOpen] = useState(false)   // modal khusus isi Keterangan (teks panjang)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const videoCamRef = useRef<HTMLInputElement>(null)   // input kamera (capture) — rekam langsung
  const videoAbortRef = useRef<AbortController | null>(null)

  const set = (patch: Partial<TemuanFormData>) => setForm(prev => ({ ...prev, ...patch }))
  const inputCls = 'w-full h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors'

  const addItem = () => set({ tindakLanjut: [...form.tindakLanjut, makeItem()] })
  const removeItem = (id: string) => set({ tindakLanjut: form.tindakLanjut.filter(i => i.id !== id) })
  const updateItem = (id: string, patch: Partial<TemuanItem>) =>
    set({ tindakLanjut: form.tindakLanjut.map(i => i.id === id ? { ...i, ...patch } : i) })
  const moveItem = (idx: number, dir: -1 | 1) => {
    const j = idx + dir
    if (j < 0 || j >= form.tindakLanjut.length) return
    const next = [...form.tindakLanjut]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    set({ tindakLanjut: next })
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
      } catch { /* skip */ }
    }
    setUploading(false)
    setUploadProgress(null)
    if (uploaded.length > 0) {
      const allPhotos = [...form.photoUrls, ...uploaded]
      setModalInitialPhotos(allPhotos)
      setGridModalOpen(true)
    }
  }, [form.photoUrls])

  const openGridModal = () => { setModalInitialPhotos([...form.photoUrls]); setGridModalOpen(true) }
  const handleGridConfirm = (photoUrls: string[], gridUrl: string) => { set({ photoUrls, photoGridUrl: gridUrl }); setGridModalOpen(false) }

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

  const preview = useMemo(() => generateTemuan(form), [form])

  const buildParams = (f: TemuanFormData) => ({
    type: 'temuan' as const,
    data: f,
    meta: {
      label: 'Temuan Anomali',
      tanggal: f.tanggal,
      waktu: f.jam,
      lokasi: f.lokasi,
      summary: f.temuan.slice(0, 60) || '—',
    },
  })

  const doSave = useCallback(async (): Promise<boolean> => {
    if (saveInProgress.current) return false
    saveInProgress.current = true
    try {
      const params = buildParams(form)
      const result = currentId ? await updateRecord(currentId, params) : await saveRecord(params)
      if (isConflict(result)) {
        setSaveStatus('idle')
        const resolved = await resolveConflict(result, params)
        if (resolved) { setGwError(''); setSavedId(resolved.existingId); setSaveStatus('saved'); clearDraft(); if (editingId) onEditComplete?.(); return true }
        return false
      }
      setSaveStatus(result ? 'saved' : 'error')
      if (result) { setGwError(''); clearDraft(); if (!currentId) setSavedId(result.id); if (editingId) onEditComplete?.() }
      else { setGwError('Gagal menyimpan catatan ke riwayat. Periksa koneksi atau hak akses unit Anda.') }
      return !!result
    } finally {
      saveInProgress.current = false
    }
  }, [form, currentId, editingId, onEditComplete])

  const handleSave = useCallback(async () => {
    setGwError('')
    setSaveStatus('saving')
    await doSave()
  }, [doSave])

  const handleSendViaGateway = useCallback(async () => {
    setGwError('')
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const ok = await doSave()
      if (!ok) return
    }
    onSendViaGateway(preview, form.photoGridUrl || undefined, form.videoUrl || undefined)
  }, [saveStatus, doSave, preview, form.photoGridUrl, form.videoUrl, onSendViaGateway])

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <div className="space-y-4">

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

        {/* Informasi Laporan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-red-50">
              <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Informasi Laporan</span>
          </div>
          <div className="card-section-body">
            <div>
              <label className="field-label">{defaultUptUltg ? 'UPT - Unit PDKB' : 'UPT - ULTG'}</label>
              {defaultUptUltg ? (
                <input
                  value={form.uptUltg}
                  readOnly
                  className={inputCls + ' bg-gray-50 text-gray-600 cursor-not-allowed'}
                />
              ) : (
                <SearchableSelect
                  value={form.uptUltg}
                  onChange={v => set({ uptUltg: v })}
                  options={dataMaster.uptUltg}
                  placeholder="Pilih UPT-ULTG..."
                />
              )}
            </div>
            <div>
              <label className="field-label">Lokasi GI</label>
              <SearchableSelect
                value={form.lokasi}
                onChange={v => set({ lokasi: v })}
                options={lockedGis ?? dataMaster.lokasi}
                placeholder="Pilih lokasi..."
                disabled={!defaultUptUltg && lockedGis?.length === 1}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Tanggal</label>
                <input type="date" value={form.tanggal} onChange={e => set({ tanggal: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="field-label">Jam</label>
                <input type="time" value={form.jam} onChange={e => set({ jam: e.target.value })} className={inputCls} />
              </div>
            </div>
          </div>
        </div>

        {/* Temuan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-amber-50">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Temuan</span>
          </div>
          <div className="card-section-body">
            <ExpandableTextarea
              label="Temuan"
              value={form.temuan}
              onChange={v => set({ temuan: v })}
              rows={4}
              placeholder="Deskripsikan temuan anomali / alarm..."
              className="w-full rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
            />
          </div>
        </div>

        {/* Tindak Lanjut */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <CheckCircle2 className="h-3.5 w-3.5 text-blue-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Tindak Lanjut</span>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {form.tindakLanjut.map((item, idx) => (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-400 w-5 flex-shrink-0 text-right">{idx + 1}.</span>
                  <ExpandableTextarea
                    multiline={false}
                    label={`Tindak Lanjut ${idx + 1}`}
                    value={item.text}
                    onChange={v => updateItem(item.id, { text: v })}
                    placeholder={`Langkah ${idx + 1}...`}
                    wrapperClassName="relative flex-1"
                    className="w-full h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => updateItem(item.id, { selesai: !item.selesai })}
                    className={[
                      'h-9 w-9 rounded-xl border flex items-center justify-center flex-shrink-0 transition-colors text-sm',
                      item.selesai
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'bg-white border-pln-border text-gray-300 hover:border-emerald-400 hover:text-emerald-400',
                    ].join(' ')}
                    title={item.selesai ? 'Tandai belum selesai' : 'Tandai selesai'}
                  >
                    ✅
                  </button>
                  <div className="flex flex-col flex-shrink-0">
                    <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0} title="Naikkan"
                      className="h-4 w-5 flex items-center justify-center text-gray-300 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:text-gray-300">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === form.tindakLanjut.length - 1} title="Turunkan"
                      className="h-4 w-5 flex items-center justify-center text-gray-300 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:text-gray-300">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {form.tindakLanjut.length > 1 && (
                    <button type="button" onClick={() => removeItem(item.id)} className="text-red-400 hover:text-red-600 flex-shrink-0">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={addItem}
              className="w-full h-9 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-1.5 mt-1">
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
                <button key={c} type="button" onClick={() => set({ cuaca: form.cuaca === c ? '' : c })}
                  className={['h-9 rounded-xl border text-xs font-semibold transition-all duration-150',
                    form.cuaca === c ? 'bg-pln-blue border-pln-blue text-white shadow-sm' : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue hover:text-pln-blue',
                  ].join(' ')}>
                  {c}
                </button>
              ))}
            </div>
            <input value={form.cuaca} onChange={e => set({ cuaca: e.target.value })}
              placeholder="Atau ketik kondisi cuaca..." className={inputCls + ' mt-2'} />
          </div>
        </div>

        {/* Petugas GI */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-indigo-50">
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Petugas GI</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Nama Petugas</label>
                <input className={inputCls} placeholder="Nama petugas GI"
                  value={form.petugasGi} onChange={e => set({ petugasGi: e.target.value })} />
              </div>
              <div>
                <label className="field-label">Nomor HP</label>
                <input type="tel" className={inputCls} placeholder="08xxxxxxxxxx"
                  value={form.noHpPetugas} onChange={e => set({ noHpPetugas: e.target.value })} />
              </div>
            </div>
          </div>
        </div>

        {/* Foto */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-purple-50">
              <Image className="h-3.5 w-3.5 text-purple-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Foto</span>
            <span className="ml-auto text-[10px] text-gray-400">maks {MAX_PHOTOS} foto</span>
          </div>
          <div className="card-section-body">
            {form.photoGridUrl ? (
              <div className="rounded-xl overflow-hidden border border-pln-border mb-2">
                <img src={form.photoGridUrl} alt="Grid foto" className="w-full block" />
                <div className="flex items-center justify-between px-3 py-1.5">
                  <p className="text-[10px] text-gray-400">Grid foto yang akan dikirim ke WA</p>
                  <button type="button" onClick={openGridModal} className="flex items-center gap-1 text-[10px] text-pln-blue font-semibold hover:underline">
                    <LayoutGrid className="h-3 w-3" /> Kelola Grid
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
            {uploading && uploadProgress && (
              <div className="space-y-1.5 mb-2">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span className="flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Mengunggah foto {uploadProgress.index}/{uploadProgress.total}...</span>
                  <span className="font-medium tabular-nums">{uploadProgress.percent}%</span>
                </div>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full rounded-full bg-pln-blue transition-all duration-100" style={{ width: `${uploadProgress.percent}%` }} />
                </div>
              </div>
            )}
            <div className="flex gap-2">
              {form.photoUrls.length < MAX_PHOTOS && (
                <>
                  <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
                  <input ref={camInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading}
                    className="flex-1 h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-2 disabled:opacity-40">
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
                <button type="button" onClick={openGridModal} disabled={uploading}
                  className="h-10 px-3 rounded-xl border border-pln-border text-xs text-gray-500 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center gap-1.5 disabled:opacity-40">
                  <LayoutGrid className="h-3.5 w-3.5" /> Buat Grid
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
            <span className="ml-auto text-[10px] text-gray-400">maks 10 MB · mp4, webm, mov</span>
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
          <button type="button" onClick={handleSave} disabled={!form.lokasi || saveStatus === 'saving'}
            className={['w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40',
              saveStatus === 'saved' ? 'bg-green-500 text-white' : saveStatus === 'error' ? 'bg-red-500 text-white' : 'bg-pln-blue text-white hover:bg-pln-blue-dark',
            ].join(' ')}>
            {saveStatus === 'saving' ? <><Loader2 className="h-4 w-4 animate-spin" /> Menyimpan...</>
              : saveStatus === 'saved' ? <><CheckCircle2 className="h-4 w-4" /> Tersimpan</>
              : saveStatus === 'error' ? <><Save className="h-4 w-4" /> Gagal Simpan</>
              : editingId ? <><Save className="h-4 w-4" /> Perbarui Catatan</>
              : <><Save className="h-4 w-4" /> Simpan ke Riwayat</>}
          </button>
          {saveStatus === 'error' && <p className="text-xs text-red-500 text-center mt-1">Gagal menyimpan. Periksa koneksi dan coba lagi.</p>}
        </div>
      </div>

      {/* Preview */}
      <div className="xl:sticky xl:top-6 xl:self-start">
        <div className="card-section">
          <WhatsAppPreview
            message={preview}
            imageUrl={form.photoGridUrl || undefined}
            title="Preview Temuan Anomali"
            gatewayOnline={gatewayOnline}
            gatewayConfigured={gatewayConfigured}
            errorMsg={gwError}
            busy={saveStatus === 'saving'}
            onSendViaGateway={() => handleSendViaGateway()}
          />
        </div>
      </div>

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
