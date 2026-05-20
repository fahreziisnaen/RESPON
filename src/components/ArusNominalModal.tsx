import { useState, useMemo } from 'react'
import { X, Plus, Trash2, Download, Save, Loader2 } from 'lucide-react'
import type { DataMaster, ArusNominalItem } from '../types'

interface Props {
  data: DataMaster
  onSave: (data: DataMaster) => void
  onClose: () => void
}

const inputCls = 'w-full border border-pln-border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue bg-white'

export function ArusNominalModal({ data, onSave, onClose }: Props) {
  const [items, setItems] = useState<ArusNominalItem[]>(data.arusNominalPenghantar ?? [])
  const [filterGi, setFilterGi] = useState(data.lokasi[0] ?? '')
  const [saving, setSaving] = useState(false)

  const giOptions = data.lokasi

  const filtered = useMemo(
    () => items.filter(it => !filterGi || it.gi === filterGi),
    [items, filterGi],
  )

  const addItem = () => {
    setItems(prev => [...prev, { id: crypto.randomUUID(), gi: filterGi, nama: '', arusNominal: '' }])
  }

  const removeItem = (id: string) => setItems(prev => prev.filter(it => it.id !== id))

  const updateItem = (id: string, patch: Partial<ArusNominalItem>) =>
    setItems(prev => prev.map(it => it.id === id ? { ...it, ...patch } : it))

  const importFromTemplate = () => {
    const templates = data.manuverTemplates.filter(t => !filterGi || t.gi === filterGi)
    const existingNames = new Set(items.filter(it => it.gi === filterGi).map(it => it.nama))
    const toAdd: ArusNominalItem[] = []
    for (const t of templates) {
      for (const step of t.steps) {
        const name = step.namaAlat.trim()
        if (name && !existingNames.has(name)) {
          existingNames.add(name)
          toAdd.push({ id: crypto.randomUUID(), gi: filterGi, nama: name, arusNominal: '' })
        }
      }
    }
    if (toAdd.length === 0) return
    setItems(prev => [...prev, ...toAdd])
  }

  const handleSave = async () => {
    setSaving(true)
    await onSave({ ...data, arusNominalPenghantar: items })
    setSaving(false)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-pln-border">
          <div>
            <h2 className="text-base font-bold text-gray-900">Data Master Arus Nominal Penghantar</h2>
            <p className="text-xs text-gray-500 mt-0.5">Digunakan untuk kalkulasi Beban (%) otomatis di Jurnal Beban</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-3 border-b border-pln-border flex flex-wrap items-center gap-2">
          <select
            className="border border-pln-border rounded-lg px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30"
            value={filterGi}
            onChange={e => setFilterGi(e.target.value)}
          >
            <option value="">Semua GI</option>
            {giOptions.map(gi => <option key={gi} value={gi}>{gi}</option>)}
          </select>

          <button
            type="button"
            onClick={importFromTemplate}
            disabled={!filterGi}
            className="flex items-center gap-1.5 px-3 h-8 rounded-lg border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            title="Import nama alat dari template manuver GI yang dipilih"
          >
            <Download className="h-3.5 w-3.5" /> Import dari Template Manuver
          </button>

          <button
            type="button"
            onClick={addItem}
            className="flex items-center gap-1.5 px-3 h-8 rounded-lg bg-pln-blue text-white text-xs font-semibold hover:bg-pln-blue-dark transition-colors ml-auto"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah
          </button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {filtered.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">
              Belum ada data. Tambah manual atau import dari Template Manuver.
            </p>
          ) : (
            <>
              {/* Desktop: table layout */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold text-gray-500 border-b border-pln-border">
                      <th className="pb-2 w-8">#</th>
                      {!filterGi && <th className="pb-2 pr-2">GI</th>}
                      <th className="pb-2 pr-2">Nama Bay / Penghantar</th>
                      <th className="pb-2 pr-2 w-32">Arus Nominal (A)</th>
                      <th className="pb-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pln-border/50">
                    {filtered.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-1.5 pr-2 text-xs text-gray-400">{idx + 1}</td>
                        {!filterGi && (
                          <td className="py-1.5 pr-2">
                            <select className={inputCls} value={it.gi}
                              onChange={e => updateItem(it.id, { gi: e.target.value })}>
                              <option value="">-- GI --</option>
                              {giOptions.map(gi => <option key={gi} value={gi}>{gi}</option>)}
                            </select>
                          </td>
                        )}
                        <td className="py-1.5 pr-2">
                          <input className={inputCls} placeholder="Nama bay / penghantar"
                            value={it.nama} onChange={e => updateItem(it.id, { nama: e.target.value })} />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input type="number" step="0.01" min="0" className={inputCls} placeholder="0"
                            value={it.arusNominal} onChange={e => updateItem(it.id, { arusNominal: e.target.value })} />
                        </td>
                        <td className="py-1.5">
                          <button type="button" onClick={() => removeItem(it.id)}
                            className="h-7 w-7 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: card layout */}
              <div className="sm:hidden space-y-3">
                {filtered.map((it, idx) => (
                  <div key={it.id} className="border border-pln-border rounded-xl p-3 bg-gray-50/60">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-gray-400">#{idx + 1}</span>
                      <button type="button" onClick={() => removeItem(it.id)}
                        className="h-7 w-7 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {!filterGi && (
                      <div className="mb-2">
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">GI</label>
                        <select className={inputCls} value={it.gi}
                          onChange={e => updateItem(it.id, { gi: e.target.value })}>
                          <option value="">-- GI --</option>
                          {giOptions.map(gi => <option key={gi} value={gi}>{gi}</option>)}
                        </select>
                      </div>
                    )}
                    <div className="mb-2">
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Nama Bay / Penghantar</label>
                      <input className={inputCls} placeholder="Nama bay / penghantar"
                        value={it.nama} onChange={e => updateItem(it.id, { nama: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Arus Nominal (A)</label>
                      <input type="number" step="0.01" min="0" className={inputCls} placeholder="0"
                        value={it.arusNominal} onChange={e => updateItem(it.id, { arusNominal: e.target.value })} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-pln-border flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-9 rounded-xl border border-pln-border text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 h-9 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors disabled:opacity-60 flex items-center gap-2"
          >
            {saving
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Menyimpan...</>
              : <><Save className="h-3.5 w-3.5" /> Simpan</>}
          </button>
        </div>
      </div>
    </div>
  )
}
