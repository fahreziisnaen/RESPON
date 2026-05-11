/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        pln: {
          // Primary blues
          blue:        '#005BAC',
          'blue-dark': '#004A8F',
          'blue-light':'#1A72C2',
          'blue-50':   '#EBF3FF',
          'blue-100':  '#C8DFFF',
          // Navy
          navy:        '#0B1F33',
          'navy-light':'#162D47',
          // Yellow accent
          yellow:      '#F7C600',
          'yellow-50': '#FFFBEB',
          'yellow-100':'#FEF3C7',
          // Surface
          surface:     '#F5F7FA',
          'surface-2': '#EEF1F6',
          // Border
          border:      '#D9E2EC',
          'border-dark':'#B8C9DD',
          // PLN green
          green:       '#22C55E',
          'green-dark':'#16A34A',
        },
        wa: {
          dark:      '#075E54',
          medium:    '#128C7E',
          light:     '#25D366',
          bg:        '#ECE5DD',
          bubble:    '#DCF8C6',
          'bubble-in':'#FFFFFF',
          header:    '#075E54',
        },
      },
      boxShadow: {
        card:    '0 1px 3px 0 rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.04)',
        'card-md':'0 4px 16px 0 rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04)',
        'card-lg':'0 8px 32px 0 rgba(0,0,0,0.10), 0 2px 8px -1px rgba(0,0,0,0.05)',
        header:  '0 1px 0 0 #D9E2EC, 0 2px 8px 0 rgba(0,0,0,0.05)',
        nav:     '0 -1px 0 0 #D9E2EC, 0 -4px 12px 0 rgba(0,0,0,0.04)',
        blue:    '0 4px 14px 0 rgba(0,91,172,0.25)',
        yellow:  '0 4px 14px 0 rgba(247,198,0,0.30)',
        inner:   'inset 0 1px 3px 0 rgba(0,0,0,0.06)',
      },
      backgroundImage: {
        'pln-gradient':    'linear-gradient(135deg, #0B1F33 0%, #005BAC 100%)',
        'pln-gradient-h':  'linear-gradient(90deg,  #0B1F33 0%, #005BAC 100%)',
        'navy-gradient':   'linear-gradient(180deg, #0B1F33 0%, #162D47 100%)',
        'blue-gradient':   'linear-gradient(135deg, #005BAC 0%, #1A72C2 100%)',
        'yellow-gradient': 'linear-gradient(135deg, #F7C600 0%, #FBBF24 100%)',
        'card-highlight':  'linear-gradient(180deg, rgba(0,91,172,0.04) 0%, transparent 100%)',
      },
      fontFamily: {
        sans:    ['Poppins', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Poppins', 'Inter', 'system-ui', 'sans-serif'],
        mono:    ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '0.875rem' }],
      },
      borderRadius: {
        '4xl': '2rem',
      },
      minHeight: {
        touch: '44px',
      },
      animation: {
        'fade-in':   'fadeIn 0.18s ease-out',
        'slide-up':  'slideUp 0.25s ease-out',
        'slide-down':'slideDown 0.2s ease-out',
        'scale-in':  'scaleIn 0.15s ease-out',
        'pulse-slow':'pulse 3s cubic-bezier(0.4,0,0.6,1) infinite',
      },
      keyframes: {
        fadeIn:    { from: { opacity: '0' },                                          to: { opacity: '1' } },
        slideUp:   { from: { transform: 'translateY(12px)', opacity: '0' },           to: { transform: 'translateY(0)', opacity: '1' } },
        slideDown: { from: { transform: 'translateY(-8px)', opacity: '0' },           to: { transform: 'translateY(0)', opacity: '1' } },
        scaleIn:   { from: { transform: 'scale(0.96)', opacity: '0' },               to: { transform: 'scale(1)', opacity: '1' } },
      },
    },
  },
  plugins: [],
}
