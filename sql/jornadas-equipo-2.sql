-- Jornadas · ajuste al bloque 1: en qué paso va una solicitud de vacaciones (jefe o RH).
-- Ejecutar en Supabase → SQL Editor → Run. Solo agrega una columna; no borra nada.
alter table jornada_ausencias add column if not exists etapa text not null default '';
