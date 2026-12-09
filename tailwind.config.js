/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './index.html',
    './privacy.html',
    './photocard.js',
    './oshi-showcase.js',
    './js/**/*.js',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Zen Maru Gothic"', 'Inter', '"Hiragino Maru Gothic ProN"', '"PingFang TC"', '"Noto Sans TC"', 'sans-serif'],
        marker: ['Caveat', '"Zen Maru Gothic"', '"PingFang TC"', 'cursive'],
      },
      colors: {
        cheki: {
          paper: '#FFFDF9',
          dark: '#272228',
          surface: '#FFF7F9',
          accent: '#FF5C8A',
          border: '#F4D4DC',
        },
      },
    },
  },
  plugins: [],
};
