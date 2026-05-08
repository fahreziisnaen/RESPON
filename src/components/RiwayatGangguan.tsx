import React, { useState, useEffect, useCallback } from 'react'
import { Eye, Pencil, Trash2, RefreshCw, X, Copy, Check, AlertTriangle } from 'lucide-react'
import { listGangguan, getGangguan, deleteGangguan } from '../lib/gangguan-api'
import { generateDeklarasi } from '../lib/templates'
import type { GangguanRecord, DeklarasiFormData } from '../types'

interface RiwayatGangguanProps {
  onEdit: (id: number, data: DeklarasiFormData) => void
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{record.jenis_deklarasi}</h3>
            <p className="text-xs text-gray-500">{record.tanggal} · {record.waktu} · {record.lokasi}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 leading-relaxed bg-gray-50 rounded-xl p-4 border border-gray-200">
            {message}
          </pre>
        </div>

        <div className="px-5 py-4 border-t border-gray-200">
          <button
            type="button"
            onClick={handleCopy}
            className={[
              'w-full flex items-center justify-center gap-2 h-10 rounded-xl text-sm font-medium transition-colors',
              copied
                ? 'bg-green-50 text-green-700 border border-green-200'
                : 'bg-pln-blue text-white hover:bg-pln-blue/90',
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
  const [viewRecord, setViewRecord] = useState<(GangguanRecord & { data: DeklarasiFormData }) | null>(null)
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
    if (record) setViewRecord(record)
  }

  const handleEdit = async (id: number) => {
    const record = await getGangguan(id)
    if (record?.data) onEdit(id, record.data)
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
      <div className="flex items-center justify-center py-20 text-gray-400 text-sm gap-2">
        <RefreshCw className="h-4 w-4 animate-spin" />
        Memuat data...
      </div>
    )
  }

  return (
    <>
      <div className="space-y-3">
        {/* Toolbar */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{list.length} gangguan tersimpan</p>
          <button
            type="button"
            onClick={refresh}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {/* Empty state */}
        {list.length === 0 && (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center">
            <AlertTriangle className="h-8 w-8 text-gray-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-500">Belum ada gangguan tersimpan</p>
            <p className="text-xs text-gray-400 mt-1">
              Generate deklarasi lalu klik "Simpan Gangguan"
            </p>
          </div>
        )}

        {/* List */}
        {list.map(g => {
          const isConfirmingDelete = deleteConfirmId === g.id

          return (
            <div
              key={g.id}
              className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden"
            >
              <div className="flex items-center gap-4 px-5 py-4">
                {/* Meta */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {g.jenis_deklarasi}
                    </span>
                    <span className="text-xs text-gray-400">#{g.id}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-500 flex-wrap">
                    <span>{g.tanggal}</span>
                    {g.waktu && <span>· {g.waktu} WIB</span>}
                    {g.lokasi && <span>· {g.lokasi}</span>}
                    {g.jenis_gangguan && (
                      <span className="bg-orange-50 text-orange-600 border border-orange-200 px-1.5 py-0.5 rounded-md">
                        {g.jenis_gangguan}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Disimpan: {g.created_at}
                  </p>
                </div>

                {/* Actions */}
                {!isConfirmingDelete ? (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleView(g.id)}
                      disabled={loadingViewId === g.id}
                      title="Lihat pesan"
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-blue-50 hover:text-pln-blue transition-colors disabled:opacity-40"
                    >
                      {loadingViewId === g.id
                        ? <RefreshCw className="h-4 w-4 animate-spin" />
                        : <Eye className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(g.id)}
                      title="Edit"
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-amber-50 hover:text-amber-600 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(g.id)}
                      title="Hapus"
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-shrink-0 animate-fade-in">
                    <span className="text-xs text-red-600 font-medium">Hapus?</span>
                    <button
                      type="button"
                      onClick={() => handleDelete(g.id)}
                      disabled={deleting}
                      className="h-7 px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
                    >
                      {deleting ? '...' : 'Ya'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(null)}
                      className="h-7 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-50 transition-colors"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* View Modal */}
      {viewRecord && (
        <ViewModal record={viewRecord} onClose={() => setViewRecord(null)} />
      )}
    </>
  )
}
