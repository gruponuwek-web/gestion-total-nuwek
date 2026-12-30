/** Tailwind se compila a public/vendor/app.css (npm run build:css). No se usa el CDN en producción.
 *  Paleta y tipografías: Guía de estilo gráfico para RRSS de Grupo Nuwek.
 *  Los tonos claros de "brand" salen del amarillo (Naples yellow) y los oscuros del verde (Dark slate gray). */
const brand = { 50: '#fdfaea', 100: '#fbf3c9', 200: '#f3e08a', 300: '#efcf3f', 400: '#f3da5d', 500: '#3f6a5f', 600: '#223c36', 700: '#1a2f2a', 800: '#14241f', 900: '#0e1916' };
module.exports = {
  content: ['./public/index.html', './public/js/**/*.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Open Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'], display: ['"Space Grotesk"', '"Open Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        brand, violet: brand, purple: brand,
        gray: { 50: '#f8f8f6', 100: '#f2f2f2', 200: '#e2e4e0', 300: '#cdd1cc', 400: '#7d8782', 500: '#5c6661', 600: '#46504b', 700: '#333c38', 800: '#1c2321', 900: '#0b0f0e' },
        amber: { 400: '#fbb03b' },
      },
      borderRadius: { xl: '0.6rem', '2xl': '0.8rem', '3xl': '1rem' },
    },
  },
};
