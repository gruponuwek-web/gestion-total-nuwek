# Prueba de pantallas en celular

Abre el portal en un navegador sin ventana (Playwright), con un **Supabase falso** y los datos de demostración que ya trae `js/gestion/app.js`, y recorre las pantallas principales: Clientes, ficha del cliente, proyecto (Gestor, Gantt, Tareas, KPIs, Biblioteca), Gestión (todas sus pestañas), Mi espacio, Catálogos, la ventana de una tarea y el formulario de nueva tarea.

Por cada pantalla reporta:

- `sw`: ancho total de la página. Si es mayor que el ancho de la pantalla, algo se sale de lado.
- `off`: los elementos que se salen de la pantalla (debe quedar vacío `[]`).
- `small`: cuántos botones o enlaces miden menos de 30 px (difíciles de tocar con el dedo).
- `inputsMenos16px`: campos con letra menor a 16 px (en iPhone hacen zoom al escribir).

## Cómo correrla

```bash
npm i -D playwright
npx playwright install chromium
node pruebas/movil/revisar-pantallas.js . capturas-390 390 844      # celular
node pruebas/movil/revisar-pantallas.js . capturas-360 360 740 1    # celular angosto, solo reporte
node pruebas/movil/revisar-pantallas.js . capturas-768 768 1024     # tableta
```

Las capturas quedan en la carpeta indicada (no las subas al repo).
