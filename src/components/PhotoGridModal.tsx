import React, { useState, useEffect, useRef, useCallback } from 'react'
import { X, Upload, Loader2, CheckCircle2, Image, GripVertical, Crop } from 'lucide-react'
import type { PhotoFrame } from '../types'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { PhotoFramer, DEFAULT_FRAME } from './ui/PhotoFramer'
import { buildPhotoGrid, gridCellAspect } from '../lib/photo-grid'
import { uploadWithProgress } from '../lib/upload'

interface PhotoGridModalProps {
  open: boolean
  onClose: () => void
  initialPhotos: string[]
  maxPhotos: number
  onConfirm: (photoUrls: string[], gridUrl: string) => void
}

export const PhotoGridModal: React.FC<PhotoGridModalProps> = ({
  open, onClose, initialPhotos, maxPhotos, onConfirm,
}) => {
  const [photos, setPhotos] = useState<string[]>([])
  const [gridBlobUrl, setGridBlobUrl] = useState<string | null>(null)
  const [buildingPreview, setBuildingPreview] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadState, setUploadState] = useState<{ index: number; total: number; percent: number } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [frames, setFrames] = useState<Record<string, PhotoFrame>>({})   // framing per foto
  const [editUrl, setEditUrl] = useState<string | null>(null)            // foto yg sedang diatur

  // Drag state (mouse)
  const dragFromRef = useRef<number | null>(null)
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null)
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null)

  // Touch drag state
  const touchFromRef = useRef<number | null>(null)
  const touchToRef = useRef<number | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  // Reset when modal opens
  useEffect(() => {
    if (open) {
      setPhotos(initialPhotos)
      setUploading(false)
      setUploadState(null)
      setConfirming(false)
      setDragOverIdx(null)
      setDraggingIdx(null)
      setFrames({})
      setEditUrl(null)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rebuild canvas preview saat daftar foto / framing berubah (debounce agar tak spam saat menggeser)
  useEffect(() => {
    if (!open) return
    if (photos.length === 0) {
      setGridBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
      return
    }
    let cancelled = false
    const absoluteUrls = photos.map(u =>
      u.startsWith('http') ? u : `${window.location.origin}${u}`,
    )
    const framesArr = photos.map(u => frames[u])
    setBuildingPreview(true)
    const t = setTimeout(() => {
      buildPhotoGrid(absoluteUrls, framesArr)
        .then(blob => {
          if (cancelled) return
          const url = URL.createObjectURL(blob)
          setGridBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return url })
        })
        .catch(() => {})
        .finally(() => { if (!cancelled) setBuildingPreview(false) })
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [photos, open, frames])

  // Revoke blob URL on unmount
  useEffect(() => {
    return () => { setGridBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null }) }
  }, [])

  // ── Drag handlers ────────────────────────────────────────────

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    dragFromRef.current = idx
    setDraggingIdx(idx)
    e.dataTransfer.effectAllowed = 'move'
    // Transparent ghost — we draw our own highlight via CSS
    const ghost = document.createElement('div')
    ghost.style.position = 'absolute'
    ghost.style.top = '-9999px'
    document.body.appendChild(ghost)
    e.dataTransfer.setDragImage(ghost, 0, 0)
    setTimeout(() => document.body.removeChild(ghost), 0)
  }

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverIdx !== idx) setDragOverIdx(idx)
  }

  const handleDrop = (e: React.DragEvent, toIdx: number) => {
    e.preventDefault()
    const fromIdx = dragFromRef.current
    dragFromRef.current = null
    setDragOverIdx(null)
    setDraggingIdx(null)
    if (fromIdx === null || fromIdx === toIdx) return
    setPhotos(prev => {
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
  }

  const handleDragEnd = () => {
    dragFromRef.current = null
    setDragOverIdx(null)
    setDraggingIdx(null)
  }

  // ── Touch drag handlers ──────────────────────────────────────

  const handleTouchStart = (idx: number) => {
    touchFromRef.current = idx
    touchToRef.current = null
    setDraggingIdx(idx)
    setDragOverIdx(null)

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault() // prevent scroll while dragging
      const touch = e.touches[0]
      const el = document.elementFromPoint(touch.clientX, touch.clientY)
      const thumb = el?.closest('[data-photo-idx]') as HTMLElement | null
      if (thumb) {
        const toIdx = parseInt(thumb.dataset.photoIdx ?? '-1')
        if (toIdx >= 0 && toIdx !== touchFromRef.current) {
          touchToRef.current = toIdx
          setDragOverIdx(toIdx)
        }
      }
    }

    const onEnd = () => {
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
      const fromIdx = touchFromRef.current
      const toIdx = touchToRef.current
      touchFromRef.current = null
      touchToRef.current = null
      setDraggingIdx(null)
      setDragOverIdx(null)
      if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
        setPhotos(prev => {
          const next = [...prev]
          const [moved] = next.splice(fromIdx, 1)
          next.splice(toIdx, 0, moved)
          return next
        })
      }
    }

    document.addEventListener('touchmove', onTouchMove, { passive: false })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
  }

  // ── File upload ──────────────────────────────────────────────

  const handleAddFiles = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    const remaining = maxPhotos - photos.length
    const toUpload = files.slice(0, remaining)
    if (!toUpload.length) return
    e.target.value = ''

    setUploading(true)
    const newUrls: string[] = []
    for (let i = 0; i < toUpload.length; i++) {
      setUploadState({ index: i + 1, total: toUpload.length, percent: 0 })
      try {
        const url = await uploadWithProgress(toUpload[i], percent => {
          setUploadState({ index: i + 1, total: toUpload.length, percent })
        })
        newUrls.push(url)
      } catch { /* skip single-file failure */ }
    }
    setPhotos(prev => [...prev, ...newUrls])
    setUploading(false)
    setUploadState(null)
  }, [photos.length, maxPhotos])

  const removePhoto = (url: string) => {
    setPhotos(prev => prev.filter(u => u !== url))
    if (editUrl === url) setEditUrl(null)
  }

  const handleConfirm = async () => {
    if (photos.length === 0) return
    setConfirming(true)
    try {
      const absoluteUrls = photos.map(u =>
        u.startsWith('http') ? u : `${window.location.origin}${u}`,
      )
      const blob = await buildPhotoGrid(absoluteUrls, photos.map(u => frames[u]))
      const url = await uploadWithProgress(
        new File([blob], 'grid.jpg', { type: 'image/jpeg' }),
        () => {},
      )
      const absoluteUrl = url.startsWith('http') ? url : `${window.location.origin}${url}`
      onConfirm(photos, absoluteUrl)
    } catch {
      setConfirming(false)
    }
  }

  return (
    <Modal open={open} onClose={confirming ? undefined as never : onClose} title="Atur Grid Foto" size="md">
      <div className="space-y-4">

        {/* Grid canvas preview */}
        <div
          className="rounded-xl border border-pln-border overflow-hidden bg-gray-50 flex items-center justify-center"
          style={{ minHeight: 160 }}
        >
          {buildingPreview ? (
            <div className="flex flex-col items-center gap-2 py-10 text-gray-400">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">Membuat preview grid...</span>
            </div>
          ) : gridBlobUrl ? (
            <img src={gridBlobUrl} alt="Preview grid foto" className="w-full block" />
          ) : (
            <div className="flex flex-col items-center gap-2 py-10 text-gray-300">
              <Image className="h-8 w-8" />
              <span className="text-xs">Belum ada foto</span>
            </div>
          )}
        </div>

        {/* Draggable thumbnail strip */}
        {photos.length > 0 && (
          <div>
            <p className="text-[10px] text-gray-400 mb-1.5 flex items-center gap-1">
              <GripVertical className="h-3 w-3" />
              Seret foto untuk urutan · ketuk <Crop className="h-3 w-3 inline" /> untuk atur posisi &amp; zoom tiap foto
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {photos.map((url, idx) => {
                const isDragging  = draggingIdx === idx
                const isDropTarget = dragOverIdx === idx && draggingIdx !== idx

                return (
                  <div
                    key={url}
                    data-photo-idx={idx}
                    draggable
                    onDragStart={e => handleDragStart(e, idx)}
                    onDragOver={e => handleDragOver(e, idx)}
                    onDrop={e => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    onTouchStart={() => handleTouchStart(idx)}
                    className={[
                      'relative group rounded-lg overflow-hidden border aspect-square bg-gray-100',
                      'cursor-grab active:cursor-grabbing select-none transition-all duration-150',
                      isDragging   ? 'opacity-30 scale-95 border-pln-blue'  : 'border-pln-border',
                      isDropTarget ? 'ring-2 ring-pln-blue ring-offset-1 scale-105' : '',
                    ].join(' ')}
                  >
                    <img
                      src={url}
                      alt={`foto ${idx + 1}`}
                      className="h-full w-full object-cover pointer-events-none"
                      draggable={false}
                    />

                    {/* Crop/atur posisi — toggle cropper untuk foto ini */}
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); setEditUrl(u => u === url ? null : url) }}
                      onTouchStart={e => e.stopPropagation()}
                      className={[
                        'absolute top-0.5 left-0.5 h-5 w-5 flex items-center justify-center rounded-full transition-opacity z-10',
                        editUrl === url ? 'bg-pln-blue text-white' : 'bg-black/50 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100',
                      ].join(' ')}
                      title="Atur posisi & zoom foto"
                    >
                      <Crop className="h-2.5 w-2.5" />
                    </button>

                    {/* Remove button — always visible on mobile, hover-only on desktop */}
                    <button
                      type="button"
                      onClick={() => removePhoto(url)}
                      className="absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center rounded-full bg-red-600 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10"
                      title="Hapus foto"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>

                    {/* Number badge */}
                    <div className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[9px] text-center py-0.5 pointer-events-none font-medium">
                      {idx + 1}
                    </div>

                    {/* Drop-here indicator */}
                    {isDropTarget && (
                      <div className="absolute inset-0 bg-pln-blue/10 pointer-events-none rounded-lg flex items-center justify-center">
                        <div className="w-0.5 h-3/4 bg-pln-blue rounded-full" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Cropper per-foto — atur posisi & zoom agar objek pas di grid */}
            {editUrl && photos.includes(editUrl) && (
              <div className="rounded-xl border border-pln-blue/40 bg-blue-50/40 p-3 mt-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700">Atur Foto {photos.indexOf(editUrl) + 1}</span>
                  <button type="button" onClick={() => setEditUrl(null)} className="text-gray-400 hover:text-pln-blue" title="Tutup">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <PhotoFramer
                  url={editUrl}
                  aspect={gridCellAspect(photos.length, photos.indexOf(editUrl))}
                  frame={frames[editUrl] || DEFAULT_FRAME}
                  onChange={f => setFrames(prev => ({ ...prev, [editUrl]: f }))}
                />
              </div>
            )}
          </div>
        )}

        {/* Upload progress bar */}
        {uploading && uploadState && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>Mengunggah foto {uploadState.index}/{uploadState.total}...</span>
              <span className="font-medium tabular-nums">{uploadState.percent}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-pln-blue transition-all duration-100"
                style={{ width: `${uploadState.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Add more photos button */}
        {photos.length < maxPhotos && !confirming && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleAddFiles}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="w-full h-10 rounded-xl border border-dashed border-pln-border text-xs text-gray-400 hover:border-pln-blue hover:text-pln-blue transition-colors flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5" />
              Tambah Foto ({photos.length}/{maxPhotos})
            </button>
          </>
        )}

        {/* Footer actions */}
        <div className="flex gap-2 pt-1 border-t border-pln-border">
          <Button
            variant="outline"
            size="md"
            fullWidth
            onClick={onClose}
            disabled={confirming}
          >
            Batal
          </Button>
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={photos.length === 0 || confirming || buildingPreview || uploading}
            icon={confirming
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <CheckCircle2 className="h-4 w-4" />}
            onClick={handleConfirm}
          >
            {confirming ? 'Menyimpan grid...' : 'Konfirmasi Grid'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
