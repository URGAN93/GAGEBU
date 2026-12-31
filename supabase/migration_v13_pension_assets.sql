-- 시작 잔액도 총자산에는 더하되, 기존 입금·조정과 구분한다.
alter table public.asset_entries
  add column if not exists is_opening_balance boolean not null default false,
  add column if not exists entry_date date,
  add column if not exists entry_kind text;

alter table public.asset_entries
  drop constraint if exists asset_entries_pension_entry_check;

alter table public.asset_entries
  add constraint asset_entries_pension_entry_check
  check (
    entry_kind is null or (
      entry_date is not null and not is_opening_balance and (
        (entry_kind = 'deposit' and amount > 0)
        or (entry_kind = 'valuation' and amount >= 0)
      )
    )
  );

create unique index if not exists asset_entries_one_opening_balance_per_category
  on public.asset_entries (category_id) where is_opening_balance;

-- 이미 자산 탭을 쓰는 가구에 연금 항목을 추가한다. 신규 가구는 앱에서 기본 항목을 생성한다.
insert into public.asset_categories (id, household_id, name, color, sort_order)
select
  pension.id_prefix || '_' || left(replace(existing.household_id::text, '-', ''), 10),
  existing.household_id, pension.name, pension.color, pension.sort_order
from (select distinct household_id from public.asset_categories where household_id is not null) existing
cross join (values
  ('asset_personal_pension', '개인연금', '#3B6E8F', 3),
  ('asset_retirement_pension', '퇴직연금', '#B98A2E', 4)
) pension(id_prefix, name, color, sort_order)
on conflict (id) do nothing;
