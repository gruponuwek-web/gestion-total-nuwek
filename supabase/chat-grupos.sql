-- Grupos del chat (F7). Pegar en Supabase → SQL Editor → Run. Se puede correr más de una vez.
-- Requiere haber corrido antes supabase/chat.sql.

create table if not exists chat_grupos (
  id         text primary key,
  nombre     text not null,
  foto       text,
  creado_por text not null,
  miembros   jsonb not null default '[]'::jsonb,   -- lista de ids de personal
  ts         timestamptz not null default now()
);

-- Cierre de un grupo: 48 horas para respaldar y luego deja de verse. NO se borra nada de la base.
alter table chat_grupos add column if not exists cierra_ts timestamptz;

-- Administrador del grupo (quien respalda, cierra y agrega gente). Vacío = quien lo creó.
alter table chat_grupos add column if not exists admin_id text;

-- Quién ha leído cada mensaje de grupo: {"id_persona": "hora"}
alter table chat_mensajes add column if not exists leidos jsonb not null default '{}'::jsonb;

alter table chat_grupos enable row level security;
-- TEMPORAL: acceso abierto (igual que chat.sql). Reemplazar por política por usuario
-- (solo ver grupos donde su id esté en miembros) cuando se cierre la seguridad.
drop policy if exists chat_grupos_abierta on chat_grupos;
create policy chat_grupos_abierta on chat_grupos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on chat_grupos to anon, authenticated;
