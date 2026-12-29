# Arya diaria (etapa 1)
Deja en el chat de Arya: agenda de hoy y reporte de ayer (5:50) y agenda de mañana (19:48).

1. Supabase → **Edge Functions** → Deploy a new function → **Via Editor** → nombre `arya` → pegar `index.ts` → Deploy.
2. En la función, **apagar «Verify JWT»** (la función revisa su propia contraseña).
3. **Edge Functions → Secrets**: `OPENAI_API_KEY`, `GOOGLE_CLIENT_SECRET` (el mismo del puente de Google),
   `ARYA_EMAIL` (el correo del calendario), `ARYA_KEY` (una contraseña larga que tú inventes).
4. SQL Editor → `supabase/arya.sql` (cambiando las dos veces la contraseña).
5. Publicar el portal y abrir `arya-conectar.html` una vez.
6. Probar (ver el final de `arya.sql`). Para pausar: `select cron.unschedule('arya-manana'); select cron.unschedule('arya-noche');`
