/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        app: 'rgb(var(--c-app) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        subtle: 'rgb(var(--c-subtle) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        brand: {
          DEFAULT: 'rgb(var(--c-brand) / <alpha-value>)',
          hover: 'rgb(var(--c-brand-hover) / <alpha-value>)',
          soft: 'rgb(var(--c-brand-soft) / <alpha-value>)',
        },
        st: {
          waiting: 'rgb(var(--st-waiting) / <alpha-value>)',
          processing: 'rgb(var(--st-processing) / <alpha-value>)',
          hold: 'rgb(var(--st-hold) / <alpha-value>)',
          check: 'rgb(var(--st-check) / <alpha-value>)',
          ready: 'rgb(var(--st-ready) / <alpha-value>)',
          done: 'rgb(var(--st-done) / <alpha-value>)',
          cancel: 'rgb(var(--st-cancel) / <alpha-value>)',
        },
        danger: 'rgb(var(--c-danger) / <alpha-value>)',
      },
      spacing: { safe: 'env(safe-area-inset-bottom)' },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: { shimmer: 'shimmer 1.4s infinite' },
    },
  },
  plugins: [],
}
