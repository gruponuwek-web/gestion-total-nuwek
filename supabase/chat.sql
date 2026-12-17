-- Chat interno con Arya (F7): dos tablas nuevas. Pegar en Supabase → SQL Editor → Run.
-- Se puede correr más de una vez sin problema.

create table if not exists chat_mensajes (
  id         text primary key,
  de         text not null,
  para       text not null,
  texto      text not null default '',
  adjuntos   jsonb not null default '[]'::jsonb,
  ts         timestamptz not null default now(),
  leido_ts   timestamptz,
  editado    boolean not null default false,
  eliminado  boolean not null default false,
  origen     text
);
create index if not exists chat_mensajes_para on chat_mensajes (para, ts desc);
create index if not exists chat_mensajes_de   on chat_mensajes (de, ts desc);

-- Capturas de Arya, notas y palomeos de la Minuta general.
create table if not exists chat_items (
  id          text primary key,
  user_id     text not null,        -- de quién es (quien lo ve y lo palomea)
  creado_por  text not null,
  tipo        text not null check (tipo in ('captura','nota','palomeo','actividad','mensaje')),
  origen      text not null default 'arya',   -- 'arya' = dictado a Arya; 'mensaje' = transformado desde un mensaje recibido
  ref         jsonb,                          -- actividad: {tid, sid} de la subtarea creada
  texto       text not null default '',
  cliente_id  text,
  proyecto_id text,
  responsable text,
  hecho       boolean not null default false,
  ts          timestamptz not null default now(),
  mensaje_id  text,
  editado     boolean not null default false
);
create index if not exists chat_items_user on chat_items (user_id, ts desc);

alter table chat_mensajes enable row level security;
alter table chat_items    enable row level security;

-- TEMPORAL: acceso abierto para arrancar. Reemplazar por una política por usuario
-- (cada quien solo lo suyo: de/para o user_id = su id) cuando se cierre la seguridad.
drop policy if exists chat_mensajes_abierta on chat_mensajes;
create policy chat_mensajes_abierta on chat_mensajes for all to anon, authenticated using (true) with check (true);
drop policy if exists chat_items_abierta on chat_items;
create policy chat_items_abierta on chat_items for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on chat_mensajes to anon, authenticated;
grant select, insert, update, delete on chat_items    to anon, authenticated;
