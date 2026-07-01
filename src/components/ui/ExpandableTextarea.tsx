import { useState } from 'react'
import { Maximize2, X } from 'lucide-react'
import { Controller } from 'react-hook-form'

interface ExpandableTextareaProps {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  className?: string
  /** Kelas untuk wrapper terluar (mis. "relative flex-1" saat dipakai dalam baris list). */
  wrapperClassName?: string
  disabled?: boolean
  /** true (default) → inline textarea; false → inline single-line input (untuk item list). */
  multiline?: boolean
}

/**
 * Field teks dengan tombol "Perbesar" yang membuka modal berisi textarea besar —
 * agar teks panjang mudah ditulis & dibaca penuh. Meniru modal Keterangan di Temuan Anomali.
 * Terkontrol penuh (value + onChange), jadi cocok untuk state `set({...})` maupun
 * react-hook-form (bungkus dengan <Controller>).
 */
export function ExpandableTextarea({
  label, value, onChange, placeholder, rows = 3, className, wrapperClassName, disabled, multiline = true,
}: ExpandableTextareaProps) {
  const [open, setOpen] = useState(false)

  const inlineCls = className ??
    'w-full rounded-xl border border-pln-border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors'

  return (
    <>
      <div className={wrapperClassName ?? 'relative'}>
        {multiline ? (
          <textarea
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            rows={rows}
            disabled={disabled}
            className={`${inlineCls} resize-none pr-9`}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            disabled={disabled}
            className={`${inlineCls} pr-9`}
          />
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={disabled}
          title="Perbesar"
          className={`absolute right-1.5 ${multiline ? 'top-1.5' : 'top-1/2 -translate-y-1/2'} h-6 w-6 flex items-center justify-center rounded-lg text-gray-400 hover:text-pln-blue hover:bg-pln-blue/10 transition-colors disabled:opacity-40`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-3 border-b border-pln-border">
              <span className="text-sm font-semibold text-gray-700">{label}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-auto">
              <textarea
                autoFocus
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="w-full min-h-[45vh] rounded-xl border border-pln-border px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue resize-none leading-relaxed"
              />
            </div>
            <div className="flex items-center justify-between px-5 py-3 border-t border-pln-border">
              <span className="text-[11px] text-gray-400">{value.length} karakter</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/**
 * Varian untuk react-hook-form: bungkus ExpandableTextarea dengan <Controller>
 * plus label & hint (menggantikan <Textarea {...register()} /> yang uncontrolled).
 */
export function RHFExpandableTextarea({
  name, control, label, modalLabel, placeholder, hint, rows, error, required,
}: {
  name: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  control: any   // Control<FieldValues> memicu error varian antar tipe form; any di boundary aman (Controller tetap validasi)
  label: string
  modalLabel?: string   // judul modal (dipakai bila label inline kosong)
  placeholder?: string
  hint?: string
  rows?: number
  error?: string
  required?: boolean
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="field-label">
          {label}{required && <span className="text-red-400 ml-0.5">*</span>}
        </label>
      )}
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <ExpandableTextarea
            label={modalLabel || label || 'Teks'}
            value={field.value ?? ''}
            onChange={field.onChange}
            placeholder={placeholder}
            rows={rows}
          />
        )}
      />
      {error ? <p className="text-xs text-red-500 font-medium">{error}</p>
        : hint ? <p className="text-xs text-gray-400">{hint}</p> : null}
    </div>
  )
}
