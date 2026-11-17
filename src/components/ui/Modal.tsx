import React, { useEffect } from 'react'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  zIndex?: string
}

let activeModalCount = 0

const sizeClasses = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
}

export const Modal: React.FC<ModalProps> = ({ open, onClose, title, children, size = 'md', zIndex }) => {
  useEffect(() => {
    if (open) {
      activeModalCount++
      document.body.style.overflow = 'hidden'
    }
    return () => {
      if (open) {
        activeModalCount = Math.max(0, activeModalCount - 1)
        if (activeModalCount === 0) {
          document.body.style.overflow = ''
        }
      }
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className={[
        'fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4',
        zIndex || 'z-50',
      ].join(' ')}
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      <div
        className={[
          'relative bg-white w-full shadow-card-lg flex flex-col animate-slide-up',
          'rounded-t-3xl sm:rounded-2xl',
          'h-[92vh] sm:h-auto sm:max-h-[88vh]',
          sizeClasses[size],
        ].join(' ')}
        onClick={e => e.stopPropagation()}
      >
        {/* Drag handle — mobile only */}
        <div className="sm:hidden flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="h-1 w-10 rounded-full bg-pln-border" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-pln-border flex-shrink-0">
          <h2 className="text-base font-bold text-gray-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-xl hover:bg-pln-surface transition-colors text-gray-400 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5">{children}</div>
      </div>
    </div>
  )
}
