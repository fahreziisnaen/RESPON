import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Eye, Pencil, Trash2, RefreshCw, X, Copy, Check, AlertTriangle, Clock,
  FileText, Zap, History, ClipboardList, Database, CopyPlus, MessageSquare, FileCheck2,
} from 'lucide-react'
import { listGangguan, getGangguan, deleteGangguan } from '../lib/gangguan-api'
import { SearchableSelect } from './ui/SearchableSelect'
import {
  generateDeklarasi, generateLaporan, generateJurnalGangguan,
  generateLaporanPekerjaan, generateJurnalBeban, generateTemuan, generateBriefingPdkb,
} from '../lib/templates'
import { WaSentHistoryPage } from './WaSentHistoryPage'
import {
  GangguanRecord, HistoryType, DeklarasiFormData, LaporanFormData, JurnalGangguanFormData,
  LaporanPekerjaanFormData, JurnalBebanFormData, TemuanFormData, BriefingPdkbFormData, GatewayConfig,
  BIDANG_LIST,
} from '../types'

interface RiwayatPageProps {
  onEditDeklarasi: (id: number, data: DeklarasiFormData) => void
  onEditRecord: (id: number, type: HistoryType, data: unknown) => void
  allowedTypes?: HistoryType[]
  allowedLokasi?: string[]
  allowedUltg?: string[]
  gatewayConfig?: GatewayConfig
}

// ── Type meta ─────────────────────────────────────────────

const TYPE_META: Record<HistoryType, { label: string; icon: React.ElementType; color: string; badge: string }> = {
  deklarasi:         { label: 'Deklarasi',         icon: AlertTriangle, color: 'text-pln-blue',    badge: 'bg-pln-blue-50 text-pln-blue border-pln-blue-100'    },
  laporan:           { label: 'Laporan',            icon: ClipboardList, color: 'text-emerald-600', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200'   },
  manuver:           { label: 'Jurnal Manuver',     icon: Zap,           color: 'text-amber-600',   badge: 'bg-amber-50 text-amber-700 border-amber-200'         },
  jurnal_gangguan:   { label: 'Jurnal Gangguan',    icon: History,       color: 'text-red-600',     badge: 'bg-red-50 text-red-700 border-red-200'               },
  laporan_pekerjaan: { label: 'Laporan Pekerjaan',  icon: FileText,      color: 'text-indigo-600',  badge: 'bg-indigo-50 text-indigo-700 border-indigo-200'      },
  laporan_beban:     { label: 'Jurnal Beban',      icon: Database,      color: 'text-emerald-600', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200'    },
  temuan:            { label: 'Temuan Anomali',    icon: AlertTriangle, color: 'text-red-500',     badge: 'bg-red-50 text-red-700 border-red-200'                },
  briefing_pdkb:     { label: 'Briefing PDKB',     icon: FileCheck2,    color: 'text-sky-600',     badge: 'bg-sky-50 text-sky-700 border-sky-200'                },
}

const TYPE_LEFT: Record<HistoryType, string> = {
  deklarasi:         'bg-pln-blue',
  laporan:           'bg-emerald-500',
  manuver:           'bg-amber-500',
  jurnal_gangguan:   'bg-red-500',
  laporan_pekerjaan: 'bg-indigo-500',
  laporan_beban:     'bg-emerald-500',
  temuan:            'bg-red-500',
  briefing_pdkb:     'bg-sky-500',
}

const ALL_TYPES: HistoryType[] = ['deklarasi', 'laporan', 'manuver', 'jurnal_gangguan', 'laporan_pekerjaan', 'laporan_beban', 'temuan', 'briefing_pdkb']

// ── Generate message from stored data ─────────────────────

function resolveMessage(record: GangguanRecord & { data: unknown }): string {
  const data = record.data as Record<string, unknown>
  // Manuver stores _message at save time (template can change)
  if (record.type === 'manuver' && typeof data._message === 'string') return data._message
  try {
    if (record.type === 'deklarasi')          return generateDeklarasi(data as unknown as DeklarasiFormData)
    if (record.type === 'laporan')            return generateLaporan(data as unknown as LaporanFormData)
    if (record.type === 'jurnal_gangguan')    return generateJurnalGangguan(data as unknown as JurnalGangguanFormData)
    if (record.type === 'laporan_pekerjaan')  return generateLaporanPekerjaan(data as unknown as LaporanPekerjaanFormData)
    if (record.type === 'temuan')             return generateTemuan(data as unknown as TemuanFormData)
    if (record.type === 'briefing_pdkb')      return generateBriefingPdkb(data as unknown as BriefingPdkbFormData)
    if (record.type === 'laporan_beban') {
      const d = { ...data }
      if (!Array.isArray(d.pekHariIni)) d.pekHariIni = d.pekHariIni ? [String(d.pekHariIni)] : ['']
      if (!Array.isArray(d.pekBesok))   d.pekBesok   = d.pekBesok   ? [String(d.pekBesok)]   : ['']
      return generateJurnalBeban(d as unknown as JurnalBebanFormData)
    }
  } catch {
    return '(Tidak dapat memuat pesan)'
  }
  return typeof data._message === 'string' ? data._message : '(Tidak dapat memuat pesan)'
}

// ── View Modal ────────────────────────────────────────────

function ViewModal({
  record, onClose,
}: {
  record: GangguanRecord & { data: unknown }
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const message = useMemo(() => resolveMessage(record), [record])
  const meta = TYPE_META[record.type] ?? TYPE_META.deklarasi

  const data = record.data as Record<string, unknown>
  const photoGridUrl = typeof data?.photoGridUrl === 'string' ? data.photoGridUrl : ''
  const photoUrls = Array.isArray(data?.photoUrls) ? data.photoUrls as string[] : []
  const videoUrl = typeof data?.videoUrl === 'string' ? data.videoUrl : ''
  const hasMedia = photoGridUrl || photoUrls.length > 0 || videoUrl

  const handleCopy = () => {
    navigator.clipboard.writeText(message).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 animate-fade-in">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-card-lg w-full sm:max-w-lg flex flex-col h-[92vh] sm:h-auto sm:max-h-[85vh] animate-slide-up">
        <div className="sm:hidden flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="h-1 w-10 rounded-full bg-pln-border" />
        </div>
        <div className="flex items-start justify-between px-5 pt-4 pb-4 border-b border-pln-border flex-shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={['text-xs font-semibold px-2 py-0.5 rounded-full border', meta.badge].join(' ')}>
                {meta.label}
              </span>
              <span className="text-xs text-gray-400">#{record.id}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
              <Clock className="h-3 w-3" />
              <span>{record.tanggal}</span>
              {record.waktu && <span>· {record.waktu} WIB</span>}
              {record.lokasi && <span>· {record.lokasi}</span>}
              {record.jenis_gangguan && <span>· {record.jenis_gangguan}</span>}
            </div>
          </div>
          <button type="button" onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-xl text-gray-400 hover:bg-pln-surface ml-2 flex-shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Media preview */}
          {hasMedia && (
            <div className="space-y-2">
              {/* Foto grid */}
              {photoGridUrl && (
                <div className="rounded-xl overflow-hidden border border-pln-border">
                  <img src={photoGridUrl} alt="Foto grid" className="w-full block" />
                </div>
              )}
              {/* Foto individual jika tidak ada grid */}
              {!photoGridUrl && photoUrls.length > 0 && (
                <div className={['grid gap-1.5', photoUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'].join(' ')}>
                  {photoUrls.map((url, idx) => (
                    <div key={idx} className="rounded-xl overflow-hidden border border-pln-border aspect-square bg-gray-100">
                      <img src={url} alt={`foto ${idx + 1}`} className="h-full w-full object-cover" />
                    </div>
                  ))}
                </div>
              )}
              {/* Video */}
              {videoUrl && (
                <div className="rounded-xl overflow-hidden border border-pln-border bg-black">
                  <video src={videoUrl} controls className="w-full max-h-56 block" />
                </div>
              )}
            </div>
          )}

          <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-gray-800 leading-relaxed bg-pln-surface rounded-xl p-3 sm:p-4 border border-pln-border break-words">
            {message}
          </pre>
        </div>

        <div className="px-5 py-4 border-t border-pln-border">
          <button type="button" onClick={handleCopy}
            className={[
              'w-full flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-all duration-200',
              copied
                ? 'bg-green-50 text-green-700 border border-green-200'
                : 'bg-pln-blue text-white hover:bg-pln-blue-dark active:scale-[0.98]',
            ].join(' ')}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Tersalin!' : 'Salin Pesan'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── ActionBtn ─────────────────────────────────────────────

function ActionBtn({ children, title, onClick, disabled, className }: {
  children: React.ReactNode; title: string; onClick: () => void; disabled?: boolean; className?: string
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={['h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 transition-colors disabled:opacity-40', className ?? ''].join(' ')}>
      {children}
    </button>
  )
}

// ── Main Component ────────────────────────────────────────

export const RiwayatPage: React.FC<RiwayatPageProps> = ({ onEditDeklarasi, onEditRecord, allowedTypes, allowedLokasi, allowedUltg, gatewayConfig }) => {
  const [section, setSection] = useState<'catatan' | 'wa'>('catatan')
  const [list, setList] = useState<GangguanRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [filterType, setFilterType] = useState<HistoryType | 'all'>('all')
  const [filterLokasi, setFilterLokasi] = useState('')
  const [viewRecord, setViewRecord] = useState<(GangguanRecord & { data: unknown }) | null>(null)
  const [loadingViewId, setLoadingViewId] = useState<number | null>(null)
  const [loadingDupId, setLoadingDupId] = useState<number | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    const data = await listGangguan()
    setList(data)
    setLoading(false)
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const handleView = async (id: number) => {
    setLoadingViewId(id)
    const record = await getGangguan(id)
    setLoadingViewId(null)
    if (record) setViewRecord(record)
  }

  const handleEdit = async (g: GangguanRecord) => {
    const record = await getGangguan(g.id)
    if (!record?.data) return
    if (g.type === 'deklarasi') {
      onEditDeklarasi(g.id, record.data as DeklarasiFormData)
    } else {
      onEditRecord(g.id, g.type, record.data)
    }
  }

  const handleDuplicate = async (g: GangguanRecord) => {
    setLoadingDupId(g.id)
    const record = await getGangguan(g.id)
    setLoadingDupId(null)
    if (!record?.data) return
    if (g.type === 'deklarasi') {
      onEditDeklarasi(0, record.data as DeklarasiFormData)
    } else {
      onEditRecord(0, g.type, record.data)
    }
  }

  const handleDelete = async (id: number) => {
    setDeleting(true)
    await deleteGangguan(id)
    setDeleting(false)
    setDeleteConfirmId(null)
    setList(prev => prev.filter(r => r.id !== id))
  }

  const visibleTypes = useMemo(() =>
    allowedTypes ? ALL_TYPES.filter(t => allowedTypes.includes(t)) : ALL_TYPES,
    [allowedTypes],
  )

  const baseList = useMemo(() => {
    const lokasiSet = allowedLokasi !== undefined ? new Set(allowedLokasi) : null
    const bidangSet = allowedUltg !== undefined ? new Set<string>(BIDANG_LIST) : null
    const ultgSet = allowedUltg !== undefined
      ? new Set(allowedUltg.flatMap(u => {
          const p = u.split(' - ')
          return p.length > 1 ? [u, p.slice(1).join(' - ').trim()] : [u]
        }))
      : null

    return list.filter(r => {
      if (allowedTypes && !allowedTypes.includes(r.type)) return false
      if (lokasiSet !== null) {
        const loc = (r.lokasi ?? '').trim()
        if (lokasiSet.has(loc)) return true
        // Deklarasi/Laporan Penghantar berformat "GI Dari - GI Ke": cocok jika salah satu ujung masuk ULTG user
        if (allowedUltg !== undefined && (r.type === 'deklarasi' || r.type === 'laporan') && loc.includes(' - ')) {
          if (loc.split(' - ').some(ep => lokasiSet.has(ep.trim()))) return true
        }
        // Laporan Pekerjaan per-Bidang milik admin_ultg (lokasi = nama bidang / ULTG; server sudah filter milik ULTG lain)
        if (r.type === 'laporan_pekerjaan' && (bidangSet?.has(loc) || ultgSet?.has(loc))) {
          return true
        }
        return false
      }
      return true
    })
  }, [list, allowedTypes, allowedLokasi, allowedUltg])

  // Unique lokasi values for filter
  const lokasiOptions = useMemo(() =>
    [...new Set(baseList.map(r => r.lokasi).filter(Boolean))].sort(),
    [baseList],
  )

  const filtered = useMemo(() => baseList.filter(r => {
    if (filterType !== 'all' && r.type !== filterType) return false
    if (filterLokasi && r.lokasi !== filterLokasi) return false
    return true
  }), [baseList, filterType, filterLokasi])

  const countByType = useMemo(() => {
    const counts: Record<string, number> = { all: baseList.length }
    for (const t of ALL_TYPES) counts[t] = baseList.filter(r => r.type === t).length
    return counts
  }, [baseList])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-gray-400 text-sm gap-2">
        <RefreshCw className="h-4 w-4 animate-spin" />
        Memuat riwayat...
      </div>
    )
  }

  return (
    <>
      <div className="space-y-4">

        {/* Section toggle: Catatan tersimpan vs Riwayat Kirim WA */}
        <div className="flex rounded-xl border border-pln-border overflow-hidden text-sm font-semibold w-full max-w-md">
          {([['catatan', 'Catatan Tersimpan', Database], ['wa', 'Riwayat Kirim WA', MessageSquare]] as [typeof section, string, React.ElementType][]).map(([s, label, Icon]) => (
            <button key={s} type="button" onClick={() => setSection(s)}
              className={`flex-1 py-2 flex items-center justify-center gap-1.5 transition-colors ${section === s ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface'}`}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {section === 'wa' ? (
          <WaSentHistoryPage config={gatewayConfig ?? { url: '', apiKey: '', from: '' }} />
        ) : (<>

        {/* Filter bar */}
        <div className="card p-3 space-y-3">
          {/* Type tabs */}
          <div className="flex gap-1.5 flex-wrap">
            <button type="button"
              onClick={() => setFilterType('all')}
              className={[
                'h-7 px-3 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5',
                filterType === 'all'
                  ? 'bg-gray-800 text-white border-gray-800'
                  : 'bg-white text-gray-600 border-pln-border hover:bg-pln-surface',
              ].join(' ')}>
              <Database className="h-3 w-3" /> Semua ({countByType.all})
            </button>
            {visibleTypes.map(t => {
              const m = TYPE_META[t]
              const Icon = m.icon
              return (
                <button key={t} type="button"
                  onClick={() => setFilterType(t)}
                  className={[
                    'h-7 px-3 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5',
                    filterType === t
                      ? [m.badge, 'font-semibold'].join(' ')
                      : 'bg-white text-gray-600 border-pln-border hover:bg-pln-surface',
                  ].join(' ')}>
                  <Icon className="h-3 w-3" /> {m.label} ({countByType[t] ?? 0})
                </button>
              )
            })}
          </div>

          {/* Lokasi + Refresh row */}
          <div className="flex items-center gap-2">
            <SearchableSelect
              value={filterLokasi}
              onChange={v => setFilterLokasi(v)}
              options={[{ value: '', label: '— Semua lokasi —' }, ...lokasiOptions.map(l => ({ value: l, label: l }))]}
              className="!h-8 !text-xs flex-1"
            />
            <button type="button" onClick={refresh}
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs text-gray-600 hover:bg-pln-surface transition-colors flex-shrink-0">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* Count */}
        <div className="flex items-center gap-1.5 px-1">
          <span className="text-sm font-semibold text-gray-700">{filtered.length}</span>
          <span className="text-sm text-gray-400">
            {filtered.length === baseList.length ? 'catatan tersimpan' : `dari ${baseList.length} catatan`}
          </span>
        </div>

        {/* Empty state */}
        {filtered.length === 0 && (
          <div className="card p-10 text-center border-dashed">
            <div className="h-12 w-12 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3">
              <FileText className="h-6 w-6 text-gray-300" />
            </div>
            <p className="text-sm font-semibold text-gray-500">
              {baseList.length === 0 ? 'Belum ada catatan tersimpan' : 'Tidak ada catatan yang cocok'}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              {baseList.length === 0
                ? 'Isi form lalu klik "Simpan ke Riwayat"'
                : 'Coba ubah filter di atas'}
            </p>
          </div>
        )}

        {/* Cards */}
        {filtered.map(g => {
          const meta    = TYPE_META[g.type] ?? TYPE_META.deklarasi
          const Icon    = meta.icon
          const isConfirmingDelete = deleteConfirmId === g.id

          return (
            <div key={g.id}
              className="card overflow-hidden flex hover:shadow-card-md transition-shadow duration-200">
              <div className={['w-1 flex-shrink-0', TYPE_LEFT[g.type] ?? 'bg-gray-300'].join(' ')} />

              <div className="flex-1 min-w-0 px-4 py-3.5">
                <div className="flex items-start gap-2 mb-1">
                  <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                    <span className={['text-xs font-semibold px-2 py-0.5 rounded-full border flex items-center gap-1', meta.badge].join(' ')}>
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>
                    {g.jenis_deklarasi && g.type === 'deklarasi' && (
                      <span className="badge badge-gray">{g.jenis_deklarasi}</span>
                    )}
                    {g.jenis_gangguan && (
                      <span className="badge badge-gray">{g.jenis_gangguan}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-gray-300 flex-shrink-0 font-mono">#{g.id}</span>
                </div>

                <div className="flex items-center gap-2 text-xs text-gray-500 mt-1.5 flex-wrap">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3 text-gray-300" />
                    <span>{g.tanggal}</span>
                  </div>
                  {g.waktu && <><span className="text-gray-300">·</span><span>{g.waktu} WIB</span></>}
                  {g.lokasi && <><span className="text-gray-300">·</span><span className="font-medium text-gray-600">{g.lokasi}</span></>}
                </div>

                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-pln-border/40">
                  <span className="text-[10px] text-gray-300">Disimpan {g.created_at}</span>

                  {!isConfirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <ActionBtn title="Lihat pesan" onClick={() => handleView(g.id)}
                        disabled={loadingViewId === g.id}
                        className="hover:bg-pln-blue-50 hover:text-pln-blue">
                        {loadingViewId === g.id
                          ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          : <Eye className="h-3.5 w-3.5" />}
                      </ActionBtn>
                      <ActionBtn title="Edit" onClick={() => handleEdit(g)}
                        className="hover:bg-amber-50 hover:text-amber-600">
                        <Pencil className="h-3.5 w-3.5" />
                      </ActionBtn>
                      <ActionBtn title="Duplikat sebagai baru" onClick={() => handleDuplicate(g)}
                        disabled={loadingDupId === g.id}
                        className="hover:bg-emerald-50 hover:text-emerald-600">
                        {loadingDupId === g.id
                          ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          : <CopyPlus className="h-3.5 w-3.5" />}
                      </ActionBtn>
                      <ActionBtn title="Hapus" onClick={() => setDeleteConfirmId(g.id)}
                        className="hover:bg-red-50 hover:text-red-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </ActionBtn>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 animate-fade-in">
                      <span className="text-xs text-red-500 font-medium">Hapus data ini?</span>
                      <button type="button" onClick={() => handleDelete(g.id)} disabled={deleting}
                        className="h-7 px-3 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 disabled:opacity-50 transition-colors">
                        {deleting ? '...' : 'Hapus'}
                      </button>
                      <button type="button" onClick={() => setDeleteConfirmId(null)}
                        className="h-7 px-2.5 rounded-lg border border-pln-border text-xs text-gray-500 hover:bg-pln-surface transition-colors">
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
        </>)}
      </div>

      {viewRecord && (
        <ViewModal record={viewRecord} onClose={() => setViewRecord(null)} />
      )}
    </>
  )
}
