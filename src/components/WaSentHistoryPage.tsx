import { useState, useEffect, useCallback } from 'react'
import { RefreshCw, Trash2, Loader2, CheckCircle2, MessageSquare, Clock, AlertCircle } from 'lucide-react'
import type { GatewayConfig } from '../types'
import { listWaSent, revokeWaSent, type WaSentLog } from '../lib/wa-gateway'

const WINDOW_MS = 2 * 24 * 60 * 60 * 1000   // WhatsApp delete-for-everyone ≈ 2 hari

function fmtTime(s: string): string {
  try { return new Date(s.endsWith('Z') || s.includes('T') ? s : s.replace(' ', 'T')).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return s }
}
function withinWindow(s: string): boolean {
  try { return (Date.now() - new Date(s.replace(' ', 'T')).getTime()) < WINDOW_MS } catch { return false }
}

export function WaSentHistoryPage({ config }: { config: GatewayConfig }) {
  const [rows, setRows] = useState<WaSentLog[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    setRows(await listWaSent(3))
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const handleRevoke = async (id: number) => {
    if (busy) return
    if (!window.confirm('Tarik / hapus pesan ini untuk semua penerima?\n\nHanya berhasil dalam ~2 hari sejak terkirim. Jika penerima sudah membaca, bubble pesan tetap dihapus tapi mungkin sudah terlihat.')) return
    setBusy(id); setErr('')
    const r = await revokeWaSent(id, config)
    setBusy(null)
    if (r.ok) setRows(prev => prev.map(x => x.id === id ? { ...x, revoked: 1, revoked_at: new Date().toISOString() } : x))
    else setErr(r.error ?? 'Gagal menarik pesan')
  }

  const gwReady = Boolean(config.url && config.apiKey)

  return (
    <div className="space-y-3 max-w-3xl">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">Pesan yang dikirim lewat gateway (3 hari terakhir). Bisa ditarik dalam ~2 hari.</p>
        <button type="button" onClick={load} disabled={loading}
          className="flex items-center gap-1.5 h-9 px-3 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50">
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Muat ulang
        </button>
      </div>

      {!gwReady && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
          <AlertCircle className="h-4 w-4 flex-shrink-0" /> Gateway belum dikonfigurasi — tombol Tarik tidak akan berfungsi.
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 flex-shrink-0" /> {err}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-gray-400"><Loader2 className="h-7 w-7 mx-auto mb-2 animate-spin text-pln-blue" /> Memuat riwayat…</div>
      ) : rows.length === 0 ? (
        <div className="py-16 text-center text-sm text-gray-400"><MessageSquare className="h-10 w-10 mx-auto mb-2 text-gray-300" /> Belum ada pesan terkirim.</div>
      ) : (
        <div className="space-y-2">
          {rows.map(row => {
            const revoked = row.revoked === 1
            const canRevoke = !revoked && withinWindow(row.created_at)
            return (
              <div key={row.id} className={`rounded-xl border bg-white p-3 ${revoked ? 'border-gray-200 opacity-70' : 'border-pln-border'}`}>
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-gray-800 truncate">{row.recipient || row.destination}</span>
                      <span className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-pln-surface text-gray-500">{row.media}</span>
                      {row.lokasi && <span className="text-[10px] text-gray-400">{row.lokasi}</span>}
                    </div>
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2 whitespace-pre-wrap break-words">{row.preview || '—'}</p>
                    <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-gray-400">
                      <Clock className="h-3 w-3" /> {fmtTime(row.created_at)}
                      {row.sent_by && <span>· {row.sent_by}</span>}
                    </div>
                  </div>
                  <div className="flex-shrink-0">
                    {revoked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500"><CheckCircle2 className="h-3.5 w-3.5" /> Ditarik</span>
                    ) : canRevoke ? (
                      <button type="button" onClick={() => handleRevoke(row.id)} disabled={busy === row.id || !gwReady}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-red-200 text-red-500 text-xs font-semibold hover:bg-red-50 transition-colors disabled:opacity-50">
                        {busy === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Tarik
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-400 italic">Lewat batas</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
