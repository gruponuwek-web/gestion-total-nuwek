-- ============================================================
--  Empresas / razones sociales · y empresa propietaria de las cuentas bancarias
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  Estructura:
--    empresas          1 ── N  cuentas_bancarias ── N  tarjetas_bancarias
--    bancos (catálogo) 1 ── N  cuentas_bancarias
--
--  La misma institución bancaria puede tener cuentas de varias empresas:
--  la relación banco↔empresa se da por cada cuenta (registros independientes).
-- ============================================================

create table if not exists empresas (
  id text primary key,
  nombre text not null,
  razon_social text not null default '',
  rfc text not null default '',
  tipo_persona text not null default '',
  regimen_fiscal text not null default '',
  cp text not null default '',
  domicilio text not null default '',
  email text not null default '',
  telefono text not null default '',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- el mismo RFC no puede repetirse (sin distinguir mayúsculas)
alter table empresas add column if not exists alias text not null default '';
create unique index if not exists empresas_rfc_uniq on empresas (upper(rfc)) where rfc <> '';
create index if not exists empresas_nombre on empresas (lower(nombre));

-- cada cuenta bancaria pertenece a una empresa
alter table cuentas_bancarias add column if not exists empresa_id text references empresas(id) on delete set null;
create index if not exists cuentas_bancarias_empresa on cuentas_bancarias (empresa_id);

-- ------------------------------------------------------------
--  RLS · mismas políticas que el resto del portal (ver bancos.sql).
-- ------------------------------------------------------------
alter table empresas enable row level security;
drop policy if exists "empresas_abierto" on empresas;
create policy "empresas_abierto" on empresas for all to anon, authenticated using (true) with check (true);
grant all on empresas to anon, authenticated;
