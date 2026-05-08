import React, { useState, useCallback } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { RefreshCw, Zap } from 'lucide-react'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { Textarea } from './ui/Textarea'
import { MultiSelect } from './ui/MultiSelect'
import { Button } from './ui/Button'
import { WhatsAppPreview } from './WhatsAppPreview'
import { generateDeklarasi } from '../lib/templates'
import type { DataMaster, DeklarasiFormData } from '../types'

const schema = z.object({
  tanggal: z.string().min(1, 'Pilih tanggal'),
  tujuan: z.string().min(1, 'Pilih tujuan'),
  dispatcher: z.string().min(1, 'Pilih dispatcher'),
  jenisGangguan: z.string().min(1, 'Pilih jenis gangguan'),
  tipeJaringan: z.string().min(1, 'Pilih tipe jaringan'),
  dari: z.string().min(1, 'Isi GI asal'),
  ke: z.string().min(1, 'Isi GI tujuan'),
  nomorCircuit: z.string().min(1, 'Isi nomor sirkuit'),
  waktu: z.string().min(1, 'Isi waktu'),
  indikasiDari: z.array(z.string()),
  relayDari: z.string(),
  flDari: z.string(),
  sameIndikasi: z.boolean(),
  indikasiKe: z.array(z.string()),
  relayKe: z.string(),
  flKe: z.string(),
  keterangan: z.string(),
})

interface DeklarasiFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
}

const defaultValues: DeklarasiFormData = {
  tanggal: new Date().toISOString().slice(0, 10),
  tujuan: '',
  dispatcher: '',
  jenisGangguan: '',
  tipeJaringan: 'SUTT',
  dari: '',
  ke: '',
  nomorCircuit: '1',
  waktu: '',
  indikasiDari: [],
  relayDari: '',
  flDari: '',
  sameIndikasi: true,
  indikasiKe: [],
  relayKe: '',
  flKe: '',
  keterangan: '',
}

export const DeklarasiForm: React.FC<DeklarasiFormProps> = ({ dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway }) => {
  const [preview, setPreview] = useState('')

  const {
    register,
    control,
    watch,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DeklarasiFormData>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  const sameIndikasi = watch('sameIndikasi')
  const dari = watch('dari')
  const ke = watch('ke')
  const nomorCircuit = watch('nomorCircuit')

  const penghantar = dari && ke ? `${watch('tipeJaringan')} ${dari}-${ke}#${nomorCircuit}` : '—'
  const bayDari = ke && nomorCircuit ? `${ke}#${nomorCircuit}` : '—'
  const bayKe = dari && nomorCircuit ? `${dari}#${nomorCircuit}` : '—'

  const onGenerate = useCallback(
    (data: DeklarasiFormData) => {
      setPreview(generateDeklarasi(data))
    },
    [],
  )

  return (
    <form onSubmit={handleSubmit(onGenerate)} noValidate>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ─── LEFT: Form ─────────────────────────────────── */}
        <div className="space-y-5">
          {/* Section: Informasi Dasar */}
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide flex items-center gap-2">
              <Zap className="h-4 w-4" /> Informasi Dasar
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <Input
                  label="Tanggal"
                  type="date"
                  required
                  error={errors.tanggal?.message}
                  {...register('tanggal')}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <Input
                  label="Waktu (WIB)"
                  type="time"
                  required
                  placeholder="13:48"
                  error={errors.waktu?.message}
                  {...register('waktu')}
                />
              </div>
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

          {/* Section: Penghantar */}
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide">
                Penghantar / GI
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
                  placeholder="2"
                  required
                  hint="#2, #3, dst"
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

          {/* Section: Indikasi & Relay GI Dari */}
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-pln-blue uppercase tracking-wide">
              Indikasi &amp; Relay — GI {dari || 'Dari'}
            </h3>

            <Controller
              name="indikasiDari"
              control={control}
              render={({ field }) => (
                <MultiSelect
                  label="Indikasi"
                  options={dataMaster.indikasi}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />

            <Textarea
              label="Relay (1 baris = 1 relay, akan di-bold)"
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

          {/* Section: Same Indikasi Toggle */}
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

          {/* Section: Indikasi & Relay GI Ke (conditional) */}
          {!sameIndikasi && (
            <section className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm space-y-4 animate-fade-in">
              <h3 className="text-sm font-semibold text-amber-700 uppercase tracking-wide">
                Indikasi &amp; Relay — GI {ke || 'Ke'}
              </h3>

              <Controller
                name="indikasiKe"
                control={control}
                render={({ field }) => (
                  <MultiSelect
                    label="Indikasi"
                    options={dataMaster.indikasi}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />

              <Textarea
                label="Relay (1 baris = 1 relay, akan di-bold)"
                placeholder={'AR Success\nLCD Fault phase R'}
                {...register('relayKe')}
              />

              <Input
                label="Fault Location (km)"
                placeholder="68.41"
                type="number"
                step="0.01"
                {...register('flKe')}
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

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => { reset(defaultValues); setPreview('') }}
              className="flex-1"
            >
              Reset
            </Button>
            <Button type="submit" variant="primary" size="lg" fullWidth className="flex-[2]">
              Generate Pesan
            </Button>
          </div>
        </div>

        {/* ─── RIGHT: Preview ──────────────────────────────── */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <WhatsAppPreview
              message={preview}
              title="Preview Deklarasi Gangguan"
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
