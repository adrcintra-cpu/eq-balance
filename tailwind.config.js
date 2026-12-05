/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fef5ee', 100: '#fde8d6', 200: '#fbcdab', 300: '#f6ab76',
          400: '#f2943f', 500: '#ee8131', 600: '#d96a1f', 700: '#b4521b',
          800: '#90421d', 900: '#74381b',
        },
        ink: {
          50: '#f5f7f9', 100: '#e8ecf0', 200: '#d3dae2', 300: '#b0bccb',
          400: '#8796ab', 500: '#677891', 600: '#526077', 700: '#434e61',
          800: '#2a3543', 900: '#1d2530', 950: '#121820',
        },
        ok: { 50: '#ecfdf3', 500: '#16a34a', 700: '#15803d' },
        bad: { 50: '#fef2f2', 500: '#dc2626', 700: '#b91c1c' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(42,53,67,.06), 0 1px 3px rgba(42,53,67,.04)',
      },
    },
  },
  plugins: [],
};
