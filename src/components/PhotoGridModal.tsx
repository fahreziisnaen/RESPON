import React, { useState, useEffect, useRef, useCallback } from 'react'
import { X, Upload, Loader2, CheckCircle2, Image, GripVertical, ZoomIn, ZoomOut } from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { buildPhotoGrid } from '../lib/photo-grid'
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
  const [zoom, setZoom] = useState(1)   // zoom preview grid (1 = pas lebar)
  const scrollRef = useRef<HTMLDivElement>(null)                       // kontainer preview (di-pan)
  const panRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null)
  const [panning, setPanning] = useState(false)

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
      setZoom(1)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rebuild canvas preview whenever photos list changes
  useEffect(() => {
    if (!open) return
    if (photos.length === 0) {
      setGridBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
      return
    }
    let cancelled = false
    setBuildingPreview(true)
    const absoluteUrls = photos.map(u =>
      u.startsWith('http') ? u : `${window.location.origin}${u}`,
    )
    buildPhotoGrid(absoluteUrls)
      .then(blob => {
        if (cancelled) return
        const url = URL.createObjectURL(blob)
        setGridBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return url })
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setBuildingPreview(false) })
    return () => { cancelled = true }
  }, [photos, open])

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
  }

  // ── Geser (pan) preview grid yang sudah di-zoom ──
  const onPanDown = (e: React.PointerEvent) => {
    const el = scrollRef.current
    if (zoom <= 1 || !el) return
    panRef.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop }
    setPanning(true)
    try { el.setPointerCapture(e.pointerId) } catch { /* ignore */ }
  }
  const onPanMove = (e: React.PointerEvent) => {
    const p = panRef.current, el = scrollRef.current
    if (!p || !el) return
    el.scrollLeft = p.sl - (e.clientX - p.x)
    el.scrollTop = p.st - (e.clientY - p.y)
  }
  const onPanUp = (e: React.PointerEvent) => {
    panRef.current = null
    setPanning(false)
    try { scrollRef.current?.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
  }

  const handleConfirm = async () => {
    if (photos.length === 0) return
    setConfirming(true)
    try {
      const absoluteUrls = photos.map(u =>
        u.startsWith('http') ? u : `${window.location.origin}${u}`,
      )
      const blob = await buildPhotoGrid(absoluteUrls)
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

        {/* Grid canvas preview — bisa di-zoom agar foto terlihat jelas */}
        <div
          className="relative rounded-xl border border-pln-border overflow-hidden bg-gray-50"
          style={{ minHeight: 160 }}
        >
          {buildingPreview ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-gray-400">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">Membuat preview grid...</span>
            </div>
          ) : gridBlobUrl ? (
            <>
              {/* Kontrol zoom */}
              <div className="absolute top-2 right-2 z-10 flex items-center gap-0.5 bg-white/95 rounded-lg border border-pln-border shadow-sm p-0.5">
                <button type="button" onClick={() => setZoom(z => Math.max(1, Math.round((z - 0.25) * 100) / 100))}
                  disabled={zoom <= 1} title="Perkecil"
                  className="h-7 w-7 flex items-center justify-center rounded-md text-gray-500 hover:bg-pln-surface hover:text-pln-blue transition-colors disabled:opacity-30">
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="text-[10px] font-semibold tabular-nums text-gray-500 w-9 text-center select-none">{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom(z => Math.min(4, Math.round((z + 0.25) * 100) / 100))}
                  disabled={zoom >= 4} title="Perbesar"
                  className="h-7 w-7 flex items-center justify-center rounded-md text-gray-500 hover:bg-pln-surface hover:text-pln-blue transition-colors disabled:opacity-30">
                  <ZoomIn className="h-4 w-4" />
                </button>
                {zoom !== 1 && (
                  <button type="button" onClick={() => setZoom(1)} title="Reset zoom"
                    className="h-7 px-2 flex items-center justify-center rounded-md text-[10px] font-semibold text-gray-500 hover:bg-pln-surface hover:text-pln-blue transition-colors">
                    Reset
                  </button>
                )}
              </div>
              <div ref={scrollRef} className="overflow-auto"
                style={{ maxHeight: 460, cursor: zoom > 1 ? (panning ? 'grabbing' : 'grab') : 'default', touchAction: zoom > 1 ? 'none' : 'auto' }}
                onPointerDown={onPanDown} onPointerMove={onPanMove} onPointerUp={onPanUp} onPointerCancel={onPanUp}>
                <img src={gridBlobUrl} alt="Preview grid foto" className="block" draggable={false}
                  style={{ width: `${zoom * 100}%`, maxWidth: 'none', userSelect: 'none', pointerEvents: 'none' }} />
              </div>
              {zoom > 1 && (
                <div className="absolute bottom-2 left-2 z-10 text-[10px] bg-white/90 text-gray-500 rounded-md border border-pln-border px-2 py-0.5 select-none">
                  Seret untuk menggeser
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-gray-300">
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
              Tekan &amp; tahan lalu geser foto untuk mengubah urutan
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
