-- Liquid Glass Pro · preferencia global de apariencia
-- Ejecutar una vez en Supabase → SQL Editor → Run.
-- Guarda solo `ui_theme`; no toca datos de negocio, perfiles ni autenticación.

create table if not exists ui_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz default now()
);

alter table ui_settings enable row level security;

drop policy if exists "ui_settings_abierto" on ui_settings;
create policy "ui_settings_abierto" on ui_settings
  for all to anon, authenticated
  using (true) with check (true);

grant all on ui_settings to anon, authenticated;

-- Valor por defecto: portal clásico (Liquid Glass se activa a propósito).
-- Para dejarlo activo en todo el sistema, cambia el valor a 'liquid-glass'.
insert into ui_settings (key, value)
values ('ui_theme', 'clasico')
on conflict (key) do update set value = excluded.value;
