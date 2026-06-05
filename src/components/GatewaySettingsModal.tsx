import React, { useState } from 'react'
import {
  Wifi, WifiOff, Loader2, Eye, EyeOff,
  Plus, Trash2, Save, RotateCcw, CheckCircle2,
  User, Users, Hash, Pencil, X,
} from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import type { GatewayConfig, GatewayRecipient, RecipientType, DataMaster } from '../types'
import { DEFAULT_RECIPIENTS, DEFAULT_GATEWAY_CONFIG, testGatewayConnection } from '../lib/wa-gateway'
import { fetchSetting, putSetting } from '../lib/settings-api'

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

interface AiConfig { apiKey: string; quality: 'low' | 'medium' | 'high'; textModel: string }

const TYPE_META: Record<RecipientType, { label: string; icon: React.ElementType; color: string; hint: string }> = {
  alias:   { label: 'Alias',   icon: Hash,  color: 'text-purple-600 bg-purple-50 border-purple-200', hint: 'Nama alias grup (e.g. alert-it)' },
  group:   { label: 'Grup',    icon: Users, color: 'text-pln-green bg-green-50 border-green-200',    hint: 'Group JID (e.g. 120363025...@g.us)' },
  contact: { label: 'Kontak',  icon: User,  color: 'text-pln-blue bg-blue-50 border-blue-200',       hint: 'Nomor HP (e.g. 628123456789)' },
}

type Tab = 'connection' | 'recipients' | 'ai'

export const GatewaySettingsModal: React.FC<GatewaySettingsModalProps> = ({
  open, onClose,
  config, recipients, dataMaster,
  gatewayOnline, checking, token,
  onSaveConfig, onSaveRecipients,
}) => {
  const [tab, setTab] = useState<Tab>('connection')
  const [localCfg, setLocalCfg] = useState<GatewayConfig>(config)
  const [localRec, setLocalRec] = useState<GatewayRecipient[]>(recipients)
  const [showKey, setShowKey] = useState(false)
  const [aiCfg, setAiCfg] = useState<AiConfig>({ apiKey: '', quality: 'medium', textModel: 'gpt-5.5' })
  const [showAiKey, setShowAiKey] = useState(false)
  const [testResult, setTestResult] = useState<boolean | null>(null)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)

  // Recipient form state (dipakai untuk tambah maupun edit)
  const [newName, setNewName] = useState('')
  const [newDest, setNewDest] = useState('')
  const [newType, setNewType] = useState<RecipientType>('alias')
  const [newLokasi, setNewLokasi] = useState<string[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)

  const toggleLokasi = (lokasi: string) =>
    setNewLokasi(prev => prev.includes(lokasi) ? prev.filter(l => l !== lokasi) : [...prev, lokasi])

  const resetForm = () => {
    setNewName(''); setNewDest(''); setNewType('alias'); setNewLokasi([]); setEditingId(null)
  }

  const startEditRecipient = (r: GatewayRecipient) => {
    setEditingId(r.id)
    setNewName(r.name)
    setNewDest(r.destination)
    setNewType(r.type)
    setNewLokasi(r.lokasi ?? [])
  }

  // Sync local state when modal opens
  React.useEffect(() => {
    if (open) {
      setLocalCfg(config)
      setLocalRec(recipients)
      setTestResult(null)
      setTab('connection')
      resetForm()
      // Muat konfigurasi AI (lazy, hanya saat modal dibuka)
      fetchSetting<AiConfig>('ai_config', token).then(v => {
        if (v) setAiCfg({ apiKey: v.apiKey ?? '', quality: v.quality ?? 'medium', textModel: v.textModel || 'gpt-5.5' })
      })
    }
  }, [open, config, recipients, token])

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
      putSetting('ai_config', aiCfg, token),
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

  const removeRecipient = (id: string) => {
    setLocalRec(prev => prev.filter(r => r.id !== id))
  }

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
    <Modal open={open} onClose={onClose} title="Pengaturan WA Gateway" size="lg">
      {/* Tabs */}
      <div className="flex border-b border-pln-border -mx-5 px-5 mb-5">
        {(['connection', 'recipients', 'ai'] as Tab[]).map(t => (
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
            {t === 'connection' ? 'Koneksi' : t === 'recipients' ? `Penerima (${localRec.length})` : 'AI Flyer'}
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
          <p className="text-xs text-gray-500">
            Tambah daftar penerima tetap. Saat kirim pesan, pilih satu atau lebih dari daftar ini.
          </p>

          {/* Existing list */}
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {localRec.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-6">Belum ada penerima</p>
            )}
            {localRec.map(r => {
              const meta = TYPE_META[r.type]
              const Icon = meta.icon
              return (
                <div
                  key={r.id}
                  className={[
                    'flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors',
                    editingId === r.id ? 'border-pln-blue bg-pln-blue-50' : 'border-pln-border bg-white',
                  ].join(' ')}
                >
                  <div className={['flex-shrink-0 h-7 w-7 rounded-lg border flex items-center justify-center', meta.color].join(' ')}>
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{r.name}</p>
                    <p className="text-xs text-gray-400 font-mono truncate">{r.destination}</p>
                    {r.lokasi?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {r.lokasi.map(l => (
                          <span key={l} className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                            {l}
                          </span>
                        ))}
                      </div>
                    )}
                    {(!r.lokasi || r.lokasi.length === 0) && (
                      <span className="text-[10px] text-gray-400 italic">Global</span>
                    )}
                  </div>
                  <span className={['text-xs px-2 py-0.5 rounded-full border font-medium flex-shrink-0', meta.color].join(' ')}>
                    {meta.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEditRecipient(r)}
                    className="text-gray-300 hover:text-pln-blue transition-colors flex-shrink-0"
                    title="Edit penerima"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (editingId === r.id) resetForm(); removeRecipient(r.id) }}
                    className="text-gray-300 hover:text-red-500 transition-colors flex-shrink-0"
                    title="Hapus penerima"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })}
          </div>

          {/* Add / edit recipient */}
          <div className={[
            'border rounded-xl p-3 space-y-3 transition-colors',
            editingId ? 'border-pln-blue bg-pln-blue-50/40' : 'border-dashed border-pln-border bg-pln-surface/50',
          ].join(' ')}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                {editingId ? 'Edit Penerima' : 'Tambah Penerima'}
              </p>
              {editingId && (
                <button type="button" onClick={resetForm}
                  className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600">
                  <X className="h-3 w-3" /> Batal
                </button>
              )}
            </div>

            {/* Type selector */}
            <div className="flex gap-2">
              {(Object.keys(TYPE_META) as RecipientType[]).map(t => {
                const m = TYPE_META[t]
                const Icon = m.icon
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewType(t)}
                    className={[
                      'flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg border text-xs font-medium transition-colors',
                      newType === t ? m.color : 'border-pln-border text-gray-500 hover:bg-pln-surface',
                    ].join(' ')}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {m.label}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                placeholder="Nama tampilan"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                className="h-10 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
              />
              <input
                placeholder={TYPE_META[newType].hint}
                value={newDest}
                onChange={e => setNewDest(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), saveRecipient())}
                className="h-10 rounded-xl border border-pln-border px-3 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
              />
            </div>

            {/* Lokasi checklist — GI + ULTG */}
            {((dataMaster.lokasi ?? []).length > 0 || (dataMaster.uptUltg ?? []).length > 0) && (
              <div>
                <p className="text-xs font-medium text-gray-500 mb-1.5">
                  Akses <span className="text-gray-400 font-normal">(kosong = Global / semua user)</span>
                </p>
                {(dataMaster.uptUltg ?? []).length > 0 && (
                  <>
                    <p className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">ULTG</p>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {(dataMaster.uptUltg ?? []).map(l => (
                        <button key={l} type="button" onClick={() => toggleLokasi(l)}
                          className={['text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors',
                            newLokasi.includes(l) ? 'bg-pln-blue border-pln-blue text-white' : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue hover:text-pln-blue',
                          ].join(' ')}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {(dataMaster.lokasi ?? []).length > 0 && (
                  <>
                    <p className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">GI</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(dataMaster.lokasi ?? []).map(l => (
                        <button key={l} type="button" onClick={() => toggleLokasi(l)}
                          className={['text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors',
                            newLokasi.includes(l) ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-pln-border text-gray-600 hover:border-amber-400 hover:text-amber-600',
                          ].join(' ')}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              icon={editingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              disabled={!newName.trim() || !newDest.trim()}
              onClick={saveRecipient}
            >
              {editingId ? 'Simpan Perubahan' : 'Tambah'}
            </Button>
          </div>

          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => setLocalRec(DEFAULT_RECIPIENTS)}
              className="text-gray-400"
            >
              Reset Default
            </Button>
          </div>
        </div>
      )}

      {/* ─── Tab: AI Flyer ───────────────────────────────────── */}
      {tab === 'ai' && (
        <div className="space-y-4">
          <div className="bg-pln-blue-50 border border-pln-blue-100 rounded-xl p-3 text-xs text-pln-navy space-y-1">
            <p className="font-semibold">Generate Flyer dengan AI (OpenAI gpt-image-1)</p>
            <p>Dipakai di halaman <b>Laporan Progress Pekerjaan</b> → mode <b>Flyer AI</b>.</p>
            <p className="text-amber-700">Catatan: teks/angka hasil AI bisa kurang akurat — selalu verifikasi sebelum dikirim. Setiap generate dikenakan biaya OpenAI.</p>
          </div>

          <div>
            <label className="field-label">OpenAI API Key</label>
            <div className="relative">
              <input
                type={showAiKey ? 'text' : 'password'}
                placeholder="sk-..."
                value={aiCfg.apiKey}
                onChange={e => setAiCfg(prev => ({ ...prev, apiKey: e.target.value }))}
                className="field-input pr-10 font-mono"
              />
              <button type="button" onClick={() => setShowAiKey(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1.5">
              Buat di platform.openai.com → API Keys. Pastikan billing & limit pemakaian sudah diatur.
            </p>
          </div>

          <div>
            <label className="field-label">Kualitas Gambar</label>
            <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold">
              {(['low', 'medium', 'high'] as const).map(q => (
                <button key={q} type="button" onClick={() => setAiCfg(prev => ({ ...prev, quality: q }))}
                  className={`flex-1 py-2 capitalize transition-colors ${aiCfg.quality === q ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
                  {q === 'low' ? 'Hemat' : q === 'medium' ? 'Sedang' : 'Tinggi'}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1.5">Makin tinggi makin bagus & makin mahal. Disarankan "Sedang".</p>
          </div>

          <div>
            <label className="field-label">Model Prompt Builder (GPT)</label>
            <input
              type="text"
              placeholder="gpt-5.5"
              value={aiCfg.textModel}
              onChange={e => setAiCfg(prev => ({ ...prev, textModel: e.target.value }))}
              className="field-input font-mono"
            />
            <p className="text-xs text-gray-400 mt-1.5">
              Model GPT yang menganalisis template & menulis ulang prompt (alur: GPT → Prompt Builder → gpt-image-1). Default <code>gpt-5.5</code>. Ganti dengan nama model lain bila perlu (mis. <code>gpt-4o</code>).
            </p>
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
  )
}
