export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        chalk: '#F3F5F8',
        paper: '#FFFFFF',
        ink: '#152233',
        muted: '#5B6B7F',
        rule: '#D9E0E8',
        lane: { DEFAULT: '#1B4F8C', soft: '#DCE7F3' },
        leather: { DEFAULT: '#E8641B', soft: '#FCE6D8' },
        miss: '#C8D1DB',
        maple: '#EBD3A8',
        sleeper: '#7A4FA3',
      },
      fontFamily: {
        display: ['"Saira Condensed"', 'system-ui', 'sans-serif'],
        sans: ['"Source Sans 3"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
