-- Arya diaria. Supabase → SQL Editor → Run.
-- ANTES de correrlo: cambia las DOS veces PON_AQUI_TU_ARYA_KEY por la misma contraseña que pusiste en el secreto ARYA_KEY.
-- (No guardes la contraseña en este archivo: el repositorio es público.)
create table if not exists public.arya_google (
  id            text primary key,
  refresh_token text not null,
  email         text,
  updated_at    timestamptz default now()
);
alter table public.arya_google enable row level security;       -- nadie la lee desde el navegador
revoke all on public.arya_google from anon, authenticated;
grant all on public.arya_google to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Horas en UTC (Ciudad de México = UTC-6): 11:50 = 5:50 a. m. · 01:48 = 7:48 p. m.
select cron.schedule('arya-manana', '50 11 * * *', $$
  select net.http_post(url := 'https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/arya',
    headers := '{"Content-Type":"application/json","x-arya-key":"PON_AQUI_TU_ARYA_KEY"}'::jsonb,
    body := '{"momento":"manana"}'::jsonb, timeout_milliseconds := 60000);
$$);
select cron.schedule('arya-noche', '48 1 * * *', $$
  select net.http_post(url := 'https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/arya',
    headers := '{"Content-Type":"application/json","x-arya-key":"PON_AQUI_TU_ARYA_KEY"}'::jsonb,
    body := '{"momento":"noche"}'::jsonb, timeout_milliseconds := 60000);
$$);

-- Probar ya (sin esperar al horario): selecciona estas líneas sin los guiones y Run.
-- select command from cron.job where jobname = 'arya-manana';   -- copia el «select net.http_post(...)» y córrelo
