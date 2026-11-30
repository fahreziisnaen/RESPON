import React, { useState, useEffect, useMemo } from 'react'
import { Plus, Trash2, RotateCcw, Save, ChevronDown, ChevronRight, Loader2, CheckCircle2, ExternalLink, Building2, CopyPlus, Pencil, Check, X, Search } from 'lucide-react'
import { Button } from './ui/Button'
import type { DataMaster, Hierarki, ReportThresholds } from '../types'
import { DEFAULT_DATA_MASTER, resetDataMaster } from '../lib/data-master'
import { DEFAULT_THRESHOLDS, mergeThresholds } from '../lib/reports/thresholds'
import { fetchDataMasterScoped, putDataMasterScoped, copyDataMaster } from '../lib/settings-api'

interface DataMasterPageProps {
  data: DataMaster
  onSave: (data: DataMaster) => void | Promise<void>
  token?: string
}

type StringArrayKey = Exclude<keyof DataMaster, 'manuverTemplates' | 'arusNominalPenghantar' | 'infoBanner' | 'hierarki' | 'hierarkiBackup' | 'reportThresholds' | 'uptPdkb'>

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

export const DataMasterPage: React.FC<DataMasterPageProps> = ({ data, onSave, token }) => {
  const [local, setLocal] = useState<DataMaster>(data)
  const [expanded, setExpanded] = useState<Set<StringArrayKey>>(new Set(['jenisGangguan']))
  const [showThreshold, setShowThreshold] = useState(false)
  const [newItems, setNewItems] = useState<Partial<Record<StringArrayKey, string>>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // Daftar akun (untuk blokir hapus hierarki yang masih dipakai user)
  const [accounts, setAccounts] = useState<{ gi: string; ultg: string }[]>([])
  useEffect(() => {
    if (!token) return
    fetch('/api/users', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : [])
      .then((rows: { gi?: string; ultg?: string }[]) =>
        setAccounts(rows.map(u => ({ gi: u.gi ?? '', ultg: u.ultg ?? '' }))))
      .catch(() => { /* abaikan; blokir berbasis hierarki tetap jalan */ })
  }, [token])

  // Apakah UPT / ULTG / PDKB / GI dipakai oleh akun user?
  const uptUsedByUser = (upt: string) =>
    accounts.some(a => a.ultg.split(',').some(s => s.trim() === upt || s.trim().startsWith(`${upt} - `)))
  const ultgUsedByUser = (upt: string, ultg: string) =>
    accounts.some(a => a.ultg.split(',').map(s => s.trim()).includes(`${upt} - ${ultg}`))
  const pdkbUsedByUser = (upt: string, pdkb: string) =>
    accounts.some(a => a.ultg.split(',').map(s => s.trim()).includes(`${upt} - ${pdkb}`))
  const giUsedByUser = (gi: string) =>
    accounts.some(a => a.gi.split(',').map(s => s.trim()).includes(gi))

  // Scope Data Master: '' = Global Default, selain itu = nama UPT
  const [scope, setScope] = useState('')
  const [scopeLoading, setScopeLoading] = useState(false)
  const [copying, setCopying] = useState(false)
  const availableUpts: string[] = local.hierarki?.upt ?? []

  // Ganti scope → ambil data master scope tsb dari server
  const changeScope = async (next: string) => {
    if (next === scope) return
    setScopeLoading(true)
    try {
      const dm = await fetchDataMasterScoped<DataMaster>(next, token)
      setScope(next)
      setLocal({ ...DEFAULT_DATA_MASTER, ...(dm ?? {}) })
    } finally {
      setScopeLoading(false)
    }
  }

  // Salin seluruh Data Master dari Global ke scope UPT aktif
  const handleCopyFromGlobal = async () => {
    if (!scope || copying) return
    if (!window.confirm(`Salin semua Data Master dari Global Default ke "${scope}"? Data ${scope} yang ada akan ditimpa.`)) return
    setCopying(true)
    try {
      const { ok } = await copyDataMaster('', scope, token)
      if (ok) {
        const dm = await fetchDataMasterScoped<DataMaster>(scope, token)
        setLocal({ ...DEFAULT_DATA_MASTER, ...(dm ?? {}) })
        setSaved(true); setTimeout(() => setSaved(false), 2500)
      }
    } finally {
      setCopying(false)
    }
  }

  // ── Hierarki UPT → ULTG / PDKB → GI ───────────────────────
  const hierarki: Hierarki = {
    upt: local.hierarki?.upt ?? [],
    ultg: local.hierarki?.ultg ?? [],
    pdkb: local.hierarki?.pdkb ?? [],
    gi: local.hierarki?.gi ?? [],
  }
  const setHierarki = (h: Hierarki) => setLocal(prev => ({ ...prev, hierarki: h }))
  const [newUpt, setNewUpt] = useState('')
  const [newUltgNama, setNewUltgNama] = useState('')
  const [newUltgUpt, setNewUltgUpt] = useState('')
  const [newPdkbNama, setNewPdkbNama] = useState('')
  const [newPdkbUpt, setNewPdkbUpt] = useState('')
  const [newGiNama, setNewGiNama] = useState('')
  const [newGiUltgIdx, setNewGiUltgIdx] = useState('')
  const [selectedUltgFilter, setSelectedUltgFilter] = useState('')
  const [giSearch, setGiSearch] = useState('')

  // Hitung jumlah GI per ULTG
  const giCountByUltg = useMemo(() => {
    const map: Record<string, number> = {}
    for (const g of hierarki.gi) {
      const k = `${g.upt} - ${g.ultg}`
      map[k] = (map[k] || 0) + 1
    }
    return map
  }, [hierarki.gi])

  // GI yang ditampilkan berdasarkan filter ULTG dan pencarian
  const displayedGis = useMemo(() => {
    return hierarki.gi
      .map((g, originalIndex) => ({ ...g, originalIndex }))
      .filter(g => {
        if (selectedUltgFilter && `${g.upt} - ${g.ultg}` !== selectedUltgFilter) return false
        if (giSearch.trim() && !g.nama.toLowerCase().includes(giSearch.trim().toLowerCase())) return false
        return true
      })
  }, [hierarki.gi, selectedUltgFilter, giSearch])

  // Edit inline hierarki: simpan key/index yang sedang diedit + nilai sementara
  const [editUpt, setEditUpt] = useState<{ old: string; val: string } | null>(null)
  const [editUltg, setEditUltg] = useState<{ idx: number; val: string } | null>(null)
  const [editPdkb, setEditPdkb] = useState<{ idx: number; val: string } | null>(null)
  const [editGi, setEditGi] = useState<{ idx: number; val: string } | null>(null)

  // Rename UPT (cascade ke ultg, pdkb & gi)
  const saveEditUpt = () => {
    if (!editUpt) return
    const val = editUpt.val.trim()
    if (!val || val === editUpt.old) { setEditUpt(null); return }
    if (hierarki.upt.includes(val)) { window.alert('Nama UPT sudah ada.'); return }
    setHierarki({
      upt:  hierarki.upt.map(u => u === editUpt.old ? val : u),
      ultg: hierarki.ultg.map(u => u.upt === editUpt.old ? { ...u, upt: val } : u),
      pdkb: (hierarki.pdkb ?? []).map(p => p.upt === editUpt.old ? { ...p, upt: val } : p),
      gi:   hierarki.gi.map(g => g.upt === editUpt.old ? { ...g, upt: val } : g),
    })
    setEditUpt(null)
  }
  // Rename ULTG (cascade ke gi)
  const saveEditUltg = () => {
    if (!editUltg) return
    const target = hierarki.ultg[editUltg.idx]
    const val = editUltg.val.trim()
    if (!target || !val || val === target.nama) { setEditUltg(null); return }
    if (hierarki.ultg.some((u, i) => i !== editUltg.idx && u.nama === val && u.upt === target.upt)) {
      window.alert('ULTG dengan nama itu sudah ada di UPT ini.'); return
    }
    const oldKey = `${target.upt} - ${target.nama}`
    const newKey = `${target.upt} - ${val}`
    if (selectedUltgFilter === oldKey) setSelectedUltgFilter(newKey)
    setHierarki({
      ...hierarki,
      ultg: hierarki.ultg.map((u, i) => i === editUltg.idx ? { ...u, nama: val } : u),
      gi:   hierarki.gi.map(g => (g.upt === target.upt && g.ultg === target.nama) ? { ...g, ultg: val } : g),
    })
    setEditUltg(null)
  }
  // Rename GI
  const saveEditGi = () => {
    if (!editGi) return
    const target = hierarki.gi[editGi.idx]
    const val = editGi.val.trim()
    if (!target || !val || val === target.nama) { setEditGi(null); return }
    if (hierarki.gi.some((g, i) => i !== editGi.idx && g.nama === val)) {
      window.alert('Nama GI sudah ada.'); return
    }
    setHierarki({ ...hierarki, gi: hierarki.gi.map((g, i) => i === editGi.idx ? { ...g, nama: val } : g) })
    setEditGi(null)
  }

  const addUpt = () => {
    const v = newUpt.trim()
    if (!v || hierarki.upt.includes(v)) return
    setHierarki({ ...hierarki, upt: [...hierarki.upt, v] })
    setNewUpt('')
  }
  const removeUpt = (u: string) => {
    const nUltg = hierarki.ultg.filter(x => x.upt === u).length
    const nPdkb = (hierarki.pdkb ?? []).filter(x => x.upt === u).length
    if (nUltg > 0 || nPdkb > 0) {
      window.alert(`Tidak bisa hapus UPT "${u}".\n\nMasih ada ${nUltg} ULTG dan ${nPdkb} PDKB di bawahnya. Hapus dulu semua ULTG/PDKB-nya.`)
      return
    }
    if (uptUsedByUser(u)) {
      window.alert(`Tidak bisa hapus UPT "${u}".\n\nMasih ada akun user yang terikat ke UPT ini. Pindahkan/hapus akunnya dulu.`)
      return
    }
    if (!window.confirm(`Hapus UPT "${u}"? Data Master khusus UPT ini juga akan ikut terhapus saat disimpan.`)) return
    setHierarki({ ...hierarki, upt: hierarki.upt.filter(x => x !== u) })
  }
  const addPdkb = () => {
    const nama = newPdkbNama.trim()
    if (!nama || !newPdkbUpt) return
    const list = hierarki.pdkb ?? []
    if (list.some(p => p.nama.toLowerCase() === nama.toLowerCase() && p.upt === newPdkbUpt)) return
    setHierarki({ ...hierarki, pdkb: [...list, { nama, upt: newPdkbUpt }] })
    setNewPdkbNama(''); setNewPdkbUpt('')
  }
  const saveEditPdkb = () => {
    if (!editPdkb) return
    const list = hierarki.pdkb ?? []
    const target = list[editPdkb.idx]
    const val = editPdkb.val.trim()
    if (!target || !val || val === target.nama) { setEditPdkb(null); return }
    if (list.some((p, i) => i !== editPdkb.idx && p.nama.toLowerCase() === val.toLowerCase() && p.upt === target.upt)) {
      window.alert('PDKB dengan nama itu sudah ada di UPT ini.'); return
    }
    setHierarki({
      ...hierarki,
      pdkb: list.map((p, i) => i === editPdkb.idx ? { ...p, nama: val } : p),
    })
    setEditPdkb(null)
  }
  const removePdkb = (p: { nama: string; upt: string }) => {
    if (pdkbUsedByUser(p.upt, p.nama)) {
      window.alert(`Tidak bisa hapus PDKB "${p.nama}".\n\nMasih ada akun Admin PDKB yang terikat ke unit ini. Pindahkan/hapus akunnya dulu.`)
      return
    }
    if (!window.confirm(`Hapus PDKB "${p.nama}" (${p.upt})?`)) return
    setHierarki({
      ...hierarki,
      pdkb: (hierarki.pdkb ?? []).filter(x => !(x.nama === p.nama && x.upt === p.upt)),
    })
  }
  const addUltg = () => {
    const nama = newUltgNama.trim()
    if (!nama || !newUltgUpt) return
    if (hierarki.ultg.some(u => u.nama === nama && u.upt === newUltgUpt)) return
    setHierarki({ ...hierarki, ultg: [...hierarki.ultg, { nama, upt: newUltgUpt }] })
    setNewUltgNama(''); setNewUltgUpt('')
  }
  const removeUltg = (u: { nama: string; upt: string }) => {
    const nGi = hierarki.gi.filter(g => g.upt === u.upt && g.ultg === u.nama).length
    if (nGi > 0) {
      window.alert(`Tidak bisa hapus ULTG "${u.nama}".\n\nMasih ada ${nGi} GI di bawahnya. Hapus dulu semua GI-nya.`)
      return
    }
    if (ultgUsedByUser(u.upt, u.nama)) {
      window.alert(`Tidak bisa hapus ULTG "${u.nama}".\n\nMasih ada akun user yang terikat ke ULTG ini. Pindahkan/hapus akunnya dulu.`)
      return
    }
    if (!window.confirm(`Hapus ULTG "${u.nama}" (${u.upt})?`)) return
    const key = `${u.upt} - ${u.nama}`
    if (selectedUltgFilter === key) setSelectedUltgFilter('')
    setHierarki({
      ...hierarki,
      ultg: hierarki.ultg.filter(x => !(x.nama === u.nama && x.upt === u.upt)),
    })
  }
  const addGi = () => {
    const nama = newGiNama.trim()
    const parent = hierarki.ultg[Number(newGiUltgIdx)]
    if (!nama || !parent) return
    if (hierarki.gi.some(g => g.nama.toLowerCase() === nama.toLowerCase())) {
      window.alert(`Nama GI "${nama}" sudah ada.`)
      return
    }
    setHierarki({ ...hierarki, gi: [...hierarki.gi, { nama, upt: parent.upt, ultg: parent.nama }] })
    setNewGiNama('')
  }
  const removeGi = (nama: string) => {
    if (giUsedByUser(nama)) {
      window.alert(`Tidak bisa hapus GI "${nama}".\n\nMasih ada akun user yang terikat ke GI ini. Pindahkan/hapus akunnya dulu.`)
      return
    }
    const nTmpl = (local.manuverTemplates ?? []).filter(t => t.gi === nama).length
    const detail = nTmpl ? ` Template manuver GI ini (${nTmpl}) juga akan terhapus saat disimpan.` : ''
    if (!window.confirm(`Hapus GI "${nama}"?${detail}`)) return
    setHierarki({ ...hierarki, gi: hierarki.gi.filter(g => g.nama !== nama) })
  }

  // ── Threshold Report ──────────────────────────────────────
  const thr: ReportThresholds = mergeThresholds(local.reportThresholds)
  const thrUpd = (group: keyof ReportThresholds, field: string, val: number) => {
    const base = mergeThresholds(local.reportThresholds)
    setLocal(prev => ({
      ...prev,
      reportThresholds: { ...base, [group]: { ...(base[group] as Record<string, number>), [field]: val } },
    }))
  }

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

  const updateItemAt = (key: StringArrayKey, index: number, val: string) => {
    setLocal(prev => {
      const arr = [...(prev[key] as string[])]
      arr[index] = val
      return { ...prev, [key]: arr }
    })
  }

  const removeItemAt = (key: StringArrayKey, index: number) => {
    const item = (local[key] as string[])[index] ?? ''
    if (!window.confirm(`Hapus "${item || 'item ini'}"?`)) return
    setLocal(prev => ({ ...prev, [key]: (prev[key] as string[]).filter((_, i) => i !== index) }))
  }

  const handleReset = () => {
    if (window.confirm('Reset semua Data Master ke nilai default?')) {
      resetDataMaster()
      setLocal(DEFAULT_DATA_MASTER)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    // Derive lokasi, uptUltg & uptPdkb dari hierarki agar state frontend konsisten dgn backend
    const h = local.hierarki ?? { upt: [], ultg: [], pdkb: [], gi: [] }
    const synced: DataMaster = {
      ...local,
      lokasi:  h.gi.map(g => g.nama),
      uptUltg: h.ultg.map(u => `${u.upt} - ${u.nama}`),
      uptPdkb: (h.pdkb ?? []).map(p => `${p.upt} - ${p.nama}`),
    }
    setLocal(synced)
    if (scope === '') {
      // Global Default — sekalian update state aplikasi (forms superadmin pakai ini)
      await onSave(synced)
    } else {
      // Scope UPT tertentu — simpan langsung ke server tanpa menyentuh state global
      await putDataMasterScoped(synced, scope, token)
    }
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

      {/* Scope selector — Global Default vs per-UPT */}
      <div className="border border-pln-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-pln-surface flex items-center gap-2">
          <Building2 className="h-4 w-4 text-pln-blue flex-shrink-0" />
          <div className="flex-1">
            <span className="text-sm font-medium text-gray-800">Scope Data Master</span>
            <p className="text-[11px] text-gray-400 mt-0.5">Pilih cakupan: Global Default (dipakai superadmin & UPT baru) atau per-UPT.</p>
          </div>
          {scopeLoading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
        </div>
        <div className="px-4 pb-4 pt-3 space-y-3 bg-white">
          <select
            value={scope}
            onChange={e => changeScope(e.target.value)}
            disabled={scopeLoading || saving}
            className="w-full h-9 rounded-lg border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent disabled:opacity-50"
          >
            <option value="">🌐 Global Default</option>
            {availableUpts.map(u => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
          {scope !== '' && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-amber-700 flex-1">
                Mengedit <b>{scope}</b> (terpisah dari Global). Hierarki & Template Manuver tetap dikelola di Global.
              </p>
              <Button variant="outline" size="sm" icon={copying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CopyPlus className="h-3.5 w-3.5" />}
                onClick={handleCopyFromGlobal} disabled={copying || scopeLoading}>
                Salin dari Global
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Hierarki UPT → ULTG → GI — hanya di scope Global */}
      {scope === '' && (
      <div className="border border-pln-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-pln-surface flex items-center justify-between gap-2">
          <div>
            <span className="text-sm font-medium text-gray-800">Hierarki UPT → ULTG / PDKB → GI</span>
            <p className="text-[11px] text-gray-400 mt-0.5">Sumber data Lokasi GI, UPT-ULTG, dan UPT-PDKB. Atur struktur di sini.</p>
          </div>
          {local.hierarkiBackup && JSON.stringify(local.hierarkiBackup) !== JSON.stringify(hierarki) && (
            <Button variant="outline" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                if (window.confirm('Pulihkan Hierarki ke versi sebelumnya (sebelum perubahan terakhir disimpan)? Perubahan saat ini akan ditimpa. Tetap perlu klik Simpan untuk menyimpan.')) {
                  setHierarki(local.hierarkiBackup!)
                }
              }}
              className="flex-shrink-0">Pulihkan</Button>
          )}
        </div>
        <div className="px-4 pb-4 pt-3 space-y-4 bg-white">

          {/* UPT */}
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1.5">UPT</p>
            <div className="flex flex-wrap gap-2 mb-2">
              {hierarki.upt.map(u => (
                editUpt?.old === u ? (
                  <span key={u} className="inline-flex items-center gap-1 bg-white border border-pln-blue rounded-lg px-1.5 py-0.5">
                    <input autoFocus value={editUpt.val} onChange={e => setEditUpt({ old: u, val: e.target.value })}
                      onKeyDown={e => { if (e.key === 'Enter') saveEditUpt(); if (e.key === 'Escape') setEditUpt(null) }}
                      className="h-7 text-sm px-1.5 border border-pln-border rounded focus:outline-none focus:ring-1 focus:ring-pln-blue" />
                    <button type="button" onClick={saveEditUpt} className="text-emerald-600 hover:text-emerald-700"><Check className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setEditUpt(null)} className="text-gray-400 hover:text-gray-600"><X className="h-3.5 w-3.5" /></button>
                  </span>
                ) : (
                  <span key={u} className="inline-flex items-center gap-1.5 bg-pln-blue-50 border border-pln-blue-100 text-sm text-pln-blue px-2.5 py-1 rounded-lg">
                    {u}
                    <button type="button" onClick={() => setEditUpt({ old: u, val: u })} className="text-pln-blue/40 hover:text-pln-blue"><Pencil className="h-3 w-3" /></button>
                    <button type="button" onClick={() => removeUpt(u)} className="text-pln-blue/40 hover:text-red-500"><Trash2 className="h-3 w-3" /></button>
                  </span>
                )
              ))}
              {hierarki.upt.length === 0 && <p className="text-xs text-gray-400 py-1">Belum ada UPT.</p>}
            </div>
            <div className="flex gap-2">
              <input value={newUpt} onChange={e => setNewUpt(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addUpt())}
                placeholder="cth: UPT Surabaya"
                className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent" />
              <button type="button" onClick={addUpt} className="h-9 px-3 bg-pln-blue text-white rounded-lg text-sm hover:bg-pln-blue-dark flex items-center gap-1"><Plus className="h-3.5 w-3.5" /></button>
            </div>
          </div>

          {/* ULTG */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                ULTG ({hierarki.ultg.length})
              </p>
              <p className="text-[10px] text-gray-400 italic">Klik ULTG untuk memfilter daftar GI di bawah</p>
            </div>
            <div className="space-y-1.5 mb-2 max-h-56 overflow-y-auto pr-0.5">
              {hierarki.ultg.map((u, i) => {
                const k = `${u.upt} - ${u.nama}`
                const isSelected = selectedUltgFilter === k
                const count = giCountByUltg[k] || 0
                return (
                  <div
                    key={i}
                    onClick={() => {
                      setSelectedUltgFilter(prev => prev === k ? '' : k)
                      setNewGiUltgIdx(String(i))
                    }}
                    className={`flex items-center gap-2 border rounded-lg px-2.5 py-1.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-pln-blue-50/80 border-pln-blue ring-1 ring-pln-blue/20'
                        : 'bg-pln-surface border-pln-border hover:bg-slate-50'
                    }`}
                  >
                    {editUltg?.idx === i ? (
                      <div className="flex items-center gap-2 flex-1" onClick={e => e.stopPropagation()}>
                        <input
                          autoFocus
                          value={editUltg.val}
                          onChange={e => setEditUltg({ idx: i, val: e.target.value })}
                          onKeyDown={e => {
                            if (e.key === 'Enter') saveEditUltg()
                            if (e.key === 'Escape') setEditUltg(null)
                          }}
                          className="flex-1 h-8 text-sm px-2 border border-pln-border rounded focus:outline-none focus:ring-1 focus:ring-pln-blue"
                        />
                        <span className="text-xs text-gray-400 flex-shrink-0">({u.upt})</span>
                        <button type="button" onClick={saveEditUltg} className="text-emerald-600 hover:text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => setEditUltg(null)} className="text-gray-400 hover:text-gray-600">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className={`text-sm flex-1 ${isSelected ? 'text-pln-blue font-semibold' : 'text-gray-800'}`}>
                          {u.nama} <span className="text-xs text-gray-400 font-normal">({u.upt})</span>
                        </span>
                        <span className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                          isSelected ? 'bg-pln-blue text-white border-pln-blue font-bold' : 'bg-white border-slate-200 text-gray-500'
                        }`}>
                          {count} GI
                        </span>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation()
                            setEditUltg({ idx: i, val: u.nama })
                          }}
                          className="text-gray-300 hover:text-pln-blue"
                          title="Edit nama ULTG"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation()
                            removeUltg(u)
                          }}
                          className="text-gray-300 hover:text-red-500"
                          title="Hapus ULTG"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )
              })}
              {hierarki.ultg.length === 0 && <p className="text-xs text-gray-400 py-1">Belum ada ULTG.</p>}
            </div>
            <div className="flex gap-2">
              <input value={newUltgNama} onChange={e => setNewUltgNama(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addUltg())}
                placeholder="Nama ULTG (cth: ULTG Surabaya Selatan)"
                className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent" />
              <select value={newUltgUpt} onChange={e => setNewUltgUpt(e.target.value)}
                className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent max-w-[40%]">
                <option value="">— Induk UPT —</option>
                {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <button type="button" onClick={addUltg} disabled={!newUltgNama.trim() || !newUltgUpt}
                className="h-9 px-3 bg-pln-blue text-white rounded-lg text-sm hover:bg-pln-blue-dark disabled:opacity-40 flex items-center gap-1"><Plus className="h-3.5 w-3.5" /></button>
            </div>
          </div>

          {/* PDKB (selevel ULTG) */}
          <div className="pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                PDKB ({(hierarki.pdkb ?? []).length})
              </p>
              <p className="text-[10px] text-gray-400 italic">Unit PDKB selevel ULTG di bawah UPT (akses lintas seluruh GI se-UPT)</p>
            </div>
            <div className="space-y-1.5 mb-2 max-h-56 overflow-y-auto pr-0.5">
              {(hierarki.pdkb ?? []).map((p, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 border rounded-lg px-2.5 py-1.5 bg-pln-surface border-pln-border hover:bg-slate-50 transition-all"
                >
                  {editPdkb?.idx === i ? (
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        autoFocus
                        value={editPdkb.val}
                        onChange={e => setEditPdkb({ idx: i, val: e.target.value })}
                        onKeyDown={e => {
                          if (e.key === 'Enter') saveEditPdkb()
                          if (e.key === 'Escape') setEditPdkb(null)
                        }}
                        className="flex-1 h-8 text-sm px-2 border border-pln-border rounded focus:outline-none focus:ring-1 focus:ring-pln-blue"
                      />
                      <span className="text-xs text-gray-400 flex-shrink-0">({p.upt})</span>
                      <button type="button" onClick={saveEditPdkb} className="text-emerald-600 hover:text-emerald-700">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => setEditPdkb(null)} className="text-gray-400 hover:text-gray-600">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm flex-1 text-gray-800">
                        {p.nama} <span className="text-xs text-gray-400 font-normal">({p.upt})</span>
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                        Lintas GI Se-UPT
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditPdkb({ idx: i, val: p.nama })}
                        className="text-gray-300 hover:text-pln-blue"
                        title="Edit nama PDKB"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePdkb(p)}
                        className="text-gray-300 hover:text-red-500"
                        title="Hapus PDKB"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              ))}
              {(hierarki.pdkb ?? []).length === 0 && <p className="text-xs text-gray-400 py-1">Belum ada PDKB.</p>}
            </div>
            <div className="flex gap-2">
              <input value={newPdkbNama} onChange={e => setNewPdkbNama(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addPdkb())}
                placeholder="Nama PDKB (cth: PDKB Jaringan)"
                className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent" />
              <select value={newPdkbUpt} onChange={e => setNewPdkbUpt(e.target.value)}
                className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent max-w-[40%]">
                <option value="">— Induk UPT —</option>
                {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <button type="button" onClick={addPdkb} disabled={!newPdkbNama.trim() || !newPdkbUpt}
                className="h-9 px-3 bg-pln-blue text-white rounded-lg text-sm hover:bg-pln-blue-dark disabled:opacity-40 flex items-center gap-1"><Plus className="h-3.5 w-3.5" /></button>
            </div>
          </div>

          {/* GI */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                  GI {selectedUltgFilter ? `(${displayedGis.length} dari ${hierarki.gi.length} total)` : `(${hierarki.gi.length})`}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {selectedUltgFilter ? (
                    <span>Menampilkan GI untuk: <strong className="text-pln-blue">{selectedUltgFilter}</strong></span>
                  ) : (
                    <span>Pilih ULTG di bawah untuk menyaring daftar Gardu Induk</span>
                  )}
                </p>
              </div>

              {selectedUltgFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedUltgFilter('')}
                  className="text-xs font-semibold text-pln-blue hover:underline self-start sm:self-auto"
                >
                  Tampilkan Semua ULTG
                </button>
              )}
            </div>

            {/* Filter Dropdown & Search Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 sm:max-w-xs">
                <select
                  value={selectedUltgFilter}
                  onChange={e => {
                    const val = e.target.value
                    setSelectedUltgFilter(val)
                    if (val) {
                      const idx = hierarki.ultg.findIndex(u => `${u.upt} - ${u.nama}` === val)
                      if (idx !== -1) setNewGiUltgIdx(String(idx))
                    }
                  }}
                  className="w-full h-9 rounded-lg border border-pln-border px-2.5 text-xs bg-white font-medium focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                >
                  <option value="">— Tampilkan Semua ULTG ({hierarki.gi.length} GI) —</option>
                  {hierarki.ultg.map(u => {
                    const k = `${u.upt} - ${u.nama}`
                    const count = giCountByUltg[k] || 0
                    return (
                      <option key={k} value={k}>
                        {u.nama} ({u.upt}) — {count} GI
                      </option>
                    )
                  })}
                </select>
              </div>

              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari nama GI..."
                  value={giSearch}
                  onChange={e => setGiSearch(e.target.value)}
                  className="w-full h-9 pl-8 pr-7 rounded-lg border border-pln-border text-xs focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                />
                {giSearch && (
                  <button
                    type="button"
                    onClick={() => setGiSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* GI List */}
            <div className="space-y-1.5 mb-2 max-h-64 overflow-y-auto pr-0.5">
              {displayedGis.map(g => (
                <div key={g.originalIndex} className="flex items-center gap-2 bg-white border border-pln-border rounded-lg px-2.5 py-1.5 hover:border-slate-300 transition-colors">
                  {editGi?.idx === g.originalIndex ? (
                    <>
                      <input
                        autoFocus
                        value={editGi.val}
                        onChange={e => setEditGi({ idx: g.originalIndex, val: e.target.value })}
                        onKeyDown={e => {
                          if (e.key === 'Enter') saveEditGi()
                          if (e.key === 'Escape') setEditGi(null)
                        }}
                        className="flex-1 h-8 text-sm px-2 border border-pln-border rounded focus:outline-none focus:ring-1 focus:ring-pln-blue"
                      />
                      <span className="text-xs text-gray-400 flex-shrink-0">→ {g.ultg ? `${g.ultg} (${g.upt})` : '⚠️'}</span>
                      <button type="button" onClick={saveEditGi} className="text-emerald-600 hover:text-emerald-700">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => setEditGi(null)} className="text-gray-400 hover:text-gray-600">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-sm text-gray-800 flex-1">
                        {g.nama}
                        {!selectedUltgFilter ? (
                          <span className="text-xs text-gray-400"> → {g.ultg ? `${g.ultg} (${g.upt})` : '⚠️ belum diatur'}</span>
                        ) : (
                          <span className="text-[11px] text-gray-400 ml-1.5">({g.upt})</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditGi({ idx: g.originalIndex, val: g.nama })}
                        className="text-gray-300 hover:text-pln-blue"
                        title="Edit nama GI"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeGi(g.nama)}
                        className="text-gray-300 hover:text-red-500"
                        title="Hapus GI"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              ))}

              {displayedGis.length === 0 && (
                <div className="py-5 text-center border border-dashed border-gray-200 rounded-lg bg-slate-50 text-xs text-gray-400">
                  {giSearch
                    ? `Tidak ada GI yang cocok dengan pencarian "${giSearch}".`
                    : selectedUltgFilter
                    ? `Belum ada GI terdaftar untuk ${selectedUltgFilter}. Tambahkan melalui form di bawah.`
                    : 'Belum ada data GI.'}
                </div>
              )}
            </div>

            {/* Add GI Form */}
            <div className="flex gap-2 pt-1">
              <input
                value={newGiNama}
                onChange={e => setNewGiNama(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addGi()
                  }
                }}
                placeholder="Nama GI (cth: GI Gununganyar)"
                className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
              />
              <select
                value={newGiUltgIdx}
                onChange={e => setNewGiUltgIdx(e.target.value)}
                className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent max-w-[40%]"
              >
                <option value="">— Induk ULTG —</option>
                {hierarki.ultg.map((u, i) => (
                  <option key={i} value={String(i)}>
                    {u.nama} ({u.upt})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addGi}
                disabled={!newGiNama.trim() || newGiUltgIdx === ''}
                title="Tambah GI"
                className="h-9 px-3 bg-pln-blue text-white rounded-lg text-sm hover:bg-pln-blue-dark disabled:opacity-40 flex items-center gap-1 shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

        </div>
      </div>
      )}

      {/* Accordion list */}
      <div className="space-y-2">
        {(Object.keys(FIELD_LABELS) as StringArrayKey[])
          .filter(key => key !== 'lokasi' && key !== 'uptUltg')
          .map(key => (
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
                <div className="space-y-1.5">
                  {(local[key] as string[]).map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={item}
                        onChange={e => updateItemAt(key, idx, e.target.value)}
                        className="flex-1 h-9 rounded-lg border border-pln-border px-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent"
                      />
                      <button
                        type="button"
                        onClick={() => removeItemAt(key, idx)}
                        className="h-9 w-9 flex items-center justify-center rounded-lg border border-pln-border text-gray-300 hover:text-red-500 hover:border-red-200 transition-colors flex-shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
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

      {/* Threshold Report */}
      <div className="border border-pln-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-pln-surface">
          <button type="button" onClick={() => setShowThreshold(v => !v)}
            className="flex items-center gap-2 flex-1 text-left">
            {showThreshold
              ? <ChevronDown className="h-4 w-4 text-gray-400 flex-shrink-0" />
              : <ChevronRight className="h-4 w-4 text-gray-400 flex-shrink-0" />}
            <div>
              <span className="text-sm font-medium text-gray-800">Threshold Report</span>
              <p className="text-[11px] text-gray-400 mt-0.5">Ambang status & pewarnaan di laporan PDF.</p>
            </div>
          </button>
          {showThreshold && (
            <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => setLocal(prev => ({ ...prev, reportThresholds: DEFAULT_THRESHOLDS }))}
              className="text-gray-400">Default</Button>
          )}
        </div>
        {showThreshold && (
        <div className="px-4 pb-4 pt-3 space-y-4 bg-white">
          {(() => {
            const cls = 'w-full h-9 rounded-lg border border-pln-border px-2 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent'
            const lbl = 'block text-[10px] text-gray-500 mb-0.5'
            const grp = 'text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1.5'
            const N = (group: keyof ReportThresholds, field: string, label: string) => (
              <div>
                <label className={lbl}>{label}</label>
                <input type="number" className={cls}
                  value={(thr[group] as Record<string, number>)[field]}
                  onChange={e => thrUpd(group, field, parseFloat(e.target.value) || 0)} />
              </div>
            )
            return (
              <>
                <div>
                  <p className={grp}>Beban Penghantar (%) — SPLN 17:2014</p>
                  <div className="grid grid-cols-3 gap-2">
                    {N('penghantar', 'waspada', 'Waspada ≥')}
                    {N('penghantar', 'alarm', 'Siaga >')}
                    {N('penghantar', 'trip', 'Overload >')}
                  </div>
                </div>
                <div>
                  <p className={grp}>Beban Trafo (%) — SPLN 17:2014</p>
                  <div className="grid grid-cols-3 gap-2">
                    {N('trafo', 'waspada', 'Waspada ≥')}
                    {N('trafo', 'alarm', 'Siaga >')}
                    {N('trafo', 'trip', 'Overload >')}
                  </div>
                </div>
                <div>
                  <p className={grp}>Beban Kapasitor (%) — IEC</p>
                  <div className="grid grid-cols-3 gap-2">
                    {N('kapasitor', 'waspada', 'Waspada >')}
                    {N('kapasitor', 'alarm', 'Tinggi >')}
                    {N('kapasitor', 'trip', 'Kritis >')}
                  </div>
                </div>
                <div>
                  <p className={grp}>Suhu OTI (°C)</p>
                  <div className="grid grid-cols-3 gap-2">
                    {N('oti', 'waspada', 'Waspada ≥')}
                    {N('oti', 'alarm', 'Alarm ≥')}
                    {N('oti', 'trip', 'Trip ≥')}
                  </div>
                </div>
                <div>
                  <p className={grp}>Suhu WTI HV/LV (°C)</p>
                  <div className="grid grid-cols-3 gap-2">
                    {N('wti', 'waspada', 'Waspada ≥')}
                    {N('wti', 'alarm', 'Alarm ≥')}
                    {N('wti', 'trip', 'Trip ≥')}
                  </div>
                </div>
                <div>
                  <p className={grp}>Tegangan Busbar (% terhadap nominal)</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {N('teganganPct', 'normalLo', 'Normal dari')}
                    {N('teganganPct', 'normalHi', 'Normal sampai')}
                    {N('teganganPct', 'waspadaLo', 'Waspada dari')}
                    {N('teganganPct', 'waspadaHi', 'Waspada sampai')}
                  </div>
                  <p className="text-[10px] text-gray-400 mt-1">Di luar rentang Waspada = Kritis. Nominal otomatis dari nama GI (mis. 150 kV).</p>
                </div>
              </>
            )
          })()}
        </div>
        )}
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
