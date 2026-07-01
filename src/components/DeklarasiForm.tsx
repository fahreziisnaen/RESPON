import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { RefreshCw, Zap, Save, CheckCircle2, Pencil, ChevronDown } from 'lucide-react'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { RHFExpandableTextarea } from './ui/ExpandableTextarea'
import { Button } from './ui/Button'
import { WhatsAppPreview } from './WhatsAppPreview'
import { generateDeklarasi, TWO_ENDPOINT_ASSETS } from '../lib/templates'
import { saveGangguan, updateGangguan, isConflict } from '../lib/gangguan-api'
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
            className="w-full h-11 flex items-center justify-between px-3.5 rounded-xl border border-pln-border bg-white text-sm text-left hover:border-pln-blue focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
          >
            <span className={selected.size === 0 ? 'text-gray-400' : 'text-gray-800'}>{label}</span>
            <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>

          {open && (
            <div className="absolute z-20 mt-1.5 w-full bg-white border border-pln-border rounded-xl shadow-card-md overflow-hidden animate-fade-in">
              {items.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggle(item)}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-pln-surface transition-colors text-left"
                >
                  <div className={['flex-shrink-0 h-4 w-4 rounded-md border-2 flex items-center justify-center transition-colors', selected.has(item) ? 'bg-pln-blue border-pln-blue' : 'border-pln-border'].join(' ')}>
                    {selected.has(item) && <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 12 10" fill="none"><path d="M1 5l3.5 4L11 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                  </div>
                  <span className="text-sm text-gray-700">{item}</span>
                </button>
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
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveInProgress = useRef(false)

  const {
    register, control, watch, handleSubmit, reset, setValue,
    formState: { errors },
  } = useForm<DeklarasiFormData>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  const formValues   = watch()
  const jenisDeklarasi = formValues.jenisDeklarasi
  const sameIndikasi   = formValues.sameIndikasi
  const dari           = formValues.dari
  const ke             = formValues.ke
  const nomorCircuit   = formValues.nomorCircuit

  useEffect(() => {
    if (editingData) {
      reset(editingData)
      setSaveStatus('idle')
    }
  }, [editingData, reset])

  useEffect(() => {
    if (dataMaster.ttd?.length > 0) setValue('ttd', dataMaster.ttd[0])
    if (dataMaster.cc?.length > 0) setValue('cc', dataMaster.cc.join('\n'))
  }, [dataMaster.ttd, dataMaster.cc, setValue])

  const isPenghantar = TWO_ENDPOINT_ASSETS.includes(jenisDeklarasi)
  const asetType = jenisDeklarasi.replace(/^Gangguan\s+/i, '')

  const penghantar = dari && ke ? `${formValues.tipeJaringan} ${dari}-${ke}#${nomorCircuit}` : '—'
  const bayDari = ke && nomorCircuit ? `${ke}#${nomorCircuit}` : '—'
  const bayKe = dari && nomorCircuit ? `${dari}#${nomorCircuit}` : '—'

  const preview = useMemo(() => {
    if (!formValues.jenisDeklarasi) return ''
    return generateDeklarasi(formValues)
  }, [formValues])

  const onSave = useCallback(async (data: DeklarasiFormData) => {
    if (saveInProgress.current) return
    saveInProgress.current = true
    setSaveStatus('saving')
    try {
      const result = editingId
        ? await updateGangguan(editingId, data)
        : await saveGangguan(data)
      if (isConflict(result)) {
        setSaveStatus('idle')
        const t = new Date(result.existingCreatedAt)
        const tStr = isNaN(t.getTime()) ? '' : ` (disimpan ${t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })})`
        const ok = window.confirm(`${result.message}${tStr}.\n\nPerbarui data yang ada?`)
        if (ok) {
          const updated = await updateGangguan(result.existingId, data)
          setSaveStatus(updated ? 'saved' : 'error')
          if (updated) onEditComplete?.()
        }
        return
      }
      setSaveStatus(result ? 'saved' : 'error')
      if (result && editingId) onEditComplete?.()
    } finally {
      saveInProgress.current = false
    }
  }, [editingId, onEditComplete])

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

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
          <section className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-pln-blue-50">
                <Zap className="h-3.5 w-3.5 text-pln-blue" />
              </div>
              <h3 className="text-sm font-semibold text-gray-800">Jenis Deklarasi</h3>
            </div>
            <div className="card-section-body">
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
                <div className="mt-3 bg-pln-blue-50 border border-pln-blue-100 rounded-xl px-4 py-2.5 text-sm text-pln-blue font-medium">
                  Deklarasi Gangguan {asetType}
                </div>
              )}
            </div>
          </section>

          {/* Section: Informasi Dasar */}
          {jenisDeklarasi && (
            <>
              <section className="card-section">
                <div className="card-section-header">
                  <div className="section-dot bg-orange-50">
                    <svg className="h-3.5 w-3.5 text-orange-500" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="8" r="7" opacity=".2"/><circle cx="8" cy="8" r="3"/></svg>
                  </div>
                  <h3 className="text-sm font-semibold text-gray-800">Informasi Dasar</h3>
                </div>
                <div className="card-section-body space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Input label="Tanggal" type="date" required error={errors.tanggal?.message} {...register('tanggal')} />
                    <Input label="Waktu (WIB)" type="time" required error={errors.waktu?.message} {...register('waktu')} />
                  </div>
                  <Controller name="tujuan" control={control} render={({ field }) => (
                    <Select label="Tujuan (Yth.)" required placeholder="Pilih tujuan..." options={dataMaster.tujuan} error={errors.tujuan?.message} {...field} />
                  )} />
                  <Controller name="dispatcher" control={control} render={({ field }) => (
                    <Select label="Dispatcher" required placeholder="Pilih dispatcher..." options={dataMaster.dispatcher} error={errors.dispatcher?.message} {...field} />
                  )} />
                  <Controller name="jenisGangguan" control={control} render={({ field }) => (
                    <Select label="Jenis Gangguan" required placeholder="Pilih jenis gangguan..." options={dataMaster.jenisGangguan} error={errors.jenisGangguan?.message} {...field} />
                  )} />
                </div>
              </section>

              {/* ── PENGHANTAR / KABEL ── */}
              {isPenghantar && (
                <>
                  <section className="card-section">
                    <div className="card-section-header">
                      <div className="section-dot bg-blue-50">
                        <svg className="h-3.5 w-3.5 text-pln-blue" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"><path d="M2 8h12M8 2v12" strokeLinecap="round"/></svg>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-800">{asetType} / GI</h3>
                      <span className="ml-auto text-xs text-gray-400 font-mono bg-gray-100 px-2 py-0.5 rounded-lg">{penghantar}</span>
                    </div>
                    <div className="card-section-body space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Controller name="tipeJaringan" control={control} render={({ field }) => (
                          <Select label="Tipe" required options={dataMaster.tipeJaringan} error={errors.tipeJaringan?.message} {...field} />
                        )} />
                        <div className="sm:col-span-2">
                          <Input label="Nomor Sirkuit" placeholder="1" required hint="#1, #2, dst" error={errors.nomorCircuit?.message} {...register('nomorCircuit')} />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Input label="GI Dari" placeholder="Situbondo" required error={errors.dari?.message} {...register('dari')} />
                        <Input label="GI Ke" placeholder="Banyuwangi" required error={errors.ke?.message} {...register('ke')} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-pln-surface rounded-xl px-3 py-2 text-xs text-gray-500 border border-pln-border">
                          <span className="font-semibold text-gray-400 uppercase tracking-wide text-[10px]">Bay Dari</span>
                          <p className="font-mono text-pln-blue mt-0.5">{bayDari}</p>
                        </div>
                        <div className="bg-pln-surface rounded-xl px-3 py-2 text-xs text-gray-500 border border-pln-border">
                          <span className="font-semibold text-gray-400 uppercase tracking-wide text-[10px]">Bay Ke</span>
                          <p className="font-mono text-pln-blue mt-0.5">{bayKe}</p>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="card-section">
                    <div className="card-section-header">
                      <div className="section-dot bg-orange-50">
                        <svg className="h-3.5 w-3.5 text-orange-500" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"><path d="M8 2L2 8l6 6 6-6-6-6z" strokeLinejoin="round"/></svg>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-800">Indikasi &amp; Relay — {dari || 'GI Dari'}</h3>
                    </div>
                    <div className="card-section-body space-y-4">
                      <RHFExpandableTextarea name="indikasiDari" control={control} label="Indikasi" placeholder={'AR Operated\nAR Success'} />
                      <RHFExpandableTextarea name="relayDari" control={control} label="Relay" placeholder={'AR Success\nLCD Fault phase R'} />
                      <Input label="Fault Location (km)" placeholder="68.41" type="number" step="0.01" {...register('flDari')} />
                    </div>
                  </section>

                  <section className="card-section">
                    <div className="card-section-body">
                      <label className="flex items-center gap-3 cursor-pointer">
                        <div className={['h-5 w-5 rounded-md border-2 flex items-center justify-center transition-colors flex-shrink-0', sameIndikasi ? 'bg-pln-blue border-pln-blue' : 'border-pln-border'].join(' ')}>
                          {sameIndikasi && <svg className="h-3 w-3 text-white" viewBox="0 0 12 10" fill="none"><path d="M1 5l3.5 4L11 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                        </div>
                        <input type="checkbox" className="sr-only" {...register('sameIndikasi')} />
                        <div>
                          <p className="text-sm font-medium text-gray-800">Indikasi GI {ke || 'Ke'} sama dengan GI {dari || 'Dari'}</p>
                          <p className="text-xs text-gray-400 mt-0.5">Auto-duplikasi indikasi &amp; relay untuk sisi berlawanan</p>
                        </div>
                      </label>
                    </div>
                  </section>

                  {!sameIndikasi && (
                    <section className="card-section border-amber-200 animate-fade-in">
                      <div className="card-section-header bg-amber-50/60">
                        <div className="section-dot bg-amber-100">
                          <svg className="h-3.5 w-3.5 text-amber-600" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"><path d="M8 2L2 8l6 6 6-6-6-6z" strokeLinejoin="round"/></svg>
                        </div>
                        <h3 className="text-sm font-semibold text-amber-700">Indikasi &amp; Relay — {ke || 'GI Ke'}</h3>
                      </div>
                      <div className="card-section-body space-y-4">
                        <RHFExpandableTextarea name="indikasiKe" control={control} label="Indikasi" placeholder={'AR Operated\nAR Success'} />
                        <RHFExpandableTextarea name="relayKe" control={control} label="Relay" placeholder={'AR Success\nLCD Fault phase R'} />
                        <Input label="Fault Location (km)" placeholder="18.75" type="number" step="0.01" {...register('flKe')} />
                      </div>
                    </section>
                  )}
                </>
              )}

              {/* ── ASET TUNGGAL ── */}
              {!isPenghantar && (
                <section className="card-section">
                  <div className="card-section-header">
                    <div className="section-dot bg-purple-50">
                      <svg className="h-3.5 w-3.5 text-purple-500" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="12" height="12" rx="2"/></svg>
                    </div>
                    <h3 className="text-sm font-semibold text-gray-800">Lokasi &amp; Aset</h3>
                  </div>
                  <div className="card-section-body space-y-4">
                    <Controller name="lokasiGI" control={control} render={({ field }) => (
                      <Select label="Lokasi GI" required placeholder="Pilih GI..." options={dataMaster.lokasi} error={errors.lokasiGI?.message} {...field} />
                    )} />
                    <Input
                      label={`Nama ${asetType}`}
                      placeholder={asetType === 'Trafo' || asetType === 'IBT' ? 'Trafo 1 — 500/150kV 500 MVA' : asetType === 'Bus' ? 'Bus 1 — 150kV' : `Nama ${asetType}`}
                      required
                      error={errors.namaAset?.message}
                      {...register('namaAset')}
                    />
                    <RHFExpandableTextarea name="indikasiAset" control={control} label="Indikasi" placeholder={'Differential Trip\nBuchholz Trip'} />
                    <RHFExpandableTextarea name="relayAset" control={control} label="Relay" placeholder={'Differential Trip\nBuchholz Trip'} />
                    <Input label="Fault Location (km) — opsional" placeholder="Kosongkan jika tidak ada" type="number" step="0.01" {...register('flAset')} />
                  </div>
                </section>
              )}

              {/* Keterangan */}
              <section className="card-section">
                <div className="card-section-body">
                  <RHFExpandableTextarea name="keterangan" control={control} label="Keterangan / Analisa Awal" placeholder="Proses Investigasi" hint="Isi pada bagian 'Analisa awal:'" />
                </div>
              </section>

              {/* Penutup */}
              <section className="card-section">
                <div className="card-section-header">
                  <div className="section-dot bg-green-50">
                    <svg className="h-3.5 w-3.5 text-green-600" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"><path d="M2 10l4 4L14 3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </div>
                  <h3 className="text-sm font-semibold text-gray-800">Penutup</h3>
                </div>
                <div className="card-section-body space-y-4">
                  <Controller name="ttd" control={control} render={({ field }) => (
                    <Select label="TTD" placeholder="Pilih TTD..." options={dataMaster.ttd ?? []} {...field} />
                  )} />
                  <CCDropdown items={dataMaster.cc ?? []} value={watch('cc')} onChange={val => setValue('cc', val)} />
                </div>
              </section>

              <div className="flex gap-3">
                <Button type="button" variant="outline" size="lg" icon={<RefreshCw className="h-4 w-4" />}
                  onClick={() => { reset(editingData ?? defaultValues); setSaveStatus('idle') }}
                  className="flex-1">
                  Reset
                </Button>
                <Button
                  type="submit" variant="primary" size="lg" fullWidth className="flex-[2]"
                  icon={saveStatus === 'saved' ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                  loading={saveStatus === 'saving'}
                  disabled={saveStatus === 'saving'}
                >
                  {saveStatus === 'saving' ? (editingId ? 'Mengupdate...' : 'Menyimpan...')
                    : saveStatus === 'saved' ? (editingId ? 'Updated ✓' : 'Tersimpan ✓')
                    : (editingId ? 'Update Gangguan' : 'Simpan Gangguan')}
                </Button>
              </div>

              {saveStatus === 'error' && (
                <p className="text-xs text-red-500 text-center">Gagal menyimpan. Coba lagi.</p>
              )}
            </>
          )}
        </div>

        {/* ─── RIGHT: Preview ──────────────────────────────── */}
        <div className="md:sticky md:top-6 md:self-start">
          <div className="card-section">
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
