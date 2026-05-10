import React, { useState, useRef, useEffect } from 'react'
import { X, ChevronDown, Check } from 'lucide-react'

interface MultiSelectProps {
  label?: string
  options: string[]
  value: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  error?: string
  hint?: string
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
  label, options, value, onChange,
  placeholder = 'Pilih indikasi...',
  error, hint,
}) => {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const toggle = (opt: string) => {
    onChange(value.includes(opt) ? value.filter(v => v !== opt) : [...value, opt])
  }

  const remove = (opt: string, e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(value.filter(v => v !== opt))
  }

  return (
    <div className="flex flex-col gap-1.5" ref={containerRef}>
      {label && <label className="field-label">{label}</label>}
      <div
        className={[
          'relative min-h-11 rounded-xl border bg-white px-3 py-2 cursor-pointer transition-colors',
          open ? 'ring-2 ring-pln-blue/30 border-pln-blue' : 'border-pln-border hover:border-pln-border',
          error ? '!border-red-400' : '',
        ].join(' ')}
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex flex-wrap gap-1.5 pr-7">
          {value.length === 0 && (
            <span className="text-sm text-gray-400 leading-6">{placeholder}</span>
          )}
          {value.map(v => (
            <span
              key={v}
              className="inline-flex items-center gap-1 bg-pln-blue-50 text-pln-blue text-xs font-medium px-2 py-1 rounded-lg border border-pln-blue-100"
            >
              {v}
              <button
                type="button"
                onClick={e => remove(v, e)}
                className="hover:text-red-500 transition-colors"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <ChevronDown
          className={[
            'absolute right-3 top-3 h-4 w-4 text-gray-400 transition-transform duration-200',
            open ? 'rotate-180' : '',
          ].join(' ')}
        />
        {open && (
          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl border border-pln-border shadow-card-md max-h-56 overflow-y-auto animate-fade-in">
            {options.map(opt => (
              <button
                key={opt}
                type="button"
                onClick={e => { e.stopPropagation(); toggle(opt) }}
                className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-left hover:bg-pln-surface transition-colors"
              >
                <div
                  className={[
                    'flex-shrink-0 h-4 w-4 rounded-md border-2 flex items-center justify-center transition-colors',
                    value.includes(opt) ? 'bg-pln-blue border-pln-blue' : 'border-pln-border',
                  ].join(' ')}
                >
                  {value.includes(opt) && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                </div>
                <span className="text-gray-700">{opt}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-500 font-medium">{error}</p>}
      {hint && !error && <p className="text-xs text-gray-400">{hint}</p>}
    </div>
  )
}
