-- ============================================================
--  Jornadas · TODO lo que falta, en una sola corrida
--  Supabase → SQL Editor → pegar completo → Run (se puede correr más de una vez).
--  Solo crea lo que no existe: no borra ni cambia datos.
--
--  jornada_docs = geocercas, domicilios, celulares, rol, incidencias, firmas,
--                 auditoría, campo, receso, avisos y configuración
--  Abajo: checadas y lugares del checador (antes en jornadas.sql).
--  PENDIENTE: estas tablas quedan abiertas a la llave pública hasta que el portal
--  tenga inicio de sesión de Supabase.
-- ============================================================
create table if not exists jornada_docs (
  coleccion text not null,
  id text not null,
  persona_id text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (coleccion, id)
);
create index if not exists jornada_docs_persona on jornada_docs (persona_id);
alter table jornada_docs enable row level security;
drop policy if exists "jornada_docs_abierto" on jornada_docs;
create policy "jornada_docs_abierto" on jornada_docs for all to anon, authenticated using (true) with check (true);
grant all on jornada_docs to anon, authenticated;

-- ============================================================
--  Jornadas reales · checador + lugares de trabajo (home office)
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  jornada_lugares = lugares registrados por persona (casa, oficina…)
--  jornadas        = un registro por persona y día (entrada / comida / salida)
--  jornada_checar  = registra con la hora del SERVIDOR y valida la geocerca
-- ============================================================

create table if not exists jornada_lugares (
  id text primary key,
  persona_id text,
  nombre text not null default 'Mi lugar',
  direccion text not null default '',
  lat double precision,
  lng double precision,
  radio_m integer not null default 150,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists jornada_lugares_persona on jornada_lugares (persona_id);

create table if not exists jornadas (
  id text primary key,
  persona_id text not null,
  fecha date not null,
  entrada timestamptz,
  salida_comida timestamptz,
  regreso_comida timestamptz,
  salida timestamptz,
  modalidad text not null default 'oficina',   -- oficina · home office · campo
  lugar_id text references jornada_lugares(id) on delete set null,
  lat double precision,
  lng double precision,
  nota text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists jornadas_persona_dia on jornadas (persona_id, fecha);
create index if not exists jornadas_fecha on jornadas (fecha desc);

-- distancia en metros entre dos coordenadas
create or replace function jornada_dist_m(p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision)
returns double precision language sql immutable as $$
  select 2*6371000*asin(sqrt(power(sin(radians(p_lat2-p_lat1)/2),2)+cos(radians(p_lat1))*cos(radians(p_lat2))*power(sin(radians(p_lng2-p_lng1)/2),2)));
$$;

-- checar con la hora del servidor y validar la geocerca (todo o nada)
create or replace function jornada_checar(p_persona text, p_tipo text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer as $$
declare v_row jornadas; v_lugar jornada_lugares; v_dist double precision; v_fecha date := (now() at time zone 'America/Mexico_City')::date;
begin
  if p_tipo not in ('entrada','salida_comida','regreso_comida','salida') then raise exception 'Tipo de checaje inválido'; end if;
  select * into v_row from jornadas where persona_id=p_persona and fecha=v_fecha;
  if p_tipo='entrada' and v_row.id is not null and v_row.entrada is not null then raise exception 'Ya registraste tu entrada de hoy'; end if;
  if p_tipo<>'entrada' and (v_row.id is null or v_row.entrada is null) then raise exception 'Primero registra tu entrada'; end if;
  select * into v_lugar from jornada_lugares where persona_id=p_persona and activo order by created_at desc limit 1;
  if v_lugar.id is not null and p_lat is not null and p_lng is not null and v_lugar.lat is not null then
    v_dist := jornada_dist_m(p_lat, p_lng, v_lugar.lat, v_lugar.lng);
  end if;
  if v_row.id is null then
    insert into jornadas (id, persona_id, fecha, modalidad)
    values ('jr_'||substr(md5(random()::text),1,12), p_persona, v_fecha, 'oficina') returning * into v_row;
  end if;
  if p_tipo='entrada' then update jornadas set entrada=now(), lugar_id=v_lugar.id, lat=p_lat, lng=p_lng where id=v_row.id returning * into v_row;
  elsif p_tipo='salida_comida' then update jornadas set salida_comida=now() where id=v_row.id returning * into v_row;
  elsif p_tipo='regreso_comida' then update jornadas set regreso_comida=now() where id=v_row.id returning * into v_row;
  else update jornadas set salida=now() where id=v_row.id returning * into v_row;
  end if;
  return jsonb_build_object('id',v_row.id,'fecha',v_row.fecha,'entrada',v_row.entrada,'salida_comida',v_row.salida_comida,
    'regreso_comida',v_row.regreso_comida,'salida',v_row.salida,
    'distancia_m',v_dist,'dentro_geocerca', case when v_dist is null then null else v_dist <= coalesce(v_lugar.radio_m,150) end);
end; $$;
revoke all on function jornada_checar(text,text,double precision,double precision) from public;
grant execute on function jornada_checar(text,text,double precision,double precision) to anon, authenticated;

-- RLS · mismas políticas que el resto del portal (ver bancos.sql)
alter table jornadas enable row level security;
alter table jornada_lugares enable row level security;
drop policy if exists "jornadas_abierto" on jornadas;
create policy "jornadas_abierto" on jornadas for all to anon, authenticated using (true) with check (true);
drop policy if exists "jornada_lugares_abierto" on jornada_lugares;
create policy "jornada_lugares_abierto" on jornada_lugares for all to anon, authenticated using (true) with check (true);
grant all on jornadas to anon, authenticated;
grant all on jornada_lugares to anon, authenticated;
