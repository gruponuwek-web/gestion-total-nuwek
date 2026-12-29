-- Arya diaria. Supabase → SQL Editor → Run.
-- ANTES de correrlo: cambia las DOS veces PON_AQUI_TU_ARYA_KEY por la misma contraseña que pusiste en el secreto ARYA_KEY.
-- (No guardes la contraseña en este archivo: el repositorio es público.)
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

-- Lo que Arya recuerda («Así me gusta»). Solo la función la lee y la escribe.
create table if not exists public.arya_memoria (
  id         bigint generated always as identity primary key,
  texto      text not null,
  created_at timestamptz default now()
);
alter table public.arya_memoria enable row level security;
revoke all on public.arya_memoria from anon, authenticated;
grant all on public.arya_memoria to service_role;

-- Personalidad de Arya (el texto se guarda solo en la base, no en este repositorio). Se edita en Table Editor → arya_manual.
create table if not exists public.arya_manual (
  id    int primary key default 1,
  texto text not null default ''
);
alter table public.arya_manual enable row level security;
revoke all on public.arya_manual from anon, authenticated;
grant all on public.arya_manual to service_role;

-- Lo platicado con Arya (privado: solo la función lo lee y lo escribe).
create table if not exists public.arya_platica (
  id      text primary key,
  persona text not null,
  ts      timestamptz not null default now(),
  datos   jsonb not null
);
alter table public.arya_platica enable row level security;
revoke all on public.arya_platica from anon, authenticated;
grant all on public.arya_platica to service_role;
