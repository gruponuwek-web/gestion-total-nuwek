-- ============================================================
--  Orden y limpieza · estado del plan de rotación
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  El plan (equipo, tareas, reglas, calendario de turnos, cambios y
--  faltantes) se guarda como UN documento JSON en «data». Así la lógica
--  de la maqueta se conserva tal cual y crece sin migraciones.
-- ============================================================

create table if not exists limpieza_estado (
  id text primary key default 'global',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table limpieza_estado enable row level security;
drop policy if exists "limpieza_estado_abierto" on limpieza_estado;
create policy "limpieza_estado_abierto" on limpieza_estado for all to anon, authenticated using (true) with check (true);
grant all on limpieza_estado to anon, authenticated;
