import React from 'react'
import { Loader2 } from 'lucide-react'

type Variant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost' | 'outline' | 'yellow'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
  fullWidth?: boolean
}

const variantClasses: Record<Variant, string> = {
  primary:   'bg-pln-blue hover:bg-pln-blue-dark text-white shadow-blue active:bg-pln-blue-dark',
  secondary: 'bg-pln-navy hover:bg-pln-navy-light text-white shadow-sm active:bg-pln-navy-light',
  success:   'bg-pln-green hover:bg-pln-green-dark text-white shadow-sm',
  danger:    'bg-red-500 hover:bg-red-600 text-white shadow-sm',
  ghost:     'bg-transparent hover:bg-pln-surface text-gray-600 hover:text-gray-800',
  outline:   'bg-white border border-pln-border hover:border-pln-blue hover:bg-pln-blue-50 text-gray-700 shadow-card',
  yellow:    'bg-pln-yellow hover:bg-amber-400 text-pln-navy font-bold shadow-yellow active:bg-amber-400',
}

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-3.5 text-xs gap-1.5 rounded-xl',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-sm font-semibold gap-2 rounded-xl',
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, fullWidth, className = '', children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={[
          'inline-flex items-center justify-center font-medium',
          'transition-all duration-150 active:scale-[0.97]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pln-blue/30 focus-visible:ring-offset-2',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
          variantClasses[variant],
          sizeClasses[size],
          fullWidth ? 'w-full' : '',
          className,
        ].join(' ')}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
        {children}
      </button>
    )
  },
)
Button.displayName = 'Button'
