import React, { useState, useEffect, useRef, useCallback } from 'react'
import { X, Upload, Loader2, CheckCircle2, Image } from 'lucide-react'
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
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Reset when modal opens
  useEffect(() => {
    if (open) {
      setPhotos(initialPhotos)
      setUploading(false)
      setUploadState(null)
      setConfirming(false)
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

        {/* Thumbnail strip */}
        {photos.length > 0 && (
          <div className="grid grid-cols-5 gap-1.5">
            {photos.map((url, idx) => (
              <div
                key={url}
                className="relative group rounded-lg overflow-hidden border border-pln-border aspect-square bg-gray-100"
              >
                <img src={url} alt={`foto ${idx + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => removePhoto(url)}
                  className="absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center rounded-full bg-red-600 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Hapus foto"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
                <div className="absolute bottom-0 inset-x-0 bg-black/40 text-white text-[9px] text-center py-0.5 pointer-events-none">
                  {idx + 1}
                </div>
              </div>
            ))}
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
