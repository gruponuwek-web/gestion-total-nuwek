-- ============================================================
--  Administración Bancaria · bancos → cuentas → tarjetas
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  Estructura:
--    bancos            1 ── N  cuentas_bancarias
--    cuentas_bancarias 1 ── N  tarjetas_bancarias
--
--  Separación por empresa: el portal es una instalación por empresa
--  (cada empresa tiene su propio proyecto de Supabase), igual que
--  tareas, pagos y clientes; por eso no hay columna de tenant.
-- ============================================================

create table if not exists bancos (
  id text primary key,
  nombre text not null,
  color text not null default '#1f3a2e',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- sin bancos duplicados por nombre (sin distinguir mayúsculas)
create unique index if not exists bancos_nombre_uniq on bancos (lower(nombre));

create table if not exists cuentas_bancarias (
  id text primary key,
  banco_id text not null references bancos(id) on delete cascade,
  titular text not null default '',
  numero text not null default '',
  clabe text not null default '',
  tipo text not null default 'Cheques',
  moneda text not null default 'MXN',
  estado text not null default 'activa',
  descripcion text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cuentas_bancarias_banco on cuentas_bancarias (banco_id);
-- el mismo número de cuenta no puede repetirse dentro del mismo banco
create unique index if not exists cuentas_bancarias_num_uniq on cuentas_bancarias (banco_id, numero) where numero <> '';
-- la misma CLABE no puede repetirse
create unique index if not exists cuentas_bancarias_clabe_uniq on cuentas_bancarias (clabe) where clabe <> '';

create table if not exists tarjetas_bancarias (
  id text primary key,
  cuenta_id text not null references cuentas_bancarias(id) on delete cascade,
  titular text not null default '',
  tipo text not null default 'Crédito',
  marca text not null default 'Visa',
  ultimos4 text not null,
  vence text not null default '',
  estado text not null default 'activa',
  descripcion text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tarjetas_bancarias_cuenta on tarjetas_bancarias (cuenta_id);
-- la misma terminación + tipo no puede repetirse en una cuenta
create unique index if not exists tarjetas_bancarias_uniq on tarjetas_bancarias (cuenta_id, ultimos4, tipo);

-- ------------------------------------------------------------
--  RLS · mismas políticas que el resto del portal: el acceso se
--  hace con la llave pública del portal y los permisos se aplican
--  en la interfaz (perfiles de permisos). No hay datos de otros
--  tenants en este proyecto.
-- ------------------------------------------------------------
alter table bancos enable row level security;
alter table cuentas_bancarias enable row level security;
alter table tarjetas_bancarias enable row level security;

drop policy if exists "bancos_abierto" on bancos;
create policy "bancos_abierto" on bancos for all to anon, authenticated using (true) with check (true);
drop policy if exists "cuentas_bancarias_abierto" on cuentas_bancarias;
create policy "cuentas_bancarias_abierto" on cuentas_bancarias for all to anon, authenticated using (true) with check (true);
drop policy if exists "tarjetas_bancarias_abierto" on tarjetas_bancarias;
create policy "tarjetas_bancarias_abierto" on tarjetas_bancarias for all to anon, authenticated using (true) with check (true);

grant all on bancos to anon, authenticated;
grant all on cuentas_bancarias to anon, authenticated;
grant all on tarjetas_bancarias to anon, authenticated;
