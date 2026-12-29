# Arya diaria (etapa 1)
En el chat de Arya: tu día, el reporte de ayer y el día del equipo (5:50), y tu día de mañana (19:48).
Todo sale de las actividades del gestor; no usa Google.

1. Supabase → **Edge Functions** → Deploy a new function → **Via Editor** → nombre `arya` → pegar `index.ts` → Deploy.
2. En la función, **apagar «Verify JWT»** (la función revisa su propia contraseña).
3. **Edge Functions → Secrets**: `ARYA_KEY` (una contraseña larga que tú inventes) y `OPENAI_API_KEY`.
4. SQL Editor → `supabase/arya.sql` (cambiando las dos veces la contraseña).
5. Probar (ver el final de `arya.sql`). Para pausar: `select cron.unschedule('arya-manana'); select cron.unschedule('arya-noche');`

Para que cada persona reciba su propio día: agregar el secreto `ARYA_EQUIPO` = `si`.
