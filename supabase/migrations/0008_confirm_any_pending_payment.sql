-- O atendente pode confirmar no balcão qualquer pedido ainda não pago,
-- inclusive um pedido "pagar pelo app" que o cliente não concluiu.
create or replace function public.confirm_pickup_payment(p_actor_id uuid, p_order_id uuid)
returns table(ok boolean, reason text, result_order_number text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_active boolean;
  v_order public.orders%rowtype;
begin
  select role, is_active into v_role, v_active from public.profiles where id = p_actor_id;
  if not coalesce(v_active, false) or v_role not in ('employee', 'admin') then
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, outcome, metadata)
      values (p_actor_id, 'payment.confirmation_failed', 'order', p_order_id, 'failure', jsonb_build_object('reason', 'Operador sem permissão'));
    return query select false, 'Operador sem permissão', null::text;
    return;
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return query select false, 'Pedido não encontrado', null::text;
    return;
  end if;
  if v_order.payment_status <> 'pending' then
    return query select false, 'Este pedido não possui pagamento pendente', v_order.order_number;
    return;
  end if;
  if v_order.status in ('cancelled', 'picked_up') then
    return query select false, 'Pedido não pode receber confirmação neste estado', v_order.order_number;
    return;
  end if;

  update public.payments
     set status = 'paid', provider = 'cash_at_pickup', provider_payment_id = null,
         paid_at = now(), confirmed_by = p_actor_id, confirmed_at = now(), updated_at = now()
   where order_id = p_order_id;
  if not found then
    return query select false, 'Registro financeiro não encontrado', v_order.order_number;
    return;
  end if;

  update public.orders
     set payment_status = 'paid',
         status = case when status = 'pending_payment' then 'confirmed' else status end,
         updated_at = now()
   where id = p_order_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, outcome, metadata)
    values (p_actor_id, 'payment.confirmed_at_pickup', 'order', p_order_id, 'success', jsonb_build_object('order_number', v_order.order_number));

  return query select true, 'Pagamento confirmado', v_order.order_number;
end;
$$;

revoke all on function public.confirm_pickup_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_pickup_payment(uuid, uuid) to service_role;
