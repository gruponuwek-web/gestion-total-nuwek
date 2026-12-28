-- ============================================================
--  GESTIÓN DE COBRANZA · migración Supabase
--  Ejecuta TODO este archivo en el SQL Editor de Supabase.
--  Es aditivo: no borra ni cambia datos existentes.
-- ============================================================

-- 1) JSONB "detalle" en pagos ---------------------------------
--    Ahí viven estado, factura CFDI 4.0, abonos, REP 2.0,
--    cancelación SAT y el saldo trasladado ("arrastre").
alter table public.pagos
  add column if not exists detalle jsonb default '{}'::jsonb;

-- 2) Esquema fiscal del cliente (CFDI 4.0) --------------------
alter table public.clientes
  add column if not exists regimen_fiscal text default '',
  add column if not exists uso_cfdi       text default 'G03',
  add column if not exists metodo_pago    text default 'PPD',
  add column if not exists forma_pago     text default '03';

-- 3) Fecha de inicio del contrato -----------------------------
--    Se reutiliza proyectos.start_date; este índice ayuda al
--    recálculo de vencimientos.
create index if not exists idx_pagos_proyecto_due
  on public.pagos (proyecto_id, due_date);

-- 4) Bitácora / auditoría de cobranza -------------------------
create table if not exists public.cobranza_log (
  id           text primary key,
  ts           timestamptz default now(),
  user_id      text,
  accion       text,
  detalle      text,
  proyecto_id  text,
  cliente_id   text
);

create index if not exists idx_cobranza_log_ts
  on public.cobranza_log (ts desc);

alter table public.cobranza_log enable row level security;

drop policy if exists "cobranza_log_abierto" on public.cobranza_log;
create policy "cobranza_log_abierto" on public.cobranza_log
  for all to anon, authenticated
  using (true) with check (true);

grant all on public.cobranza_log to anon, authenticated;

-- 5) Verificación rápida --------------------------------------
select 'pagos.detalle' as objeto, data_type, column_default
  from information_schema.columns
 where table_schema='public' and table_name='pagos' and column_name='detalle'
union all
select 'clientes.regimen_fiscal', data_type, column_default
  from information_schema.columns
 where table_schema='public' and table_name='clientes' and column_name='regimen_fiscal'
union all
select 'cobranza_log', 'table', null
 where exists (select 1 from information_schema.tables
                where table_schema='public' and table_name='cobranza_log');
