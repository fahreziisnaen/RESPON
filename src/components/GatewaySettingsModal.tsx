import React, { useState, useMemo } from 'react'
import {
  Wifi, WifiOff, Loader2, Eye, EyeOff,
  Plus, Trash2, Save, RotateCcw, CheckCircle2,
  User, Users, Hash, Pencil, X, Search, Check,
} from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import type { GatewayConfig, GatewayRecipient, RecipientType, DataMaster } from '../types'
import { DEFAULT_RECIPIENTS, DEFAULT_GATEWAY_CONFIG, testGatewayConnection } from '../lib/wa-gateway'

interface GatewaySettingsModalProps {
  open: boolean
  onClose: () => void
  config: GatewayConfig
  recipients: GatewayRecipient[]
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  checking: boolean
  token?: string
  onSaveConfig: (cfg: GatewayConfig) => void | Promise<void>
  onSaveRecipients: (list: GatewayRecipient[]) => void | Promise<void>
}

const TYPE_META: Record<RecipientType, { label: string; icon: React.ElementType; color: string; hint: string }> = {
  alias:   { label: 'Alias',   icon: Hash,  color: 'text-purple-600 bg-purple-50 border-purple-200', hint: 'Nama alias grup (e.g. alert-it)' },
  group:   { label: 'Grup',    icon: Users, color: 'text-pln-green bg-green-50 border-green-200',    hint: 'Group JID (e.g. 120363025...@g.us)' },
  contact: { label: 'Kontak',  icon: User,  color: 'text-pln-blue bg-blue-50 border-blue-200',       hint: 'Nomor HP (e.g. 628123456789)' },
}

type Tab = 'connection' | 'recipients'

export const GatewaySettingsModal: React.FC<GatewaySettingsModalProps> = ({
  open, onClose,
  config, recipients, dataMaster,
  gatewayOnline, checking,
  onSaveConfig, onSaveRecipients,
}) => {
  const [tab, setTab] = useState<Tab>('connection')
  const [localCfg, setLocalCfg] = useState<GatewayConfig>(config)
  const [localRec, setLocalRec] = useState<GatewayRecipient[]>(recipients)
  const [showKey, setShowKey] = useState(false)
  const [testResult, setTestResult] = useState<boolean | null>(null)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)

  // Recipient modal & form state
  const [recipientModalOpen, setRecipientModalOpen] = useState(false)
  const [searchRecipient, setSearchRecipient] = useState('')
  const [giSearchFilter, setGiSearchFilter] = useState('')
  const [newName, setNewName] = useState('')
  const [newDest, setNewDest] = useState('')
  const [newType, setNewType] = useState<RecipientType>('alias')
  const [newLokasi, setNewLokasi] = useState<string[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)

  const toggleLokasi = (lokasi: string) =>
    setNewLokasi(prev => prev.includes(lokasi) ? prev.filter(l => l !== lokasi) : [...prev, lokasi])

  const resetForm = () => {
    setNewName('')
    setNewDest('')
    setNewType('alias')
    setNewLokasi([])
    setEditingId(null)
    setGiSearchFilter('')
  }

  const handleOpenAddRecipient = () => {
    resetForm()
    setRecipientModalOpen(true)
  }

  const handleOpenEditRecipient = (r: GatewayRecipient) => {
    setEditingId(r.id)
    setNewName(r.name)
    setNewDest(r.destination)
    setNewType(r.type)
    setNewLokasi(r.lokasi ?? [])
    setGiSearchFilter('')
    setRecipientModalOpen(true)
  }

  const handleCloseRecipientModal = () => {
    setRecipientModalOpen(false)
    resetForm()
  }

  // Sync local state when modal opens
  React.useEffect(() => {
    if (open) {
      setLocalCfg(config)
      setLocalRec(recipients)
      setTestResult(null)
      setTab('connection')
      resetForm()
      setRecipientModalOpen(false)
      setSearchRecipient('')
    }
  }, [open, config, recipients])

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    const ok = await testGatewayConnection(localCfg)
    setTestResult(ok)
    setTesting(false)
  }

  const handleSaveAll = async () => {
    setSaving(true)
    await Promise.all([
      onSaveConfig(localCfg),
      onSaveRecipients(localRec),
    ])
    setSaving(false)
    onClose()
  }

  const saveRecipient = () => {
    if (!newName.trim() || !newDest.trim()) return
    if (editingId) {
      // Update penerima yang sudah ada
      setLocalRec(prev => prev.map(r => r.id === editingId
        ? { ...r, name: newName.trim(), destination: newDest.trim(), type: newType, lokasi: newLokasi }
        : r,
      ))
    } else {
      // Tambah penerima baru
      setLocalRec(prev => [...prev, {
        id: crypto.randomUUID(),
        name: newName.trim(),
        destination: newDest.trim(),
        type: newType,
        lokasi: newLokasi,
      }])
    }
    resetForm()
  }

  const handleSaveRecipientModal = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!newName.trim() || !newDest.trim()) return
    saveRecipient()
    setRecipientModalOpen(false)
  }

  const removeRecipient = (id: string) => {
    setLocalRec(prev => prev.filter(r => r.id !== id))
  }

  const filteredRecipients = useMemo(() => {
    const q = searchRecipient.trim().toLowerCase()
    if (!q) return localRec
    return localRec.filter(r =>
      r.name.toLowerCase().includes(q) ||
      r.destination.toLowerCase().includes(q) ||
      r.type.toLowerCase().includes(q) ||
      r.lokasi?.some(l => l.toLowerCase().includes(q))
    )
  }, [localRec, searchRecipient])

  // After a manual test, testResult takes priority over the background ping
  const effectiveOnline = testResult !== null ? testResult : gatewayOnline

  const statusIcon = () => {
    if (checking || testing) return <Loader2 className="h-4 w-4 animate-spin text-pln-blue" />
    if (effectiveOnline === true) return <CheckCircle2 className="h-4 w-4 text-green-500" />
    if (effectiveOnline === false) return <WifiOff className="h-4 w-4 text-red-400" />
    return <Wifi className="h-4 w-4 text-gray-400" />
  }

  const statusText = () => {
    if (checking || testing) return 'Mengecek...'
    if (effectiveOnline === true) return 'Terhubung ✓'
    if (effectiveOnline === false) return 'Tidak terhubung'
    return localCfg.url ? 'Belum dicek' : 'URL belum diisi'
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title="Pengaturan WA Gateway" size="lg">
        {/* Tabs */}
        <div className="flex border-b border-pln-border -mx-5 px-5 mb-5">
          {(['connection', 'recipients'] as Tab[]).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={[
                'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors min-h-[44px]',
                tab === t
                  ? 'border-pln-blue text-pln-blue'
                  : 'border-transparent text-gray-500 hover:text-gray-700',
              ].join(' ')}
            >
              {t === 'connection' ? 'Koneksi' : `Penerima (${localRec.length})`}
            </button>
          ))}
        </div>

        {/* ─── Tab: Connection ─────────────────────────────────── */}
        {tab === 'connection' && (
          <div className="space-y-4">
            <div className="bg-pln-blue-50 border border-pln-blue-100 rounded-xl p-3 text-xs text-pln-navy space-y-1">
              <p className="font-semibold">WA Gateway</p>
              <p>Isi URL dan API Key dari dashboard gateway Anda.</p>
              <p>
                Format kirim:{' '}
                <code className="bg-blue-100 px-1 rounded font-mono">
                  POST /send-message {'{'} message, id, from? {'}'}
                </code>
              </p>
            </div>

            <Input
              label="Gateway URL"
              placeholder="http://192.168.18.10:3000"
              value={localCfg.url}
              onChange={e => setLocalCfg(prev => ({ ...prev, url: e.target.value }))}
              hint="Base URL saja — tanpa /send-message di akhir"
            />

            <div>
              <label className="field-label">API Key</label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  placeholder="wag_xxxxxxxxxxxxxxxxxxxx"
                  value={localCfg.apiKey}
                  onChange={e => setLocalCfg(prev => ({ ...prev, apiKey: e.target.value }))}
                  className="field-input pr-10 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">
                Buat di dashboard gateway → Settings → API Keys
              </p>
            </div>

            <Input
              label="Instance (from) — opsional"
              placeholder="wa1"
              value={localCfg.from}
              onChange={e => setLocalCfg(prev => ({ ...prev, from: e.target.value }))}
              hint="Kosongkan untuk pakai instance pertama yang aktif"
            />

            {/* Status + Test */}
            <div className="flex items-center justify-between bg-pln-surface rounded-xl px-4 py-3 border border-pln-border">
              <div className="flex items-center gap-2">
                {statusIcon()}
                <span className="text-sm text-gray-700 font-medium">{statusText()}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                loading={testing}
                disabled={!localCfg.url}
                onClick={handleTest}
              >
                Test Koneksi
              </Button>
            </div>

            {testResult === false && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700 space-y-1">
                <p className="font-semibold">Koneksi gagal. Cek:</p>
                <ul className="list-disc list-inside space-y-0.5 text-red-600">
                  <li>Gateway sedang berjalan?</li>
                  <li>URL benar — hanya base URL, tanpa <code className="font-mono">/send-message</code></li>
                  <li>Gateway dapat diakses dari server Docker ini (bukan hanya dari PC lokal)?</li>
                </ul>
                <p className="text-red-500 mt-1">
                  Contoh URL yang benar:{' '}
                  <code className="font-mono bg-red-100 px-1 rounded">http://192.168.18.10:3000</code>
                </p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => setLocalCfg(DEFAULT_GATEWAY_CONFIG)}
                className="text-gray-400"
              >
                Reset
              </Button>
            </div>
          </div>
        )}

        {/* ─── Tab: Recipients ─────────────────────────────────── */}
        {tab === 'recipients' && (
          <div className="space-y-4">
            {/* Header Action & Info */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-pln-border/80 rounded-xl p-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-gray-800">Daftar Penerima Gateway</p>
                  <span className="text-xs bg-pln-blue-50 text-pln-blue font-semibold px-2 py-0.5 rounded-full border border-pln-blue/20">
                    {localRec.length} Penerima
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Daftar kontak, grup, atau alias WhatsApp untuk pengiriman broadcast & alert gangguan.
                </p>
              </div>

              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={handleOpenAddRecipient}
                className="self-start sm:self-auto flex-shrink-0 shadow-xs"
              >
                Tambah Penerima
              </Button>
            </div>

            {/* Search Bar */}
            {(localRec.length > 0 || searchRecipient) && (
              <div className="relative">
                <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari penerima (nama, nomor/JID, tipe, lokasi)..."
                  value={searchRecipient}
                  onChange={e => setSearchRecipient(e.target.value)}
                  className="w-full h-9 pl-9 pr-8 text-xs rounded-xl border border-pln-border bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue"
                />
                {searchRecipient && (
                  <button
                    type="button"
                    onClick={() => setSearchRecipient('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Existing list - Lega dan Nyaman Dilihat */}
            <div className="space-y-2 max-h-[50vh] sm:max-h-[440px] overflow-y-auto pr-1">
              {filteredRecipients.length === 0 && (
                <div className="text-center py-10 border border-dashed border-gray-200 rounded-xl bg-slate-50/50">
                  <p className="text-sm font-medium text-gray-600">
                    {searchRecipient ? `Tidak ada penerima yang cocok dengan "${searchRecipient}"` : 'Belum ada penerima'}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    {searchRecipient ? 'Coba kata kunci pencarian yang lain' : 'Klik tombol "Tambah Penerima" untuk menambahkan data penerima'}
                  </p>
                  {!searchRecipient && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={<Plus className="h-3.5 w-3.5" />}
                      onClick={handleOpenAddRecipient}
                      className="mt-3"
                    >
                      Tambah Penerima
                    </Button>
                  )}
                </div>
              )}

              {filteredRecipients.map(r => {
                const meta = TYPE_META[r.type]
                const Icon = meta.icon
                return (
                  <div
                    key={r.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-pln-border bg-white hover:border-slate-300 hover:shadow-xs transition-all"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className={['flex-shrink-0 h-8 w-8 rounded-lg border flex items-center justify-center mt-0.5', meta.color].join(' ')}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-gray-800">{r.name}</p>
                          <span className={['text-[10px] px-2 py-0.5 rounded-full border font-semibold', meta.color].join(' ')}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 font-mono mt-0.5 truncate">{r.destination}</p>

                        {/* Akses Lokasi Chips */}
                        <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                          <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mr-0.5">Akses:</span>
                          {r.lokasi && r.lokasi.length > 0 ? (
                            r.lokasi.map(l => (
                              <span
                                key={l}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium"
                              >
                                {l}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 font-medium italic">
                              Global (Semua Lokasi)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1.5 self-end sm:self-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditRecipient(r)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:text-pln-blue hover:bg-pln-blue-50 rounded-lg transition-colors border border-gray-200 hover:border-pln-blue/30"
                        title="Edit penerima"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecipient(r.id)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors border border-transparent hover:border-red-200"
                        title="Hapus penerima"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Reset ke Default */}
            <div className="flex justify-between items-center pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => {
                  if (confirm('Kembalikan daftar penerima ke data default?')) {
                    setLocalRec(DEFAULT_RECIPIENTS)
                  }
                }}
                className="text-gray-400 hover:text-gray-600 text-xs"
              >
                Reset Default
              </Button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex gap-2 pt-4 mt-2 border-t border-pln-border">
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Batal</Button>
          <Button
            variant="primary"
            size="sm"
            icon={saving ? <RotateCcw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            onClick={handleSaveAll}
            disabled={saving}
          >
            {saving ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </div>
      </Modal>

      {/* ─── Modal Tambah / Edit Penerima ───────────────────── */}
      <Modal
        open={recipientModalOpen}
        onClose={handleCloseRecipientModal}
        title={editingId ? 'Edit Penerima' : 'Tambah Penerima'}
        size="md"
        zIndex="z-[60]"
      >
        <form onSubmit={handleSaveRecipientModal} className="space-y-4">
          {/* Tipe Penerima */}
          <div>
            <label className="field-label block mb-1.5">Tipe Penerima</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(TYPE_META) as RecipientType[]).map(t => {
                const m = TYPE_META[t]
                const Icon = m.icon
                const isSelected = newType === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewType(t)}
                    className={[
                      'flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-medium transition-all text-center gap-1.5',
                      isSelected
                        ? `${m.color} ring-2 ring-offset-1 ring-current font-bold shadow-xs`
                        : 'border-pln-border text-gray-600 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{m.label}</span>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">{TYPE_META[newType].hint}</p>
          </div>

          {/* Inputs */}
          <div className="space-y-3">
            <div>
              <label className="field-label block mb-1">Nama Tampilan</label>
              <input
                type="text"
                placeholder="Contoh: Tim Dispatcher / Grup Gangguan / Pak Budi"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                required
                className="w-full h-10 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
              />
            </div>

            <div>
              <label className="field-label block mb-1">
                {newType === 'contact' ? 'Nomor WhatsApp' : newType === 'group' ? 'Group JID' : 'Nama Alias'}
              </label>
              <input
                type="text"
                placeholder={TYPE_META[newType].hint}
                value={newDest}
                onChange={e => setNewDest(e.target.value)}
                required
                className="w-full h-10 rounded-xl border border-pln-border px-3 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                {newType === 'contact' && 'Nomor WhatsApp aktif menggunakan format angka internasional (contoh: 628123456789).'}
                {newType === 'group' && 'ID grup WhatsApp berakhiran @g.us (didapatkan dari bot/dashboard WA Gateway).'}
                {newType === 'alias' && 'Nama alias yang sudah terdaftar di konfigurasi server WA Gateway.'}
              </p>
            </div>
          </div>

          {/* Akses Lokasi (UPT / PDKB / ULTG / GI) */}
          {((dataMaster.lokasi ?? []).length > 0 || (dataMaster.uptUltg ?? []).length > 0 || (dataMaster.hierarki?.upt ?? []).length > 0 || (dataMaster.hierarki?.pdkb ?? []).length > 0) && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <label className="field-label block">Akses Lokasi</label>
                {newLokasi.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNewLokasi([])}
                    className="text-[11px] text-red-500 hover:underline"
                  >
                    Reset ke Global ({newLokasi.length} dipilih)
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-500">
                Pilih lokasi yang relevan. Jika tidak ada yang dipilih, penerima otomatis berstatus <strong className="text-gray-700">Global (semua lokasi)</strong>.
              </p>

              {/* PDKB & UPT Selection */}
              {((dataMaster.hierarki?.pdkb ?? []).length > 0 || (dataMaster.hierarki?.upt ?? []).length > 0) && (
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">PDKB &amp; UPT</span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                    {[
                      ...(dataMaster.hierarki?.pdkb ?? []).map(p => `${p.upt} - ${p.nama}`),
                      ...(dataMaster.hierarki?.upt ?? []),
                    ].map(l => {
                      const active = newLokasi.includes(l)
                      return (
                        <button
                          key={l}
                          type="button"
                          onClick={() => toggleLokasi(l)}
                          className={[
                            'text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors flex items-center gap-1',
                            active
                              ? 'bg-sky-600 border-sky-600 text-white shadow-xs'
                              : 'bg-white border-pln-border text-gray-700 hover:border-sky-400 hover:bg-slate-50',
                          ].join(' ')}
                        >
                          {active && <Check className="h-3 w-3" />}
                          <span>{l}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* ULTG Selection */}
              {(dataMaster.uptUltg ?? []).length > 0 && (
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">ULTG</span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                    {(dataMaster.uptUltg ?? []).map(l => {
                      const active = newLokasi.includes(l)
                      return (
                        <button
                          key={l}
                          type="button"
                          onClick={() => toggleLokasi(l)}
                          className={[
                            'text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors flex items-center gap-1',
                            active
                              ? 'bg-pln-blue border-pln-blue text-white shadow-xs'
                              : 'bg-white border-pln-border text-gray-700 hover:border-pln-blue/50 hover:bg-slate-50',
                          ].join(' ')}
                        >
                          {active && <Check className="h-3 w-3" />}
                          <span>{l}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* GI Selection */}
              {(dataMaster.lokasi ?? []).length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Gardu Induk (GI)</span>
                    {(dataMaster.lokasi ?? []).length > 6 && (
                      <span className="text-[10px] text-gray-400">
                        {newLokasi.filter(l => (dataMaster.lokasi ?? []).includes(l)).length} dipilih
                      </span>
                    )}
                  </div>

                  {(dataMaster.lokasi ?? []).length > 8 && (
                    <div className="relative mb-1.5">
                      <Search className="h-3 w-3 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Cari GI..."
                        value={giSearchFilter}
                        onChange={e => setGiSearchFilter(e.target.value)}
                        className="w-full h-7 pl-7 pr-2.5 text-xs rounded-lg border border-pln-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-pln-blue"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1 p-1 bg-slate-50/50 rounded-lg border border-slate-200/60">
                    {(dataMaster.lokasi ?? [])
                      .filter(l => !giSearchFilter || l.toLowerCase().includes(giSearchFilter.toLowerCase()))
                      .map(l => {
                        const active = newLokasi.includes(l)
                        return (
                          <button
                            key={l}
                            type="button"
                            onClick={() => toggleLokasi(l)}
                            className={[
                              'text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors flex items-center gap-1',
                              active
                                ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                                : 'bg-white border-pln-border text-gray-700 hover:border-amber-400 hover:text-amber-700',
                            ].join(' ')}
                          >
                            {active && <Check className="h-3 w-3" />}
                            <span>{l}</span>
                          </button>
                        )
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex justify-end gap-2 pt-3 border-t border-pln-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCloseRecipientModal}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={editingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              disabled={!newName.trim() || !newDest.trim()}
            >
              {editingId ? 'Simpan Perubahan' : 'Tambahkan Penerima'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
