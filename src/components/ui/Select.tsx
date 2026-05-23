import React from 'react'
import { SearchableSelect } from './SearchableSelect'

interface SelectProps {
  label?: string
  error?: string
  hint?: string
  options: ReadonlyArray<string | { value: string; label: string }>
  placeholder?: string
  value?: string
  onChange?: (value: string) => void
  onBlur?: () => void
  name?: string
  disabled?: boolean
  required?: boolean
  className?: string
  id?: string
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  ({ label, error, hint, options, placeholder, className = '', id, onChange, value = '', onBlur, disabled, required }, ref) => {
    const selectId = id ?? label?.toLowerCase().replace(/\s+/g, '-')
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={selectId} className="field-label">
            {label}
            {required && <span className="text-red-400 ml-0.5">*</span>}
          </label>
        )}
        <SearchableSelect
          ref={ref}
          id={selectId}
          value={value}
          onChange={val => onChange?.(val)}
          onBlur={onBlur}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
          className={className}
          error={!!error}
        />
        {error && <p className="text-xs text-red-500 font-medium">{error}</p>}
        {hint && !error && <p className="text-xs text-gray-400">{hint}</p>}
      </div>
    )
  },
)
Select.displayName = 'Select'
