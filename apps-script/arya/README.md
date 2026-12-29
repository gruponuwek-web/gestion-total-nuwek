# Arya diaria (etapa 1)

Deja en el chat de Arya del portal: agenda de hoy y reporte de ayer (~5:50) y agenda de mañana (~19:45).

## Instalar (una vez, con la cuenta de Google del calendario)
1. https://script.google.com → **Nuevo proyecto** → nombre «Arya».
2. Borrar lo que trae y pegar todo `Arya.gs` → Guardar.
3. ⚙️ **Configuración del proyecto** → **Propiedades del script** → agregar `OPENAI_API_KEY` con la clave nueva.
4. En el editor, elegir la función `probar` → **Ejecutar** → autorizar.
5. Revisar el chat de Arya en el portal: deben llegar dos mensajes.
6. Elegir la función `instalar` → **Ejecutar**. Queda programado.

Para pausar: ⏰ **Activadores** → borrar. Google ejecuta los activadores con un margen de ±15 minutos.
Cambiar de modelo: propiedad `OPENAI_MODEL`.
