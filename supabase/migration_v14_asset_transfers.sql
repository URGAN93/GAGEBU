alter table public.asset_entries
  add column if not exists transfer_to_entry_id text references public.asset_entries(id) on delete set null;

create unique index if not exists asset_entries_one_transfer_source
  on public.asset_entries (transfer_to_entry_id) where transfer_to_entry_id is not null;

create or replace function public.set_asset_transfer_link(
  p_withdrawal_id text, p_deposit_id text, p_link boolean
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  withdrawal public.asset_entries%rowtype;
  deposit public.asset_entries%rowtype;
  withdrawal_day date;
  deposit_day date;
begin
  -- Lock both entries in a consistent order. Existing household RLS applies to every statement.
  perform e.id from public.asset_entries e
    where e.id in (p_withdrawal_id, p_deposit_id) order by e.id for update;
  select * into withdrawal from public.asset_entries where id = p_withdrawal_id;
  select * into deposit from public.asset_entries where id = p_deposit_id;

  if withdrawal.id is null or deposit.id is null or withdrawal.household_id is null
     or withdrawal.household_id is distinct from deposit.household_id then
    raise exception '이체 내역을 찾을 수 없어요.';
  end if;

  if not p_link then
    update public.asset_entries set transfer_to_entry_id = null
      where id = withdrawal.id and transfer_to_entry_id = deposit.id;
    return;
  end if;

  withdrawal_day := coalesce(withdrawal.entry_date, (withdrawal.created_at at time zone 'Asia/Seoul')::date);
  deposit_day := coalesce(deposit.entry_date, (deposit.created_at at time zone 'Asia/Seoul')::date);
  if withdrawal.amount >= 0 or deposit.amount <= 0
     or withdrawal.amount <> -deposit.amount
     or withdrawal.category_id = deposit.category_id
     or withdrawal.is_opening_balance or deposit.is_opening_balance
     or withdrawal.entry_kind = 'valuation' or deposit.entry_kind = 'valuation'
     or withdrawal_day <> deposit_day
     or to_char(withdrawal_day, 'YYYY-MM') <> withdrawal.month
     or withdrawal.month <> deposit.month then
    raise exception '같은 날 다른 자산으로 옮긴 같은 금액만 묶을 수 있어요.';
  end if;

  if withdrawal.transfer_to_entry_id = deposit.id then return; end if;
  if withdrawal.transfer_to_entry_id is not null or exists (
    select 1 from public.asset_entries where transfer_to_entry_id = deposit.id
  ) then
    raise exception '이미 다른 이체로 연결된 내역이에요.';
  end if;

  update public.asset_entries set transfer_to_entry_id = deposit.id where id = withdrawal.id;
end;
$$;

revoke execute on function public.set_asset_transfer_link(text, text, boolean) from public, anon;
grant execute on function public.set_asset_transfer_link(text, text, boolean) to authenticated;
