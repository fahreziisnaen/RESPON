import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { format } from 'date-fns'
import { Zap, Users, Briefcase, FileText, Save, CheckCircle2, Plus, Loader2, Trash2, Pencil } from 'lucide-react'
import type { DataMaster, ManuverFormData, ManuverJenis, ManualStep, ManuverAksi } from '../types'
import { generateManuver } from '../lib/templates'
import { saveRecord, updateRecord } from '../lib/gangguan-api'
import { WhatsAppPreview } from './WhatsAppPreview'

interface ManuverFormProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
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
}

export function ManuverForm({ dataMaster, gatewayOnline, gatewayConfigured, onSendViaGateway, lockedGis, editingId, editingData, onEditComplete }: ManuverFormProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [form, setForm] = useState<ManuverFormData>(() =>
    editingData ? { ...editingData, _message: undefined } as ManuverFormData
    : { ...DEFAULT_FORM, gi: lockedGis?.[0] ?? DEFAULT_FORM.gi, manualSteps: [] }
  )
  const editApplied = useRef(false)

  useEffect(() => {
    if (editingData && !editApplied.current) {
      editApplied.current = true
      const { _message: _, ...rest } = editingData as ManuverFormData & { _message?: unknown }
      setForm(rest as ManuverFormData)
      setSaveStatus('idle')
    }
    if (!editingData) editApplied.current = false
  }, [editingData])
  const [stepWaktu, setStepWaktu] = useState<string[]>([])
  const [stepPmsVariant, setStepPmsVariant] = useState<string[]>([])

  const set = (patch: Partial<ManuverFormData>) => setForm(prev => ({ ...prev, ...patch }))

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
      summary: f.jenis === 'penormalan' ? 'Penormalan' : 'Pembebasan',
    },
  })

  const handleSave = useCallback(async () => {
    if (!selectedTemplate || !preview) return
    setSaveStatus('saving')
    const result = editingId
      ? await updateRecord(editingId, buildParams(form, preview))
      : await saveRecord(buildParams(form, preview))
    setSaveStatus(result ? 'saved' : 'error')
    if (result && editingId) onEditComplete?.()
  }, [selectedTemplate, preview, form, editingId, onEditComplete])

  const handleSendViaGateway = useCallback(async () => {
    if (saveStatus !== 'saved') {
      const result = editingId
        ? await updateRecord(editingId, buildParams(form, preview))
        : await saveRecord(buildParams(form, preview))
      if (result) { setSaveStatus('saved'); if (editingId) onEditComplete?.() }
    }
    onSendViaGateway(preview)
  }, [saveStatus, form, preview, editingId, onSendViaGateway, onEditComplete])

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
                  onChange={e => set({ gi: e.target.value, templateId: '', nomorUrut: '' })}
                  disabled={!!singleGi}
                  className="field-select disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  <option value="">Pilih GI...</option>
                  {(lockedGis ?? dataMaster.lokasi).map(l => (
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

            {selectedTemplate && (() => {
              const nomorOptions = (selectedTemplate.arusNominals ?? []).filter(an => an.nomor.trim())
              const hasBayNomors = nomorOptions.length > 0
              return (
                <div>
                  <label className="field-label">Nomor</label>
                  <select
                    value={form.nomorUrut}
                    onChange={e => set({ nomorUrut: e.target.value })}
                    className="field-select"
                  >
                    <option value="">Tanpa nomor</option>
                    {hasBayNomors
                      ? nomorOptions.map(an => (
                          <option key={an.nomor} value={an.nomor}>
                            {an.nomor}{an.nilai ? ` — ${an.nilai} A` : ''}
                          </option>
                        ))
                      : Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
                          <option key={n} value={String(n)}>{n}</option>
                        ))
                    }
                  </select>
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
                      <button
                        type="button"
                        onClick={() => set({ manualSteps: form.manualSteps.filter((_, i) => i !== idx) })}
                        className="ml-auto h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors flex-shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
            <textarea
              value={form.penutup}
              onChange={e => set({ penutup: e.target.value })}
              rows={2}
              placeholder="Kalimat penutup..."
              className="field-textarea"
            />
          </div>
        </div>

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
            title="Preview Jurnal Manuver"
            gatewayOnline={gatewayOnline}
            gatewayConfigured={gatewayConfigured}
            onSendViaGateway={handleSendViaGateway}
          />
        </div>
      </div>
    </div>
  )
}
