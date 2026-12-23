/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.js'],
  theme: {
    extend: {
      colors: {
        bg: '#f6f5f1',
        panel: '#ffffff',
        ink: '#1f2328',
        muted: '#6b7280',
        line: '#e5e2d9',
        brand: { DEFAULT: '#0f5132', 2: '#157347', soft: '#e8f2ec' },
        gold: '#c9a227',
        ok: '#15803d',
        warn: '#b45309',
        bad: '#b91c1c',
      },
      fontFamily: {
        sans: ['Segoe UI', 'Noto Naskh Arabic', 'Tahoma', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { xl2: '14px' },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)' },
    },
  },
  plugins: [],
};
