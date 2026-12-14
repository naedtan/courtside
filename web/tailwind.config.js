/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        chalk: '#F3F5F8', // page: cool gym-wall white
        paper: '#FFFFFF',
        ink: '#152233', // navy ink for text
        muted: '#5B6B7F',
        rule: '#D9E0E8',
        lane: { DEFAULT: '#1B4F8C', soft: '#DCE7F3' }, // painted key blue
        leather: { DEFAULT: '#E8641B', soft: '#FCE6D8' }, // basketball orange, reserved for the line
        miss: '#C8D1DB',
        maple: '#EBD3A8',
        sleeper: '#7A4FA3', // Sleeper's own projection, kept apart from ours
      },
      fontFamily: {
        display: ['"Saira Condensed"', 'system-ui', 'sans-serif'],
        sans: ['"Source Sans 3"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
