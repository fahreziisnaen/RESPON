import React, { useState, useEffect, useCallback } from 'react'
import { Eye, Pencil, Trash2, RefreshCw, X, Copy, Check, AlertTriangle, Clock } from 'lucide-react'
import { listGangguan, getGangguan, deleteGangguan } from '../lib/gangguan-api'
import { generateDeklarasi } from '../lib/templates'
import type { GangguanRecord, DeklarasiFormData } from '../types'

type DeklarasiRecord = GangguanRecord & { data: DeklarasiFormData }

interface RiwayatGangguanProps {
  onEdit: (id: number, data: DeklarasiFormData) => void
}

const JENIS_BADGE: Record<string, string> = {
  'Gangguan Penghantar': 'badge badge-orange',
  'Gangguan Kabel':      'badge badge-orange',
  'Gangguan Trafo':      'badge badge-red',
  'Gangguan IBT':        'badge badge-red',
  'Gangguan GI':         'badge badge-blue',
  'Gangguan Bus':        'badge badge-purple',
  'Gangguan Reaktor':    'badge badge-yellow',
  'Gangguan Kapasitor Bank': 'badge badge-green',
}

const JENIS_LEFT: Record<string, string> = {
  'Gangguan Penghantar': 'bg-orange-400',
  'Gangguan Kabel':      'bg-orange-400',
  'Gangguan Trafo':      'bg-red-400',
  'Gangguan IBT':        'bg-red-400',
  'Gangguan GI':         'bg-pln-blue',
  'Gangguan Bus':        'bg-purple-400',
  'Gangguan Reaktor':    'bg-yellow-400',
  'Gangguan Kapasitor Bank': 'bg-green-400',
}

function jenisLeftColor(jenis: string) {
  return JENIS_LEFT[jenis] ?? 'bg-gray-300'
}
function jenisBadgeClass(jenis: string) {
  return JENIS_BADGE[jenis] ?? 'badge badge-gray'
}

function ViewModal({ record, onClose }: { record: GangguanRecord & { data: DeklarasiFormData }; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const message = generateDeklarasi(record.data)

  const handleCopy = () => {
    navigator.clipboard.writeText(message).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 animate-fade-in">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-card-lg w-full sm:max-w-lg flex flex-col h-[92vh] sm:h-auto sm:max-h-[85vh] animate-slide-up">
        {/* Drag handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="h-1 w-10 rounded-full bg-pln-border" />
        </div>
        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-4 border-b border-pln-border flex-shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={jenisBadgeClass(record.jenis_deklarasi)}>
                {record.jenis_deklarasi}
              </span>
              <span className="text-xs text-gray-400">#{record.id}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Clock className="h-3 w-3" />
              <span>{record.tanggal}</span>
              {record.waktu && <span>· {record.waktu} WIB</span>}
              {record.lokasi && <span>· {record.lokasi}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-xl text-gray-400 hover:bg-pln-surface ml-2 flex-shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-gray-800 leading-relaxed bg-pln-surface rounded-xl p-3 sm:p-4 border border-pln-border break-words">
            {message}
          </pre>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-pln-border">
          <button
            type="button"
            onClick={handleCopy}
            className={[
              'w-full flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-all duration-200',
              copied
                ? 'bg-green-50 text-green-700 border border-green-200'
                : 'bg-pln-blue text-white hover:bg-pln-blue-dark active:scale-[0.98]',
            ].join(' ')}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Tersalin!' : 'Salin Pesan'}
          </button>
        </div>
      </div>
    </div>
  )
}

export const RiwayatGangguan: React.FC<RiwayatGangguanProps> = ({ onEdit }) => {
  const [list, setList] = useState<GangguanRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [viewRecord, setViewRecord] = useState<DeklarasiRecord | null>(null)
  const [loadingViewId, setLoadingViewId] = useState<number | null>(null)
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
    if (record) setViewRecord(record as DeklarasiRecord)
  }

  const handleEdit = async (id: number) => {
    const record = await getGangguan(id)
    if (record?.data) onEdit(id, record.data as DeklarasiFormData)
  }

  const handleDelete = async (id: number) => {
    setDeleting(true)
    await deleteGangguan(id)
    setDeleting(false)
    setDeleteConfirmId(null)
    refresh()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-gray-400 text-sm gap-2">
        <RefreshCw className="h-4 w-4 animate-spin" />
        Memuat riwayat gangguan...
      </div>
    )
  }

  return (
    <>
      <div className="space-y-3">
        {/* Toolbar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-700">{list.length}</span>
            <span className="text-sm text-gray-400">gangguan tersimpan</span>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs text-gray-600 hover:bg-pln-surface shadow-card transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {/* Empty state */}
        {list.length === 0 && (
          <div className="card p-10 text-center border-dashed">
            <div className="h-12 w-12 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle className="h-6 w-6 text-gray-300" />
            </div>
            <p className="text-sm font-semibold text-gray-500">Belum ada gangguan tersimpan</p>
            <p className="text-xs text-gray-400 mt-1">
              Generate deklarasi lalu klik "Simpan Gangguan"
            </p>
          </div>
        )}

        {/* Cards */}
        {list.map(g => {
          const isConfirmingDelete = deleteConfirmId === g.id
          const leftColor = jenisLeftColor(g.jenis_deklarasi)

          return (
            <div
              key={g.id}
              className="card overflow-hidden flex hover:shadow-card-md transition-shadow duration-200"
            >
              {/* Left accent bar */}
              <div className={['w-1 flex-shrink-0', leftColor].join(' ')} />

              <div className="flex-1 min-w-0 px-4 py-3.5">
                {/* Top row */}
                <div className="flex items-start gap-2 mb-1">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={jenisBadgeClass(g.jenis_deklarasi)}>
                        {g.jenis_deklarasi}
                      </span>
                      {g.jenis_gangguan && (
                        <span className="badge badge-gray">{g.jenis_gangguan}</span>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-gray-300 flex-shrink-0 font-mono">#{g.id}</span>
                </div>

                {/* Meta row */}
                <div className="flex items-center gap-2 text-xs text-gray-500 mt-1.5 flex-wrap">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3 text-gray-300" />
                    <span>{g.tanggal}</span>
                  </div>
                  {g.waktu && <span className="text-gray-300">·</span>}
                  {g.waktu && <span>{g.waktu} WIB</span>}
                  {g.lokasi && <span className="text-gray-300">·</span>}
                  {g.lokasi && <span className="font-medium text-gray-600">{g.lokasi}</span>}
                </div>

                {/* Divider + action row */}
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-pln-border/40">
                  <span className="text-[10px] text-gray-300">
                    Disimpan {g.created_at}
                  </span>

                  {!isConfirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <ActionBtn
                        title="Lihat pesan"
                        onClick={() => handleView(g.id)}
                        disabled={loadingViewId === g.id}
                        className="hover:bg-pln-blue-50 hover:text-pln-blue"
                      >
                        {loadingViewId === g.id
                          ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          : <Eye className="h-3.5 w-3.5" />}
                      </ActionBtn>
                      <ActionBtn
                        title="Edit"
                        onClick={() => handleEdit(g.id)}
                        className="hover:bg-amber-50 hover:text-amber-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </ActionBtn>
                      <ActionBtn
                        title="Hapus"
                        onClick={() => setDeleteConfirmId(g.id)}
                        className="hover:bg-red-50 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </ActionBtn>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 animate-fade-in">
                      <span className="text-xs text-red-500 font-medium">Hapus data ini?</span>
                      <button
                        type="button"
                        onClick={() => handleDelete(g.id)}
                        disabled={deleting}
                        className="h-7 px-3 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 disabled:opacity-50 transition-colors"
                      >
                        {deleting ? '...' : 'Hapus'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="h-7 px-2.5 rounded-lg border border-pln-border text-xs text-gray-500 hover:bg-pln-surface transition-colors"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {viewRecord && (
        <ViewModal record={viewRecord} onClose={() => setViewRecord(null)} />
      )}
    </>
  )
}

function ActionBtn({
  children, title, onClick, disabled, className,
}: {
  children: React.ReactNode
  title: string
  onClick: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={[
        'h-7 w-7 flex items-center justify-center rounded-lg text-gray-300 transition-colors disabled:opacity-40',
        className ?? '',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
