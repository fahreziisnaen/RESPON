import { useState, useEffect, useMemo } from 'react'
import { format } from 'date-fns'
import { Copy, Check, Send, Zap } from 'lucide-react'
import type { DataMaster, ManuverFormData, ManuverJenis } from '../types'
import { generateManuver } from '../lib/templates'

interface ManuverFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
}

const DEFAULT_PENUTUP = 'Bismillah semoga pekerjaan berjalan lancar, personil serta peralatan aman.'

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
  penutup: DEFAULT_PENUTUP,
}

export function ManuverForm({ dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway }: ManuverFormProps) {
  const [form, setForm] = useState<ManuverFormData>(DEFAULT_FORM)
  const [stepWaktu, setStepWaktu] = useState<string[]>([])
  const [copied, setCopied] = useState(false)

  const set = (patch: Partial<ManuverFormData>) => setForm(prev => ({ ...prev, ...patch }))

  const filteredTemplates = useMemo(
    () => (dataMaster.manuverTemplates ?? []).filter(t => t.jenis === form.jenis),
    [dataMaster.manuverTemplates, form.jenis],
  )

  const selectedTemplate = useMemo(
    () => filteredTemplates.find(t => t.id === form.templateId) ?? null,
    [filteredTemplates, form.templateId],
  )

  // When jenis changes, reset templateId if current template doesn't match
  useEffect(() => {
    if (selectedTemplate && selectedTemplate.jenis !== form.jenis) {
      set({ templateId: '' })
    }
  }, [form.jenis, selectedTemplate])

  // When template changes, reset stepWaktu
  useEffect(() => {
    if (selectedTemplate) {
      setStepWaktu(selectedTemplate.steps.map(() => ''))
    } else {
      setStepWaktu([])
    }
  }, [form.templateId, selectedTemplate?.steps.length])

  const preview = useMemo(() => {
    if (!selectedTemplate) return ''
    return generateManuver(form, selectedTemplate, stepWaktu)
  }, [form, selectedTemplate, stepWaktu])

  const handleCopy = async () => {
    if (!preview) return
    await navigator.clipboard.writeText(preview)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSend = () => {
    if (preview) onSendViaGateway(preview)
  }

  const updateStepWaktu = (idx: number, val: string) =>
    setStepWaktu(prev => { const n = [...prev]; n[idx] = val; return n })

  const canSend = gatewayConfigured && gatewayOnline === true

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* ── Left: Form ─────────────────────────────────────────── */}
      <div className="space-y-5">

        {/* Jenis + GI + Tanggal */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-700">Informasi Manuver</h3>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-gray-600 mb-1">Jenis Manuver</label>
              <select
                value={form.jenis}
                onChange={e => set({ jenis: e.target.value as ManuverJenis, templateId: '' })}
                className="w-full h-9 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue"
              >
                <option value="pembebasan">Pembebasan Tegangan</option>
                <option value="penormalan">Penormalan Tegangan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">GI</label>
              <select
                value={form.gi}
                onChange={e => set({ gi: e.target.value })}
                className="w-full h-9 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue"
              >
                <option value="">Pilih GI...</option>
                {dataMaster.lokasi.map(l => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Tanggal</label>
              <input
                type="date"
                value={form.tanggal}
                onChange={e => set({ tanggal: e.target.value })}
                className="w-full h-9 rounded-lg border border-gray-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Pekerjaan</label>
            <textarea
              value={form.pekerjaan}
              onChange={e => set({ pekerjaan: e.target.value })}
              rows={3}
              placeholder="Deskripsi pekerjaan yang akan dilakukan..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue resize-none"
            />
          </div>
        </div>

        {/* Personil */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-gray-700">Personil</h3>

          {[
            { key: 'pManuver', label: 'P. Manuver', placeholder: 'Nama petugas manuver' },
            { key: 'pPekerjaan', label: 'P. Pekerjaan', placeholder: 'Nama penanggung jawab pekerjaan' },
            { key: 'pK3', label: 'P. K3', placeholder: 'Nama petugas K3' },
            { key: 'dispatcher', label: 'Dispatcher', placeholder: 'Nama dispatcher' },
          ].map(({ key, label, placeholder }) => (
            <div key={key} className="grid grid-cols-3 gap-3 items-center">
              <label className="text-xs font-medium text-gray-600 col-span-1">{label}</label>
              <input
                value={form[key as keyof ManuverFormData] as string}
                onChange={e => set({ [key]: e.target.value })}
                placeholder={placeholder}
                className="col-span-2 h-8 rounded-lg border border-gray-300 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
              />
            </div>
          ))}
        </div>

        {/* Template & Steps */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-700">Template & Langkah Manuver</h3>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Template</label>
            {filteredTemplates.length === 0 ? (
              <p className="text-xs text-gray-400 italic">
                Belum ada template untuk jenis ini. Tambahkan melalui tombol "Template Manuver".
              </p>
            ) : (
              <select
                value={form.templateId}
                onChange={e => set({ templateId: e.target.value })}
                className="w-full h-9 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue"
              >
                <option value="">Pilih template...</option>
                {filteredTemplates.map(t => (
                  <option key={t.id} value={t.id}>{t.nama}</option>
                ))}
              </select>
            )}
          </div>

          {selectedTemplate && selectedTemplate.steps.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-gray-500">Waktu per langkah:</p>
              {selectedTemplate.steps.map((step, idx) => (
                <div key={step.id} className="flex items-center gap-2">
                  <span className="text-base flex-shrink-0 w-5 text-center">
                    {step.aksi === 'Masuk' ? '🔴' : '🟢'}
                  </span>
                  <input
                    type="time"
                    value={stepWaktu[idx] ?? ''}
                    onChange={e => updateStepWaktu(idx, e.target.value)}
                    className="w-28 h-8 rounded-lg border border-gray-300 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue flex-shrink-0"
                  />
                  <span className="text-sm text-gray-700 truncate">{step.namaAlat}</span>
                  <span className="text-xs text-gray-400 flex-shrink-0">{step.aksi}</span>
                </div>
              ))}
            </div>
          )}

          {selectedTemplate && selectedTemplate.steps.length === 0 && (
            <p className="text-xs text-gray-400 italic">Template ini belum memiliki langkah.</p>
          )}
        </div>

        {/* Penutup */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-gray-700">Penutup</h3>
          <textarea
            value={form.penutup}
            onChange={e => set({ penutup: e.target.value })}
            rows={2}
            placeholder="Kalimat penutup..."
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue resize-none"
          />
        </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────── */}
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-gray-200 flex flex-col" style={{ minHeight: '520px' }}>
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-pln-blue" />
              <span className="text-sm font-semibold text-gray-700">Preview Jurnal</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!preview}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Tersalin!' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={!preview || !canSend}
                title={!gatewayConfigured ? 'Gateway belum dikonfigurasi' : !canSend ? 'Gateway offline' : ''}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-700 disabled:opacity-40 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                Kirim WA
              </button>
            </div>
          </div>

          <div className="flex-1 p-5">
            {preview ? (
              <pre className="text-sm text-gray-800 whitespace-pre-wrap font-mono leading-relaxed">{preview}</pre>
            ) : (
              <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                <div className="text-center">
                  <Zap className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p>Pilih template untuk melihat preview jurnal manuver</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
