import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import {
  FileCheck2, Users, Cloud, Camera, Video, FileText,
  Save, RotateCcw, CheckCircle2, AlertCircle, Loader2, X, Upload,
} from 'lucide-react'
import type { BriefingPdkbFormData, DataMaster } from '../types'
import { generateBriefingPdkb } from '../lib/templates'
import { saveRecord, updateRecord, resolveConflict, isConflict } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'
import { SearchableSelect } from './ui/SearchableSelect'
import { ExpandableTextarea } from './ui/ExpandableTextarea'
import { Button } from './ui/Button'
import { useFormDraft, readDraft } from '../hooks/useFormDraft'

interface BriefingPdkbPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string, videoUrl?: string) => void
  lockedGis?: string[]
  defaultUpt?: string
  defaultSubUnit?: string
  editingId?: number
  editingData?: BriefingPdkbFormData
  onEditComplete?: () => void
}

function nowDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 5)
}

const CUACA_OPTIONS = [
  'Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Sedang', 'Hujan Lebat',
  'Petir', 'Berkabut', 'Berangin',
]

const inputCls =
  'w-full h-10 rounded-xl border border-pln-border bg-white px-3 text-sm text-gray-800 placeholder-gray-400 ' +
  'focus:outline-none focus:ring-2 focus:ring-pln-blue/20 focus:border-pln-blue transition-colors'
const labelCls = 'block text-xs font-medium text-gray-600 mb-1.5'

const DRAFT_KEY = 'draft:briefing_pdkb'

function buildAutoJudulSesi(upt?: string, subUnit?: string): string {
  const cleanUpt = upt?.trim() ?? ''
  const cleanSub = subUnit?.trim() ?? ''
  if (!cleanUpt) return 'Tailgate Session PDKB'
  if (!cleanSub) return `Tailgate Session PDKB ${cleanUpt}`
  // Cegah awalan "PDKB" dobel (termasuk variasi ketik "PKDB")
  const hasPdkbWord = /\bp(?:dk|kd)b\b/i.test(cleanSub)
  const subPart = hasPdkbWord ? cleanSub : `PDKB ${cleanSub}`
  return `Tailgate Session ${subPart} ${cleanUpt}`.replace(/\s+/g, ' ').trim()
}

function normalizeAutoJudulSesi(judulSesi: string | undefined, upt?: string, subUnit?: string): string {
  const raw = judulSesi?.trim() ?? ''
  if (!raw || /\bp(?:dk|kd)b\s+p(?:dk|kd)b\b/i.test(raw)) {
    return buildAutoJudulSesi(upt, subUnit)
  }
  return raw
}

function buildDefaultForm(defaultUpt?: string, defaultSubUnit?: string): BriefingPdkbFormData {
  const upt = defaultUpt?.trim() ?? ''
  const subUnit = defaultSubUnit?.trim() || 'PDKB JARINGAN'
  return {
    upt,
    subUnit,
    lokasi: '',
    tanggal: nowDate(),
    judulSesi: buildAutoJudulSesi(upt, subUnit),
    namaPekerjaan: '',
    nomorProcedure: '',
    nomorIk: '',
    jam: nowTime(),
    pPekerjaan: '',
    pSupervisi: '',
    pK3: '',
    piketGi: '',
    jumlahPersonil: '',
    keterangan: '',
    cuaca: 'Cerah',
    photoUrls: [],
    photoGridUrl: '',
    videoUrl: '',
  }
}

export const BriefingPdkbPage: React.FC<BriefingPdkbPageProps> = ({
  dataMaster,
  gatewayOnline,
  gatewayConfigured,
  onSendViaGateway,
  lockedGis,
  defaultUpt,
  defaultSubUnit,
  editingId,
  editingData,
  onEditComplete,
}) => {
  const [form, setForm] = useState<BriefingPdkbFormData>(() => {
    if (editingData) {
      return { ...buildDefaultForm(defaultUpt, defaultSubUnit), ...editingData }
    }
    const draft = readDraft<BriefingPdkbFormData>(DRAFT_KEY)
    if (draft) {
      const upt = defaultUpt?.trim() || draft.upt || ''
      const subUnit = defaultSubUnit?.trim() || draft.subUnit || 'PDKB JARINGAN'
      return {
        ...buildDefaultForm(defaultUpt, defaultSubUnit),
        ...draft,
        upt,
        subUnit,
        judulSesi: normalizeAutoJudulSesi(draft.judulSesi, upt, subUnit),
      }
    }
    return buildDefaultForm(defaultUpt, defaultSubUnit)
  })

  const [savedId, setSavedId] = useState<number | undefined>(editingId)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [gridModalOpen, setGridModalOpen] = useState(false)

  // Video upload state
  const [videoUploading, setVideoUploading] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const [videoError, setVideoError] = useState('')
  const videoAbortRef = useRef<AbortController | null>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)

  // Sync editingData when editing from Riwayat
  useEffect(() => {
    if (editingData) {
      setForm({ ...buildDefaultForm(defaultUpt, defaultSubUnit), ...editingData })
      setSavedId(editingId)
    }
  }, [editingId, editingData, defaultUpt, defaultSubUnit])

  // Keep locked UPT & Unit PDKB synced for Admin PDKB
  useEffect(() => {
    if (editingData) return
    const nextUpt = defaultUpt?.trim()
    const nextSub = defaultSubUnit?.trim()
    if ((nextUpt && form.upt !== nextUpt) || (nextSub && form.subUnit !== nextSub)) {
      setForm(prev => {
        const effUpt = nextUpt || prev.upt
        const effSub = nextSub || prev.subUnit || 'PDKB JARINGAN'
        const wasGenericTitle =
          !prev.judulSesi ||
          prev.judulSesi === 'Tailgate Session PDKB' ||
          /\bp(?:dk|kd)b\s+p(?:dk|kd)b\b/i.test(prev.judulSesi)
        return {
          ...prev,
          upt: effUpt,
          subUnit: effSub,
          judulSesi: wasGenericTitle ? buildAutoJudulSesi(effUpt, effSub) : prev.judulSesi,
        }
      })
    }
  }, [defaultUpt, defaultSubUnit, editingData, form.upt, form.subUnit])

  const { hasDraft, clearDraft } = useFormDraft(DRAFT_KEY, form, !editingId)

  const set = useCallback((patch: Partial<BriefingPdkbFormData>) => {
    setForm(prev => ({ ...prev, ...patch }))
  }, [])

  const uptOptions = useMemo(() => {
    const raw = (dataMaster.hierarki?.upt ?? []).filter(Boolean)
    return [...new Set(raw)].sort()
  }, [dataMaster.hierarki])

  const giOptions = useMemo(() => {
    if (lockedGis && lockedGis.length > 0) return lockedGis
    if (form.upt && dataMaster.hierarki?.gi?.length) {
      const gisInUpt = dataMaster.hierarki.gi
        .filter(g => g.upt === form.upt)
        .map(g => g.nama)
      if (gisInUpt.length > 0) return [...new Set(gisInUpt)].sort()
    }
    return dataMaster.lokasi ?? []
  }, [lockedGis, form.upt, dataMaster.hierarki, dataMaster.lokasi])

  const message = useMemo(() => generateBriefingPdkb(form), [form])

  const handleUptChange = (nextUpt: string) => {
    const prevAuto = buildAutoJudulSesi(form.upt, form.subUnit)
    const shouldUpdateTitle =
      !form.judulSesi.trim() ||
      form.judulSesi === prevAuto ||
      form.judulSesi === 'Tailgate Session PDKB' ||
      form.judulSesi === (form.upt ? `Tailgate Session PDKB ${form.upt}` : 'Tailgate Session PDKB')
    set({
      upt: nextUpt,
      judulSesi: shouldUpdateTitle ? buildAutoJudulSesi(nextUpt, form.subUnit) : form.judulSesi,
    })
  }

  const buildPayload = useCallback((f: BriefingPdkbFormData) => {
    const cleanLokasi = f.lokasi.trim() || f.upt.trim() || 'PDKB JARINGAN'
    return {
      type: 'briefing_pdkb' as const,
      data: f,
      meta: {
        label: f.judulSesi.trim() || 'Laporan Briefing PDKB',
        tanggal: f.tanggal,
        waktu: f.jam,
        lokasi: cleanLokasi,
        summary: f.namaPekerjaan.trim() || f.nomorProcedure.trim() || 'Briefing PDKB',
      },
    }
  }, [])

  const persistRecord = useCallback(async (quiet = false): Promise<boolean> => {
    if (!form.namaPekerjaan.trim()) {
      if (!quiet) setSaveMsg({ ok: false, text: 'Isi kolom Pekerjaan terlebih dahulu.' })
      return false
    }
    setSaving(true)
    if (!quiet) setSaveMsg(null)
    const params = buildPayload(form)
    try {
      const result = savedId ? await updateRecord(savedId, params) : await saveRecord(params)
      if (isConflict(result)) {
        const resolved = await resolveConflict(result, params)
        if (resolved) {
          setSavedId(resolved.existingId)
          clearDraft()
          if (!quiet) setSaveMsg({ ok: true, text: `Data riwayat yang sama diperbarui (#${resolved.existingId})` })
          if (editingId) onEditComplete?.()
          return true
        }
        return false
      }
      if (!result) {
        if (!quiet) setSaveMsg({ ok: false, text: 'Gagal menyimpan laporan' })
        return false
      }
      const nextId = savedId ?? result.id
      if (!savedId) setSavedId(result.id)
      clearDraft()
      if (!quiet) {
        setSaveMsg({
          ok: true,
          text: savedId
            ? `Perubahan Briefing PDKB (#${nextId}) tersimpan`
            : `Briefing PDKB tersimpan ke Riwayat (#${nextId})`,
        })
      }
      if (editingId) onEditComplete?.()
      return true
    } catch (e) {
      if (!quiet) setSaveMsg({ ok: false, text: (e as Error).message || 'Gagal menyimpan laporan' })
      return false
    } finally {
      setSaving(false)
    }
  }, [form, savedId, buildPayload, clearDraft, onEditComplete])

  const handleReset = () => {
    setForm(buildDefaultForm(defaultUpt, defaultSubUnit))
    setSavedId(undefined)
    setSaveMsg(null)
    clearDraft()
  }

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setVideoError('')
    setVideoUploading(true)
    setVideoProgress(0)
    const ac = new AbortController()
    videoAbortRef.current = ac
    try {
      const url = await uploadWithProgress(file, setVideoProgress, ac.signal)
      set({ videoUrl: url })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setVideoError((err as Error).message || 'Gagal upload video')
      }
    } finally {
      setVideoUploading(false)
      videoAbortRef.current = null
    }
  }

  const handleSendViaGateway = useCallback(async () => {
    if (form.namaPekerjaan.trim()) {
      await persistRecord(true)
    }
    const imageUrl = form.photoGridUrl || form.photoUrls[0] || undefined
    onSendViaGateway(message, imageUrl, form.videoUrl || undefined)
  }, [form, persistRecord, onSendViaGateway, message])

  const activePhotoCount = form.photoUrls.length

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Form */}
      <div className="lg:col-span-7 space-y-5">
        {hasDraft && !editingId && (
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            <span>Draft briefing PDKB dari sesi sebelumnya dipulihkan.</span>
            <button
              type="button"
              onClick={handleReset}
              className="font-semibold underline hover:text-amber-900 flex-shrink-0"
            >
              Reset Form
            </button>
          </div>
        )}

        {/* Section 1: Header & Sesi */}
        <div className="card-section">
          <div className="card-section-header justify-between">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-pln-light flex items-center justify-center text-pln-blue">
                <FileCheck2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-gray-800">Identitas Briefing PDKB</h2>
                <p className="text-[11px] text-gray-400">Tailgate Session / Briefing sebelum pekerjaan PDKB</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-pln-blue px-2.5 py-1.5 rounded-lg hover:bg-pln-surface transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>

          <div className="card-section-body space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>UPT *</label>
                {defaultUpt?.trim() ? (
                  <input
                    value={form.upt}
                    readOnly
                    className={inputCls + ' bg-gray-50 text-gray-600 cursor-not-allowed'}
                  />
                ) : (
                  <SearchableSelect
                    value={form.upt}
                    onChange={handleUptChange}
                    options={uptOptions}
                    placeholder="Pilih UPT..."
                  />
                )}
              </div>
              <div>
                <label className={labelCls}>Unit PDKB</label>
                {defaultSubUnit?.trim() ? (
                  <input
                    value={form.subUnit}
                    readOnly
                    className={inputCls + ' bg-gray-50 text-gray-600 cursor-not-allowed'}
                  />
                ) : (
                  <input
                    value={form.subUnit}
                    onChange={e => set({ subUnit: e.target.value })}
                    placeholder="PDKB JARINGAN"
                    className={inputCls}
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Tanggal *</label>
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={e => set({ tanggal: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Jam (WIB) *</label>
                <input
                  type="time"
                  value={form.jam}
                  onChange={e => set({ jam: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Lokasi GI (Opsional)</label>
                <SearchableSelect
                  value={form.lokasi}
                  onChange={v => set({ lokasi: v })}
                  options={[{ value: '', label: 'Semua / Tidak spesifik GI' }, ...giOptions.map((g: string) => ({ value: g, label: g }))]}
                  placeholder="Pilih GI..."
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Judul Sesi *</label>
              <input
                value={form.judulSesi}
                onChange={e => set({ judulSesi: e.target.value })}
                placeholder="Tailgate Session PDKB UPT Surabaya"
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Pekerjaan & Dokumen */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="h-7 w-7 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
              <FileText className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-gray-800">Detail Pekerjaan &amp; Dokumen</span>
          </div>
          <div className="card-section-body space-y-4">
            <ExpandableTextarea
              label="Pekerjaan *"
              value={form.namaPekerjaan}
              onChange={v => set({ namaPekerjaan: v })}
              placeholder="Contoh: Perbaikan Hotspot CF DS Busbar A TL Bay 150kV Sukolilo di GI Rungkut"
              rows={2}
            />
            <div>
              <label className={labelCls}>No Procedure</label>
              <input
                value={form.nomorProcedure}
                onChange={e => set({ nomorProcedure: e.target.value })}
                placeholder="7.001/PROS/TRS.00.003/KOMISI-PDKB PUSAT/2026 (Pelaksanaan Pekerjaan PDKB)"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>No IK</label>
              <input
                value={form.nomorIk}
                onChange={e => set({ nomorIk: e.target.value })}
                placeholder="8.003/IK/TRS.00.003/KOMISI-PDKB PUSAT/2025 (Perbaikan Hotspot)"
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Section 3: Personil & Catatan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="h-7 w-7 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
              <Users className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-gray-800">Personil &amp; Catatan</span>
          </div>
          <div className="card-section-body space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>P. Pekerjaan</label>
                <input
                  value={form.pPekerjaan}
                  onChange={e => set({ pPekerjaan: e.target.value })}
                  placeholder="Nama Pengawas Pekerjaan"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>P. Supervisi</label>
                <input
                  value={form.pSupervisi}
                  onChange={e => set({ pSupervisi: e.target.value })}
                  placeholder="Nama Pengawas Supervisi"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>P. K3</label>
                <input
                  value={form.pK3}
                  onChange={e => set({ pK3: e.target.value })}
                  placeholder="Nama Pengawas K3"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Piket GI</label>
                <input
                  value={form.piketGi}
                  onChange={e => set({ piketGi: e.target.value })}
                  placeholder="Nama Piket GI"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Jumlah Personil</label>
              <input
                value={form.jumlahPersonil}
                onChange={e => set({ jumlahPersonil: e.target.value })}
                placeholder="Contoh: 12 Personil (kosongkan bila tidak perlu)"
                className={inputCls}
              />
            </div>

            <ExpandableTextarea
              label="Note"
              value={form.keterangan}
              onChange={v => set({ keterangan: v })}
              placeholder="Catatan tambahan briefing / safety talk..."
              rows={3}
            />
          </div>
        </div>

        {/* Section 4: Kondisi Cuaca */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="h-7 w-7 rounded-lg bg-sky-50 flex items-center justify-center text-sky-600">
              <Cloud className="h-4 w-4" />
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

        {/* Section 5: Dokumentasi Opsional */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="h-7 w-7 rounded-lg bg-purple-50 flex items-center justify-center text-purple-600">
              <Camera className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Dokumentasi (Opsional)</span>
          </div>
          <div className="card-section-body space-y-4">
            {/* Foto Grid */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-gray-600">
                  Foto Briefing ({activePhotoCount}/4 foto)
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={<Camera className="h-3.5 w-3.5" />}
                  onClick={() => setGridModalOpen(true)}
                >
                  {activePhotoCount > 0 ? 'Atur Foto Grid' : 'Upload Foto'}
                </Button>
              </div>
              {(form.photoGridUrl || form.photoUrls[0]) && (
                <div className="relative rounded-xl overflow-hidden border border-pln-border bg-gray-50 max-w-xs">
                  <img
                    src={form.photoGridUrl || form.photoUrls[0]}
                    alt="Dokumentasi briefing"
                    className="w-full h-40 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => set({ photoUrls: [], photoGridUrl: '' })}
                    className="absolute top-2 right-2 h-7 w-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                    title="Hapus foto"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Video */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-gray-600 flex items-center gap-1.5">
                  <Video className="h-3.5 w-3.5 text-gray-400" /> Video (Opsional)
                </span>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={handleVideoFile}
                />
                {!videoUploading && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    icon={<Upload className="h-3.5 w-3.5" />}
                    onClick={() => videoInputRef.current?.click()}
                  >
                    {form.videoUrl ? 'Ganti Video' : 'Upload Video'}
                  </Button>
                )}
              </div>
              {videoUploading && (
                <div className="flex items-center gap-2 text-xs text-pln-blue">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Mengupload video... {videoProgress}%</span>
                  <button
                    type="button"
                    onClick={() => videoAbortRef.current?.abort()}
                    className="text-red-500 underline ml-auto"
                  >
                    Batal
                  </button>
                </div>
              )}
              {videoError && <p className="text-xs text-red-600">{videoError}</p>}
              {form.videoUrl && (
                <div className="relative rounded-xl overflow-hidden border border-pln-border bg-black max-w-xs">
                  <video src={form.videoUrl} controls className="w-full max-h-44" />
                  <button
                    type="button"
                    onClick={() => set({ videoUrl: '' })}
                    className="absolute top-2 right-2 h-7 w-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                    title="Hapus video"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="card-section p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[200px]">
            {saveMsg && (
              <div className={`flex items-center gap-2 text-xs font-medium ${saveMsg.ok ? 'text-green-700' : 'text-red-600'}`}>
                {saveMsg.ok
                  ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                  : <AlertCircle className="h-4 w-4 flex-shrink-0" />}
                <span>{saveMsg.text}</span>
              </div>
            )}
          </div>
          <Button
            type="button"
            variant="primary"
            icon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            disabled={saving}
            onClick={() => void persistRecord(false)}
          >
            {savedId ? 'Update Riwayat' : 'Simpan ke Riwayat'}
          </Button>
        </div>
      </div>

      {/* Right WhatsApp Preview */}
      <div className="lg:col-span-5 lg:sticky lg:top-24 card-section">
        <WhatsAppPreview
          title="Preview WhatsApp Briefing PDKB"
          message={message}
          imageUrl={form.photoGridUrl || form.photoUrls[0] || undefined}
          gatewayOnline={gatewayOnline}
          gatewayConfigured={gatewayConfigured}
          onSendViaGateway={() => void handleSendViaGateway()}
        />
      </div>

      <PhotoGridModal
        open={gridModalOpen}
        onClose={() => setGridModalOpen(false)}
        initialPhotos={form.photoUrls}
        maxPhotos={4}
        onConfirm={(photoUrls, photoGridUrl) => {
          set({ photoUrls, photoGridUrl })
          setGridModalOpen(false)
        }}
      />
    </div>
  )
}
