-- Finanças da Família: schema inicial do MVP.
-- Aplicar primeiro em projeto de desenvolvimento e revisar antes de produção.
create extension if not exists pgcrypto;

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  unique (family_id, user_id)
);

create or replace function public.is_family_member(target_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = target_family_id and fm.user_id = auth.uid()
  );
$$;

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  account_type text not null check (account_type in ('checking','savings','cash','investment','other')),
  institution text,
  opening_balance numeric(14,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('income','expense')),
  color text,
  created_at timestamptz not null default now(),
  unique (family_id, name, kind)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  kind text not null check (kind in ('income','expense','transfer')),
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  occurred_on date not null,
  competence_month date,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  name text not null,
  issuer text,
  credit_limit numeric(14,2),
  closing_day smallint check (closing_day between 1 and 31),
  due_day smallint check (due_day between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.credit_card_invoices (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  credit_card_id uuid not null references public.credit_cards(id) on delete restrict,
  reference_month date not null,
  due_on date not null,
  original_amount numeric(14,2) not null check (original_amount >= 0),
  status text not null default 'open' check (status in ('open','partially_paid','paid','overdue','financed')),
  notes text,
  created_at timestamptz not null default now(),
  unique (credit_card_id, reference_month)
);

create table if not exists public.credit_card_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  invoice_id uuid not null references public.credit_card_invoices(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.invoice_charges (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  invoice_id uuid not null references public.credit_card_invoices(id) on delete cascade,
  charge_type text not null check (charge_type in ('interest','iof','fine','fee','other')),
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  charged_on date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  debt_type text not null check (debt_type in ('loan','financing','agreement','revolving_credit','installment_plan','other')),
  creditor text not null,
  description text not null,
  original_amount numeric(14,2),
  current_balance numeric(14,2),
  monthly_amount numeric(14,2),
  due_day smallint check (due_day between 1 and 31),
  start_date date,
  end_date date,
  source_invoice_id uuid references public.credit_card_invoices(id) on delete set null,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  debt_id uuid not null references public.debts(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null,
  principal_amount numeric(14,2),
  interest_amount numeric(14,2),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  description text not null,
  amount numeric(14,2) not null check (amount >= 0),
  due_day smallint check (due_day between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Todas as tabelas de negócio pertencem a uma família e usam RLS.
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.credit_cards enable row level security;
alter table public.credit_card_invoices enable row level security;
alter table public.credit_card_invoice_payments enable row level security;
alter table public.invoice_charges enable row level security;
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
alter table public.recurring_bills enable row level security;

-- Usuários só leem famílias das quais são membros.
create policy "family members can read family" on public.families
for select using (public.is_family_member(id));
create policy "authenticated users can create family" on public.families
for insert to authenticated with check (true);

create policy "members can read family membership" on public.family_members
for select using (public.is_family_member(family_id));
-- O vínculo inicial do criador deve ser criado por fluxo confiável/administrativo.
-- Não há política aberta de auto-inclusão para impedir que usuários se adicionem a famílias.

do $$
declare t text;
begin
  foreach t in array array[
    'accounts','categories','transactions','credit_cards','credit_card_invoices',
    'credit_card_invoice_payments','invoice_charges','debts','debt_payments','recurring_bills'
  ] loop
    execute format('create policy %I on public.%I for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id))', 'family members manage ' || t, t);
  end loop;
end $$;

create or replace view public.v_invoice_balances
with (security_invoker = true)
as
select
  i.id as invoice_id,
  i.family_id,
  i.credit_card_id,
  i.reference_month,
  i.due_on,
  i.original_amount,
  coalesce(charges.total_charges, 0)::numeric(14,2) as total_charges,
  coalesce(payments.total_paid, 0)::numeric(14,2) as total_paid,
  greatest(i.original_amount + coalesce(charges.total_charges, 0) - coalesce(payments.total_paid, 0), 0)::numeric(14,2) as open_balance,
  case
    when i.original_amount + coalesce(charges.total_charges, 0) <= coalesce(payments.total_paid, 0) then 'paid'
    when coalesce(payments.total_paid, 0) > 0 then 'partially_paid'
    when i.due_on < current_date then 'overdue'
    else 'open'
  end as calculated_status
from public.credit_card_invoices i
left join (
  select invoice_id, sum(amount) as total_charges
  from public.invoice_charges group by invoice_id
) charges on charges.invoice_id = i.id
left join (
  select invoice_id, sum(amount) as total_paid
  from public.credit_card_invoice_payments group by invoice_id
) payments on payments.invoice_id = i.id;

grant execute on function public.is_family_member(uuid) to authenticated;
