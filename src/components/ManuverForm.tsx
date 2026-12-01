import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { format } from 'date-fns'
import { Zap, Users, Briefcase, FileText, Save, CheckCircle2, Plus, Loader2, Trash2, Pencil, Upload, Image, Camera, LayoutGrid, RotateCcw, ChevronUp, ChevronDown, PenLine, Copy } from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type { DataMaster, ManuverFormData, ManuverJenis, ManualStep, ManuverAksi, LangkahKerjaItem, GangguanRecord } from '../types'
import { generateManuver, generatePerpanjanganWaktu } from '../lib/templates'
import { ExpandableTextarea } from './ui/ExpandableTextarea'
import { saveRecord, updateRecord, isConflict, resolveConflict, listGangguan, getGangguan } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'
import { SearchableSelect } from './ui/SearchableSelect'

const MAX_PHOTOS = 4

interface ManuverFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string) => void
  lockedGis?: string[]
  editingId?: number
  editingData?: ManuverFormData
  onEditComplete?: () => void
}

const PENUTUP_PEMBEBASAN = 'Bismillah semoga pekerjaan berjalan lancar, personil serta peralatan aman.'
const PENUTUP_PENORMALAN = 'Alhamdulillah pekerjaan dapat berjalan lancar, personil serta peralatan aman.'

const makeManualStep = (): ManualStep => ({
  id: crypto.randomUUID(),
  namaAlat: '',
  aksi: 'Lepas' as ManuverAksi,
  waktu: '',
})

const makeLangkah = (): LangkahKerjaItem => ({ id: crypto.randomUUID(), langkah: '', persentase: '' })

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const formatTanggalShort = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '')
  if (!m) return s || '—'
  return `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1] ?? ''} ${m[1]}`
}

const DEFAULT_FORM: ManuverFormData = {
  jenis: 'pembebasan',
  gi: '',
  tanggal: format(new Date(), 'yyyy-MM-dd'),
  pekerjaan: '',
  pManuver: '',
  pPekerjaan: '',
  pK3: '',
  dispatcher: '',
  templateId: '',
  nomorUrut: '',
  penutup: PENUTUP_PEMBEBASAN,
  manualSteps: [],
  photoUrls: [],
  photoGridUrl: '',
  judulPekerjaan: '',
  waktuPerpanjangan: '',
  langkahKerja: [],
  ttd: [],
  cc: [],
}

export function ManuverForm({ dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway, lockedGis, editingId, editingData, onEditComplete }: ManuverFormProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [gwError, setGwError] = useState('')
  // id record yg sudah tersimpan → operasi berikutnya jadi update, cegah dobel
  const [savedId, setSavedId] = useState<number | null>(null)
  const currentId = editingId ?? savedId
  const saveInProgress = useRef(false)
  const DRAFT_KEY = `draft_manuver_${singleGi ?? 'all'}`
  const defaultForm: ManuverFormData = { ...DEFAULT_FORM, gi: lockedGis?.[0] ?? DEFAULT_FORM.gi, manualSteps: [] }
  const [form, setForm] = useState<ManuverFormData>(() =>
    editingData ? { ...editingData, _message: undefined } as ManuverFormData
    : readDraft<ManuverFormData>(DRAFT_KEY) ?? defaultForm
  )
  const { hasDraft, clearDraft } = useFormDraft(DRAFT_KEY, form, !editingData)
  const editApplied = useRef(false)

  useEffect(() => {
    if (editingData && !editApplied.current) {
      editApplied.current = true
      const { _message: _, ...rest } = editingData as ManuverFormData & { _message?: unknown }
      setForm(rest as ManuverFormData)
      setSaveStatus('idle')
      setSavedId(null)
    }
    if (!editingData) editApplied.current = false
  }, [editingData])
  const [stepWaktu, setStepWaktu] = useState<string[]>([])
  const [stepPmsVariant, setStepPmsVariant] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ index: number; total: number; percent: number } | null>(null)
  const [gridModalOpen, setGridModalOpen] = useState(false)
  const [modalInitialPhotos, setModalInitialPhotos] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const camInputRef = useRef<HTMLInputElement>(null)   // input kamera foto (capture)

  const set = (patch: Partial<ManuverFormData>) => setForm(prev => ({ ...prev, ...patch }))

  // ── Perpanjangan Waktu: muat daftar Pembebasan tersimpan untuk prefill ──
  const [pembebasanList, setPembebasanList] = useState<GangguanRecord[]>([])
  const [sourceId, setSourceId] = useState('')
  useEffect(() => {
    if (form.jenis !== 'perpanjangan_waktu') return
    let alive = true
    listGangguan('manuver').then(recs => {
      if (!alive) return
      setPembebasanList(recs.filter(r => r.jenis_gangguan === 'Pembebasan' && (!lockedGis?.length || lockedGis.includes(r.lokasi))))
    }).catch(() => { /* abaikan */ })
    return () => { alive = false }
  }, [form.jenis, lockedGis])

  // Pilih Pembebasan → prefill judul (nama template #nomor), GI, dan TTD/CC dari hierarki.
  const selectSourcePembebasan = async (id: string) => {
    setSourceId(id)
    if (!id) return
    const rec = await getGangguan(Number(id))
    if (!rec?.data) return
    const d = rec.data as ManuverFormData
    const tmpl = (dataMaster.manuverTemplates ?? []).find(t => t.id === d.templateId)
    const judul = [tmpl?.nama, d.nomorUrut ? `#${d.nomorUrut}` : ''].filter(Boolean).join(' ').trim() || (d.pekerjaan || '')
    const node = (dataMaster.hierarki?.gi ?? []).find(g => g.nama === d.gi)
    const giCore = (d.gi || '').replace(/\bGIS?\b/gi, '').replace(/\d+\s*kV/gi, '').trim()
    const ultgCore = (node?.ultg ?? '').replace(/^ULTG\s*/i, '').trim()
    const uptCore = (node?.upt ?? '').replace(/^UPT\s*/i, '').trim()
    const pekerjaanText = (d.pekerjaan || '').trim()   // prefill Judul Pekerjaan #1 dari Pekerjaan Pembebasan
    setForm(prev => ({
      ...prev,
      gi: d.gi || prev.gi,
      judulPekerjaan: judul,
      ttd: [giCore ? `TL Jargi ${giCore}` : '', ultgCore ? `MULTG ${ultgCore}` : ''].filter(Boolean),
      cc: uptCore ? [`MUPT ${uptCore}`] : [],
      langkahKerja: (() => {
        const existing = prev.langkahKerja ?? []
        const first = existing[0] ?? makeLangkah()
        return [{ ...first, langkah: pekerjaanText }, ...existing.slice(1)]
      })(),
    }))
  }

  // CRUD Langkah Kerja (langkah + persentase)
  const addLangkah = () => set({ langkahKerja: [...(form.langkahKerja ?? []), makeLangkah()] })
  const removeLangkah = (lid: string) => set({ langkahKerja: (form.langkahKerja ?? []).filter(l => l.id !== lid) })
  const updateLangkah = (lid: string, patch: Partial<LangkahKerjaItem>) =>
    set({ langkahKerja: (form.langkahKerja ?? []).map(l => l.id === lid ? { ...l, ...patch } : l) })
  const moveLangkah = (idx: number, dir: -1 | 1) => {
    const list = form.langkahKerja ?? []
    const j = idx + dir
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    set({ langkahKerja: next })
  }

  // CRUD baris TTD / CC (array string)
  const addLine = (key: 'ttd' | 'cc') => set({ [key]: [...(form[key] ?? []), ''] } as Partial<ManuverFormData>)
  const updateLine = (key: 'ttd' | 'cc', i: number, v: string) => set({ [key]: (form[key] ?? []).map((s, idx) => idx === i ? v : s) } as Partial<ManuverFormData>)
  const removeLine = (key: 'ttd' | 'cc', i: number) => set({ [key]: (form[key] ?? []).filter((_, idx) => idx !== i) } as Partial<ManuverFormData>)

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

  // Auto-fill penutup when jenis changes
  useEffect(() => {
    setForm(prev => ({
      ...prev,
      penutup: prev.jenis === 'penormalan' ? PENUTUP_PENORMALAN : PENUTUP_PEMBEBASAN,
    }))
  }, [form.jenis])

  const filteredTemplates = useMemo(
    () => (dataMaster.manuverTemplates ?? [])
      .map(t => ({ ...t, gi: t.gi ?? '' }))
      .filter(t => !form.gi || t.gi === form.gi),
    [dataMaster.manuverTemplates, form.gi],
  )

  const selectedTemplate = useMemo(
    () => filteredTemplates.find(t => t.id === form.templateId) ?? null,
    [filteredTemplates, form.templateId],
  )

  // Reset step waktu & PMS variants when template changes or jenis changes
  useEffect(() => {
    if (selectedTemplate) {
      setStepWaktu(selectedTemplate.steps.map(() => ''))
      setStepPmsVariant(selectedTemplate.steps.map(() => ''))
    } else {
      setStepWaktu([])
      setStepPmsVariant([])
    }
  }, [form.templateId, form.jenis, selectedTemplate?.steps.length])

  const isPmsBusStep = (namaAlat: string) => /\bPMS\s*BUS\b/i.test(namaAlat)

  const stepNameOverrides = useMemo(() => {
    if (!selectedTemplate) return []
    const isPenormalan = form.jenis === 'penormalan'
    const displaySteps = isPenormalan
      ? [...selectedTemplate.steps].reverse()
      : selectedTemplate.steps
    return displaySteps.map((step, i) => {
      const variant = stepPmsVariant[i] || ''
      if (variant && isPmsBusStep(step.namaAlat)) {
        return step.namaAlat.replace(/\bPMS\s*BUS(?:\s+[AB])?\b/i, variant)
      }
      return null
    })
  }, [selectedTemplate, form.jenis, stepPmsVariant])

  const preview = useMemo(() => {
    if (form.jenis === 'perpanjangan_waktu') return generatePerpanjanganWaktu(form)
    if (!selectedTemplate) return ''
    return generateManuver(form, selectedTemplate, stepWaktu, stepNameOverrides)
  }, [form, selectedTemplate, stepWaktu, stepNameOverrides])

  const updateStepWaktu = (idx: number, val: string) =>
    setStepWaktu(prev => { const n = [...prev]; n[idx] = val; return n })

  const buildParams = (f: ManuverFormData, msg: string) => ({
    type: 'manuver' as const,
    data: { ...f, _message: msg },
    meta: {
      label: 'Jurnal Manuver',
      tanggal: f.tanggal,
      waktu: '',
      lokasi: f.gi,
      summary: f.jenis === 'penormalan' ? 'Penormalan'
        : f.jenis === 'perpanjangan_waktu' ? 'Perpanjangan Waktu'
        : 'Pembebasan',
    },
  })

  const doSave = useCallback(async (): Promise<boolean> => {
    const needsTemplate = form.jenis !== 'perpanjangan_waktu'
    if ((needsTemplate && !selectedTemplate) || !preview) {
      setSaveStatus('idle')
      setGwError('Pilih Template Manuver terlebih dahulu sebelum menyimpan/mengirim.')
      return false
    }
    if (saveInProgress.current) return false
    saveInProgress.current = true
    try {
      const params = buildParams(form, preview)
      const result = currentId ? await updateRecord(currentId, params) : await saveRecord(params)
      if (isConflict(result)) {
        setSaveStatus('idle')
        const resolved = await resolveConflict(result, params)
        if (resolved) { setGwError(''); setSavedId(resolved.existingId); setSaveStatus('saved'); clearDraft(); if (editingId) onEditComplete?.(); return true }
        return false
      }
      setSaveStatus(result ? 'saved' : 'error')
      if (result) { setGwError(''); clearDraft(); if (!currentId) setSavedId(result.id); if (editingId) onEditComplete?.() }
      else { setGwError('Gagal menyimpan jurnal manuver ke riwayat. Periksa koneksi atau hak akses unit Anda.') }
      return !!result
    } finally {
      saveInProgress.current = false
    }
  }, [selectedTemplate, preview, form, currentId, editingId, onEditComplete])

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
    onSendViaGateway(preview, form.photoGridUrl || undefined)
  }, [saveStatus, doSave, preview, form.photoGridUrl, onSendViaGateway])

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

        {/* Informasi Manuver */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-yellow-100">
              <Zap className="h-3.5 w-3.5 text-yellow-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Informasi Manuver</span>
          </div>
          <div className="card-section-body">
            <div>
              <label className="field-label">Jenis Manuver</label>
              <select
                value={form.jenis}
                onChange={e => set({ jenis: e.target.value as ManuverJenis, templateId: '' })}
                className="field-select"
              >
                <option value="pembebasan">Pembebasan Tegangan</option>
                <option value="penormalan">Penormalan Tegangan</option>
                <option value="perpanjangan_waktu">Perpanjangan Waktu</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">GI</label>
                <SearchableSelect
                  value={form.gi}
                  onChange={v => set({ gi: v, templateId: '', nomorUrut: '' })}
                  options={lockedGis ?? dataMaster.lokasi}
                  placeholder="Pilih GI..."
                  disabled={!!singleGi}
                />
              </div>
              <div>
                <label className="field-label">Tanggal</label>
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={e => set({ tanggal: e.target.value })}
                  className="field-input"
                />
              </div>
            </div>

            {form.jenis !== 'perpanjangan_waktu' && (
              <div>
                <label className="field-label">Pekerjaan</label>
                <ExpandableTextarea
                  label="Pekerjaan"
                  value={form.pekerjaan}
                  onChange={v => set({ pekerjaan: v })}
                  rows={2}
                  placeholder="Deskripsi pekerjaan yang akan dilakukan..."
                  className="field-textarea"
                />
              </div>
            )}
          </div>
        </div>

        {/* ════════ PERPANJANGAN WAKTU ════════ */}
        {form.jenis === 'perpanjangan_waktu' && (
          <>
            {/* Sumber Pembebasan + Judul + Waktu */}
            <div className="card-section">
              <div className="card-section-header">
                <div className="section-dot bg-purple-50"><Copy className="h-3.5 w-3.5 text-purple-600" /></div>
                <span className="text-sm font-semibold text-gray-700">Sumber Pembebasan</span>
              </div>
              <div className="card-section-body">
                <div>
                  <label className="field-label">Pilih Pembebasan (prefill judul & GI)</label>
                  {pembebasanList.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface px-4 py-3 text-xs text-gray-400 text-center">
                      Belum ada Jurnal Manuver Pembebasan tersimpan.
                    </div>
                  ) : (
                    <SearchableSelect
                      value={sourceId}
                      onChange={selectSourcePembebasan}
                      options={pembebasanList.map(r => ({ value: String(r.id), label: `${r.lokasi || 'GI ?'} · ${formatTanggalShort(r.tanggal)}` }))}
                      placeholder="Pilih pembebasan yang sudah dibuat..."
                    />
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="field-label">ASET</label>
                    <input
                      value={form.judulPekerjaan ?? ''}
                      onChange={e => set({ judulPekerjaan: e.target.value })}
                      placeholder="mis. Bay Trafo #1"
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label className="field-label">Waktu Perpanjangan (s/d tanggal & pukul WIB)</label>
                    <input
                      type="datetime-local"
                      value={form.waktuPerpanjangan ?? ''}
                      onChange={e => set({ waktuPerpanjangan: e.target.value })}
                      className="field-input"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Progress Pekerjaan + persentase */}
            <div className="card-section">
              <div className="card-section-header">
                <div className="section-dot bg-orange-50"><FileText className="h-3.5 w-3.5 text-orange-500" /></div>
                <span className="text-sm font-semibold text-gray-700">Progress Pekerjaan</span>
                <button type="button" onClick={addLangkah}
                  className="ml-auto flex items-center gap-1 h-7 px-3 rounded-lg bg-orange-50 border border-orange-200 text-orange-600 text-xs font-semibold hover:bg-orange-100 transition-colors">
                  <Plus className="h-3.5 w-3.5" /> Tambah
                </button>
              </div>
              <div className="card-section-body">
                {(form.langkahKerja ?? []).length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-2">Belum ada progress pekerjaan. Klik <span className="font-semibold">+ Tambah</span>.</p>
                ) : (
                  <div className="space-y-2">
                    {(form.langkahKerja ?? []).map((l, idx) => (
                      <div key={l.id} className="rounded-xl border border-pln-border bg-pln-surface px-2.5 py-2 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-gray-400 flex-shrink-0">#{idx + 1}</span>
                          <input
                            value={l.persentase}
                            onChange={e => updateLangkah(l.id, { persentase: e.target.value.replace(/[^\d]/g, '') })}
                            inputMode="numeric"
                            placeholder="%"
                            className="w-16 h-8 rounded-lg border border-pln-border bg-white px-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-pln-blue/30 flex-shrink-0"
                          />
                          <span className="text-xs text-gray-400 flex-shrink-0">%</span>
                          <div className="ml-auto flex items-center gap-0.5 flex-shrink-0">
                            <button type="button" onClick={() => moveLangkah(idx, -1)} disabled={idx === 0}
                              title="Naikkan"
                              className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-blue/10 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400">
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => moveLangkah(idx, 1)} disabled={idx === (form.langkahKerja ?? []).length - 1}
                              title="Turunkan"
                              className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-blue/10 hover:text-pln-blue transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400">
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => removeLangkah(l.id)}
                              title="Hapus"
                              className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <ExpandableTextarea
                          multiline={false}
                          label={`Progress Pekerjaan ${idx + 1}`}
                          value={l.langkah}
                          onChange={v => updateLangkah(l.id, { langkah: v })}
                          placeholder={`Progress pekerjaan ${idx + 1}...`}
                          className="w-full h-8 rounded-lg border border-pln-border bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* TTD & CC */}
            {(['ttd', 'cc'] as const).map(key => (
              <div className="card-section" key={key}>
                <div className="card-section-header">
                  <div className="section-dot bg-blue-50"><PenLine className="h-3.5 w-3.5 text-pln-blue" /></div>
                  <span className="text-sm font-semibold text-gray-700">{key === 'ttd' ? 'TTD' : 'CC (Tembusan)'}</span>
                  <button type="button" onClick={() => addLine(key)}
                    className="ml-auto flex items-center gap-1 h-7 px-3 rounded-lg bg-blue-50 border border-blue-200 text-pln-blue text-xs font-semibold hover:bg-blue-100 transition-colors">
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </div>
                <div className="card-section-body">
                  {(form[key] ?? []).length === 0 ? (
                    <p className="text-xs text-gray-400 text-center py-2">Belum ada baris. Klik <span className="font-semibold">+ Tambah</span>.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {(form[key] ?? []).map((line, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <span className="text-xs text-gray-300 flex-shrink-0">-</span>
                          <input
                            value={line}
                            onChange={e => updateLine(key, i, e.target.value)}
                            placeholder={key === 'ttd' ? 'mis. TL Jargi Rungkut' : 'mis. MUPT Surabaya'}
                            className="field-input flex-1"
                          />
                          <button type="button" onClick={() => removeLine(key, i)}
                            className="h-9 w-9 flex items-center justify-center rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors flex-shrink-0">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {/* ════════ PEMBEBASAN / PENORMALAN ════════ */}
        {form.jenis !== 'perpanjangan_waktu' && (<>
        {/* Personil */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <Users className="h-3.5 w-3.5 text-pln-blue" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Personil</span>
          </div>
          <div className="card-section-body">
            {([
              { key: 'pManuver',   label: 'P. Manuver',   placeholder: 'Nama petugas manuver' },
              { key: 'pPekerjaan', label: 'P. Pekerjaan', placeholder: 'Penanggung jawab pekerjaan' },
              { key: 'pK3',        label: 'P. K3',        placeholder: 'Nama petugas K3' },
              { key: 'dispatcher', label: 'Dispatcher',   placeholder: 'Nama dispatcher' },
            ] as const).map(({ key, label, placeholder }) => (
              <div key={key}>
                <label className="field-label">{label}</label>
                <input
                  value={form[key] as string}
                  onChange={e => set({ [key]: e.target.value })}
                  placeholder={placeholder}
                  className="field-input"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Template & Steps */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-purple-50">
              <FileText className="h-3.5 w-3.5 text-purple-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Template & Langkah Manuver</span>
          </div>
          <div className="card-section-body">
            <div>
              <label className="field-label">Template</label>
              {filteredTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-pln-border bg-pln-surface px-4 py-3 text-xs text-gray-400 text-center">
                  {!form.gi
                    ? 'Pilih GI terlebih dahulu.'
                    : `Belum ada template untuk ${form.gi}. Tambahkan melalui "Template Manuver".`}
                </div>
              ) : (
                <SearchableSelect
                  value={form.templateId}
                  onChange={v => set({ templateId: v })}
                  options={filteredTemplates.map(t => ({ value: t.id, label: t.nama }))}
                  placeholder="Pilih template..."
                />
              )}
            </div>

            {selectedTemplate && (() => {
              const nomorOptions = (selectedTemplate.arusNominals ?? []).filter(an => an.nomor.trim())
              const hasBayNomors = nomorOptions.length > 0
              return (
                <div>
                  <label className="field-label">Nomor</label>
                  <SearchableSelect
                    value={form.nomorUrut}
                    onChange={v => set({ nomorUrut: v })}
                    options={[
                      { value: '', label: 'Tanpa nomor' },
                      ...(hasBayNomors
                        ? nomorOptions.map(an => ({ value: an.nomor, label: `${an.nomor}${an.nilai ? ` — ${an.nilai} A` : ''}` }))
                        : Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))
                      ),
                    ]}
                  />
                </div>
              )
            })()}

            {selectedTemplate && selectedTemplate.steps.length > 0 && (() => {
              const isPenormalan = form.jenis === 'penormalan'
              const displaySteps = isPenormalan
                ? [...selectedTemplate.steps].reverse()
                : selectedTemplate.steps
              const aksiLabel = isPenormalan ? 'Masuk' : 'Lepas'
              const aksiEmoji = isPenormalan ? '🔴' : '🟢'
              return (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Waktu per langkah</p>
                  {displaySteps.map((step, idx) => {
                    const hasPms = isPmsBusStep(step.namaAlat)
                    const pmsMatch = hasPms ? step.namaAlat.match(/^(.*?)\bPMS\s*BUS(?:\s+[AB])?\b(.*?)$/i) : null
                    const pmsBefore = pmsMatch?.[1] ?? ''
                    const pmsAfter  = pmsMatch?.[2] ?? ''
                    return (
                      <div key={step.id} className="flex items-center gap-2 rounded-xl bg-pln-surface border border-pln-border px-2.5 py-2">
                        <span className="text-sm flex-shrink-0">{aksiEmoji}</span>
                        <input
                          type="time"
                          value={stepWaktu[idx] ?? ''}
                          onChange={e => updateStepWaktu(idx, e.target.value)}
                          className="w-[5.5rem] min-w-0 h-8 rounded-lg border border-pln-border bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue flex-shrink-0"
                        />
                        {hasPms ? (
                          <div className="flex items-center gap-1 flex-1 min-w-0 text-xs text-gray-700">
                            {pmsBefore && <span className="flex-shrink-0">{pmsBefore}</span>}
                            <select
                              value={stepPmsVariant[idx] || ''}
                              onChange={e => setStepPmsVariant(prev => { const n = [...prev]; n[idx] = e.target.value; return n })}
                              className="h-7 rounded-lg border border-pln-blue bg-blue-50 px-1.5 text-xs text-pln-blue font-medium focus:outline-none focus:ring-2 focus:ring-pln-blue/30 flex-shrink-0"
                            >
                              <option value="">PMS BUS</option>
                              <option value="PMS BUS A">PMS BUS A</option>
                              <option value="PMS BUS B">PMS BUS B</option>
                            </select>
                            {pmsAfter && <span className="truncate">{pmsAfter}</span>}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-700 truncate flex-1 min-w-0">{step.namaAlat}</span>
                        )}
                        <span className={['badge flex-shrink-0', isPenormalan ? 'badge-red' : 'badge-green'].join(' ')}>
                          {aksiLabel}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {selectedTemplate && selectedTemplate.steps.length === 0 && (
              <p className="text-xs text-gray-400 italic text-center py-2">Template ini belum memiliki langkah.</p>
            )}
          </div>
        </div>

        {/* Manual Steps */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-orange-50">
              <Plus className="h-3.5 w-3.5 text-orange-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Langkah Tambahan</span>
            <button
              type="button"
              onClick={() => set({ manualSteps: [...form.manualSteps, makeManualStep()] })}
              className="ml-auto flex items-center gap-1 h-7 px-3 rounded-lg bg-orange-50 border border-orange-200 text-orange-600 text-xs font-semibold hover:bg-orange-100 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah
            </button>
          </div>
          <div className="card-section-body">
            {form.manualSteps.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-2">
                Belum ada langkah tambahan. Klik <span className="font-semibold">+ Tambah</span> untuk menambahkan.
              </p>
            ) : (
              <div className="space-y-2">
                {form.manualSteps.map((step, idx) => (
                  <div key={step.id} className="rounded-xl border border-pln-blue bg-blue-50/40 px-3 py-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <select
                        value={step.aksi}
                        onChange={e => {
                          const updated = [...form.manualSteps]
                          updated[idx] = { ...step, aksi: e.target.value as ManuverAksi }
                          set({ manualSteps: updated })
                        }}
                        className="h-7 w-20 rounded-lg border border-pln-border bg-white px-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-pln-blue/30 flex-shrink-0"
                      >
                        <option value="Lepas">🟢 Lepas</option>
                        <option value="Masuk">🔴 Masuk</option>
                      </select>
                      <input
                        type="time"
                        value={step.waktu}
                        onChange={e => {
                          const updated = [...form.manualSteps]
                          updated[idx] = { ...step, waktu: e.target.value }
                          set({ manualSteps: updated })
                        }}
                        className="w-24 min-w-0 h-7 rounded-lg border border-pln-border bg-white px-2 text-xs focus:outline-none focus:ring-2 focus:ring-pln-blue/30 flex-shrink-0"
                      />
                      <div className="ml-auto flex items-center gap-0.5 flex-shrink-0">
                        <button
                          type="button"
                          title="Naikkan"
                          disabled={idx === 0}
                          onClick={() => {
                            const updated = [...form.manualSteps]
                            ;[updated[idx - 1], updated[idx]] = [updated[idx], updated[idx - 1]]
                            set({ manualSteps: updated })
                          }}
                          className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-pln-blue hover:bg-pln-blue/10 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-300"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Turunkan"
                          disabled={idx === form.manualSteps.length - 1}
                          onClick={() => {
                            const updated = [...form.manualSteps]
                            ;[updated[idx + 1], updated[idx]] = [updated[idx], updated[idx + 1]]
                            set({ manualSteps: updated })
                          }}
                          className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-pln-blue hover:bg-pln-blue/10 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-300"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Hapus"
                          onClick={() => set({ manualSteps: form.manualSteps.filter((_, i) => i !== idx) })}
                          className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      value={step.namaAlat}
                      onChange={e => {
                        const updated = [...form.manualSteps]
                        updated[idx] = { ...step, namaAlat: e.target.value }
                        set({ manualSteps: updated })
                      }}
                      placeholder={`Nama alat / langkah ${idx + 1}...`}
                      className="w-full h-7 rounded-lg border border-pln-border bg-white px-2 text-xs focus:outline-none focus:ring-2 focus:ring-pln-blue/30"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Penutup */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-green-50">
              <Briefcase className="h-3.5 w-3.5 text-green-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Penutup</span>
          </div>
          <div className="card-section-body">
            <ExpandableTextarea
              label="Penutup"
              value={form.penutup}
              onChange={v => set({ penutup: v })}
              rows={2}
              placeholder="Kalimat penutup..."
              className="field-textarea"
            />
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

        </>)}

        {/* Save button */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={!preview || saveStatus === 'saving'}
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
            <p className="text-xs text-red-500 text-center mt-1">Gagal menyimpan ke database. Periksa koneksi dan coba lagi.</p>
          )}
          {saveStatus === 'saved' && (
            <p className="text-xs text-green-600 text-center mt-1">Data berhasil disimpan ke riwayat.</p>
          )}
        </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────── */}
      <div className="xl:sticky xl:top-6 xl:self-start">
        <div className="card-section">
          <WhatsAppPreview
            message={preview}
            imageUrl={form.photoGridUrl || undefined}
            title="Preview Jurnal Manuver"
            gatewayOnline={gatewayOnline}
            gatewayConfigured={gatewayConfigured}
            errorMsg={gwError}
            busy={saveStatus === 'saving'}
            onSendViaGateway={handleSendViaGateway}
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
