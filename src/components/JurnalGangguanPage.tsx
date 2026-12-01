import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { format } from 'date-fns'
import { Zap, MapPin, Radio, Shield, Gauge, CloudRain, Activity, Save, CheckCircle2, UserCheck, Loader2, Pencil, Upload, Image, Camera, LayoutGrid, RotateCcw } from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type { DataMaster, JurnalGangguanFormData, JenisPeralatanJurnal } from '../types'
import { generateJurnalGangguan } from '../lib/templates'
import { ExpandableTextarea } from './ui/ExpandableTextarea'
import { saveRecord, updateRecord, isConflict, resolveConflict } from '../lib/gangguan-api'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PhotoGridModal } from './PhotoGridModal'
import { SearchableSelect } from './ui/SearchableSelect'

const MAX_PHOTOS = 4

function extractKvLabels(bay: string): string[] {
  const match = /(\d+)\/(\d+)\s*kV/i.exec(bay)
  if (match) return [`${match[1]} kV`, `${match[2]} kV`]
  const single = /(\d+\s*kV)/i.exec(bay)
  if (single) return [single[1]]
  return []
}

interface JurnalGangguanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string) => void
  lockedGis?: string[]
  editingId?: number
  editingData?: JurnalGangguanFormData
  onEditComplete?: () => void
}

const DEFAULT_FORM: JurnalGangguanFormData = {
  jenis:          'Penghantar',
  gi:             '',
  tanggal:        format(new Date(), 'yyyy-MM-dd'),
  waktu:          format(new Date(), 'HH:mm:ss'),
  bay:            '',
  nomorArus:      '',
  statusPmt:      '',
  statusPmt2:     '',
  annunciator:    '',
  relayProteksi:  '',
  faultLocatorKm: '',
  faultLocatorGi: '',
  pmtR: { sebelum: '', sesudah: '' },
  pmtS: { sebelum: '', sesudah: '' },
  pmtT: { sebelum: '', sesudah: '' },
  laR:  { sebelum: '', sesudah: '' },
  laS:  { sebelum: '', sesudah: '' },
  laT:  { sebelum: '', sesudah: '' },
  cuaca:          '',
  petugasPiket:   '',
  nomorHp:        '',
  photoUrls:      [],
  photoGridUrl:   '',
}

const CUACA_OPTIONS = [
  'Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Sedang', 'Hujan Lebat',
  'Petir', 'Berkabut', 'Berangin',
]

function CounterRow({
  label,
  value,
  onChange,
}: {
  label: string
  value: { sebelum: string; sesudah: string }
  onChange: (v: { sebelum: string; sesudah: string }) => void
}) {
  const before = parseInt(value.sebelum || '0', 10)
  const after  = parseInt(value.sesudah || '0', 10)
  const diff = after - before
  const diffStr = isNaN(diff) ? '' : diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '±0'
  const diffColor = diff > 0 ? 'text-red-500' : diff < 0 ? 'text-blue-500' : 'text-gray-400'

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-gray-500 w-14 flex-shrink-0">{label}</span>
      <input
        type="number"
        min="0"
        value={value.sebelum}
        onChange={e => onChange({ ...value, sebelum: e.target.value })}
        placeholder="Sebelum"
        className="w-0 flex-1 h-8 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue"
      />
      <span className="text-gray-300 text-sm flex-shrink-0">→</span>
      <input
        type="number"
        min="0"
        value={value.sesudah}
        onChange={e => onChange({ ...value, sesudah: e.target.value })}
        placeholder="Sesudah"
        className="w-0 flex-1 h-8 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue"
      />
      {(value.sebelum || value.sesudah) && (
        <span className={`text-xs font-bold flex-shrink-0 w-8 text-right tabular-nums ${diffColor}`}>
          {diffStr}
        </span>
      )}
    </div>
  )
}

export function JurnalGangguanPage({
  dataMaster,
  gatewayOnline,
  gatewayConfigured,
  onSendViaGateway,
  lockedGis,
  editingId,
  editingData,
  onEditComplete,
}: JurnalGangguanPageProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const DRAFT_KEY = `draft_jurnal_gangguan_${singleGi ?? 'all'}`
  const defaultForm = { ...DEFAULT_FORM, gi: lockedGis?.[0] ?? '', faultLocatorGi: lockedGis?.[0] ?? '' }
  const [form, setForm] = useState<JurnalGangguanFormData>(() =>
    editingData ?? readDraft<JurnalGangguanFormData>(DRAFT_KEY) ?? defaultForm
  )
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

  useEffect(() => {
    if (editingData) { setForm(editingData); setSaveStatus('idle'); setSavedId(null) }
  }, [editingData])

  const set = (patch: Partial<JurnalGangguanFormData>) =>
    setForm(prev => ({ ...prev, ...patch }))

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

  const preview = useMemo(() => generateJurnalGangguan(form), [form])

  const buildParams = (f: JurnalGangguanFormData) => ({
    type: 'jurnal_gangguan' as const,
    data: f,
    meta: { label: 'Jurnal Gangguan', tanggal: f.tanggal, waktu: f.waktu, lokasi: f.gi, summary: f.jenis },
  })

  const doSave = useCallback(async (): Promise<boolean> => {
    if (!form.gi || !form.tanggal) {
      setSaveStatus('idle')
      setGwError('Pilih Gardu Induk (GI) dan Tanggal terlebih dahulu.')
      return false
    }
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
      else { setGwError('Gagal menyimpan jurnal ke riwayat. Periksa koneksi atau hak akses unit Anda.') }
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
    onSendViaGateway(preview, form.photoGridUrl || undefined)
  }, [saveStatus, doSave, preview, form.photoGridUrl, onSendViaGateway])

  const inputCls   = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full min-w-0 transition-colors'
  const textareaCls = 'rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full transition-colors resize-none'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

      {/* ── Left: Form ──────────────────────────────────────── */}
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

        {/* Informasi Gangguan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-red-50">
              <Zap className="h-3.5 w-3.5 text-red-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Informasi Gangguan</span>
          </div>
          <div className="card-section-body">

            {/* Jenis */}
            <div>
              <label className="field-label">Jenis Peralatan</label>
              <SearchableSelect
                value={form.jenis}
                onChange={v => set({ jenis: v as JenisPeralatanJurnal, bay: '', nomorArus: '' })}
                options={dataMaster.jenisAset}
                className="!h-9"
              />
            </div>

            {/* GI */}
            <div>
              <label className="field-label">GI</label>
              <SearchableSelect
                value={form.gi}
                onChange={v => set({ gi: v, faultLocatorGi: v })}
                options={lockedGis ?? dataMaster.lokasi}
                placeholder="Pilih GI..."
                disabled={!!singleGi}
                className="!h-9"
              />
            </div>

            {/* Tanggal + Waktu */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label">Tanggal</label>
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={e => set({ tanggal: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="field-label">Waktu</label>
                <input
                  type="time"
                  step="1"
                  value={form.waktu}
                  onChange={e => set({ waktu: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            {/* Bay — dari template manuver */}
            <div>
              <label className="field-label">Bay / Peralatan</label>
              <SearchableSelect
                value={form.bay}
                options={(() => {
                  const jenis = form.jenis.toUpperCase()
                  let keyword = ''
                  if (jenis.includes('PENGHANTAR'))      keyword = 'TL BAY'
                  else if (jenis.includes('TRAFO'))      keyword = 'TR BAY'
                  else if (jenis.includes('KAPASITOR'))  keyword = 'KAPASITOR'
                  else if (jenis.includes('BUSBAR'))     keyword = 'BAY BUS'
                  return [
                    { value: '', label: '— Pilih bay —' },
                    ...(dataMaster.manuverTemplates ?? [])
                      .filter(t => t.gi === form.gi && (!keyword || t.nama.toUpperCase().includes(keyword)))
                      .map(t => ({ value: t.nama, label: t.nama })),
                  ]
                })()}
                onChange={v => set({ bay: v, nomorArus: '' })}
                placeholder="Pilih bay..."
                className="!h-9"
              />
            </div>

            {/* Nomor — dari arusNominals template yang dipilih */}
            {form.bay && (() => {
              const tmpl = (dataMaster.manuverTemplates ?? []).find(t => t.nama === form.bay)
              const nomorOpts = [
                { value: '', label: '— Pilih nomor —' },
                ...(tmpl?.arusNominals ?? []).map(a => ({ value: a.nomor, label: a.nomor })),
              ]
              if (!tmpl?.arusNominals?.length) return null
              return (
                <div>
                  <label className="field-label">Nomor</label>
                  <SearchableSelect
                    value={form.nomorArus}
                    onChange={v => set({ nomorArus: v })}
                    options={nomorOpts}
                    placeholder="Pilih nomor..."
                    className="!h-9"
                  />
                </div>
              )
            })()}
          </div>
        </div>

        {/* Status Peralatan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-orange-50">
              <Activity className="h-3.5 w-3.5 text-orange-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Status Peralatan</span>
          </div>
          <div className="card-section-body">
            {(() => {
              const kvLabels = extractKvLabels(form.bay)
              const label1 = kvLabels[0] ? `Status PMT ${kvLabels[0]}` : 'Status PMT'
              const label2 = kvLabels[1] ? `Status PMT ${kvLabels[1]}` : null
              return (
                <>
                  <div>
                    <label className="field-label">{label1}</label>
                    <input
                      value={form.statusPmt}
                      onChange={e => set({ statusPmt: e.target.value })}
                      placeholder="Contoh: Auto Reclose Success / Trip 3 Fasa"
                      className={inputCls}
                    />
                  </div>
                  {label2 && (
                    <div>
                      <label className="field-label">{label2}</label>
                      <input
                        value={form.statusPmt2}
                        onChange={e => set({ statusPmt2: e.target.value })}
                        placeholder="Contoh: Normal / Trip"
                        className={inputCls}
                      />
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        </div>

        {/* Indikasi */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-yellow-50">
              <Radio className="h-3.5 w-3.5 text-yellow-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Indikasi</span>
          </div>
          <div className="card-section-body">

            {/* Annunciator */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="field-label mb-0">Indikasi Annunciator</label>
                <span className="text-[10px] text-gray-400">1 item per baris</span>
              </div>
              <ExpandableTextarea
                label="Indikasi Annunciator"
                rows={3}
                value={form.annunciator}
                onChange={v => set({ annunciator: v })}
                placeholder={'Measuring Protection VT MCB Failur\nProtection Disturbed'}
                className={textareaCls}
              />
            </div>

            {/* Relay Proteksi */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="field-label mb-0">Indikasi Relay Proteksi</label>
                <span className="text-[10px] text-gray-400">nomor = relay, - = sub-item</span>
              </div>
              <ExpandableTextarea
                label="Indikasi Relay Proteksi"
                rows={4}
                value={form.relayProteksi}
                onChange={v => set({ relayProteksi: v })}
                placeholder={'1. Relay LCD\n- Fault R\n- LCD OPR\n- AR SUCC'}
                className={textareaCls + ' font-mono text-xs'}
              />
            </div>
          </div>
        </div>

        {/* Fault Locator */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <MapPin className="h-3.5 w-3.5 text-pln-blue" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Fault Locator</span>
            <span className="ml-auto text-[10px] text-gray-400">opsional</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Jarak (km)</label>
                <input
                  value={form.faultLocatorKm}
                  onChange={e => set({ faultLocatorKm: e.target.value })}
                  placeholder="Contoh: 68.41"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="field-label">Referensi GI</label>
                <input
                  value={form.faultLocatorGi}
                  onChange={e => set({ faultLocatorGi: e.target.value })}
                  placeholder="Nama GI referensi"
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Counter PMT */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-purple-50">
              <Gauge className="h-3.5 w-3.5 text-purple-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Counter PMT</span>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              <CounterRow label="Fasa R" value={form.pmtR} onChange={v => set({ pmtR: v })} />
              <CounterRow label="Fasa S" value={form.pmtS} onChange={v => set({ pmtS: v })} />
              <CounterRow label="Fasa T" value={form.pmtT} onChange={v => set({ pmtT: v })} />
            </div>
          </div>
        </div>

        {/* Counter LA */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-amber-50">
              <Shield className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Counter LA (Lightning Arrester)</span>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              <CounterRow label="Fasa R" value={form.laR} onChange={v => set({ laR: v })} />
              <CounterRow label="Fasa S" value={form.laS} onChange={v => set({ laS: v })} />
              <CounterRow label="Fasa T" value={form.laT} onChange={v => set({ laT: v })} />
            </div>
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

        {/* Petugas Piket */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-indigo-50">
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Petugas Piket</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Nama Petugas</label>
                <input
                  value={form.petugasPiket}
                  onChange={e => set({ petugasPiket: e.target.value })}
                  placeholder="Nama petugas piket"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="field-label">Nomor HP</label>
                <input
                  type="tel"
                  value={form.nomorHp}
                  onChange={e => set({ nomorHp: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  className={inputCls}
                />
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

        {/* Save button */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={!form.gi || !form.tanggal || saveStatus === 'saving'}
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

      {/* ── Right: Preview ──────────────────────────────────── */}
      <div className="xl:sticky xl:top-6 xl:self-start">
        <div className="card-section">
          <WhatsAppPreview
            message={preview}
            imageUrl={form.photoGridUrl || undefined}
            title="Preview Jurnal Gangguan"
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
