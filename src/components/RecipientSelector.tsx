import React, { useState } from 'react'
import {
  Send, Loader2, CheckCircle2, XCircle, Clock,
  User, Users, Hash, AlertCircle, RefreshCw,
} from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import type { GatewayRecipient, SendOutcome, RecipientType } from '../types'

interface RecipientSelectorProps {
  open: boolean
  onClose: () => void
  message: string
  imageUrl?: string
  videoUrl?: string
  documentUrl?: string
  fileName?: string
  recipients: GatewayRecipient[]
  gatewayOnline: boolean | null
  userGi?: string[]
  userUltg?: string[]
  userSubordinateGis?: string[]
  isAdmin?: boolean
  retryingConnection?: boolean
  onRetryConnection?: () => Promise<boolean>
  onSendBulk: (
    selected: GatewayRecipient[],
    message: string,
    onUpdate: (outcomes: SendOutcome[]) => void,
    imageUrl?: string,
    videoUrl?: string,
    captionOn?: 'image' | 'video',
    documentUrl?: string,
    fileName?: string,
  ) => Promise<SendOutcome[]>
  onOpenSettings: () => void
}

type ViewMode = 'select' | 'sending' | 'results'

const TYPE_ICON: Record<RecipientType, React.ElementType> = {
  alias: Hash,
  group: Users,
  contact: User,
}

const TYPE_COLOR: Record<RecipientType, string> = {
  alias:   'bg-purple-50 text-purple-600',
  group:   'bg-green-50 text-pln-green',
  contact: 'bg-blue-50 text-pln-blue',
}

export const RecipientSelector: React.FC<RecipientSelectorProps> = ({
  open, onClose, message, imageUrl, videoUrl, documentUrl, fileName, recipients, gatewayOnline,
  userGi, userUltg, userSubordinateGis, isAdmin, retryingConnection, onRetryConnection,
  onSendBulk, onOpenSettings,
}) => {
  // Filter recipients berdasarkan lokasi user
  const visibleRecipients = recipients.filter(r => {
    if (isAdmin) return true                                    // superadmin lihat semua (termasuk Global)
    if (!r.lokasi || r.lokasi.length === 0) return false       // Global hanya untuk superadmin
    if (userGi?.length)   return r.lokasi.some(l => userGi.includes(l))   // admin_gi: match GI
    if (userUltg?.length) {
      // admin_ultg: match ULTG-nya ATAU GI yang berada di bawah ULTG-nya
      const allowed = [...userUltg, ...(userSubordinateGis ?? [])]
      return r.lokasi.some(l => allowed.includes(l))
    }
    return false
  })

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [view, setView] = useState<ViewMode>('select')
  const [outcomes, setOutcomes] = useState<SendOutcome[]>([])
  // Saat ada foto & video, ini menentukan media MANA yang digabung dengan teks.
  // Keduanya tetap dikirim.
  const [captionOn, setCaptionOn] = useState<'image' | 'video'>('image')

  // Reset on open
  React.useEffect(() => {
    if (open) {
      setSelected(new Set())
      setView('select')
      setOutcomes([])
      setCaptionOn('image')
    }
  }, [open])

  const toggle = (id: string) =>
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const selectAll = () => setSelected(new Set(visibleRecipients.map(r => r.id)))
  const clearAll = () => setSelected(new Set())

  const handleSend = async () => {
    const targets = visibleRecipients.filter(r => selected.has(r.id))
    if (!targets.length) return
    setView('sending')
    // Keduanya selalu dikirim; captionOn menentukan mana yang dapat teks
    await onSendBulk(targets, message, setOutcomes, imageUrl, videoUrl, captionOn, documentUrl, fileName)
    setView('results')
  }

  const successCount = outcomes.filter(o => o.status === 'done').length
  const errorCount = outcomes.filter(o => o.status === 'error').length

  // ─── Gateway not configured ───────────────────────────────

  if (!gatewayOnline && view === 'select') {
    return (
      <Modal open={open} onClose={onClose} title="Kirim via Gateway" size="sm">
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="h-14 w-14 rounded-full bg-gray-100 flex items-center justify-center">
            <AlertCircle className="h-7 w-7 text-gray-400" />
          </div>
          <div>
            <p className="font-semibold text-gray-800">
              {gatewayOnline === false ? 'Gateway Tidak Terjangkau' : 'Gateway Belum Dikonfigurasi'}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              {gatewayOnline === false
                ? 'Tidak dapat terhubung ke service WA Gateway. Pastikan container/service WA Gateway aktif lalu coba hubungkan ulang.'
                : isAdmin
                  ? 'URL gateway belum diisi di pengaturan.'
                  : 'URL gateway belum dikonfigurasi. Hubungi Superadmin untuk mengatur koneksi WA Gateway.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRetryConnection && gatewayOnline === false && (
              <Button
                variant="secondary"
                size="md"
                loading={retryingConnection}
                icon={<RefreshCw className="h-4 w-4" />}
                onClick={() => { void onRetryConnection() }}
              >
                Coba Hubungkan Ulang
              </Button>
            )}
            {isAdmin && (
              <Button
                variant={gatewayOnline === false ? 'outline' : 'primary'}
                size="md"
                onClick={() => { onClose(); onOpenSettings() }}
              >
                Buka Pengaturan Gateway
              </Button>
            )}
          </div>
        </div>
      </Modal>
    )
  }

  // ─── Sending / results view ───────────────────────────────

  if (view === 'sending' || view === 'results') {
    return (
      <Modal
        open={open}
        onClose={view === 'results' ? onClose : undefined as never}
        title={view === 'sending' ? 'Mengirim Pesan...' : 'Hasil Pengiriman'}
        size="md"
      >
        <div className="space-y-3">
          {/* Summary (only on results) */}
          {view === 'results' && (
            <>
              <div className="grid grid-cols-2 gap-3 mb-1">
                <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center">
                  <CheckCircle2 className="h-5 w-5 text-green-600 mx-auto mb-1" />
                  <p className="text-xl font-bold text-green-700">{successCount}</p>
                  <p className="text-xs text-green-700 font-medium">Berhasil Dikirim</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
                  <XCircle className="h-5 w-5 text-red-500 mx-auto mb-1" />
                  <p className="text-xl font-bold text-red-600">{errorCount}</p>
                  <p className="text-xs text-red-500 font-medium">Gagal Kirim</p>
                </div>
              </div>
            </>
          )}

          {/* Per-recipient rows */}
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {outcomes.map(o => {
              const Icon = TYPE_ICON[o.recipient.type]
              return (
                <div
                  key={o.recipient.id}
                  className={[
                    'flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors',
                    o.status === 'done'    ? 'bg-green-50 border-green-200' :
                    o.status === 'error'   ? 'bg-red-50 border-red-200' :
                    o.status === 'sending' ? 'bg-blue-50 border-blue-200' :
                    'bg-pln-surface border-pln-border',
                  ].join(' ')}
                >
                  {/* Status icon */}
                  <div className="flex-shrink-0">
                    {o.status === 'done'    && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                    {o.status === 'error'   && <XCircle className="h-4 w-4 text-red-500" />}
                    {o.status === 'sending' && <Loader2 className="h-4 w-4 text-pln-blue animate-spin" />}
                    {o.status === 'pending' && <Clock className="h-4 w-4 text-gray-400" />}
                  </div>

                  {/* Type icon */}
                  <div className={['h-7 w-7 rounded-lg flex items-center justify-center flex-shrink-0', TYPE_COLOR[o.recipient.type]].join(' ')}>
                    <Icon className="h-3.5 w-3.5" />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{o.recipient.name}</p>
                    {o.status === 'error' && (
                      <p className="text-xs text-red-500">
                        {o.result?.error ?? 'Gagal mengirim pesan'}
                      </p>
                    )}
                    {o.status === 'done' && (
                      <p className="text-xs text-green-600 font-medium">Berhasil dikirim ✓</p>
                    )}
                    {o.status === 'sending' && (
                      <p className="text-xs text-pln-blue">Mengirim...</p>
                    )}
                    {o.status === 'pending' && (
                      <p className="text-xs text-gray-400">Menunggu...</p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {view === 'results' && (
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { setView('select'); setOutcomes([]) }}
              >
                Kirim Lagi
              </Button>
              <Button variant="primary" size="sm" fullWidth onClick={onClose}>
                Selesai
              </Button>
            </div>
          )}
        </div>
      </Modal>
    )
  }

  // ─── Select view ──────────────────────────────────────────

  return (
    <Modal open={open} onClose={onClose} title="Pilih Penerima" size="md">
      {visibleRecipients.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Users className="h-10 w-10 text-gray-300" />
          <p className="text-sm text-gray-500">Belum ada penerima tersimpan.</p>
          <Button variant="outline" size="sm" onClick={() => { onClose(); onOpenSettings() }}>
            Tambah Penerima di Pengaturan
          </Button>
        </div>
      ) : (
        <>
          {/* Bulk actions */}
          <div className="flex items-center justify-between mb-3 text-xs">
            <span className="text-gray-400">{visibleRecipients.length} penerima tersimpan</span>
            <div className="flex gap-3">
              <button type="button" onClick={selectAll} className="text-pln-blue hover:underline font-medium">
                Pilih Semua
              </button>
              {selected.size > 0 && (
                <button type="button" onClick={clearAll} className="text-gray-400 hover:underline">
                  Hapus Pilihan
                </button>
              )}
            </div>
          </div>

          {/* Recipient list */}
          <div className="space-y-2 max-h-72 overflow-y-auto mb-4">
            {visibleRecipients.map(r => {
              const Icon = TYPE_ICON[r.type]
              const isSelected = selected.has(r.id)
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggle(r.id)}
                  className={[
                    'w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left border transition-colors',
                    isSelected
                      ? 'bg-pln-blue/5 border-pln-blue/30'
                      : 'bg-white border-pln-border hover:bg-pln-surface',
                  ].join(' ')}
                >
                  {/* Checkbox */}
                  <div className={[
                    'h-5 w-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                    isSelected ? 'bg-pln-blue border-pln-blue' : 'border-pln-border',
                  ].join(' ')}>
                    {isSelected && (
                      <svg viewBox="0 0 10 8" className="h-2.5 w-2.5">
                        <polyline
                          points="1 4 4 7 9 1"
                          fill="none"
                          stroke="white"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </div>

                  {/* Type icon */}
                  <div className={['h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0', TYPE_COLOR[r.type]].join(' ')}>
                    <Icon className="h-4 w-4" />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className={['text-sm font-semibold truncate', isSelected ? 'text-pln-blue' : 'text-gray-800'].join(' ')}>
                      {r.name}
                    </p>
                    <p className="text-xs text-gray-400 font-mono truncate">{r.destination}</p>
                  </div>

                  {/* Type badge */}
                  <span className={['text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0', TYPE_COLOR[r.type]].join(' ')}>
                    {r.type}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Dokumen (PDF) terlampir */}
          {documentUrl && (
            <div className="mb-3 p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center gap-2">
              <span className="text-lg">📄</span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-800 truncate">{fileName ?? 'Laporan.pdf'}</p>
                <p className="text-[11px] text-emerald-600">PDF laporan akan dikirim bersama teks analisa.</p>
              </div>
            </div>
          )}

          {/* Caption carrier — hanya muncul jika ADA foto DAN video DAN ada teks.
              Keduanya tetap dikirim; ini memilih mana yang digabung dengan teks. */}
          {imageUrl && videoUrl && message.trim() && (
            <div className="mb-3 p-3 bg-pln-surface rounded-xl border border-pln-border">
              <p className="text-xs font-semibold text-gray-700 mb-0.5">Laporan ini ada Foto & Video 📎</p>
              <p className="text-[11px] text-gray-500 mb-2.5">
                Keduanya akan dikirim. Pilih mana yang ditampilkan bersama teks laporan:
              </p>
              <div className="flex gap-2 flex-wrap">
                <button type="button" onClick={() => setCaptionOn('image')}
                  className={['px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors', captionOn === 'image' ? 'bg-pln-blue border-pln-blue text-white' : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue'].join(' ')}>
                  🖼️ Teks di Foto
                </button>
                <button type="button" onClick={() => setCaptionOn('video')}
                  className={['px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors', captionOn === 'video' ? 'bg-pln-blue border-pln-blue text-white' : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue'].join(' ')}>
                  🎥 Teks di Video
                </button>
              </div>
              <p className="text-[10px] text-gray-400 mt-2">
                {captionOn === 'image'
                  ? 'Urutan kirim: Foto (dengan teks) → Video.'
                  : 'Urutan kirim: Video (dengan teks) → Foto.'}
              </p>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 border-t border-pln-border">
            <button
              type="button"
              onClick={() => { onClose(); onOpenSettings() }}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-pln-blue transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              Kelola Penerima
            </button>

            <Button
              variant="success"
              size="md"
              disabled={!selected.size || (!message.trim() && !imageUrl && !videoUrl && !documentUrl)}
              icon={<Send className="h-4 w-4" />}
              onClick={handleSend}
            >
              Kirim ke {selected.size || '—'} Penerima
            </Button>
          </div>
        </>
      )}
    </Modal>
  )
}
