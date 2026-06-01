import React, { useState, useMemo } from 'react'
import {
  Plus, Trash2, ChevronDown, ChevronUp, ArrowUp, ArrowDown,
  Save, MapPin, Filter, Loader2, CheckCircle2, Pencil, Check,
} from 'lucide-react'
import { SearchableSelect } from './ui/SearchableSelect'
import type { DataMaster, ManuverTemplate, ManuverStep, ArusNominalNomor } from '../types'

interface ManuverTemplatePageProps {
  data: DataMaster
  onSave: (data: DataMaster) => void | Promise<void>
}

const isBayTemplate = (nama: string) =>
  /\b(TL|TR)\s*Bay\b/i.test(nama) ||
  (/\bBay\b/i.test(nama) && /\bKapasitor\b/i.test(nama))

function makeStep(namaAlat = ''): ManuverStep {
  return { id: crypto.randomUUID(), namaAlat, aksi: 'Lepas' }
}

// Prefill langkah Pembebasan dari judul — kV & suffix diambil dari nama.
// Format yang dikenali:
//   TL Bay {kV} {nama jalur}   → mis. "TL Bay 150 kV SUTT Waru"
//   TR Bay {HV}/{LV} kV {aset} → mis. "TR Bay 150/20 kV Trafo 2"
//   Bay Bus {ket} {kV}         → mis. "Bay Bus Kopel 150 kV"
function prefillFor(nama: string): { jenis: string; langkah: string[] } | null {
  const n = nama.trim()

  // ── TL Bay — butuh kV dulu ──────────────────────────────────
  if (/^TL\s*Bay\b/i.test(n)) {
    // Ambil kV + apapun di belakangnya: "TL Bay 120 kV SUTT Surabaya Selatan"
    const m = n.match(/TL\s*Bay\s+(\d+)\s*kV\s*(.*)/i)
    if (!m) return null   // belum ada kV — jangan tampilkan tombol
    const kv     = `${m[1]} kV`
    const suffix = m[2].trim()
    // ref = judul lengkap: "TL Bay 120 kV SUTT Surabaya Selatan"
    const ref = suffix ? `TL Bay ${kv} ${suffix}` : `TL Bay ${kv}`
    return {
      jenis: 'TL Bay',
      langkah: [
        `PMT ${ref}`,
        `PMS Bus ${ref}`,
        `PMS Line ${ref}`,
      ],
    }
  }

  // ── TR Bay — butuh voltage (single atau dual) ────────────────
  if (/^TR\s*Bay\b/i.test(n)) {
    // Dual: "TR Bay 150/20 kV Trafo 2"
    const dualM = n.match(/(\d+)\s*\/\s*(\d+)\s*kV\s*(.*)/i)
    if (dualM) {
      const hv     = `${dualM[1]} kV`
      const lv     = `${dualM[2]} kV`
      const suffix = dualM[3].trim() || 'Trafo'
      return {
        jenis: 'TR Bay',
        langkah: [
          `PMT ${lv} TR Bay ${suffix}`,
          `PMT ${hv} TR Bay ${suffix}`,
          `PMS Bus ${hv} TR Bay ${suffix}`,
          `PMS ${lv} TR Bay ${suffix}`,
        ],
      }
    }
    // Single: "TR Bay 150 kV Trafo"
    const singM = n.match(/TR\s*Bay\s+(\d+)\s*kV\s*(.*)/i)
    if (!singM) return null   // belum ada kV
    const kv     = `${singM[1]} kV`
    const suffix = singM[2].trim() || 'Trafo'
    return {
      jenis: 'TR Bay',
      langkah: [
        `PMT ${kv} TR Bay ${suffix}`,
        `PMS Bus ${kv} TR Bay ${suffix}`,
        `PMS ${kv} TR Bay ${suffix}`,
      ],
    }
  }

  // ── Bay Bus — butuh kV dulu ──────────────────────────────────
  if (/^Bay\s*Bus\b/i.test(n)) {
    const kvM = n.match(/(\d+)\s*kV/i)
    if (!kvM) return null   // belum ada kV
    const kv = `${kvM[1]} kV`
    return {
      jenis: 'Bay Bus',
      langkah: [
        `PMT ${kv}`,
        `PMS Bus A ${kv}`,
        `PMS Bus B ${kv}`,
      ],
    }
  }

  return null
}

function makeTemplate(gi: string): ManuverTemplate {
  return { id: crypto.randomUUID(), nama: '', gi, steps: [] }
}

function makeNomor(): ArusNominalNomor {
  return { nomor: '', nilai: '' }
}

export const ManuverTemplatePage: React.FC<ManuverTemplatePageProps> = ({ data, onSave }) => {
  const [templates, setTemplates] = useState<ManuverTemplate[]>(
    (data.manuverTemplates ?? []).map(t => ({ ...t, gi: t.gi ?? '' }))
  )
  const [selectedUpt, setSelectedUpt] = useState<string>('')
  const [selectedUltg, setSelectedUltg] = useState<string>('')
  const [filterGi, setFilterGi] = useState<string>('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAddForm, setShowAddForm] = useState(false)
  const [newGi, setNewGi] = useState('')
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [editGiId, setEditGiId] = useState<string | null>(null)
  const [prefillReady, setPrefillReady] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  // Cek prefill setelah judul di-submit (Enter / blur)
  const checkPrefill = (id: string, nama: string, stepsLen: number) => {
    const pf = prefillFor(nama)
    setPrefillReady(prev => {
      const next = new Set(prev)
      if (pf && stepsLen === 0) next.add(id)
      else next.delete(id)
      return next
    })
  }

  // ── Kaskade UPT → ULTG → GI dari hierarki ──
  const hierarki = data.hierarki ?? { upt: [], ultg: [], gi: [] }
  const availableUpts = hierarki.upt
  const availableUltgs = useMemo(
    () => hierarki.ultg.filter(u => u.upt === selectedUpt).map(u => u.nama),
    [hierarki.ultg, selectedUpt],
  )
  // GI dalam ULTG terpilih (sumber opsi GI untuk template)
  const gisInUltg = useMemo(
    () => hierarki.gi.filter(g => g.upt === selectedUpt && g.ultg === selectedUltg).map(g => g.nama),
    [hierarki.gi, selectedUpt, selectedUltg],
  )

  const onChangeUpt = (v: string) => { setSelectedUpt(v); setSelectedUltg(''); setFilterGi(''); setShowAddForm(false) }
  const onChangeUltg = (v: string) => { setSelectedUltg(v); setFilterGi(''); setShowAddForm(false) }

  const scopeReady = !!selectedUpt && !!selectedUltg

  // Template milik ULTG terpilih (GI-nya ada di gisInUltg)
  const ultgTemplates = useMemo(
    () => scopeReady ? templates.filter(t => gisInUltg.includes(t.gi)) : [],
    [templates, gisInUltg, scopeReady],
  )

  const giWithTemplates = useMemo(
    () => [...new Set(ultgTemplates.map(t => t.gi).filter(Boolean))].sort(),
    [ultgTemplates],
  )

  const visibleTemplates = filterGi
    ? ultgTemplates.filter(t => t.gi === filterGi)
    : ultgTemplates

  const toggleExpand = (id: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const handleSave = async () => {
    setSaving(true)
    await onSave({ ...data, manuverTemplates: templates })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  const addTemplate = () => {
    const gi = newGi || filterGi
    if (!gi) return
    const t = makeTemplate(gi)
    setTemplates(prev => [...prev, t])
    setExpanded(prev => new Set([...prev, t.id]))
    setFilterGi(gi)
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

  const deleteStep = (tId: string, sId: string) => {
    if (!window.confirm('Hapus langkah ini?')) return
    updateTemplate(tId, {
      steps: templates.find(t => t.id === tId)!.steps.filter(s => s.id !== sId),
    })
  }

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

  const addNomor = (tId: string) => {
    const t = templates.find(t => t.id === tId)!
    updateTemplate(tId, { arusNominals: [...(t.arusNominals ?? []), makeNomor()] })
  }

  const updateNomor = (tId: string, idx: number, patch: Partial<ArusNominalNomor>) => {
    const t = templates.find(t => t.id === tId)!
    const next = (t.arusNominals ?? []).map((n, i) => i === idx ? { ...n, ...patch } : n)
    updateTemplate(tId, { arusNominals: next })
  }

  const deleteNomor = (tId: string, idx: number) => {
    if (!window.confirm('Hapus data arus nominal ini?')) return
    const t = templates.find(t => t.id === tId)!
    updateTemplate(tId, { arusNominals: (t.arusNominals ?? []).filter((_, i) => i !== idx) })
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">

      {/* Scope kaskade: UPT → ULTG */}
      <div className="border border-pln-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-pln-surface">
          <span className="text-sm font-medium text-gray-800">Scope Template Manuver</span>
          <p className="text-[11px] text-gray-400 mt-0.5">Pilih UPT lalu ULTG untuk mengelola template-nya.</p>
        </div>
        <div className="px-4 pb-4 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">UPT</label>
            <select value={selectedUpt} onChange={e => onChangeUpt(e.target.value)}
              className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
              <option value="">— Pilih UPT —</option>
              {availableUpts.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">ULTG</label>
            <select value={selectedUltg} onChange={e => onChangeUltg(e.target.value)} disabled={!selectedUpt}
              className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent disabled:opacity-50">
              <option value="">{selectedUpt ? '— Pilih ULTG —' : 'Pilih UPT dulu'}</option>
              {availableUltgs.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>
      </div>

      {!scopeReady && (
        <div className="card text-center py-12 text-gray-400 text-sm">
          Pilih <b>UPT</b> dan <b>ULTG</b> di atas untuk menampilkan template manuver.
        </div>
      )}

      {scopeReady && (<>
      {/* Page header row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-gray-400">{ultgTemplates.length} template di {selectedUltg}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm(v => !v)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Template
          </button>
        </div>
      </div>

      {/* GI Filter bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
        <button
          type="button"
          onClick={() => setFilterGi('')}
          className={[
            'h-7 px-3 rounded-full text-xs font-medium transition-colors border',
            filterGi === ''
              ? 'bg-pln-blue text-white border-pln-blue'
              : 'bg-white text-gray-600 border-pln-border hover:bg-pln-surface',
          ].join(' ')}
        >
          Semua ({ultgTemplates.length})
        </button>
        {giWithTemplates.map(gi => (
          <button
            key={gi}
            type="button"
            onClick={() => setFilterGi(gi)}
            className={[
              'h-7 px-3 rounded-full text-xs font-medium transition-colors border',
              filterGi === gi
                ? 'bg-pln-blue text-white border-pln-blue'
                : 'bg-white text-gray-600 border-pln-border hover:bg-pln-surface',
            ].join(' ')}
          >
            {gi} ({ultgTemplates.filter(t => t.gi === gi).length})
          </button>
        ))}
      </div>

      {/* Add template form */}
      {showAddForm && (
        <div className="p-4 bg-pln-surface border border-pln-border rounded-2xl space-y-3 animate-scale-in">
          <p className="field-label">Template Baru</p>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">GI di {selectedUltg}</label>
            <SearchableSelect
              value={newGi || filterGi}
              onChange={v => setNewGi(v)}
              options={gisInUltg}
              placeholder="Pilih GI..."
            />
          </div>
          <p className="text-xs text-gray-400">
            Satu GI bisa punya banyak template. Isi nama template setelah dibuat.
          </p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setShowAddForm(false); setNewGi('') }}
              className="h-8 px-3 rounded-xl border border-pln-border text-xs text-gray-600 hover:bg-pln-surface transition-colors">
              Batal
            </button>
            <button
              type="button"
              onClick={addTemplate}
              disabled={!(newGi || filterGi)}
              className="h-8 px-4 rounded-xl bg-pln-blue text-white text-xs font-semibold hover:bg-pln-blue-dark disabled:opacity-40 transition-colors"
            >
              Buat Template
            </button>
          </div>
        </div>
      )}

      {/* Template list */}
      <div className="space-y-3">
        {visibleTemplates.length === 0 && (
          <div className="card text-center py-12 text-gray-400 text-sm">
            {filterGi
              ? `Belum ada template untuk ${filterGi}.`
              : 'Belum ada template. Klik "+ Tambah Template" untuk mulai.'}
          </div>
        )}

        {visibleTemplates.map(t => {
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
                    {editGiId === t.id ? (
                      <select autoFocus value={t.gi}
                        onClick={e => e.stopPropagation()}
                        onChange={e => updateTemplate(t.id, { gi: e.target.value })}
                        className="h-7 text-xs px-1.5 border border-pln-blue rounded bg-white focus:outline-none focus:ring-1 focus:ring-pln-blue">
                        {gisInUltg.map(g => <option key={g} value={g}>{g}</option>)}
                      </select>
                    ) : (
                      <span className="text-xs text-gray-500 flex-shrink-0">{t.gi || '—'}</span>
                    )}
                    {t.nama && (
                      <>
                        <span className="text-gray-300">·</span>
                        <span className="text-sm font-semibold text-gray-800 truncate">{t.nama}</span>
                      </>
                    )}
                    {!t.nama && (
                      <span className="text-sm text-gray-400 italic truncate">Belum diberi nama</span>
                    )}
                  </div>
                </button>

                <span className="text-xs text-gray-400 flex-shrink-0">{t.steps.length} step</span>

                {editGiId === t.id ? (
                  <button type="button" onClick={() => setEditGiId(null)}
                    className="h-7 w-7 flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors" title="Selesai ubah GI">
                    <Check className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button type="button" onClick={() => { setEditGiId(t.id); setExpanded(prev => new Set([...prev, t.id])) }}
                    className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-pln-blue/10 hover:text-pln-blue transition-colors" title="Edit GI / template">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}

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

              {isOpen && (
                <div className="px-4 pt-3 pb-0">
                  <input
                    value={t.nama}
                    onChange={e => {
                      updateTemplate(t.id, { nama: e.target.value })
                      // Hapus saran lama saat judul berubah lagi
                      setPrefillReady(prev => { const n = new Set(prev); n.delete(t.id); return n })
                    }}
                    onBlur={e => checkPrefill(t.id, e.target.value, t.steps.length)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        checkPrefill(t.id, t.nama, t.steps.length)
                      }
                    }}
                    placeholder="Nama template, e.g. TL Bay 150 kV SUTT Waru"
                    className="h-10 w-full rounded-xl border border-pln-border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                  />
                  {(() => {
                    if (!prefillReady.has(t.id) || t.steps.length > 0) return null
                    const pf = prefillFor(t.nama)
                    if (!pf) return null
                    return (
                      <button type="button"
                        onClick={() => {
                          updateTemplate(t.id, { steps: pf.langkah.map(l => makeStep(l)) })
                          setPrefillReady(prev => { const n = new Set(prev); n.delete(t.id); return n })
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-pln-blue/10 border border-pln-blue/20 text-pln-blue text-xs font-semibold hover:bg-pln-blue/20 transition-colors">
                        <Plus className="h-3.5 w-3.5" /> Isi langkah otomatis ({pf.jenis})
                      </button>
                    )
                  })()}
                </div>
              )}

              {/* Steps */}
              {isOpen && (
                <div className="px-4 pb-4 pt-3 space-y-2">
                  <div className="text-xs text-gray-400 bg-pln-surface rounded-xl px-3 py-2 border border-pln-border">
                    Isi urutan langkah untuk <strong>Pembebasan</strong> (semua 🟢 Lepas).
                    Penormalan = urutan dibalik + semua 🔴 Masuk otomatis.
                  </div>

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

                      <span className="text-sm flex-shrink-0 w-6 text-center text-gray-400">{idx + 1}.</span>

                      <input
                        value={step.namaAlat}
                        onChange={e => updateStep(t.id, step.id, { namaAlat: e.target.value })}
                        placeholder="Nama alat, e.g. PMS Bus A PHT 150KV JEMBER#1"
                        className="flex-1 h-8 rounded-xl border border-pln-border px-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                      />

                      <span className="flex-shrink-0 text-xs text-green-700 font-semibold bg-green-50 border border-green-200 rounded-lg px-2 h-7 flex items-center">
                        🟢 Lepas
                      </span>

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

              {/* Arus Nominal — hanya untuk TL Bay / TR Bay */}
              {isOpen && isBayTemplate(t.nama) && (
                <div className="px-4 pb-4 pt-0 space-y-2 border-t border-pln-border/60 mt-0">
                  <div className="flex items-center justify-between pt-3">
                    <p className="text-xs font-semibold text-amber-700">
                      ⚡ Arus Nominal per Nomor
                    </p>
                    <button type="button" onClick={() => addNomor(t.id)}
                      className="flex items-center gap-1 h-6 px-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold hover:bg-amber-100 transition-colors">
                      <Plus className="h-3 w-3" /> Tambah
                    </button>
                  </div>

                  {(t.arusNominals ?? []).length === 0 && (
                    <p className="text-xs text-gray-400 text-center py-1.5">
                      Belum ada data. Klik <span className="font-semibold">+ Tambah</span> untuk isi arus nominal per nomor.
                    </p>
                  )}

                  {(t.arusNominals ?? []).map((an, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 flex-shrink-0 w-5 text-right">{idx + 1}.</span>
                      <input
                        value={an.nomor}
                        onChange={e => updateNomor(t.id, idx, { nomor: e.target.value })}
                        placeholder="mis. 1"
                        className="w-20 h-8 rounded-xl border border-pln-border bg-white px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-400 transition-colors flex-shrink-0"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={an.nilai}
                        onChange={e => updateNomor(t.id, idx, { nilai: e.target.value })}
                        placeholder="Arus Nominal (A)"
                        className="flex-1 h-8 rounded-xl border border-pln-border bg-white px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-400 transition-colors"
                      />
                      <span className="text-xs text-gray-400 flex-shrink-0">A</span>
                      <button type="button" onClick={() => deleteNomor(t.id, idx)}
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors flex-shrink-0">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Sticky save bar */}
      <div className="sticky bottom-4 lg:bottom-0 flex justify-end gap-2 pt-2 pb-2 border-t border-pln-border bg-pln-surface/80 backdrop-blur rounded-xl px-4">
        <button type="button" onClick={handleSave} disabled={saving}
          className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark flex items-center gap-2 transition-colors disabled:opacity-60">
          {saved
            ? <><CheckCircle2 className="h-4 w-4" /> Tersimpan!</>
            : saving
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Menyimpan...</>
            : <><Save className="h-4 w-4" /> Simpan Template</>}
        </button>
      </div>
      </>)}
    </div>
  )
}
