import React, { useState } from 'react'
import { Plus, Trash2, RotateCcw, Save, ChevronDown, ChevronRight, Loader2, CheckCircle2 } from 'lucide-react'
import { Button } from './ui/Button'
import type { DataMaster } from '../types'
import { DEFAULT_DATA_MASTER, resetDataMaster } from '../lib/data-master'

interface DataMasterPageProps {
  data: DataMaster
  onSave: (data: DataMaster) => void | Promise<void>
}

type StringArrayKey = Exclude<keyof DataMaster, 'manuverTemplates' | 'arusNominalPenghantar'>

const FIELD_LABELS: Record<StringArrayKey, string> = {
  jenisGangguan: 'Jenis Gangguan',
  tujuan: 'Tujuan (Yth.)',
  dispatcher: 'Dispatcher',
  indikasi: 'Indikasi',
  lokasi: 'Lokasi Laporan',
  tipeJaringan: 'Tipe Jaringan',
  uptUltg: 'UPT - ULTG',
  jenisAset: 'Jenis Aset',
  statusGangguan: 'Status Gangguan',
  ttd: 'TTD (Penanda Tangan)',
  cc: 'CC (Penerima Tembusan)',
}

export const DataMasterPage: React.FC<DataMasterPageProps> = ({ data, onSave }) => {
  const [local, setLocal] = useState<DataMaster>(data)
  const [expanded, setExpanded] = useState<Set<StringArrayKey>>(new Set(['jenisGangguan']))
  const [newItems, setNewItems] = useState<Partial<Record<StringArrayKey, string>>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const toggleExpand = (key: StringArrayKey) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const addItem = (key: StringArrayKey) => {
    const val = newItems[key]?.trim()
    if (!val) return
    const arr = local[key] as string[]
    if (arr.includes(val)) return
    setLocal(prev => ({ ...prev, [key]: [...(prev[key] as string[]), val] }))
    setNewItems(prev => ({ ...prev, [key]: '' }))
  }

  const removeItem = (key: StringArrayKey, item: string) => {
    setLocal(prev => ({ ...prev, [key]: (prev[key] as string[]).filter(i => i !== item) }))
  }

  const handleReset = () => {
    if (window.confirm('Reset semua Data Master ke nilai default?')) {
      resetDataMaster()
      setLocal(DEFAULT_DATA_MASTER)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    await onSave(local)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">

      {/* Page action bar */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-gray-400">Kustomisasi pilihan dropdown di seluruh form aplikasi</p>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={handleReset} className="text-red-500 hover:bg-red-50">
            Reset
          </Button>
          <Button
            variant="primary" size="sm"
            icon={saved
              ? <CheckCircle2 className="h-3.5 w-3.5" />
              : saving
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Save className="h-3.5 w-3.5" />}
            disabled={saving}
            onClick={handleSave}
            className={saved ? '!bg-emerald-500 !border-emerald-500' : ''}>
            {saved ? 'Tersimpan!' : saving ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </div>
      </div>

      {/* Accordion list */}
      <div className="space-y-2">
        {(Object.keys(FIELD_LABELS) as StringArrayKey[]).map(key => (
          <div key={key} className="border border-pln-border rounded-xl overflow-hidden">
            <button
              type="button"
              className="w-full flex items-center justify-between px-4 py-3 bg-pln-surface hover:bg-gray-50 transition-colors"
              onClick={() => toggleExpand(key)}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-800">{FIELD_LABELS[key]}</span>
                <span className="text-xs text-gray-400 bg-gray-200 px-1.5 py-0.5 rounded-full">
                  {(local[key] as string[]).length}
                </span>
              </div>
              {expanded.has(key)
                ? <ChevronDown className="h-4 w-4 text-gray-400" />
                : <ChevronRight className="h-4 w-4 text-gray-400" />}
            </button>

            {expanded.has(key) && (
              <div className="px-4 pb-3 pt-2 space-y-2 bg-white">
                <div className="flex flex-wrap gap-2">
                  {(local[key] as string[]).map(item => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 bg-white border border-pln-border text-sm text-gray-700 px-2.5 py-1 rounded-lg"
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() => removeItem(key, item)}
                        className="text-gray-300 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {(local[key] as string[]).length === 0 && (
                    <p className="text-xs text-gray-400 py-1">Belum ada item. Tambahkan di bawah.</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={`Tambah ${FIELD_LABELS[key]}...`}
                    value={newItems[key] ?? ''}
                    onChange={e => setNewItems(prev => ({ ...prev, [key]: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addItem(key))}
                    className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                  />
                  <button
                    type="button"
                    onClick={() => addItem(key)}
                    className="h-9 px-3 bg-pln-blue text-white rounded-lg text-sm hover:bg-pln-blue-dark transition-colors flex items-center gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Bottom save bar */}
      <div className="sticky bottom-4 lg:bottom-0 flex justify-end gap-2 pt-2 pb-2 border-t border-pln-border bg-pln-surface/80 backdrop-blur rounded-xl px-4">
        <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={handleReset} className="text-red-500 hover:bg-red-50">
          Reset Default
        </Button>
        <Button
          variant="primary" size="sm"
          icon={saved
            ? <CheckCircle2 className="h-3.5 w-3.5" />
            : saving
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : <Save className="h-3.5 w-3.5" />}
          disabled={saving}
          onClick={handleSave}
          className={saved ? '!bg-emerald-500 !border-emerald-500' : ''}>
          {saved ? 'Tersimpan!' : saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </Button>
      </div>
    </div>
  )
}
