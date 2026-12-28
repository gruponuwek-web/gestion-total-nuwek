-- ============================================================
--  Conciliaciones · registro e historial
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  conciliaciones        = un cruce banco ↔ sistema (con su resultado)
--  conciliacion_partidas = el documento interno que se aplicó (pago o gasto)
-- ============================================================

create table if not exists conciliaciones (
  id text primary key,
  fecha date not null,
  cuenta_id text,
  cuenta_label text not null default '',
  referencia text not null default '',
  uuid text not null default '',
  folio text not null default '',
  monto_banco numeric not null default 0,
  monto_sistema numeric not null default 0,
  diferencia numeric not null default 0,
  estado text not null default 'pendiente',   -- cuadrada · parcial · diferencia · aclaracion
  tipo_doc text not null default '',           -- pago · gasto · sin
  doc_id text,
  notas text not null default '',
  cep text not null default '',
  por text,
  created_at timestamptz not null default now()
);
create index if not exists conciliaciones_fecha on conciliaciones (fecha desc);
create index if not exists conciliaciones_doc on conciliaciones (doc_id);

create table if not exists conciliacion_partidas (
  id text primary key,
  conciliacion_id text not null references conciliaciones(id) on delete cascade,
  tipo text not null default '',
  ref_id text,
  uuid text not null default '',
  folio text not null default '',
  importe_esperado numeric not null default 0,
  importe_aplicado numeric not null default 0,
  saldo_insoluto numeric not null default 0
);
create index if not exists conciliacion_partidas_conc on conciliacion_partidas (conciliacion_id);

-- ------------------------------------------------------------
--  RLS · mismas políticas que el resto del portal (ver bancos.sql).
-- ------------------------------------------------------------
alter table conciliaciones enable row level security;
alter table conciliacion_partidas enable row level security;
drop policy if exists "conciliaciones_abierto" on conciliaciones;
create policy "conciliaciones_abierto" on conciliaciones for all to anon, authenticated using (true) with check (true);
drop policy if exists "conciliacion_partidas_abierto" on conciliacion_partidas;
create policy "conciliacion_partidas_abierto" on conciliacion_partidas for all to anon, authenticated using (true) with check (true);
grant all on conciliaciones to anon, authenticated;
grant all on conciliacion_partidas to anon, authenticated;
