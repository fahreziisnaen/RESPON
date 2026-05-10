import { useState, useEffect, useMemo } from 'react'
import { format } from 'date-fns'
import { Copy, Check, Send, Zap, Users, Briefcase, FileText } from 'lucide-react'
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
    () => (dataMaster.manuverTemplates ?? [])
      .map(t => ({ ...t, gi: t.gi ?? '' }))
      .filter(t => t.jenis === form.jenis && (!form.gi || t.gi === form.gi)),
    [dataMaster.manuverTemplates, form.jenis, form.gi],
  )

  const selectedTemplate = useMemo(
    () => filteredTemplates.find(t => t.id === form.templateId) ?? null,
    [filteredTemplates, form.templateId],
  )

  useEffect(() => {
    if (selectedTemplate && selectedTemplate.jenis !== form.jenis) {
      set({ templateId: '' })
    }
  }, [form.jenis, selectedTemplate])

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
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">

      {/* ── Left: Form ─────────────────────────────────────────── */}
      <div className="space-y-3">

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
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">GI</label>
                <select
                  value={form.gi}
                  onChange={e => set({ gi: e.target.value })}
                  className="field-select"
                >
                  <option value="">Pilih GI...</option>
                  {dataMaster.lokasi.map(l => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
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

            <div>
              <label className="field-label">Pekerjaan</label>
              <textarea
                value={form.pekerjaan}
                onChange={e => set({ pekerjaan: e.target.value })}
                rows={2}
                placeholder="Deskripsi pekerjaan yang akan dilakukan..."
                className="field-textarea"
              />
            </div>
          </div>
        </div>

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
              <div key={key} className="grid grid-cols-3 gap-3 items-center">
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide col-span-1">
                  {label}
                </label>
                <input
                  value={form[key] as string}
                  onChange={e => set({ [key]: e.target.value })}
                  placeholder={placeholder}
                  className="col-span-2 h-10 rounded-xl border border-pln-border bg-white px-3 text-sm text-gray-900 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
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
                    : `Belum ada template ${form.jenis} untuk ${form.gi}. Tambahkan melalui "Template Manuver".`}
                </div>
              ) : (
                <select
                  value={form.templateId}
                  onChange={e => set({ templateId: e.target.value })}
                  className="field-select"
                >
                  <option value="">Pilih template...</option>
                  {filteredTemplates.map(t => (
                    <option key={t.id} value={t.id}>{t.nama}</option>
                  ))}
                </select>
              )}
            </div>

            {selectedTemplate && selectedTemplate.steps.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Waktu per langkah</p>
                {selectedTemplate.steps.map((step, idx) => (
                  <div key={step.id} className="flex items-center gap-2.5 rounded-xl bg-pln-surface border border-pln-border px-3 py-2">
                    <span className="text-base flex-shrink-0">
                      {step.aksi === 'Masuk' ? '🔴' : '🟢'}
                    </span>
                    <input
                      type="time"
                      value={stepWaktu[idx] ?? ''}
                      onChange={e => updateStepWaktu(idx, e.target.value)}
                      className="w-28 h-8 rounded-lg border border-pln-border bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue flex-shrink-0"
                    />
                    <span className="text-sm text-gray-700 truncate flex-1">{step.namaAlat}</span>
                    <span className={[
                      'badge flex-shrink-0',
                      step.aksi === 'Masuk' ? 'badge-red' : 'badge-green',
                    ].join(' ')}>
                      {step.aksi}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {selectedTemplate && selectedTemplate.steps.length === 0 && (
              <p className="text-xs text-gray-400 italic text-center py-2">Template ini belum memiliki langkah.</p>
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
            <textarea
              value={form.penutup}
              onChange={e => set({ penutup: e.target.value })}
              rows={2}
              placeholder="Kalimat penutup..."
              className="field-textarea"
            />
          </div>
        </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────── */}
      <div className="xl:sticky xl:top-20 xl:self-start">
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-yellow-50">
              <Zap className="h-3.5 w-3.5 text-yellow-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700 flex-1">Preview Jurnal</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!preview}
                className="flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs text-gray-600 hover:bg-pln-surface disabled:opacity-40 shadow-card transition-colors"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Tersalin!' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={!preview || !canSend}
                title={!gatewayConfigured ? 'Gateway belum dikonfigurasi' : !canSend ? 'Gateway offline' : ''}
                className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-green-500 text-white text-xs font-semibold hover:bg-green-600 disabled:opacity-40 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                Kirim WA
              </button>
            </div>
          </div>

          <div className="p-4 min-h-64">
            {preview ? (
              <pre className="text-sm text-gray-800 whitespace-pre-wrap font-mono leading-relaxed">{preview}</pre>
            ) : (
              <div className="h-full min-h-56 flex flex-col items-center justify-center text-gray-300">
                <div className="h-12 w-12 rounded-2xl bg-pln-surface flex items-center justify-center mb-3">
                  <Zap className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-gray-400">Pilih template untuk preview</p>
                <p className="text-xs text-gray-300 mt-1">jurnal manuver akan muncul di sini</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
