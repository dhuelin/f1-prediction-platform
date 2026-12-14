/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'bg': 'rgb(var(--c-bg) / <alpha-value>)',
        'surface': 'rgb(var(--c-surface) / <alpha-value>)',
        'surface-raised': 'rgb(var(--c-surface-raised) / <alpha-value>)',
        'surface-3': 'rgb(var(--c-surface-3) / <alpha-value>)',
        'border': 'rgb(var(--c-border) / <alpha-value>)',
        'border-strong': 'rgb(var(--c-border-strong) / <alpha-value>)',
        'text-primary': 'rgb(var(--c-text-primary) / <alpha-value>)',
        'text-secondary': 'rgb(var(--c-text-secondary) / <alpha-value>)',
        'text-muted': 'rgb(var(--c-text-muted) / <alpha-value>)',
        'brand-fill': 'rgb(var(--c-brand-fill) / <alpha-value>)',
        'brand-fill-hover': 'rgb(var(--c-brand-fill-hover) / <alpha-value>)',
        'brand-fill-pressed': 'rgb(var(--c-brand-fill-pressed) / <alpha-value>)',
        'brand-tint': 'rgb(var(--c-brand-tint) / <alpha-value>)',
        'success': 'rgb(var(--c-success) / <alpha-value>)',
        'success-tint': 'rgb(var(--c-success-tint) / <alpha-value>)',
        'warning': 'rgb(var(--c-warning) / <alpha-value>)',
        'warning-tint': 'rgb(var(--c-warning-tint) / <alpha-value>)',
        'info': 'rgb(var(--c-info) / <alpha-value>)',
        'info-tint': 'rgb(var(--c-info-tint) / <alpha-value>)',
        'danger': 'rgb(var(--c-danger) / <alpha-value>)',
        'purple': 'rgb(var(--c-purple) / <alpha-value>)',
        'gold': 'rgb(var(--c-gold) / <alpha-value>)',
        'silver': 'rgb(var(--c-silver) / <alpha-value>)',
        'bronze': 'rgb(var(--c-bronze) / <alpha-value>)',
        'card-border': 'rgb(var(--c-card-border) / <alpha-value>)',
        // Brand red as text (text-brand); the fill is brand-fill.
        brand: 'rgb(var(--c-brand-text) / <alpha-value>)',
      },
      fontFamily: {
        sans: 'var(--font-sans)',
        display: 'var(--font-display)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        DEFAULT: 'var(--radius-md)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
      },
      boxShadow: {
        overlay: 'var(--shadow-overlay)',
      },
    },
  },
  plugins: [],
}
