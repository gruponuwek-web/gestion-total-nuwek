-- ============================================================
--  Jornadas · Bloque 1: equipo
--  Ejecutar en Supabase → SQL Editor → Run (se puede correr más de una vez).
--  Solo CREA tablas nuevas: no modifica ni borra nada de lo que ya existe.
--
--  jornada_turnos    = horarios (qué días y a qué horas)
--  jornada_persona   = lo de Jornadas de cada usuario (jefe, quién checa, turno, receso)
--  jornada_ausencias = vacaciones, home office, faltas y permisos
--                      (Orden y limpieza las lee para saber quién no está)
--  jornada_reglas    = tolerancias y reglas de horario (un solo renglón)
--
--  Los datos personales siguen en la tabla "personal" (Catálogos).
--  OJO: igual que las demás tablas del portal, quedan abiertas a la llave
--  pública. Hay que cerrarlo cuando el portal tenga inicio de sesión de Supabase.
-- ============================================================

create table if not exists jornada_turnos (
  id text primary key,
  nombre text not null,
  tipo text not null default 'Diurno',
  dias jsonb not null default '{}'::jsonb,   -- {"L":{"ent":"09:00","sal":"18:00","ci":"14:00","cf":"15:00","rec":30}, ...}
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists jornada_persona (
  persona_id text primary key,               -- id de "personal"
  jefe_id text,                              -- id de "personal"; vacío = va directo a RH
  checa text not null default 'normal' check (checa in ('normal','campo','no')),
  turno_id text references jornada_turnos(id) on delete set null,
  receso_on boolean not null default true,
  receso_min integer not null default 30 check (receso_min between 0 and 30),
  updated_at timestamptz not null default now()
);

create table if not exists jornada_ausencias (
  id text primary key,
  persona_id text not null,
  tipo text not null check (tipo in ('vacaciones','home','falta','permiso')),
  desde date not null,
  hasta date not null,
  estado text not null default 'aprobada' check (estado in ('pedida','aprobada','rechazada')),
  motivo text not null default '',
  creado_por text,
  created_at timestamptz not null default now(),
  check (hasta >= desde)
);
create index if not exists jornada_ausencias_persona on jornada_ausencias (persona_id, desde);
create index if not exists jornada_ausencias_fechas on jornada_ausencias (desde, hasta);

create table if not exists jornada_reglas (
  id text primary key default 'global',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table jornada_turnos    enable row level security;
alter table jornada_persona   enable row level security;
alter table jornada_ausencias enable row level security;
alter table jornada_reglas    enable row level security;

drop policy if exists "jornada_turnos_abierto" on jornada_turnos;
create policy "jornada_turnos_abierto" on jornada_turnos for all to anon, authenticated using (true) with check (true);
drop policy if exists "jornada_persona_abierto" on jornada_persona;
create policy "jornada_persona_abierto" on jornada_persona for all to anon, authenticated using (true) with check (true);
drop policy if exists "jornada_ausencias_abierto" on jornada_ausencias;
create policy "jornada_ausencias_abierto" on jornada_ausencias for all to anon, authenticated using (true) with check (true);
drop policy if exists "jornada_reglas_abierto" on jornada_reglas;
create policy "jornada_reglas_abierto" on jornada_reglas for all to anon, authenticated using (true) with check (true);
