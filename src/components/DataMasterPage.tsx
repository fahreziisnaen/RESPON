import React, { useState } from 'react'
import { Plus, Trash2, RotateCcw, Save, ChevronDown, ChevronRight, Loader2, CheckCircle2, ExternalLink } from 'lucide-react'
import { Button } from './ui/Button'
import type { DataMaster } from '../types'
import { DEFAULT_DATA_MASTER, resetDataMaster } from '../lib/data-master'

interface DataMasterPageProps {
  data: DataMaster
  onSave: (data: DataMaster) => void | Promise<void>
}

type StringArrayKey = Exclude<keyof DataMaster, 'manuverTemplates' | 'arusNominalPenghantar' | 'infoBanner'>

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

      {/* Info Banner */}
      <div className="border border-pln-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-pln-surface">
          <span className="text-sm font-medium text-gray-800">Info Banner Dashboard</span>
          <label className="flex items-center gap-2 cursor-pointer">
            <span className="text-xs text-gray-500">Tampilkan</span>
            <div className="relative">
              <input
                type="checkbox"
                className="sr-only"
                checked={local.infoBanner?.aktif ?? false}
                onChange={e => setLocal(prev => ({
                  ...prev,
                  infoBanner: { ...(prev.infoBanner ?? { judul: '', deskripsi: '', url: '' }), aktif: e.target.checked },
                }))}
              />
              <div className={['w-9 h-5 rounded-full transition-colors', local.infoBanner?.aktif ? 'bg-pln-blue' : 'bg-gray-300'].join(' ')} />
              <div className={['absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform', local.infoBanner?.aktif ? 'translate-x-4' : ''].join(' ')} />
            </div>
          </label>
        </div>
        <div className="px-4 pb-4 pt-3 space-y-3 bg-white">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Judul</label>
            <input
              type="text"
              placeholder="cth: SIAGA RAFI 2026"
              value={local.infoBanner?.judul ?? ''}
              onChange={e => setLocal(prev => ({
                ...prev,
                infoBanner: { ...(prev.infoBanner ?? { deskripsi: '', url: '', aktif: false }), judul: e.target.value },
              }))}
              className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">Deskripsi</label>
            <input
              type="text"
              placeholder="cth: 12 Mar 2026 — 31 Mar 2026"
              value={local.infoBanner?.deskripsi ?? ''}
              onChange={e => setLocal(prev => ({
                ...prev,
                infoBanner: { ...(prev.infoBanner ?? { judul: '', url: '', aktif: false }), deskripsi: e.target.value },
              }))}
              className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">URL (opsional)</label>
            <input
              type="url"
              placeholder="https://..."
              value={local.infoBanner?.url ?? ''}
              onChange={e => setLocal(prev => ({
                ...prev,
                infoBanner: { ...(prev.infoBanner ?? { judul: '', deskripsi: '', aktif: false }), url: e.target.value },
              }))}
              className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
            />
          </div>
          {local.infoBanner?.judul && (
            <div className="mt-1">
              <p className="text-xs font-medium text-gray-500 mb-1.5">Preview:</p>
              <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-3">
                <div className="h-8 w-8 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                  <span className="text-base">⚠️</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-amber-900 truncate">{local.infoBanner.judul}</p>
                  {local.infoBanner.deskripsi && <p className="text-xs text-amber-700 truncate">{local.infoBanner.deskripsi}</p>}
                </div>
                {local.infoBanner.url && <ExternalLink className="h-4 w-4 text-amber-500 flex-shrink-0" />}
              </div>
            </div>
          )}
        </div>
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
