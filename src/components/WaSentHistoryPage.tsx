import { useState, useEffect, useCallback } from 'react'
import { RefreshCw, Trash2, Loader2, CheckCircle2, MessageSquare, Clock, AlertCircle } from 'lucide-react'
import type { GatewayConfig } from '../types'
import { listWaSent, revokeWaSent, type WaSentLog } from '../lib/wa-gateway'

const WINDOW_MS = 2 * 24 * 60 * 60 * 1000   // WhatsApp delete-for-everyone ≈ 2 hari

const KIND_LABEL: Record<string, string> = {
  image: 'Flyer / Gambar',
  video: 'Video / MP4 SLD',
  document: 'PDF',
  pesan: 'Pesan teks',
  text: 'Pesan teks',
}
const kindLabel = (k: string) => KIND_LABEL[k] ?? k

function fmtTime(s: string): string {
  try { return new Date(s.endsWith('Z') || s.includes('T') ? s : s.replace(' ', 'T')).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return s }
}
function withinWindow(s: string): boolean {
  try { return (Date.now() - new Date(s.replace(' ', 'T')).getTime()) < WINDOW_MS } catch { return false }
}

export function WaSentHistoryPage({ config }: { config: GatewayConfig }) {
  const [rows, setRows] = useState<WaSentLog[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)   // key: `${id}` (semua) | `${id}:${jobId}` (satu item)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    setRows(await listWaSent(3))
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  // jobId kosong → tarik semua item baris; ada jobId → tarik item itu saja.
  const handleRevoke = async (row: WaSentLog, jobId?: string) => {
    if (busy) return
    const key = jobId ? `${row.id}:${jobId}` : `${row.id}`
    const what = jobId ? `item "${kindLabel(row.parts.find(p => p.jobId === jobId)?.kind ?? '')}"` : 'SEMUA item kiriman ini'
    if (!window.confirm(`Tarik / hapus ${what} untuk semua penerima?\n\nHanya berhasil dalam ~2 hari sejak terkirim. Jika penerima sudah membaca, pesan tetap dihapus tapi mungkin sudah terlihat.`)) return
    setBusy(key); setErr('')
    const r = await revokeWaSent(row.id, config, jobId)
    setBusy(null)
    if (r.ok) {
      setRows(prev => prev.map(x => x.id === row.id ? {
        ...x,
        parts: r.parts ?? x.parts.map(p => (!jobId || p.jobId === jobId) ? { ...p, revoked: 1 } : p),
        revoked: r.revoked ?? x.revoked,
        revoked_at: r.revoked ? new Date().toISOString() : x.revoked_at,
      } : x))
    } else setErr(r.error ?? 'Gagal menarik pesan')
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
            const inWindow = withinWindow(row.created_at)
            const multi = row.parts.length > 1
            const anyLeft = row.parts.some(p => p.revoked !== 1)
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
                  {/* Aksi level baris — single item: Tarik; multi item: Tarik semua */}
                  <div className="flex-shrink-0">
                    {revoked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500"><CheckCircle2 className="h-3.5 w-3.5" /> Ditarik</span>
                    ) : (inWindow && anyLeft) ? (
                      <button type="button" onClick={() => handleRevoke(row)} disabled={busy != null || !gwReady}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-red-200 text-red-500 text-xs font-semibold hover:bg-red-50 transition-colors disabled:opacity-50">
                        {busy === `${row.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} {multi ? 'Tarik semua' : 'Tarik'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-400 italic">Lewat batas</span>
                    )}
                  </div>
                </div>

                {/* Rincian per item — hanya saat kiriman berisi lebih dari 1 item */}
                {multi && (
                  <div className="mt-2.5 border-t border-pln-border/60 pt-2 space-y-1.5">
                    <p className="text-[10px] uppercase tracking-wide font-semibold text-gray-400">Tarik per item</p>
                    {row.parts.map((p, i) => {
                      const pRevoked = p.revoked === 1
                      const pCanRevoke = !pRevoked && inWindow
                      const pKey = `${row.id}:${p.jobId}`
                      return (
                        <div key={p.jobId || i} className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-gray-400 w-4 flex-shrink-0">{i + 1}.</span>
                          <span className="text-xs text-gray-700 flex-1 truncate">{kindLabel(p.kind)}</span>
                          {pRevoked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-400"><CheckCircle2 className="h-3 w-3" /> Ditarik</span>
                          ) : pCanRevoke ? (
                            <button type="button" onClick={() => handleRevoke(row, p.jobId)} disabled={busy != null || !gwReady}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-red-200 text-red-500 text-[11px] font-semibold hover:bg-red-50 transition-colors disabled:opacity-50">
                              {busy === pKey ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />} Tarik
                            </button>
                          ) : (
                            <span className="text-[10px] text-gray-400 italic">Lewat batas</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
