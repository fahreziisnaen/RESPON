import React, { useState, useCallback, useEffect } from 'react'
import { useForm, Controller, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Plus, Trash2, RefreshCw, FileText, ChevronDown, ChevronUp, ClipboardList,
} from 'lucide-react'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { Textarea } from './ui/Textarea'
import { Button } from './ui/Button'
import { WhatsAppPreview } from './WhatsAppPreview'
import { generateLaporan, toRomawi, TWO_ENDPOINT_ASSETS } from '../lib/templates'
import { listGangguan, getGangguan } from '../lib/gangguan-api'
import type { DataMaster, LaporanFormData, IndikasiSectionData, RelayItem, GangguanRecord, DeklarasiFormData } from '../types'

const relaySchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.string(),
})

const indikasiSecSchema = z.object({
  id: z.string(),
  gi: z.string(),
  bay: z.string(),
  indikasiList: z.string(),
  relayList: z.array(relaySchema),
  fl: z.string(),
})

const sectionSchema = z.object({
  id: z.string(),
  jenisGangguan: z.string().min(1, 'Pilih jenis gangguan'),
  detailAset: z.string().min(1, 'Isi detail aset'),
  uptUltg: z.string().min(1, 'Pilih UPT-ULTG'),
  waktu: z.string().min(1, 'Isi waktu'),
  kronologi: z.string().min(1, 'Isi kronologi'),
  indikasiSections: z.array(indikasiSecSchema),
  tindakan: z.string(),
  status: z.string(),
})

const schema = z.object({
  lokasi: z.string().min(1, 'Pilih lokasi'),
  tanggal: z.string().min(1, 'Pilih tanggal'),
  sections: z.array(sectionSchema).min(1),
  keterangan: z.string(),
})

const makeIndikasiSection = (): IndikasiSectionData => ({
  id: crypto.randomUUID(),
  gi: '',
  bay: '',
  indikasiList: '',
  relayList: [{ id: crypto.randomUUID(), name: '', value: '' }],
  fl: '',
})

const makeSection = (): z.infer<typeof sectionSchema> => ({
  id: crypto.randomUUID(),
  jenisGangguan: '',
  detailAset: '',
  uptUltg: '',
  waktu: '',
  kronologi: '',
  indikasiSections: [makeIndikasiSection()],
  tindakan: '',
  status: 'Proses Investigasi',
})

const defaultValues: LaporanFormData = {
  lokasi: '',
  tanggal: new Date().toISOString().slice(0, 10),
  sections: [makeSection()],
  keterangan: '',
}

interface LaporanFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
}

export const LaporanForm: React.FC<LaporanFormProps> = ({ dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway }) => {
  const [preview, setPreview] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Set<number>>(new Set())
  const [gangguanList, setGangguanList] = useState<GangguanRecord[]>([])
  const [selectedGangguanId, setSelectedGangguanId] = useState('')
  const [isPrefilling, setIsPrefilling] = useState(false)

  useEffect(() => { listGangguan().then(setGangguanList) }, [])

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<LaporanFormData>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  const { fields: sectionFields, append: appendSection, remove: removeSection } = useFieldArray({
    control,
    name: 'sections',
  })

  const prefillFromGangguan = useCallback((d: DeklarasiFormData) => {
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
        gi: d.dari,
        bay: `${d.ke}#${d.nomorCircuit}`,
        indikasiList: d.indikasiDari,
        relayList: toRelayList(d.relayDari),
        fl: d.flDari,
      },
      {
        id: crypto.randomUUID(),
        gi: d.ke,
        bay: `${d.dari}#${d.nomorCircuit}`,
        indikasiList: d.sameIndikasi ? d.indikasiDari : d.indikasiKe,
        relayList: toRelayList(d.sameIndikasi ? d.relayDari : d.relayKe),
        fl: d.sameIndikasi ? d.flDari : d.flKe,
      },
    ] : [
      {
        id: crypto.randomUUID(),
        gi: d.lokasiGI,
        bay: d.namaAset,
        indikasiList: d.indikasiAset,
        relayList: toRelayList(d.relayAset),
        fl: d.flAset,
      },
    ]

    const detailAset = isPenghantar
      ? `${d.tipeJaringan} ${d.dari}-${d.ke}#${d.nomorCircuit}`
      : d.namaAset

    setValue('tanggal', d.tanggal)
    if (!isPenghantar) setValue('lokasi', d.lokasiGI)
    setValue('sections.0.jenisGangguan', d.jenisDeklarasi)
    setValue('sections.0.detailAset', detailAset)
    setValue('sections.0.waktu', d.waktu)
    setValue('sections.0.indikasiSections', indikasiSections)
  }, [setValue])

  const handleGangguanChange = useCallback(async (id: string) => {
    setSelectedGangguanId(id)
    if (!id) return
    setIsPrefilling(true)
    const record = await getGangguan(Number(id))
    setIsPrefilling(false)
    if (record?.data) prefillFromGangguan(record.data)
  }, [prefillFromGangguan])

  const toggleSection = (idx: number) => {
    setCollapsedSections(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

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

  const onGenerate = useCallback((data: LaporanFormData) => {
    setPreview(generateLaporan(data))
  }, [])

  return (
    <form onSubmit={handleSubmit(onGenerate)} noValidate>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ─── LEFT: Form ─────────────────────────────────── */}
        <div className="space-y-5">
          {/* Gangguan Picker */}
          <section className="bg-white rounded-2xl border-2 border-pln-blue p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide flex items-center gap-2">
              <ClipboardList className="h-4 w-4" /> Prefill dari Gangguan Tersimpan
            </h3>
            <select
              className="w-full h-10 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent disabled:opacity-50"
              value={selectedGangguanId}
              onChange={e => handleGangguanChange(e.target.value)}
              disabled={isPrefilling}
            >
              <option value="">— Pilih gangguan tersimpan (opsional) —</option>
              {gangguanList.map(g => (
                <option key={g.id} value={String(g.id)}>
                  {g.tanggal} {g.waktu} — {g.jenis_deklarasi} ({g.lokasi || g.jenis_gangguan})
                </option>
              ))}
            </select>
            {gangguanList.length === 0 && (
              <p className="text-xs text-gray-400">
                Belum ada gangguan tersimpan. Generate deklarasi lalu klik "Simpan Gangguan".
              </p>
            )}
            {isPrefilling && (
              <p className="text-xs text-pln-blue animate-pulse">Memuat data gangguan...</p>
            )}
          </section>

          {/* Header */}
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide flex items-center gap-2">
              <FileText className="h-4 w-4" /> Informasi Laporan
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <Controller
                name="lokasi"
                control={control}
                render={({ field }) => (
                  <Select
                    label="Lokasi"
                    required
                    placeholder="Pilih lokasi..."
                    options={dataMaster.lokasi}
                    error={(errors.lokasi as { message?: string } | undefined)?.message}
                    {...field}
                  />
                )}
              />
              <Input
                label="Tanggal"
                type="date"
                required
                {...register('tanggal')}
              />
            </div>
          </section>

          {/* Dynamic Sections */}
          {sectionFields.map((sec, secIdx) => {
            const collapsed = collapsedSections.has(secIdx)
            const indikasiSections = watch(`sections.${secIdx}.indikasiSections`) ?? []
            const sectionErrors = errors.sections?.[secIdx]

            return (
              <section
                key={sec.id}
                className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden animate-fade-in"
              >
                {/* Section Header */}
                <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-pln-blue/5 to-transparent border-b border-gray-100">
                  <button
                    type="button"
                    onClick={() => toggleSection(secIdx)}
                    className="flex items-center gap-2 flex-1 min-w-0"
                  >
                    <span className="flex-shrink-0 h-6 w-6 rounded-full bg-pln-blue text-white text-xs font-bold flex items-center justify-center">
                      {toRomawi(secIdx + 1)}
                    </span>
                    <span className="text-sm font-semibold text-gray-700 truncate">
                      {watch(`sections.${secIdx}.jenisGangguan`) || `Bagian ${toRomawi(secIdx + 1)}`}
                    </span>
                    {collapsed ? (
                      <ChevronDown className="h-4 w-4 text-gray-400 ml-auto flex-shrink-0" />
                    ) : (
                      <ChevronUp className="h-4 w-4 text-gray-400 ml-auto flex-shrink-0" />
                    )}
                  </button>
                  {sectionFields.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSection(secIdx)}
                      className="ml-3 h-7 w-7 flex items-center justify-center rounded-lg text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors flex-shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {!collapsed && (
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 gap-3">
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
                      placeholder="Trip PMT Incoming 20kV TR Bay Trafo #2 150/22kV 60 MVA GI Lawang"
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

                    <Textarea
                      label="Kronologi"
                      placeholder="PMT Incoming 20kV TR Bay Trafo #2 150/22kV 60 MVA GI Lawang Trip"
                      required
                      hint="Teks setelah 'Pukul [waktu] WIB'"
                      error={sectionErrors?.kronologi?.message}
                      {...register(`sections.${secIdx}.kronologi`)}
                    />

                    {/* Indikasi Sections */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-700">Indikasi &amp; Relay</span>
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
                        return (
                          <div
                            key={indSec.id}
                            className="border border-gray-200 rounded-xl p-3 space-y-3 bg-gray-50/50"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-gray-500 uppercase">
                                GI {indIdx + 1}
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

                            <div className="grid grid-cols-2 gap-2">
                              <Input
                                label="Nama GI"
                                placeholder="Lawang"
                                {...register(`sections.${secIdx}.indikasiSections.${indIdx}.gi`)}
                              />
                              <Input
                                label="Bay"
                                placeholder="Trafo #2"
                                {...register(`sections.${secIdx}.indikasiSections.${indIdx}.bay`)}
                              />
                            </div>

                            <Textarea
                              label="Indikasi (1 baris = 1 indikasi)"
                              placeholder={'AR Operated\nAR Success'}
                              {...register(`sections.${secIdx}.indikasiSections.${indIdx}.indikasiList`)}
                            />

                            {/* Relay Items */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-gray-600">
                                  Relay (akan di-bold)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addRelayItem(secIdx, indIdx)}
                                  className="text-xs text-pln-blue hover:underline flex items-center gap-1"
                                >
                                  <Plus className="h-3 w-3" /> Relay
                                </button>
                              </div>
                              {relayList.map((relay, relIdx) => (
                                <div key={relay.id} className="flex gap-2 items-center">
                                  <input
                                    placeholder="Nama relay"
                                    className="flex-1 h-9 rounded-lg border border-gray-300 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                                    {...register(
                                      `sections.${secIdx}.indikasiSections.${indIdx}.relayList.${relIdx}.name`,
                                    )}
                                  />
                                  <input
                                    placeholder="Nilai (opsional)"
                                    className="w-28 h-9 rounded-lg border border-gray-300 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                                    {...register(
                                      `sections.${secIdx}.indikasiSections.${indIdx}.relayList.${relIdx}.value`,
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
                              ))}
                            </div>

                            <Input
                              label="FL (km)"
                              placeholder="68.41"
                              type="number"
                              step="0.01"
                              {...register(`sections.${secIdx}.indikasiSections.${indIdx}.fl`)}
                            />
                          </div>
                        )
                      })}
                    </div>

                    <Textarea
                      label="Tindakan"
                      placeholder="PMT di-racking out, proses investigasi..."
                      {...register(`sections.${secIdx}.tindakan`)}
                    />

                    <Controller
                      name={`sections.${secIdx}.status`}
                      control={control}
                      render={({ field }) => (
                        <Select
                          label="Status"
                          options={dataMaster.statusGangguan}
                          {...field}
                        />
                      )}
                    />
                  </div>
                )}
              </section>
            )
          })}

          {/* Add Section */}
          <button
            type="button"
            onClick={() => appendSection(makeSection())}
            className="w-full h-11 rounded-2xl border-2 border-dashed border-pln-blue/40 text-pln-blue text-sm font-medium hover:border-pln-blue hover:bg-pln-blue/5 transition-all flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" /> Tambah Bagian Gangguan
          </button>

          {/* Keterangan */}
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <Textarea
              label="Keterangan Tambahan"
              placeholder="Catatan tambahan (opsional)"
              {...register('keterangan')}
            />
          </section>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => { reset(defaultValues); setPreview('') }}
            >
              Reset
            </Button>
            <Button type="submit" variant="primary" size="lg" fullWidth>
              Generate Laporan
            </Button>
          </div>
        </div>

        {/* ─── RIGHT: Preview ──────────────────────────────── */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <WhatsAppPreview
              message={preview}
              title="Preview Laporan Gangguan"
              gatewayOnline={gatewayOnline}
              gatewayConfigured={gatewayConfigured}
              onSendViaGateway={() => onSendViaGateway(preview)}
            />
          </div>
        </div>
      </div>
    </form>
  )
}
