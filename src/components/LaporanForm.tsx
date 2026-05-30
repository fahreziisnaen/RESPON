import React, { useState, useCallback, useEffect, useMemo } from 'react'
import { useForm, Controller, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Plus, Trash2, RefreshCw, Save, CheckCircle2, FileText, ChevronDown, ChevronUp,
  ClipboardList, Link2, Pencil,
} from 'lucide-react'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { SearchableSelect } from './ui/SearchableSelect'
import { Textarea } from './ui/Textarea'
import { Button } from './ui/Button'
import { WhatsAppPreview } from './WhatsAppPreview'
import { generateLaporan, toRomawi, TWO_ENDPOINT_ASSETS } from '../lib/templates'
import { listGangguan, getGangguan, saveRecord, updateRecord } from '../lib/gangguan-api'
import type {
  DataMaster, LaporanFormData, IndikasiSectionData, RelayItem,
  GangguanRecord, DeklarasiFormData, JurnalGangguanFormData,
  FasaCounter, CounterData, ManuverTemplate,
} from '../types'

// ─── Zod schema ───────────────────────────────────────────────

const relaySchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.string(),
})

const fasaCounterSchema = z.object({ sebelum: z.string(), sesudah: z.string() })
const counterDataSchema = z.object({ r: fasaCounterSchema, s: fasaCounterSchema, t: fasaCounterSchema })

const indikasiSecSchema = z.object({
  id: z.string(),
  gi: z.string(),
  bay: z.string(),
  status: z.string().optional(),
  indikasiList: z.string(),
  relayList: z.array(relaySchema),
  counterPmt: counterDataSchema.optional(),
  counterLa: counterDataSchema.optional(),
  fl: z.string(),
})

const sectionSchema = z.object({
  id: z.string(),
  jenis: z.enum(['trafo', 'penghantar']),
  jenisGangguan: z.string().min(1, 'Pilih jenis gangguan'),
  detailAset: z.string().min(1, 'Isi detail aset'),
  uptUltg: z.string().min(1, 'Pilih UPT-ULTG'),
  waktu: z.string().min(1, 'Isi waktu'),
  kronologi: z.string().min(1, 'Isi kronologi'),
  indikasiSections: z.array(indikasiSecSchema),
  penyebab: z.string(),
  dampak: z.string(),
  tindakLanjut: z.string(),
  penormalan: z.string(),
})

const schema = z.object({
  lokasi: z.string().min(1, 'Pilih lokasi'),
  tanggal: z.string().min(1, 'Pilih tanggal'),
  sections: z.array(sectionSchema).min(1),
  lainLain: z.string(),
})

// ─── Defaults ─────────────────────────────────────────────────

const emptyFasa = (): FasaCounter => ({ sebelum: '', sesudah: '' })
const emptyCounter = (): CounterData => ({ r: emptyFasa(), s: emptyFasa(), t: emptyFasa() })

export const makeIndikasiSection = (): IndikasiSectionData => ({
  id: crypto.randomUUID(),
  gi: '',
  bay: '',
  status: '',
  indikasiList: '',
  relayList: [{ id: crypto.randomUUID(), name: '', value: '' }],
  counterPmt: emptyCounter(),
  counterLa: emptyCounter(),
  fl: '',
})

const makeSection = (jenis: 'trafo' | 'penghantar' = 'trafo'): z.infer<typeof sectionSchema> => ({
  id: crypto.randomUUID(),
  jenis,
  jenisGangguan: '',
  detailAset: '',
  uptUltg: '',
  waktu: '',
  kronologi: '',
  indikasiSections: jenis === 'penghantar'
    ? [makeIndikasiSection(), makeIndikasiSection()]
    : [makeIndikasiSection()],
  penyebab: '',
  dampak: '',
  tindakLanjut: '',
  penormalan: '',
})

const defaultValues: LaporanFormData = {
  lokasi: '',
  tanggal: new Date().toISOString().slice(0, 10),
  sections: [makeSection()],
  lainLain: '',
}

// ─── Counter helpers ──────────────────────────────────────────

function CounterRow({ label, value, onChange }: {
  label: string
  value: FasaCounter
  onChange: (v: FasaCounter) => void
}) {
  const before = parseInt(value.sebelum || '0', 10)
  const after  = parseInt(value.sesudah  || '0', 10)
  const diff   = after - before
  const diffStr   = isNaN(diff) ? '' : diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '±0'
  const diffColor = diff > 0 ? 'text-red-500' : diff < 0 ? 'text-blue-500' : 'text-gray-400'
  const cls = 'w-0 flex-1 min-w-0 h-8 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue'
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-gray-500 w-14 flex-shrink-0">{label}</span>
      <input type="number" min="0" value={value.sebelum} onChange={e => onChange({ ...value, sebelum: e.target.value })} placeholder="Sebelum" className={cls} />
      <span className="text-gray-300 text-sm flex-shrink-0">→</span>
      <input type="number" min="0" value={value.sesudah} onChange={e => onChange({ ...value, sesudah: e.target.value })} placeholder="Sesudah" className={cls} />
      {(value.sebelum || value.sesudah) && (
        <span className={`text-xs font-bold flex-shrink-0 w-8 text-right tabular-nums ${diffColor}`}>{diffStr}</span>
      )}
    </div>
  )
}

function CounterInput({ value, onChange }: { value?: CounterData; onChange: (v: CounterData) => void }) {
  const safe = value ?? emptyCounter()
  return (
    <div className="space-y-2">
      <CounterRow label="Fasa R" value={safe.r} onChange={r => onChange({ ...safe, r })} />
      <CounterRow label="Fasa S" value={safe.s} onChange={s => onChange({ ...safe, s })} />
      <CounterRow label="Fasa T" value={safe.t} onChange={t => onChange({ ...safe, t })} />
    </div>
  )
}

// ─── Component ────────────────────────────────────────────────

interface LaporanFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
  editingId?: number
  editingData?: LaporanFormData
  onEditComplete?: () => void
}

export const LaporanForm: React.FC<LaporanFormProps> = ({
  dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway,
  editingId, editingData, onEditComplete,
}) => {
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [collapsedSections, setCollapsedSections] = useState<Set<number>>(new Set())
  const [templatePicker, setTemplatePicker] = useState<{ secIdx: number; indIdx: number } | null>(null)

  // Global prefill mode toggle
  const [prefillMode, setPrefillMode] = useState<'deklarasi' | 'jurnal'>('deklarasi')

  // Deklarasi picker (global prefill)
  const [deklarasiList, setDeklarasiList] = useState<GangguanRecord[]>([])
  const [selectedDeklId, setSelectedDeklId] = useState('')
  const [isPrefilling, setIsPrefilling] = useState(false)

  // Jurnal gangguan picker (global prefill + per-section link)
  const [jurnalList, setJurnalList] = useState<GangguanRecord[]>([])
  const [selectedJurnalGlobalId, setSelectedJurnalGlobalId] = useState('')
  const [selectedJurnalIds, setSelectedJurnalIds] = useState<Record<number, string>>({})

  useEffect(() => {
    listGangguan('deklarasi').then(setDeklarasiList)
    listGangguan('jurnal_gangguan').then(setJurnalList)
  }, [])

  const {
    register, control, handleSubmit, reset, watch, setValue,
    formState: { errors },
  } = useForm<LaporanFormData>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  const { fields: sectionFields, append: appendSection, remove: removeSection } = useFieldArray({
    control,
    name: 'sections',
  })

  // Restore form when editing
  useEffect(() => {
    if (editingData) { reset(editingData); setSaveStatus('idle') }
  }, [editingData, reset])

  // ─── Prefill from Deklarasi (global, section 0) ───────────────

  const prefillFromDeklarasi = useCallback((d: DeklarasiFormData) => {
    const isPenghantar = TWO_ENDPOINT_ASSETS.includes(d.jenisDeklarasi)

    const toRelayList = (text: string): RelayItem[] => {
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
      return lines.length
        ? lines.map(name => ({ id: crypto.randomUUID(), name, value: '' }))
        : [{ id: crypto.randomUUID(), name: '', value: '' }]
    }

    const indikasiSections: IndikasiSectionData[] = isPenghantar ? [
      {
        id: crypto.randomUUID(),
        gi: d.dari, bay: `${d.ke}#${d.nomorCircuit}`,
        status: '', indikasiList: d.indikasiDari,
        relayList: toRelayList(d.relayDari), counterPmt: emptyCounter(), counterLa: emptyCounter(),
        fl: d.flDari,
      },
      {
        id: crypto.randomUUID(),
        gi: d.ke, bay: `${d.dari}#${d.nomorCircuit}`,
        status: '', indikasiList: d.sameIndikasi ? d.indikasiDari : d.indikasiKe,
        relayList: toRelayList(d.sameIndikasi ? d.relayDari : d.relayKe),
        counterPmt: emptyCounter(), counterLa: emptyCounter(),
        fl: d.sameIndikasi ? d.flDari : d.flKe,
      },
    ] : [
      {
        id: crypto.randomUUID(),
        gi: d.lokasiGI, bay: d.namaAset,
        status: '', indikasiList: d.indikasiAset,
        relayList: toRelayList(d.relayAset), counterPmt: emptyCounter(), counterLa: emptyCounter(),
        fl: d.flAset,
      },
    ]

    setValue('tanggal', d.tanggal)
    if (!isPenghantar) setValue('lokasi', d.lokasiGI)
    setValue('sections.0.jenis', isPenghantar ? 'penghantar' : 'trafo')
    setValue('sections.0.jenisGangguan', d.jenisDeklarasi)
    setValue('sections.0.detailAset', isPenghantar
      ? `${d.tipeJaringan} ${d.dari}-${d.ke}#${d.nomorCircuit}`
      : d.namaAset)
    setValue('sections.0.waktu', d.waktu)
    setValue('sections.0.indikasiSections', indikasiSections)
  }, [setValue])

  const handleDeklarasiChange = useCallback(async (id: string) => {
    setSelectedDeklId(id)
    if (!id) return
    setIsPrefilling(true)
    const record = await getGangguan(Number(id))
    setIsPrefilling(false)
    if (record?.data) prefillFromDeklarasi(record.data as DeklarasiFormData)
  }, [prefillFromDeklarasi])

  // ─── Prefill from Jurnal Gangguan (global — reset whole form) ──

  const prefillFromJurnalGlobal = useCallback((jurnal: JurnalGangguanFormData) => {
    const isPenghantar = ['Penghantar', 'Kabel'].includes(jurnal.jenis)

    const relayList: RelayItem[] = jurnal.relayProteksi.trim()
      ? [{ id: crypto.randomUUID(), name: 'Proteksi', value: jurnal.relayProteksi }]
      : [{ id: crypto.randomUUID(), name: '', value: '' }]

    const indikasiSection: IndikasiSectionData = {
      id: crypto.randomUUID(),
      gi: jurnal.gi,
      bay: jurnal.bay,
      status: jurnal.statusPmt,
      indikasiList: jurnal.annunciator,
      relayList,
      counterPmt: { r: jurnal.pmtR, s: jurnal.pmtS, t: jurnal.pmtT },
      counterLa: isPenghantar ? { r: jurnal.laR, s: jurnal.laS, t: jurnal.laT } : emptyCounter(),
      fl: jurnal.faultLocatorKm,
    }

    const indikasiSections = isPenghantar
      ? [indikasiSection, makeIndikasiSection()]
      : [indikasiSection]

    reset({
      lokasi: jurnal.gi,
      tanggal: jurnal.tanggal,
      sections: [{
        id: crypto.randomUUID(),
        jenis: isPenghantar ? 'penghantar' : 'trafo',
        jenisGangguan: '',
        detailAset: jurnal.bay ? `${jurnal.bay} GI ${jurnal.gi}` : '',
        uptUltg: '',
        waktu: jurnal.waktu.slice(0, 5),
        kronologi: `${jurnal.statusPmt} ${jurnal.bay} GI ${jurnal.gi}`.trim(),
        indikasiSections,
        penyebab: '',
        dampak: '',
        tindakLanjut: '',
        penormalan: '',
      }],
      lainLain: '',
    })
  }, [reset])

  const handleJurnalGlobalChange = useCallback(async (id: string) => {
    setSelectedJurnalGlobalId(id)
    if (!id) return
    setIsPrefilling(true)
    const record = await getGangguan(Number(id))
    setIsPrefilling(false)
    if (record?.data) prefillFromJurnalGlobal(record.data as JurnalGangguanFormData)
  }, [prefillFromJurnalGlobal])

  // ─── Prefill from Jurnal Gangguan (per section) ──────────────

  const prefillFromJurnal = useCallback((jurnal: JurnalGangguanFormData, secIdx: number) => {
    const isPenghantar = ['Penghantar', 'Kabel'].includes(jurnal.jenis)

    const relayList: RelayItem[] = jurnal.relayProteksi.trim()
      ? [{ id: crypto.randomUUID(), name: 'Proteksi', value: jurnal.relayProteksi }]
      : [{ id: crypto.randomUUID(), name: '', value: '' }]

    const indikasiSection: IndikasiSectionData = {
      id: crypto.randomUUID(),
      gi: jurnal.gi,
      bay: jurnal.bay,
      status: jurnal.statusPmt,
      indikasiList: jurnal.annunciator,
      relayList,
      counterPmt: { r: jurnal.pmtR, s: jurnal.pmtS, t: jurnal.pmtT },
      counterLa: isPenghantar ? { r: jurnal.laR, s: jurnal.laS, t: jurnal.laT } : emptyCounter(),
      fl: jurnal.faultLocatorKm,
    }

    const currentSections = watch(`sections.${secIdx}.indikasiSections`) ?? []
    const newSections = isPenghantar
      ? [indikasiSection, currentSections[1] ?? makeIndikasiSection()]
      : [indikasiSection]

    setValue(`sections.${secIdx}.jenis`, isPenghantar ? 'penghantar' : 'trafo')
    setValue(`sections.${secIdx}.waktu`, jurnal.waktu.slice(0, 5))
    setValue(`sections.${secIdx}.kronologi`,
      `${jurnal.statusPmt} ${jurnal.bay} GI ${jurnal.gi}`.trim())
    setValue(`sections.${secIdx}.indikasiSections`, newSections)
  }, [setValue, watch])

  const handleJurnalChange = useCallback(async (id: string, secIdx: number) => {
    setSelectedJurnalIds(prev => ({ ...prev, [secIdx]: id }))
    if (!id) return
    const record = await getGangguan(Number(id))
    if (record?.data) prefillFromJurnal(record.data as JurnalGangguanFormData, secIdx)
  }, [prefillFromJurnal])

  // ─── Helpers ──────────────────────────────────────────────────

  const toggleSection = (idx: number) =>
    setCollapsedSections(prev => {
      const next = new Set(prev)
      next.has(idx) ? next.delete(idx) : next.add(idx)
      return next
    })

  const addIndikasiSection = (secIdx: number) => {
    const current = watch(`sections.${secIdx}.indikasiSections`)
    setValue(`sections.${secIdx}.indikasiSections`, [...current, makeIndikasiSection()])
  }

  const removeIndikasiSection = (secIdx: number, indIdx: number) => {
    const current = watch(`sections.${secIdx}.indikasiSections`)
    if (current.length === 1) return
    setValue(`sections.${secIdx}.indikasiSections`, current.filter((_, i) => i !== indIdx))
  }

  const addRelayItem = (secIdx: number, indIdx: number) => {
    const current = watch(`sections.${secIdx}.indikasiSections.${indIdx}.relayList`)
    setValue(`sections.${secIdx}.indikasiSections.${indIdx}.relayList`, [
      ...current,
      { id: crypto.randomUUID(), name: '', value: '' } satisfies RelayItem,
    ])
  }

  const removeRelayItem = (secIdx: number, indIdx: number, relIdx: number) => {
    const current = watch(`sections.${secIdx}.indikasiSections.${indIdx}.relayList`)
    if (current.length === 1) return
    setValue(
      `sections.${secIdx}.indikasiSections.${indIdx}.relayList`,
      current.filter((_, i) => i !== relIdx),
    )
  }

  // Auto-fill gi[0] of each section when lokasi changes
  const lokasi = watch('lokasi')
  useEffect(() => {
    const sections = watch('sections') ?? []
    sections.forEach((_, secIdx) => {
      setValue(`sections.${secIdx}.indikasiSections.0.gi`, lokasi || '')
    })
  }, [lokasi])

  // Bay options from manuver template names, filtered by GI + jenis gangguan keyword
  const getBayOptions = useCallback((gi: string, jenisGangguan: string) => {
    const jg = jenisGangguan.toUpperCase()
    let keyword = ''
    if (jg.includes('TL'))       keyword = 'TL BAY'
    else if (jg.includes('TR'))  keyword = 'TR BAY'
    else if (jg.includes('KAPASITOR')) keyword = 'KAPASITOR'
    else if (jg.includes('BUSBAR') || jg.includes('BUS')) keyword = 'BAY BUS'

    const templates = (dataMaster.manuverTemplates ?? []).filter(t =>
      t.gi === gi && (!keyword || t.nama.toUpperCase().includes(keyword))
    )
    return [
      { value: '', label: '— Pilih bay —' },
      ...templates.map(t => ({ value: t.nama, label: t.nama })),
    ]
  }, [dataMaster.manuverTemplates])

  const lokasiOptions = useMemo(() => [
    { value: '', label: '— Pilih GI —' },
    ...(dataMaster.lokasi ?? []).map(l => ({ value: l, label: l })),
  ], [dataMaster.lokasi])

  const getMatchingTemplates = useCallback((gi: string, jenisGangguan: string): ManuverTemplate[] => {
    const jg = jenisGangguan.toUpperCase()
    let keyword = ''
    if (jg.includes('TL'))       keyword = 'TL BAY'
    else if (jg.includes('TR'))  keyword = 'TR BAY'
    else if (jg.includes('KAPASITOR')) keyword = 'KAPASITOR'
    else if (jg.includes('BUSBAR') || jg.includes('BUS')) keyword = 'BAY BUS'
    return (dataMaster.manuverTemplates ?? []).filter(t =>
      t.gi === gi && (!keyword || t.nama.toUpperCase().includes(keyword))
    )
  }, [dataMaster.manuverTemplates])

  const loadRelayFromTemplate = useCallback((secIdx: number, indIdx: number, tmpl: ManuverTemplate) => {
    const relayItems: RelayItem[] = tmpl.steps.map(s => ({
      id: crypto.randomUUID(), name: s.namaAlat, value: '',
    }))
    setValue(`sections.${secIdx}.indikasiSections.${indIdx}.relayList`, relayItems)
    setTemplatePicker(null)
  }, [setValue])

  // ─── Preview & Save ───────────────────────────────────────────

  const formValues = watch()
  const preview = useMemo(() => {
    if (!formValues.lokasi) return ''
    return generateLaporan(formValues)
  }, [formValues])

  const buildParams = (data: LaporanFormData) => ({
    type: 'laporan' as const,
    data,
    meta: {
      label: 'Laporan Gangguan',
      tanggal: data.tanggal,
      waktu: '',
      lokasi: data.lokasi,
      summary: `${data.sections.length} seksi`,
    },
  })

  const onSave = useCallback(async (data: LaporanFormData) => {
    setSaveStatus('saving')
    const result = editingId
      ? await updateRecord(editingId, buildParams(data))
      : await saveRecord(buildParams(data))
    setSaveStatus(result ? 'saved' : 'error')
    if (result && editingId) onEditComplete?.()
  }, [editingId, onEditComplete])

  const handleSendViaGateway = useCallback(async (msg: string) => {
    if (saveStatus !== 'saved') {
      const data = watch() as LaporanFormData
      const result = editingId
        ? await updateRecord(editingId, buildParams(data))
        : await saveRecord(buildParams(data))
      if (result) { setSaveStatus('saved'); if (editingId) onEditComplete?.() }
    }
    onSendViaGateway(msg)
  }, [saveStatus, watch, editingId, onSendViaGateway, onEditComplete])

  // ─── Render ───────────────────────────────────────────────────

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* ─── LEFT: Form ─────────────────────────────────── */}
        <div className="space-y-5">

          {editingId && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm">
              <Pencil className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span className="text-amber-700 font-medium flex-1">Mode Edit — Catatan #{editingId}</span>
              <button type="button" onClick={onEditComplete} className="text-amber-500 hover:text-amber-700 text-xs font-semibold">Batal</button>
            </div>
          )}

          {/* Prefill otomatis (toggle Deklarasi / Jurnal GI) */}
          <section className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-pln-blue-50">
                <ClipboardList className="h-3.5 w-3.5 text-pln-blue" />
              </div>
              <h3 className="text-sm font-semibold text-gray-800">Prefill Otomatis</h3>
            </div>
            <div className="card-section-body space-y-3">
              {/* Toggle */}
              <div className="flex rounded-xl border border-pln-border overflow-hidden text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPrefillMode('deklarasi')}
                  className={`flex-1 py-2 transition-colors ${prefillMode === 'deklarasi' ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}
                >
                  Dari Deklarasi ULTG
                </button>
                <button
                  type="button"
                  onClick={() => setPrefillMode('jurnal')}
                  className={`flex-1 py-2 transition-colors border-l border-pln-border ${prefillMode === 'jurnal' ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}
                >
                  Dari Jurnal Gangguan GI
                </button>
              </div>

              {/* Picker Deklarasi */}
              {prefillMode === 'deklarasi' && (
                <>
                  <SearchableSelect
                    value={selectedDeklId}
                    onChange={v => handleDeklarasiChange(v)}
                    options={[
                      { value: '', label: '— Pilih deklarasi tersimpan —' },
                      ...deklarasiList.map(g => ({ value: String(g.id), label: `${g.tanggal} ${g.waktu} — ${g.jenis_deklarasi} (${g.lokasi || g.jenis_gangguan})` })),
                    ]}
                    disabled={isPrefilling}
                  />
                  {deklarasiList.length === 0 && (
                    <p className="text-xs text-gray-400">Belum ada deklarasi tersimpan.</p>
                  )}
                </>
              )}

              {/* Picker Jurnal Gangguan GI */}
              {prefillMode === 'jurnal' && (
                <>
                  <SearchableSelect
                    value={selectedJurnalGlobalId}
                    onChange={v => handleJurnalGlobalChange(v)}
                    options={[
                      { value: '', label: '— Pilih jurnal gangguan GI tersimpan —' },
                      ...jurnalList.map(g => ({ value: String(g.id), label: `${g.tanggal} ${g.waktu} — ${g.lokasi}` })),
                    ]}
                    disabled={isPrefilling}
                  />
                  {jurnalList.length === 0 && (
                    <p className="text-xs text-gray-400">Belum ada jurnal gangguan GI tersimpan.</p>
                  )}
                </>
              )}

              {isPrefilling && (
                <p className="text-xs text-pln-blue animate-pulse">Memuat data...</p>
              )}
            </div>
          </section>

          {/* Informasi Laporan */}
          <section className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-blue-50">
                <FileText className="h-3.5 w-3.5 text-pln-blue" />
              </div>
              <h3 className="text-sm font-semibold text-gray-800">Informasi Laporan</h3>
            </div>
            <div className="card-section-body">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Controller name="lokasi" control={control} render={({ field }) => (
                  <Select label="Lokasi" required placeholder="Pilih lokasi..."
                    options={dataMaster.lokasi}
                    error={(errors.lokasi as { message?: string } | undefined)?.message}
                    {...field} />
                )} />
                <Input label="Tanggal" type="date" required {...register('tanggal')} />
              </div>
            </div>
          </section>

          {/* Dynamic Sections (BAB I, II, ...) */}
          {sectionFields.map((sec, secIdx) => {
            const collapsed = collapsedSections.has(secIdx)
            const sectionErrors = errors.sections?.[secIdx]
            const jenisVal = watch(`sections.${secIdx}.jenis`)
            const isPenghantar = jenisVal === 'penghantar'
            const indikasiSections = watch(`sections.${secIdx}.indikasiSections`) ?? []

            return (
              <section key={sec.id} className="card-section animate-fade-in">

                {/* Section Header */}
                <div className="card-section-header">
                  <button
                    type="button"
                    onClick={() => toggleSection(secIdx)}
                    className="flex items-center gap-2.5 flex-1 min-w-0"
                  >
                    <span className="flex-shrink-0 h-6 w-6 rounded-lg bg-pln-blue text-white text-xs font-bold flex items-center justify-center">
                      {toRomawi(secIdx + 1)}
                    </span>
                    <span className="text-sm font-semibold text-gray-700 truncate">
                      {watch(`sections.${secIdx}.jenisGangguan`)
                        ? `Gangguan ${watch(`sections.${secIdx}.jenisGangguan`)}`
                        : `Bagian ${toRomawi(secIdx + 1)}`}
                    </span>
                    {collapsed
                      ? <ChevronDown className="h-4 w-4 text-gray-400 ml-auto flex-shrink-0" />
                      : <ChevronUp   className="h-4 w-4 text-gray-400 ml-auto flex-shrink-0" />}
                  </button>
                  {sectionFields.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSection(secIdx)}
                      className="ml-2 h-7 w-7 flex items-center justify-center rounded-lg text-red-400 hover:bg-red-50 hover:text-red-500 transition-colors flex-shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {!collapsed && (
                  <div className="card-section-body space-y-5">

                    {/* Info Dasar */}
                    <div className="space-y-3">
                      {/* Jenis radio */}
                      <div>
                        <p className="field-label mb-1.5">Jenis Peralatan</p>
                        <div className="flex gap-3">
                          {(['trafo', 'penghantar'] as const).map(j => (
                            <label key={j} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                value={j}
                                {...register(`sections.${secIdx}.jenis`)}
                                className="accent-pln-blue"
                              />
                              <span className="text-sm text-gray-700 capitalize">{j}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Controller
                          name={`sections.${secIdx}.jenisGangguan`}
                          control={control}
                          render={({ field }) => (
                            <Select
                              label="Jenis Gangguan"
                              required
                              placeholder="Pilih..."
                              options={dataMaster.jenisAset}
                              error={sectionErrors?.jenisGangguan?.message}
                              {...field}
                            />
                          )}
                        />
                        <Input
                          label="Waktu"
                          type="time"
                          required
                          error={sectionErrors?.waktu?.message}
                          {...register(`sections.${secIdx}.waktu`)}
                        />
                      </div>

                      <Textarea
                        label="Detail Aset"
                        placeholder="Trip PMT Incoming 20kV TR Bay Trafo #2 150/22kV 60 MVA GI Rungkut"
                        required
                        error={sectionErrors?.detailAset?.message}
                        {...register(`sections.${secIdx}.detailAset`)}
                      />

                      <Controller
                        name={`sections.${secIdx}.uptUltg`}
                        control={control}
                        render={({ field }) => (
                          <Select
                            label="UPT - ULTG"
                            required
                            placeholder="Pilih UPT-ULTG..."
                            options={dataMaster.uptUltg}
                            error={sectionErrors?.uptUltg?.message}
                            {...field}
                          />
                        )}
                      />
                    </div>

                    {/* 1. Kronologi */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                        1. Kronologi Gangguan
                      </p>
                      {/* Link dari Jurnal GI */}
                      {jurnalList.length > 0 && (
                        <div className="flex items-center gap-2">
                          <Link2 className="h-3.5 w-3.5 text-pln-blue flex-shrink-0" />
                          <SearchableSelect
                            value={selectedJurnalIds[secIdx] ?? ''}
                            onChange={v => handleJurnalChange(v, secIdx)}
                            options={[
                              { value: '', label: '— Link dari Jurnal Gangguan GI —' },
                              ...jurnalList.map(j => ({ value: String(j.id), label: `${j.tanggal} ${j.waktu} — ${j.lokasi} ${j.jenis_gangguan}` })),
                            ]}
                            className="!h-8 !text-xs flex-1"
                          />
                        </div>
                      )}
                      <Textarea
                        label=""
                        placeholder={'PMT Incoming 20kV TR Bay Trafo #2 150/22kV 60 MVA GI Rungkut Trip\n(baris berikutnya jadi bullet *)'}
                        required
                        error={sectionErrors?.kronologi?.message}
                        hint="Teks setelah 'Pukul [waktu] WIB'. Baris kedua dst menjadi bullet *."
                        {...register(`sections.${secIdx}.kronologi`)}
                      />
                    </div>

                    {/* 2. Indikasi dan Relai */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                          2. Indikasi dan Relai
                          {isPenghantar && (
                            <span className="ml-1 text-pln-blue font-normal">(2 sisi)</span>
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => addIndikasiSection(secIdx)}
                          className="text-xs text-pln-blue hover:underline flex items-center gap-1"
                        >
                          <Plus className="h-3 w-3" /> Tambah GI
                        </button>
                      </div>

                      {indikasiSections.map((indSec, indIdx) => {
                        const relayList = watch(
                          `sections.${secIdx}.indikasiSections.${indIdx}.relayList`,
                        ) ?? []
                        const sideLabel = isPenghantar
                          ? indIdx === 0 ? 'Sisi 1' : 'Sisi 2'
                          : 'GI'
                        return (
                          <div
                            key={indSec.id}
                            className="border border-pln-border rounded-xl p-3 space-y-3 bg-pln-surface"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-gray-500 uppercase">
                                {sideLabel} {isPenghantar ? '' : indIdx + 1}
                              </span>
                              {indikasiSections.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeIndikasiSection(secIdx, indIdx)}
                                  className="text-red-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {/* GI: sisi-1 auto-fill dari lokasi; sisi-2+ dropdown lokasi */}
                              {indIdx === 0 ? (
                                <div>
                                  <label className="field-label">Nama GI</label>
                                  <div className="h-9 rounded-xl border border-pln-border px-3 flex items-center text-sm bg-pln-surface text-gray-500">
                                    {lokasi || '— pilih lokasi dulu —'}
                                  </div>
                                </div>
                              ) : (
                                <Controller
                                  control={control}
                                  name={`sections.${secIdx}.indikasiSections.${indIdx}.gi`}
                                  render={({ field }) => (
                                    <div>
                                      <label className="field-label">Nama GI</label>
                                      <SearchableSelect
                                        value={field.value}
                                        onChange={field.onChange}
                                        options={lokasiOptions}
                                      />
                                    </div>
                                  )}
                                />
                              )}
                              {/* Bay: dropdown dari template manuver */}
                              <Controller
                                control={control}
                                name={`sections.${secIdx}.indikasiSections.${indIdx}.bay`}
                                render={({ field }) => {
                                  const gi  = watch(`sections.${secIdx}.indikasiSections.${indIdx}.gi`)
                                  const jg  = watch(`sections.${secIdx}.jenisGangguan`)
                                  const opts = getBayOptions(gi, jg)
                                  return (
                                    <div>
                                      <label className="field-label">Bay</label>
                                      <SearchableSelect
                                        value={field.value}
                                        onChange={field.onChange}
                                        options={opts}
                                        placeholder="Pilih bay..."
                                      />
                                    </div>
                                  )
                                }}
                              />
                            </div>

                            <Input
                              label="Status PMT"
                              placeholder="Trip PMT Incoming 20kV"
                              {...register(`sections.${secIdx}.indikasiSections.${indIdx}.status`)}
                            />

                            <Textarea
                              label="Indikasi Annunciator"
                              placeholder={'NS51 Trip\nAR Lockout'}
                              {...register(`sections.${secIdx}.indikasiSections.${indIdx}.indikasiList`)}
                            />

                            {/* Relay Items */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-gray-600">
                                  Relay Proteksi
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setTemplatePicker(
                                      templatePicker?.secIdx === secIdx && templatePicker?.indIdx === indIdx
                                        ? null
                                        : { secIdx, indIdx }
                                    )}
                                    className="text-xs text-amber-600 hover:underline flex items-center gap-1"
                                  >
                                    <RefreshCw className="h-3 w-3" /> Dari Template
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => addRelayItem(secIdx, indIdx)}
                                    className="text-xs text-pln-blue hover:underline flex items-center gap-1"
                                  >
                                    <Plus className="h-3 w-3" /> Relay
                                  </button>
                                </div>
                              </div>
                              {/* Template picker */}
                              {templatePicker?.secIdx === secIdx && templatePicker?.indIdx === indIdx && (() => {
                                const gi = watch(`sections.${secIdx}.indikasiSections.${indIdx}.gi`)
                                const jg = watch(`sections.${secIdx}.jenisGangguan`)
                                const templates = getMatchingTemplates(gi, jg)
                                return (
                                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-2 space-y-1.5">
                                    <p className="text-xs text-amber-700 font-medium">Pilih template untuk load nama relay:</p>
                                    {templates.length === 0 ? (
                                      <p className="text-xs text-gray-400">Tidak ada template untuk GI & jenis ini.</p>
                                    ) : templates.map(tmpl => (
                                      <button
                                        key={tmpl.id}
                                        type="button"
                                        onClick={() => loadRelayFromTemplate(secIdx, indIdx, tmpl)}
                                        className="w-full text-left text-xs px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 hover:bg-amber-100 transition-colors text-gray-700"
                                      >
                                        {tmpl.nama}
                                      </button>
                                    ))}
                                  </div>
                                )
                              })()}
                              {relayList.map((relay, relIdx) => (
                                <div key={relay.id} className="space-y-1">
                                  <div className="flex gap-2 items-center">
                                    <input
                                      placeholder="Nama relay (mis: SBEF, Distance)"
                                      className="flex-1 h-9 rounded-xl border border-pln-border px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue bg-white"
                                      {...register(
                                        `sections.${secIdx}.indikasiSections.${indIdx}.relayList.${relIdx}.name`,
                                      )}
                                    />
                                    {relayList.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeRelayItem(secIdx, indIdx, relIdx)}
                                        className="text-red-400 hover:text-red-600 flex-shrink-0"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  <textarea
                                    placeholder={'Pickup N\nSBEF IN>1\nArus gangguan In: 30,22 A'}
                                    rows={3}
                                    className="w-full rounded-xl border border-pln-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue bg-white resize-y"
                                    {...register(
                                      `sections.${secIdx}.indikasiSections.${indIdx}.relayList.${relIdx}.value`,
                                    )}
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <p className="field-label mb-2">Counter PMT</p>
                                  <Controller
                                    control={control}
                                    name={`sections.${secIdx}.indikasiSections.${indIdx}.counterPmt`}
                                    render={({ field }) => (
                                      <CounterInput value={field.value} onChange={field.onChange} />
                                    )}
                                  />
                                </div>
                                {isPenghantar && (
                                  <div>
                                    <p className="field-label mb-2">Counter LA</p>
                                    <Controller
                                      control={control}
                                      name={`sections.${secIdx}.indikasiSections.${indIdx}.counterLa`}
                                      render={({ field }) => (
                                        <CounterInput value={field.value} onChange={field.onChange} />
                                      )}
                                    />
                                  </div>
                                )}
                              </div>
                              <Input
                                label="FL (km)"
                                placeholder="35.00"
                                type="number"
                                step="0.01"
                                {...register(`sections.${secIdx}.indikasiSections.${indIdx}.fl`)}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* 3–6. Narasi */}
                    {[
                      { num: 3, label: 'Penyebab Gangguan',     field: 'penyebab',    placeholder: '- Dari rekaman rele...\n- Diduga disebabkan oleh...' },
                      { num: 4, label: 'Dampak Gangguan',       field: 'dampak',      placeholder: '- Beban padam sekitar 28 MW' },
                      { num: 5, label: 'Tindak Lanjut Gangguan', field: 'tindakLanjut', placeholder: '- Pemeriksaan visual peralatan\n- Download rekaman relay' },
                      { num: 6, label: 'Penormalan',            field: 'penormalan',  placeholder: 'GI Buduran\n- Pht Maspion 1 // 17.26' },
                    ].map(({ num, label, field, placeholder }) => (
                      <div key={field} className="space-y-1">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                          {num}. {label}
                        </p>
                        <Textarea
                          label=""
                          placeholder={placeholder}
                          {...register(`sections.${secIdx}.${field}` as Parameters<typeof register>[0])}
                        />
                      </div>
                    ))}

                  </div>
                )}
              </section>
            )
          })}

          {/* Add Section */}
          <button
            type="button"
            onClick={() => appendSection(makeSection())}
            className="w-full h-11 rounded-2xl border-2 border-dashed border-pln-blue/30 text-pln-blue text-sm font-medium hover:border-pln-blue hover:bg-pln-blue-50 transition-all flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" /> Tambah Bagian Gangguan (BAB)
          </button>

          {/* Lain-Lain (BAB terakhir) */}
          <section className="card-section">
            <div className="card-section-body">
              <Textarea
                label="Lain-Lain (BAB terakhir)"
                placeholder="* Nihil"
                hint="Kosongkan untuk otomatis '* Nihil'"
                {...register('lainLain')}
              />
            </div>
          </section>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => { reset(defaultValues); setSaveStatus('idle') }}
            >
              Reset
            </Button>
            <Button
              type="submit" variant="primary" size="lg" fullWidth
              icon={saveStatus === 'saved' ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              loading={saveStatus === 'saving'}
              disabled={saveStatus === 'saving'}
            >
              {saveStatus === 'saving' ? 'Menyimpan...'
                : saveStatus === 'saved' ? 'Tersimpan ✓'
                : editingId ? 'Perbarui Laporan'
                : 'Simpan Laporan'}
            </Button>
          </div>
          {saveStatus === 'error' && (
            <p className="text-xs text-red-500 text-center">Gagal menyimpan. Coba lagi.</p>
          )}
        </div>

        {/* ─── RIGHT: Preview ──────────────────────────────── */}
        <div className="md:sticky md:top-6 md:self-start">
          <div className="card-section">
            <WhatsAppPreview
              message={preview}
              title="Preview Laporan Gangguan"
              gatewayOnline={gatewayOnline}
              gatewayConfigured={gatewayConfigured}
              onSendViaGateway={() => handleSendViaGateway(preview)}
            />
          </div>
        </div>
      </div>
    </form>
  )
}
