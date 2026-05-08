import React, { useState, useCallback, useRef, useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { RefreshCw, Zap, Save, CheckCircle2, Pencil, ChevronDown } from 'lucide-react'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { Textarea } from './ui/Textarea'
import { Button } from './ui/Button'
import { WhatsAppPreview } from './WhatsAppPreview'
import { generateDeklarasi, TWO_ENDPOINT_ASSETS } from '../lib/templates'
import { saveGangguan, updateGangguan } from '../lib/gangguan-api'
import type { DataMaster, DeklarasiFormData } from '../types'

const schema = z.object({
  jenisDeklarasi: z.string().min(1, 'Pilih jenis aset'),
  tanggal: z.string().min(1, 'Pilih tanggal'),
  tujuan: z.string().min(1, 'Pilih tujuan'),
  dispatcher: z.string().min(1, 'Pilih dispatcher'),
  jenisGangguan: z.string().min(1, 'Pilih jenis gangguan'),
  waktu: z.string().min(1, 'Isi waktu'),
  keterangan: z.string(),
  tipeJaringan: z.string(),
  dari: z.string(),
  ke: z.string(),
  nomorCircuit: z.string(),
  indikasiDari: z.string(),
  relayDari: z.string(),
  flDari: z.string(),
  sameIndikasi: z.boolean(),
  indikasiKe: z.string(),
  relayKe: z.string(),
  flKe: z.string(),
  lokasiGI: z.string(),
  namaAset: z.string(),
  indikasiAset: z.string(),
  relayAset: z.string(),
  flAset: z.string(),
  ttd: z.string(),
  cc: z.string(),
}).superRefine((d, ctx) => {
  if (TWO_ENDPOINT_ASSETS.includes(d.jenisDeklarasi)) {
    if (!d.tipeJaringan) ctx.addIssue({ code: 'custom', path: ['tipeJaringan'], message: 'Pilih tipe jaringan' })
    if (!d.dari) ctx.addIssue({ code: 'custom', path: ['dari'], message: 'Isi GI asal' })
    if (!d.ke) ctx.addIssue({ code: 'custom', path: ['ke'], message: 'Isi GI tujuan' })
    if (!d.nomorCircuit) ctx.addIssue({ code: 'custom', path: ['nomorCircuit'], message: 'Isi nomor sirkuit' })
  } else if (d.jenisDeklarasi) {
    if (!d.lokasiGI) ctx.addIssue({ code: 'custom', path: ['lokasiGI'], message: 'Pilih lokasi GI' })
    if (!d.namaAset) ctx.addIssue({ code: 'custom', path: ['namaAset'], message: 'Isi nama aset' })
  }
})

interface DeklarasiFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
  editingId?: number | null
  editingData?: DeklarasiFormData | null
  onEditComplete?: () => void
}

function CCDropdown({ items, value, onChange }: {
  items: string[]
  value: string
  onChange: (val: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const selected = new Set(value.split('\n').map(l => l.trim()).filter(Boolean))

  const toggle = (item: string) => {
    const next = new Set(selected)
    next.has(item) ? next.delete(item) : next.add(item)
    onChange(items.filter(i => next.has(i)).join('\n'))
  }

  const label = selected.size === 0
    ? 'Pilih penerima CC...'
    : selected.size === items.length
    ? 'Semua penerima'
    : `${selected.size} dipilih`

  return (
    <div className="space-y-1.5" ref={ref}>
      <span className="text-sm font-medium text-gray-700">CC</span>
      {items.length === 0 ? (
        <p className="text-xs text-gray-400">Belum ada CC di data master</p>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen(v => !v)}
            className="w-full h-10 flex items-center justify-between px-3 rounded-lg border border-gray-300 bg-white text-sm text-left hover:border-pln-blue focus:outline-none focus:ring-2 focus:ring-pln-blue transition-colors"
          >
            <span className={selected.size === 0 ? 'text-gray-400' : 'text-gray-800'}>{label}</span>
            <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>

          {open && (
            <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden animate-fade-in">
              {items.map(item => (
                <label
                  key={item}
                  className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(item)}
                    onChange={() => toggle(item)}
                    className="h-4 w-4 rounded border-gray-300 text-pln-blue focus:ring-pln-blue"
                  />
                  <span className="text-sm text-gray-700">{item}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const defaultValues: DeklarasiFormData = {
  jenisDeklarasi: '',
  tanggal: new Date().toISOString().slice(0, 10),
  tujuan: '',
  dispatcher: '',
  jenisGangguan: '',
  waktu: '',
  keterangan: '',
  tipeJaringan: 'SUTT',
  dari: '',
  ke: '',
  nomorCircuit: '1',
  indikasiDari: '',
  relayDari: '',
  flDari: '',
  sameIndikasi: true,
  indikasiKe: '',
  relayKe: '',
  flKe: '',
  lokasiGI: '',
  namaAset: '',
  indikasiAset: '',
  relayAset: '',
  flAset: '',
  ttd: '',
  cc: '',
}

export const DeklarasiForm: React.FC<DeklarasiFormProps> = ({
  dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway,
  editingId, editingData, onEditComplete,
}) => {
  const [preview, setPreview] = useState('')
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const lastDataRef = useRef<DeklarasiFormData | null>(null)

  const {
    register, control, watch, handleSubmit, reset, setValue,
    formState: { errors },
  } = useForm<DeklarasiFormData>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  const jenisDeklarasi = watch('jenisDeklarasi')
  const sameIndikasi = watch('sameIndikasi')
  const dari = watch('dari')
  const ke = watch('ke')
  const nomorCircuit = watch('nomorCircuit')

  useEffect(() => {
    if (editingData) {
      reset(editingData)
      setPreview('')
      setSaveStatus('idle')
    }
  }, [editingData, reset])

  useEffect(() => {
    if (dataMaster.ttd?.length > 0) setValue('ttd', dataMaster.ttd[0])
    if (dataMaster.cc?.length > 0) setValue('cc', dataMaster.cc.join('\n'))
  }, [dataMaster.ttd, dataMaster.cc, setValue])

  const isPenghantar = TWO_ENDPOINT_ASSETS.includes(jenisDeklarasi)
  const asetType = jenisDeklarasi.replace(/^Gangguan\s+/i, '')

  const penghantar = dari && ke ? `${watch('tipeJaringan')} ${dari}-${ke}#${nomorCircuit}` : '—'
  const bayDari = ke && nomorCircuit ? `${ke}#${nomorCircuit}` : '—'
  const bayKe = dari && nomorCircuit ? `${dari}#${nomorCircuit}` : '—'

  const onGenerate = useCallback((data: DeklarasiFormData) => {
    setPreview(generateDeklarasi(data))
    lastDataRef.current = data
    setSaveStatus('idle')
  }, [])

  const handleSave = useCallback(async () => {
    if (!lastDataRef.current) return
    setSaveStatus('saving')
    const result = editingId
      ? await updateGangguan(editingId, lastDataRef.current)
      : await saveGangguan(lastDataRef.current)
    setSaveStatus(result ? 'saved' : 'error')
    if (result && editingId) onEditComplete?.()
  }, [editingId, onEditComplete])

  return (
    <form onSubmit={handleSubmit(onGenerate)} noValidate>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ─── LEFT: Form ─────────────────────────────────── */}
        <div className="space-y-5">

          {/* Edit mode banner */}
          {editingId && (
            <div className="flex items-center justify-between bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 animate-fade-in">
              <div className="flex items-center gap-2 text-sm text-amber-800">
                <Pencil className="h-4 w-4 flex-shrink-0" />
                <span className="font-medium">Mode Edit</span>
                <span className="text-amber-600">— Gangguan #{editingId}</span>
              </div>
              <button
                type="button"
                onClick={() => onEditComplete?.()}
                className="text-xs text-amber-600 hover:text-amber-800 underline"
              >
                Batal
              </button>
            </div>
          )}

          {/* Section: Jenis Deklarasi */}
          <section className="bg-white rounded-2xl border-2 border-pln-blue p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide flex items-center gap-2">
              <Zap className="h-4 w-4" /> Jenis Deklarasi
            </h3>
            <Controller
              name="jenisDeklarasi"
              control={control}
              render={({ field }) => (
                <Select
                  label="Aset yang Mengalami Gangguan"
                  required
                  placeholder="Pilih jenis aset..."
                  options={dataMaster.jenisAset}
                  error={errors.jenisDeklarasi?.message}
                  {...field}
                />
              )}
            />
            {jenisDeklarasi && (
              <div className="bg-pln-blue/5 border border-pln-blue/20 rounded-xl px-4 py-2.5 text-sm text-pln-blue font-medium">
                Deklarasi Gangguan {asetType}
              </div>
            )}
          </section>

          {/* Section: Informasi Dasar — hanya tampil setelah jenis dipilih */}
          {jenisDeklarasi && (
            <>
              <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                  Informasi Dasar
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Tanggal"
                    type="date"
                    required
                    error={errors.tanggal?.message}
                    {...register('tanggal')}
                  />
                  <Input
                    label="Waktu (WIB)"
                    type="time"
                    required
                    error={errors.waktu?.message}
                    {...register('waktu')}
                  />
                </div>

                <Controller
                  name="tujuan"
                  control={control}
                  render={({ field }) => (
                    <Select
                      label="Tujuan (Yth.)"
                      required
                      placeholder="Pilih tujuan..."
                      options={dataMaster.tujuan}
                      error={errors.tujuan?.message}
                      {...field}
                    />
                  )}
                />

                <Controller
                  name="dispatcher"
                  control={control}
                  render={({ field }) => (
                    <Select
                      label="Dispatcher"
                      required
                      placeholder="Pilih dispatcher..."
                      options={dataMaster.dispatcher}
                      error={errors.dispatcher?.message}
                      {...field}
                    />
                  )}
                />

                <Controller
                  name="jenisGangguan"
                  control={control}
                  render={({ field }) => (
                    <Select
                      label="Jenis Gangguan"
                      required
                      placeholder="Pilih jenis gangguan..."
                      options={dataMaster.jenisGangguan}
                      error={errors.jenisGangguan?.message}
                      {...field}
                    />
                  )}
                />
              </section>

              {/* ── PENGHANTAR / KABEL: dua endpoint ─────────────── */}
              {isPenghantar && (
                <>
                  <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                        {asetType} / GI
                      </h3>
                      <span className="text-xs text-gray-400 font-mono bg-gray-100 px-2 py-0.5 rounded">
                        {penghantar}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <Controller
                        name="tipeJaringan"
                        control={control}
                        render={({ field }) => (
                          <Select
                            label="Tipe"
                            required
                            options={dataMaster.tipeJaringan}
                            error={errors.tipeJaringan?.message}
                            {...field}
                          />
                        )}
                      />
                      <div className="col-span-2">
                        <Input
                          label="Nomor Sirkuit"
                          placeholder="1"
                          required
                          hint="#1, #2, dst"
                          error={errors.nomorCircuit?.message}
                          {...register('nomorCircuit')}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="GI Dari"
                        placeholder="Situbondo"
                        required
                        error={errors.dari?.message}
                        {...register('dari')}
                      />
                      <Input
                        label="GI Ke"
                        placeholder="Banyuwangi"
                        required
                        error={errors.ke?.message}
                        {...register('ke')}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs text-gray-500">
                      <div className="bg-gray-50 rounded-lg px-3 py-2">
                        <span className="font-medium">Bay Dari:</span>{' '}
                        <span className="font-mono text-pln-blue">{bayDari}</span>
                      </div>
                      <div className="bg-gray-50 rounded-lg px-3 py-2">
                        <span className="font-medium">Bay Ke:</span>{' '}
                        <span className="font-mono text-pln-blue">{bayKe}</span>
                      </div>
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                      Indikasi &amp; Relay — GI {dari || 'Dari'}
                    </h3>
                    <Textarea
                      label="Indikasi"
                      placeholder={'AR Operated\nAR Success'}
                      {...register('indikasiDari')}
                    />
                    <Textarea
                      label="Relay"
                      placeholder={'AR Success\nLCD Fault phase R'}
                      {...register('relayDari')}
                    />
                    <Input
                      label="Fault Location (km)"
                      placeholder="68.41"
                      type="number"
                      step="0.01"
                      {...register('flDari')}
                    />
                  </section>

                  <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        className="h-5 w-5 rounded border-gray-300 text-pln-blue focus:ring-pln-blue"
                        {...register('sameIndikasi')}
                      />
                      <div>
                        <div className="text-sm font-medium text-gray-800">
                          Indikasi GI {ke || 'Ke'} sama dengan GI {dari || 'Dari'}
                        </div>
                        <div className="text-xs text-gray-500">
                          Auto-duplikasi indikasi &amp; relay untuk sisi berlawanan
                        </div>
                      </div>
                    </label>
                  </section>

                  {!sameIndikasi && (
                    <section className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm space-y-4 animate-fade-in">
                      <h3 className="text-sm font-semibold text-amber-700 uppercase tracking-wide">
                        Indikasi &amp; Relay — GI {ke || 'Ke'}
                      </h3>
                      <Textarea
                        label="Indikasi"
                        placeholder={'AR Operated\nAR Success'}
                        {...register('indikasiKe')}
                      />
                      <Textarea
                        label="Relay"
                        placeholder={'AR Success\nLCD Fault phase R'}
                        {...register('relayKe')}
                      />
                      <Input
                        label="Fault Location (km)"
                        placeholder="18.75"
                        type="number"
                        step="0.01"
                        {...register('flKe')}
                      />
                    </section>
                  )}
                </>
              )}

              {/* ── ASET TUNGGAL: Trafo, IBT, GI, Bus, Reaktor, dll. ─ */}
              {!isPenghantar && (
                <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                    Lokasi &amp; Aset
                  </h3>

                  <Controller
                    name="lokasiGI"
                    control={control}
                    render={({ field }) => (
                      <Select
                        label="Lokasi GI"
                        required
                        placeholder="Pilih GI..."
                        options={dataMaster.lokasi}
                        error={errors.lokasiGI?.message}
                        {...field}
                      />
                    )}
                  />

                  <Input
                    label={`Nama ${asetType}`}
                    placeholder={
                      asetType === 'Trafo' || asetType === 'IBT'
                        ? 'Trafo 1 — 500/150kV 500 MVA'
                        : asetType === 'Bus'
                          ? 'Bus 1 — 150kV'
                          : `Nama ${asetType}`
                    }
                    required
                    error={errors.namaAset?.message}
                    {...register('namaAset')}
                  />

                  <Textarea
                    label="Indikasi"
                    placeholder={'Differential Trip\nBuchholz Trip'}
                    {...register('indikasiAset')}
                  />

                  <Textarea
                    label="Relay"
                    placeholder={'Differential Trip\nBuchholz Trip'}
                    {...register('relayAset')}
                  />

                  <Input
                    label="Fault Location (km) — opsional"
                    placeholder="Kosongkan jika tidak ada"
                    type="number"
                    step="0.01"
                    {...register('flAset')}
                  />
                </section>
              )}

              {/* Section: Keterangan */}
              <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <Textarea
                  label="Keterangan / Analisa Awal"
                  placeholder="Proses Investigasi"
                  hint="Isi pada bagian 'Analisa awal:'"
                  {...register('keterangan')}
                />
              </section>

              {/* Section: Penutup */}
              <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                  Penutup
                </h3>
                <Controller
                  name="ttd"
                  control={control}
                  render={({ field }) => (
                    <Select
                      label="TTD"
                      placeholder="Pilih TTD..."
                      options={dataMaster.ttd ?? []}
                      {...field}
                    />
                  )}
                />
                <CCDropdown
                  items={dataMaster.cc ?? []}
                  value={watch('cc')}
                  onChange={val => setValue('cc', val)}
                />
              </section>

              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  icon={<RefreshCw className="h-4 w-4" />}
                  onClick={() => { reset(editingData ?? defaultValues); setPreview(''); setSaveStatus('idle') }}
                  className="flex-1"
                >
                  Reset
                </Button>
                <Button type="submit" variant="primary" size="lg" fullWidth className="flex-[2]">
                  Generate Pesan
                </Button>
              </div>

              {preview && (
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    fullWidth
                    icon={saveStatus === 'saved'
                      ? <CheckCircle2 className="h-4 w-4 text-green-600" />
                      : <Save className="h-4 w-4" />}
                    onClick={handleSave}
                    disabled={saveStatus === 'saving' || saveStatus === 'saved'}
                  >
                    {saveStatus === 'saving'
                      ? (editingId ? 'Mengupdate...' : 'Menyimpan...')
                      : saveStatus === 'saved'
                      ? (editingId ? 'Updated ✓' : 'Tersimpan')
                      : (editingId ? 'Update Gangguan' : 'Simpan Gangguan')}
                  </Button>
                  {saveStatus === 'error' && (
                    <span className="text-xs text-red-500 whitespace-nowrap">Gagal menyimpan</span>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* ─── RIGHT: Preview ──────────────────────────────── */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <WhatsAppPreview
              message={preview}
              title={jenisDeklarasi ? `Preview Deklarasi Gangguan ${asetType}` : 'Preview Deklarasi Gangguan'}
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
