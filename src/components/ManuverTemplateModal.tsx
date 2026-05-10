import React, { useState } from 'react'
import {
  X, Plus, Trash2, ChevronDown, ChevronUp, ArrowUp, ArrowDown,
  Save, Zap, MapPin,
} from 'lucide-react'
import type { DataMaster, ManuverTemplate, ManuverStep, ManuverJenis, ManuverAksi } from '../types'

interface ManuverTemplateModalProps {
  open: boolean
  onClose: () => void
  data: DataMaster
  onSave: (data: DataMaster) => void
}

const JENIS_BADGE: Record<ManuverJenis, string> = {
  pembebasan: 'bg-red-50 text-red-700 border-red-200',
  penormalan: 'bg-green-50 text-green-700 border-green-200',
}

function makeStep(): ManuverStep {
  return { id: crypto.randomUUID(), namaAlat: '', aksi: 'Lepas' }
}

function makeTemplate(gi: string, jenis: ManuverJenis): ManuverTemplate {
  return { id: crypto.randomUUID(), nama: '', gi, jenis, steps: [] }
}

export const ManuverTemplateModal: React.FC<ManuverTemplateModalProps> = ({
  open, onClose, data, onSave,
}) => {
  const [templates, setTemplates] = useState<ManuverTemplate[]>(
    // migrate old templates that may not have gi field
    (data.manuverTemplates ?? []).map(t => ({ ...t, gi: t.gi ?? '' }))
  )
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAddForm, setShowAddForm] = useState(false)
  const [newGi, setNewGi] = useState('')
  const [newJenis, setNewJenis] = useState<ManuverJenis>('pembebasan')
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)

  if (!open) return null

  const toggleExpand = (id: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const handleSave = () => {
    onSave({ ...data, manuverTemplates: templates })
    onClose()
  }

  // Check if a template already exists for this GI + jenis combo
  const isDuplicate = (gi: string, jenis: ManuverJenis) =>
    templates.some(t => t.gi === gi && t.jenis === jenis)

  const addTemplate = () => {
    if (!newGi || isDuplicate(newGi, newJenis)) return
    const t = makeTemplate(newGi, newJenis)
    setTemplates(prev => [...prev, t])
    setExpanded(prev => new Set([...prev, t.id]))
    setNewGi('')
    setShowAddForm(false)
  }

  const deleteTemplate = (id: string) => {
    setTemplates(prev => prev.filter(t => t.id !== id))
    setDeleteConfirmId(null)
  }

  const updateTemplate = (id: string, patch: Partial<ManuverTemplate>) =>
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, ...patch } : t))

  const addStep = (tId: string) =>
    updateTemplate(tId, {
      steps: [...(templates.find(t => t.id === tId)?.steps ?? []), makeStep()],
    })

  const deleteStep = (tId: string, sId: string) =>
    updateTemplate(tId, {
      steps: templates.find(t => t.id === tId)!.steps.filter(s => s.id !== sId),
    })

  const updateStep = (tId: string, sId: string, patch: Partial<ManuverStep>) =>
    updateTemplate(tId, {
      steps: templates.find(t => t.id === tId)!.steps.map(s =>
        s.id === sId ? { ...s, ...patch } : s
      ),
    })

  const moveStep = (tId: string, idx: number, dir: -1 | 1) => {
    const t = templates.find(t => t.id === tId)!
    const steps = [...t.steps]
    const target = idx + dir
    if (target < 0 || target >= steps.length) return
    ;[steps[idx], steps[target]] = [steps[target], steps[idx]]
    updateTemplate(tId, { steps })
  }

  const dupBlocked = newGi ? isDuplicate(newGi, newJenis) : false

  // Group templates by GI for display
  const lokasi = data.lokasi

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 animate-fade-in">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-card-lg w-full sm:max-w-2xl flex flex-col h-[92vh] sm:h-auto sm:max-h-[88vh]">

        {/* Drag handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="h-1 w-10 rounded-full bg-gray-200" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-pln-border flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="section-dot bg-yellow-50">
              <Zap className="h-3.5 w-3.5 text-yellow-500" />
            </div>
            <h2 className="text-base font-semibold text-gray-900">Template Manuver</h2>
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
              {templates.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(v => !v)}
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-pln-blue text-white text-xs font-semibold hover:bg-pln-blue-dark transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Template
            </button>
            <button type="button" onClick={onClose}
              className="h-8 w-8 flex items-center justify-center rounded-xl text-gray-400 hover:bg-pln-surface transition-colors">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Add template form */}
        {showAddForm && (
          <div className="mx-5 mt-4 p-4 bg-pln-surface border border-pln-border rounded-2xl space-y-3 animate-scale-in">
            <p className="field-label">Template Baru</p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">GI / Lokasi</label>
                <select
                  value={newGi}
                  onChange={e => setNewGi(e.target.value)}
                  className="h-10 w-full rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                >
                  <option value="">Pilih GI...</option>
                  {lokasi.map(l => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Jenis</label>
                <select
                  value={newJenis}
                  onChange={e => setNewJenis(e.target.value as ManuverJenis)}
                  className="h-10 w-full rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                >
                  <option value="pembebasan">Pembebasan Tegangan</option>
                  <option value="penormalan">Penormalan Tegangan</option>
                </select>
              </div>
            </div>

            {dupBlocked && (
              <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                Template <strong>{newJenis}</strong> untuk <strong>{newGi}</strong> sudah ada. Edit template yang ada.
              </p>
            )}

            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => { setShowAddForm(false); setNewGi('') }}
                className="h-8 px-3 rounded-xl border border-pln-border text-xs text-gray-600 hover:bg-pln-surface transition-colors">
                Batal
              </button>
              <button type="button" onClick={addTemplate} disabled={!newGi || dupBlocked}
                className="h-8 px-4 rounded-xl bg-pln-blue text-white text-xs font-semibold hover:bg-pln-blue-dark disabled:opacity-40 transition-colors">
                Buat Template
              </button>
            </div>
          </div>
        )}

        {/* Template list */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {templates.length === 0 && (
            <div className="text-center py-10 text-gray-400 text-sm">
              Belum ada template. Klik "+ Tambah Template" untuk mulai.
            </div>
          )}

          {templates.map(t => {
            const isOpen = expanded.has(t.id)
            const isConfirmDelete = deleteConfirmId === t.id

            return (
              <div key={t.id} className="card overflow-hidden">
                {/* Template header */}
                <div className="flex items-center gap-3 px-4 py-3 bg-pln-surface/60">
                  <button type="button" onClick={() => toggleExpand(t.id)}
                    className="flex-1 flex items-center gap-2.5 min-w-0 text-left">
                    {isOpen
                      ? <ChevronUp className="h-4 w-4 text-gray-400 flex-shrink-0" />
                      : <ChevronDown className="h-4 w-4 text-gray-400 flex-shrink-0" />}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
                      <span className="text-sm font-semibold text-gray-800 truncate">{t.gi || '—'}</span>
                    </div>
                  </button>

                  <select
                    value={t.jenis}
                    onChange={e => {
                      const newJenis = e.target.value as ManuverJenis
                      if (!isDuplicate(t.gi, newJenis) || t.jenis === newJenis) {
                        updateTemplate(t.id, { jenis: newJenis })
                      }
                    }}
                    onClick={e => e.stopPropagation()}
                    className={`text-xs font-medium px-2 py-1 rounded-full border cursor-pointer focus:outline-none ${JENIS_BADGE[t.jenis]}`}
                  >
                    <option value="pembebasan">Pembebasan</option>
                    <option value="penormalan">Penormalan</option>
                  </select>
                  <span className="text-xs text-gray-400 flex-shrink-0">{t.steps.length} step</span>

                  {isConfirmDelete ? (
                    <div className="flex items-center gap-1.5 animate-fade-in">
                      <span className="text-xs text-red-600 font-medium">Hapus?</span>
                      <button type="button" onClick={() => deleteTemplate(t.id)}
                        className="h-6 px-2 rounded bg-red-600 text-white text-xs">Ya</button>
                      <button type="button" onClick={() => setDeleteConfirmId(null)}
                        className="h-6 px-2 rounded border border-pln-border text-xs text-gray-600">Batal</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setDeleteConfirmId(t.id)}
                      className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Nama template (editable, shown when expanded) */}
                {isOpen && (
                  <div className="px-4 pt-3 pb-0">
                    <input
                      value={t.nama}
                      onChange={e => updateTemplate(t.id, { nama: e.target.value })}
                      placeholder="Nama template, e.g. Pembebasan Tegangan BUSBAR B 150KV"
                      className="h-10 w-full rounded-xl border border-pln-border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                    />
                  </div>
                )}

                {/* Steps */}
                {isOpen && (
                  <div className="px-4 pb-4 pt-3 space-y-2">
                    {t.steps.length === 0 && (
                      <p className="text-xs text-gray-400 text-center py-2">
                        Belum ada langkah. Klik "+ Tambah Step".
                      </p>
                    )}

                    {t.steps.map((step, idx) => (
                      <div key={step.id} className="flex items-center gap-2">
                        <div className="flex flex-col gap-0.5 flex-shrink-0">
                          <button type="button" onClick={() => moveStep(t.id, idx, -1)}
                            disabled={idx === 0}
                            className="h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 disabled:opacity-20">
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => moveStep(t.id, idx, 1)}
                            disabled={idx === t.steps.length - 1}
                            className="h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 disabled:opacity-20">
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>

                        <select
                          value={step.aksi}
                          onChange={e => updateStep(t.id, step.id, { aksi: e.target.value as ManuverAksi })}
                          className="h-8 w-28 rounded-xl border border-pln-border px-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 flex-shrink-0"
                        >
                          <option value="Masuk">🔴 Masuk</option>
                          <option value="Lepas">🟢 Lepas</option>
                        </select>

                        <input
                          value={step.namaAlat}
                          onChange={e => updateStep(t.id, step.id, { namaAlat: e.target.value })}
                          placeholder="Nama alat, e.g. PMS Bus A PHT 150KV JEMBER#1"
                          className="flex-1 h-8 rounded-xl border border-pln-border px-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                        />

                        <button type="button" onClick={() => deleteStep(t.id, step.id)}
                          className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors flex-shrink-0">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}

                    <button type="button" onClick={() => addStep(t.id)}
                      className="w-full h-8 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-1.5 mt-1">
                      <Plus className="h-3.5 w-3.5" /> Tambah Step
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-pln-border flex justify-end gap-2 flex-shrink-0">
          <button type="button" onClick={onClose}
            className="h-9 px-4 rounded-xl border border-pln-border text-sm text-gray-600 hover:bg-pln-surface transition-colors">
            Batal
          </button>
          <button type="button" onClick={handleSave}
            className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark flex items-center gap-2 transition-colors">
            <Save className="h-4 w-4" /> Simpan Template
          </button>
        </div>
      </div>
    </div>
  )
}
