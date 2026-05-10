/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        pln: {
          blue: '#0066CC',
          'blue-dark': '#004F9F',
          'blue-light': '#3389D6',
          'blue-50': '#EBF4FF',
          'blue-100': '#D1E9FF',
          green: '#00A651',
          'green-dark': '#007A3D',
          'green-light': '#33BB74',
          surface: '#F4F7FB',
        },
        wa: {
          dark: '#075E54',
          medium: '#128C7E',
          light: '#25D366',
          bg: '#ECE5DD',
          bubble: '#DCF8C6',
          'bubble-in': '#FFFFFF',
          header: '#075E54',
        },
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(0,0,0,0.07), 0 1px 2px -1px rgba(0,0,0,0.04)',
        'card-md': '0 4px 12px 0 rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04)',
        'card-lg': '0 8px 24px 0 rgba(0,0,0,0.09), 0 2px 8px -1px rgba(0,0,0,0.04)',
        nav: '0 -1px 0 0 rgba(0,0,0,0.06), 0 -4px 16px 0 rgba(0,0,0,0.05)',
        header: '0 2px 8px 0 rgba(0,60,130,0.18)',
      },
      backgroundImage: {
        'pln-gradient': 'linear-gradient(135deg, #004F9F 0%, #0066CC 60%, #1A7FDB 100%)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      minHeight: {
        touch: '44px',
      },
      animation: {
        'fade-in': 'fadeIn 0.18s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
        'slide-down': 'slideDown 0.2s ease-out',
        'scale-in': 'scaleIn 0.15s ease-out',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp: { from: { transform: 'translateY(10px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        slideDown: { from: { transform: 'translateY(-6px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        scaleIn: { from: { transform: 'scale(0.97)', opacity: '0' }, to: { transform: 'scale(1)', opacity: '1' } },
      },
    },
  },
  plugins: [],
}
