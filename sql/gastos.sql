-- ============================================================
--  Gastos diarios · gastos + gastos_presupuestos
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  gastos              = un gasto (qué, cuándo, quién, cómo se pagó, comprobante, estado)
--  gastos_presupuestos = presupuesto mensual por categoría (mes YYYY-MM + categoría)
--
--  Separación por empresa: el portal es una instalación por empresa (cada
--  empresa tiene su propio proyecto de Supabase), igual que tareas, pagos y
--  clientes; por eso no hay columna de tenant.
-- ============================================================

create table if not exists gastos (
  id text primary key,
  fecha date not null,
  hora text not null default '',
  categoria text not null default 'otros',
  concepto text not null default '',
  monto numeric not null default 0,
  iva numeric not null default 0,
  persona_id text,
  metodo text not null default '',
  referencia text not null default '',
  comprobante text not null default 'pendiente',   -- cfdi · ticket · pendiente
  uuid text not null default '',
  proyecto_id text,
  estado text not null default 'registrado',        -- registrado · autorizado · rechazado
  autorizado_por text,
  autorizado_ts timestamptz,
  nota text not null default '',
  registrado_por text,
  cuenta_id text,
  cuenta_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- columnas agregadas después (idempotente para bases ya creadas)
alter table gastos add column if not exists cuenta_id text;
alter table gastos add column if not exists cuenta_label text not null default '';
create index if not exists gastos_fecha on gastos (fecha);
create index if not exists gastos_categoria on gastos (categoria);
create index if not exists gastos_persona on gastos (persona_id);

create table if not exists gastos_presupuestos (
  mes text not null,
  categoria text not null,
  monto numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (mes, categoria)
);

-- ------------------------------------------------------------
--  RLS · mismas políticas que el resto del portal: el acceso se
--  hace con la llave pública del portal y los permisos se aplican
--  en la interfaz (perfiles de permisos). No hay datos de otros
--  tenants en este proyecto.
-- ------------------------------------------------------------
alter table gastos enable row level security;
alter table gastos_presupuestos enable row level security;

drop policy if exists "gastos_abierto" on gastos;
create policy "gastos_abierto" on gastos for all to anon, authenticated using (true) with check (true);
drop policy if exists "gastos_presupuestos_abierto" on gastos_presupuestos;
create policy "gastos_presupuestos_abierto" on gastos_presupuestos for all to anon, authenticated using (true) with check (true);

grant all on gastos to anon, authenticated;
grant all on gastos_presupuestos to anon, authenticated;
