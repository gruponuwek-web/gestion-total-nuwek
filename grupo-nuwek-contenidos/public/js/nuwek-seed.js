/* nuwek-seed.js — Contenido con el que arranca el panel la primera vez: la marca Grupo Nuwek
   con su Núcleo de Marca lleno a partir de la "Guía de estilo gráfico para RRSS".
   Lo que la guía no dice se deja vacío a propósito: el panel lo marca como "Falta". */
const NUWEK_CLIENT = {
  id: 'nuwek', name: 'Grupo Nuwek', niche: 'Consultoría, ventas y marketing', budget: '',
  strategy: {
    message: 'Somos soluciones multidimensionales que apoyan el crecimiento empresarial en entornos competitivos.',
    valueProp: 'Diseña estrategias comerciales y financieras, llega a tu cliente de forma efectiva, cierra la negociación y permite que tu empresa crezca económicamente.',
    products: '- NUWEK Performance: marketing digital\n- NUWEK Consulting: consultoría empresarial personalizada\n- NUWEK Sales: estrategias y asesorías para vender\n- NUWEK Creative: ideas convertidas en contenido, y contenido en conexión',
    tone: 'Relajado pero profesional. Siempre con el enfoque de hacer equipo, con colaboradores y con clientes.\nSí: "Solo vas más rápido, pero en equipo llegas más lejos", "Las mejores ideas nacen cuando las mentes se unen".',
    pillars: '- Performance\n- Consulting\n- Sales\n- Creative',
    cta: 'Agenda una asesoría\nOtras opciones: "Conoce más" · "Agenda una llamada hoy mismo"',
    visual: 'Colores: verde #223C36, amarillo #F3DA5D y negro #000000. Secundarios: naranja #FBB03B, humo #F2F2F2 y blanco.\nTipografías: Space Grotesk en títulos y Open Sans en textos largos.\nFotografía: 60% blanco y negro, 40% color.',
    contact: 'www.gruponuwek.com',
  },
  brandBlocks: {
    palette: [
      { id: 'nwpal', type: 'palette', title: 'Colores de la marca', colors: [{ hex: '#223c36', name: 'Dark slate gray' }, { hex: '#f3da5d', name: 'Naples yellow' }, { hex: '#000000', name: 'Deep black' }, { hex: '#fbb03b', name: 'Digital orange' }, { hex: '#f2f2f2', name: 'White smoke' }, { hex: '#ffffff', name: 'White' }] },
      { id: 'nwlogo', type: 'image', title: 'Isologo institucional', url: '/brand/nuwek-institucional.png', caption: 'Versión oficial: es la que se usa de preferencia' },
      { id: 'nwlogoh', type: 'image', title: 'Isologo horizontal', url: '/brand/nuwek-horizontal.png', caption: 'Cuando el espacio o la estética complican el uso de la versión principal' },
      { id: 'nwtipo', type: 'table', title: 'Uso tipográfico', rows: [['Uso', 'Tipografía', 'Tamaño'], ['Títulos cortos', 'Space Grotesk SemiBold y Light', '64 pt'], ['Subtítulos y textos ancla', 'Space Grotesk Light', '32 pt'], ['Textos largos', 'Open Sans, familia entera', '16 pt'], ['Pie de página, siempre en mayúsculas', 'Space Grotesk Regular y Bold', '8 pt']] },
      { id: 'nwcheck', type: 'checklist', title: 'Antes de publicar un arte', items: [
        { t: 'Sobre fondo oscuro o fotografía se usa el isologo en versión negativa', ok: false },
        { t: 'El glifo / acompaña al texto que va después del título, en las primeras dos líneas', ok: false },
        { t: 'Los soportes y botones usan la misma inclinación del glifo', ok: false },
        { t: 'Los textos largos contrastan Light y Bold solo donde hay algo que destacar', ok: false },
        { t: 'El pie de página va en mayúsculas', ok: false },
        { t: 'Si el arte es de un servicio, el título usa la tipografía de ese servicio', ok: false }] },
    ],
    storefront: [
      { id: 'nwserv', type: 'table', title: 'Tipografía de cada servicio', rows: [['Servicio', 'Tipografía de sus títulos'], ['NUWEK Performance', 'IBM Plex Sans Italic'], ['NUWEK Consulting', 'Aguila'], ['NUWEK Sales', 'Albert Sans'], ['NUWEK Creative', 'Bacalisties']] },
      ...[['performance', 'Performance'], ['consulting', 'Consulting'], ['sales', 'Sales'], ['creative', 'Creative']].map(([k, n]) => ({ id: 'nws' + k, type: 'image', title: 'NUWEK ' + n, url: `/brand/servicio-${k}.png`, caption: '' })),
    ],
  },
  folders: [{ id: 'nwf1', name: 'Logos', count: 0 }, { id: 'nwf2', name: 'Fotografía', count: 0 }, { id: 'nwf3', name: 'Artes finales', count: 0 }],
  ideas: [
    ['Las personas no compran lo que haces, compran por qué lo haces', 'Post único / Imagen 4:5', 'Consulting', 'Frase de Simon Sinek.'],
    ['Beneficios del marketing digital', 'Carrusel 4:5', 'Performance', 'Mayor visibilidad, captar la atención, posicionamiento, construir marca, diferenciación y fidelización.'],
    ['La clave no es solo enfocarte en vender', 'Post único / Imagen 4:5', 'Sales', 'Sino en conocer los problemas y motivaciones de tus clientes.'],
    ['Convierte ideas en contenido y contenido en conexión', 'Reel / Snack 9:16', 'Creative', ''],
    ['Consultoría empresarial personalizada', 'Post único / Imagen 4:5', 'Consulting', 'CTA: Agenda una llamada hoy mismo.'],
  ].map(([title, format, pilar, n], i) => ({ id: 'nwi' + i, title, format, pilar, notes: (n ? n + '\n' : '') + 'Ejemplo de la guía de estilo.', status: 'nueva', color: 'amarillo' })),
  parrilla: [],
  analytics: { totalFollowers: 0, monthly: [], ads: [] },
};
const nuwekSeed = () => JSON.parse(JSON.stringify(NUWEK_CLIENT));
