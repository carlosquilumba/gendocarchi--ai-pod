/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'globant-green': '#95C11F',
        'globant-dark': '#1C1C1C',
        'globant-gray': '#F4F4F4',
        'accent-blue': '#007FFF',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
