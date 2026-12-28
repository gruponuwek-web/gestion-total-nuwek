-- ============================================================
--  Movimientos financieros · se extiende la tabla «gastos»
--  (ingreso / gasto / transferencia entre cuentas propias)
--  Ejecutar en Supabase → SQL Editor → Run (es idempotente).
--
--  Una transferencia se guarda como DOS movimientos ligados por
--  «transferencia_id» (salida en origen + entrada en destino) y se
--  crea con la función registrar_transferencia (todo o nada).
-- ============================================================

alter table gastos add column if not exists tipo text not null default 'gasto';           -- gasto · ingreso · transferencia
alter table gastos add column if not exists cuenta_destino_id text;
alter table gastos add column if not exists cuenta_destino_label text not null default '';
alter table gastos add column if not exists transferencia_id text;
alter table gastos add column if not exists empresa_id text references empresas(id) on delete set null;
alter table gastos add column if not exists empresa_destino_id text references empresas(id) on delete set null;

create index if not exists gastos_tipo on gastos (tipo);
create index if not exists gastos_transferencia on gastos (transferencia_id);
-- una transferencia tiene una salida y una entrada: nunca se duplica
create unique index if not exists gastos_transfer_uniq on gastos (transferencia_id, concepto) where transferencia_id is not null;

-- ------------------------------------------------------------
--  Transferencia entre cuentas propias · transacción atómica
--  Valida cuentas e importe y crea los dos movimientos ligados.
-- ------------------------------------------------------------
create or replace function registrar_transferencia(
  p_id_salida text, p_id_entrada text, p_monto numeric, p_fecha date,
  p_cuenta_origen text, p_cuenta_destino text, p_origen_label text, p_destino_label text,
  p_empresa_origen text, p_empresa_destino text, p_referencia text, p_nota text, p_por text
) returns jsonb
language plpgsql
security definer
as $$
declare v_tid text := 'tr_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
begin
  if p_monto is null or p_monto <= 0 then raise exception 'El importe de la transferencia debe ser mayor a cero'; end if;
  if coalesce(p_cuenta_origen,'') = '' or coalesce(p_cuenta_destino,'') = '' then raise exception 'Elige la cuenta de origen y la de destino'; end if;
  if p_cuenta_origen = p_cuenta_destino then raise exception 'La cuenta de origen y la de destino deben ser distintas'; end if;
  if exists (select 1 from gastos where transferencia_id = v_tid) then raise exception 'Transferencia duplicada'; end if;

  insert into gastos (id, fecha, tipo, concepto, monto, iva, cuenta_id, cuenta_label, cuenta_destino_id, cuenta_destino_label,
                      transferencia_id, empresa_id, empresa_destino_id, referencia, nota, estado, registrado_por)
  values (p_id_salida, p_fecha, 'transferencia', 'Transferencia enviada', p_monto, 0, p_cuenta_origen, p_origen_label,
          p_cuenta_destino, p_destino_label, v_tid, p_empresa_origen, p_empresa_destino, p_referencia, p_nota, 'registrado', p_por);

  insert into gastos (id, fecha, tipo, concepto, monto, iva, cuenta_id, cuenta_label, cuenta_destino_id, cuenta_destino_label,
                      transferencia_id, empresa_id, empresa_destino_id, referencia, nota, estado, registrado_por)
  values (p_id_entrada, p_fecha, 'transferencia', 'Transferencia recibida', p_monto, 0, p_cuenta_destino, p_destino_label,
          p_cuenta_origen, p_origen_label, v_tid, p_empresa_destino, p_empresa_origen, p_referencia, p_nota, 'registrado', p_por);

  return jsonb_build_object('transferencia_id', v_tid, 'salida', p_id_salida, 'entrada', p_id_entrada);
end;
$$;

revoke all on function registrar_transferencia(text,text,numeric,date,text,text,text,text,text,text,text,text,text) from public;
grant execute on function registrar_transferencia(text,text,numeric,date,text,text,text,text,text,text,text,text,text) to anon, authenticated;
