-- 가계부 v12: 반복 항목을 일반 지출과 저축·투자로 구분한다.
-- 일반 지출은 소비 지출과 마감 비용에 포함하고, 저축·투자는 소비 지출에서는
-- 제외하되 다음 월급에서 확보할 현금에는 포함한다.

alter table public.fixed_expenses
  add column if not exists item_type text not null default 'expense';

alter table public.fixed_expenses
  drop constraint if exists fixed_expenses_item_type_check;

alter table public.fixed_expenses
  add constraint fixed_expenses_item_type_check
  check (item_type in ('expense', 'savings'));
