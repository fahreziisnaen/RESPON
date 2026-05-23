import React, { useState, useRef, useEffect, useCallback } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'

export interface SearchableSelectProps {
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<string | { value: string; label: string }>
  placeholder?: string
  disabled?: boolean
  className?: string
  error?: boolean
  id?: string
  onBlur?: () => void
}

function normalize(options: ReadonlyArray<string | { value: string; label: string }>) {
  return options.map(o => typeof o === 'string' ? { value: o, label: o } : o)
}

export const SearchableSelect = React.forwardRef<HTMLButtonElement, SearchableSelectProps>(
  ({ value, onChange, options, placeholder = 'Pilih...', disabled, className = '', error, id, onBlur }, ref) => {
    const [open, setOpen] = useState(false)
    const [search, setSearch] = useState('')
    const [flipUp, setFlipUp] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const dropdownRef = useRef<HTMLDivElement>(null)

    const normalized = normalize(options)
    const selected = normalized.find(o => o.value === value)
    const filtered = search.trim()
      ? normalized.filter(o => o.label.toLowerCase().includes(search.toLowerCase()))
      : normalized

    const close = useCallback(() => {
      setOpen(false)
      setSearch('')
      onBlur?.()
    }, [onBlur])

    // Close on outside click
    useEffect(() => {
      if (!open) return
      const handler = (e: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) close()
      }
      document.addEventListener('mousedown', handler)
      return () => document.removeEventListener('mousedown', handler)
    }, [open, close])

    // Calculate flip direction & focus search when opened
    useEffect(() => {
      if (!open) return
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        const spaceBelow = window.innerHeight - rect.bottom
        setFlipUp(spaceBelow < 260 && rect.top > 260)
      }
      const t = setTimeout(() => searchRef.current?.focus(), 40)
      return () => clearTimeout(t)
    }, [open])

    const handleSelect = (val: string) => {
      onChange(val)
      close()
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }

    const triggerCls = [
      'field-select text-left flex items-center gap-2 pr-9 cursor-pointer',
      error ? '!border-red-400 focus:!ring-red-400/30 focus:!border-red-400' : '',
      !selected ? 'text-gray-400' : 'text-gray-900',
      disabled ? 'opacity-70 cursor-not-allowed' : '',
      className,
    ].filter(Boolean).join(' ')

    return (
      <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
        <button
          ref={ref}
          type="button"
          id={id}
          disabled={disabled}
          onClick={() => !disabled && setOpen(v => !v)}
          className={triggerCls}
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span className="flex-1 truncate">
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className={[
            'absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none transition-transform duration-150',
            open ? 'rotate-180' : '',
          ].join(' ')} />
        </button>

        {open && (
          <div
            ref={dropdownRef}
            className={[
              'absolute z-[60] left-0 w-full min-w-[180px] bg-white rounded-xl border border-pln-border shadow-card-md overflow-hidden animate-scale-in',
              flipUp ? 'bottom-full mb-1' : 'top-full mt-1',
            ].join(' ')}
            role="listbox"
          >
            {/* Search */}
            <div className="p-2 border-b border-pln-border bg-pln-surface/60">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Cari..."
                  className="w-full h-8 rounded-lg border border-pln-border pl-8 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue bg-white"
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500 transition-colors">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Options */}
            <div className="max-h-52 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-5">
                  Tidak ada hasil untuk <span className="font-medium">"{search}"</span>
                </p>
              ) : (
                filtered.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={opt.value === value}
                    onClick={() => handleSelect(opt.value)}
                    className={[
                      'w-full text-left px-3.5 py-2.5 text-sm transition-colors',
                      opt.value === value
                        ? 'text-pln-blue font-semibold bg-blue-50'
                        : 'text-gray-700 hover:bg-pln-surface',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    )
  },
)
SearchableSelect.displayName = 'SearchableSelect'
