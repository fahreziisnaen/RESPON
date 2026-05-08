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
          green: '#00A651',
          'green-dark': '#007A3D',
          'green-light': '#33BB74',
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
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      minHeight: {
        touch: '44px',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-in-out',
        'slide-up': 'slideUp 0.3s ease-out',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp: { from: { transform: 'translateY(8px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
      },
    },
  },
  plugins: [],
}
