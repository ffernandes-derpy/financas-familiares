-- Applied to Supabase project wzzfdtyhmdlampvfbvbz on 2026-12-09.
-- Family finance MVP schema. No personal financial records are seeded.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.families (
 id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now()
);
create table public.family_members (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check (role in ('owner','member')),
 created_at timestamptz not null default now(),
 unique(family_id,user_id), unique(family_id,id)
);

create or replace function private.is_family_member(target_family_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select exists(select 1 from public.family_members fm
 where fm.family_id=target_family_id and fm.user_id=(select auth.uid()));
$$;
create or replace function private.is_family_owner(target_family_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select exists(select 1 from public.family_members fm
 where fm.family_id=target_family_id and fm.user_id=(select auth.uid()) and fm.role='owner');
$$;
create or replace function private.bootstrap_family_owner()
returns trigger language plpgsql security definer set search_path=pg_catalog
as $$
begin
 if (select auth.uid()) is null then raise exception 'Authentication is required to create a family'; end if;
 insert into public.family_members(family_id,user_id,role) values(new.id,(select auth.uid()),'owner');
 return new;
end;
$$;
revoke all on function private.is_family_member(uuid) from public,anon;
revoke all on function private.is_family_owner(uuid) from public,anon;
revoke all on function private.bootstrap_family_owner() from public,anon,authenticated;
grant execute on function private.is_family_member(uuid) to authenticated;
grant execute on function private.is_family_owner(uuid) to authenticated;
create trigger trg_bootstrap_family_owner after insert on public.families
for each row execute function private.bootstrap_family_owner();

create table public.accounts (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 name text not null, account_type text not null check(account_type in ('checking','savings','cash','investment','other')),
 institution text, opening_balance numeric(14,2) not null default 0, active boolean not null default true,
 created_at timestamptz not null default now(), unique(family_id,id)
);
create table public.categories (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 name text not null, kind text not null check(kind in ('income','expense')), color text,
 created_at timestamptz not null default now(), unique(family_id,id), unique(family_id,name,kind)
);
create table public.transactions (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 account_id uuid, category_id uuid, kind text not null check(kind in ('income','expense','transfer')),
 description text not null, amount numeric(14,2) not null check(amount>0), occurred_on date not null,
 competence_month date, transfer_group_id uuid, notes text, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 foreign key(family_id,account_id) references public.accounts(family_id,id),
 foreign key(family_id,category_id) references public.categories(family_id,id)
);
create table public.credit_cards (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 account_id uuid, name text not null, issuer text, credit_limit numeric(14,2) check(credit_limit is null or credit_limit>=0),
 closing_day smallint check(closing_day between 1 and 31), due_day smallint check(due_day between 1 and 31),
 active boolean not null default true, created_at timestamptz not null default now(), unique(family_id,id),
 foreign key(family_id,account_id) references public.accounts(family_id,id)
);
create table public.credit_card_invoices (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 credit_card_id uuid not null, reference_month date not null, due_on date not null,
 original_amount numeric(14,2) not null check(original_amount>=0), notes text, created_at timestamptz not null default now(),
 unique(family_id,id), unique(credit_card_id,reference_month),
 foreign key(family_id,credit_card_id) references public.credit_cards(family_id,id)
);
create table public.credit_card_invoice_payments (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 invoice_id uuid not null, account_id uuid, amount numeric(14,2) not null check(amount>0), paid_on date not null,
 notes text, created_at timestamptz not null default now(),
 foreign key(family_id,invoice_id) references public.credit_card_invoices(family_id,id) on delete cascade,
 foreign key(family_id,account_id) references public.accounts(family_id,id)
);
create table public.invoice_charges (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 invoice_id uuid not null, charge_type text not null check(charge_type in ('interest','iof','fine','fee','other')),
 description text not null, amount numeric(14,2) not null check(amount>0), charged_on date not null,
 created_at timestamptz not null default now(),
 foreign key(family_id,invoice_id) references public.credit_card_invoices(family_id,id) on delete cascade
);
create table public.debts (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 debt_type text not null check(debt_type in ('loan','financing','agreement','revolving_credit','installment_plan','other')),
 creditor text not null, description text not null, original_amount numeric(14,2) check(original_amount is null or original_amount>=0),
 current_balance numeric(14,2) check(current_balance is null or current_balance>=0),
 monthly_amount numeric(14,2) check(monthly_amount is null or monthly_amount>=0),
 due_day smallint check(due_day between 1 and 31), start_date date, end_date date, source_invoice_id uuid,
 active boolean not null default true, notes text, created_at timestamptz not null default now(),
 unique(family_id,id), foreign key(family_id,source_invoice_id) references public.credit_card_invoices(family_id,id)
);
create table public.debt_payments (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 debt_id uuid not null, account_id uuid, amount numeric(14,2) not null check(amount>0), paid_on date not null,
 principal_amount numeric(14,2) check(principal_amount is null or principal_amount>=0),
 interest_amount numeric(14,2) check(interest_amount is null or interest_amount>=0), notes text,
 created_at timestamptz not null default now(),
 foreign key(family_id,debt_id) references public.debts(family_id,id) on delete cascade,
 foreign key(family_id,account_id) references public.accounts(family_id,id)
);
create table public.recurring_bills (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 category_id uuid, description text not null, amount numeric(14,2) not null check(amount>=0),
 due_day smallint check(due_day between 1 and 31), active boolean not null default true, created_at timestamptz not null default now(),
 foreign key(family_id,category_id) references public.categories(family_id,id)
);
create table public.monthly_budgets (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 category_id uuid, reference_month date not null, planned_amount numeric(14,2) not null check(planned_amount>=0),
 notes text, created_at timestamptz not null default now(),
 foreign key(family_id,category_id) references public.categories(family_id,id),
 unique(family_id,category_id,reference_month)
);

create index family_members_user_family_idx on public.family_members(user_id,family_id);
create index accounts_family_idx on public.accounts(family_id);
create index categories_family_idx on public.categories(family_id);
create index transactions_family_date_idx on public.transactions(family_id,occurred_on desc);
create index credit_cards_family_idx on public.credit_cards(family_id);
create index invoices_family_due_idx on public.credit_card_invoices(family_id,due_on);
create index invoice_payments_invoice_idx on public.credit_card_invoice_payments(family_id,invoice_id);
create index invoice_charges_invoice_idx on public.invoice_charges(family_id,invoice_id);
create index debts_family_active_idx on public.debts(family_id,active);
create index debt_payments_debt_idx on public.debt_payments(family_id,debt_id);
create index recurring_bills_family_idx on public.recurring_bills(family_id);
create index monthly_budgets_family_month_idx on public.monthly_budgets(family_id,reference_month);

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
alter table public.monthly_budgets enable row level security;

create policy "authenticated users create a family" on public.families
for insert to authenticated with check(true);
create policy "family members read their family" on public.families
for select to authenticated using(private.is_family_member(id));
create policy "family members read membership" on public.family_members
for select to authenticated using(private.is_family_member(family_id));
create policy "owners add family members" on public.family_members
for insert to authenticated with check(private.is_family_owner(family_id));
create policy "owners update family members" on public.family_members
for update to authenticated using(private.is_family_owner(family_id))
with check(private.is_family_owner(family_id));

do $$
declare t text;
begin
 foreach t in array array['accounts','categories','transactions','credit_cards','credit_card_invoices',
 'credit_card_invoice_payments','invoice_charges','debts','debt_payments','recurring_bills','monthly_budgets']
 loop
  execute format('create policy %I on public.%I for all to authenticated using(private.is_family_member(family_id)) with check(private.is_family_member(family_id))','family members manage '||t,t);
 end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
grant usage,select on all sequences in schema public to authenticated;

create view public.v_invoice_balances with(security_invoker=true) as
select i.id as invoice_id,i.family_id,i.credit_card_id,i.reference_month,i.due_on,i.original_amount,
 coalesce(c.total_charges,0)::numeric(14,2) as total_charges,
 coalesce(p.total_paid,0)::numeric(14,2) as total_paid,
 greatest(i.original_amount+coalesce(c.total_charges,0)-coalesce(p.total_paid,0),0)::numeric(14,2) as open_balance,
 case when i.original_amount+coalesce(c.total_charges,0)<=coalesce(p.total_paid,0) then 'paid'
 when coalesce(p.total_paid,0)>0 then 'partially_paid'
 when i.due_on<current_date then 'overdue' else 'open' end as calculated_status
from public.credit_card_invoices i
left join (select family_id,invoice_id,sum(amount) total_charges from public.invoice_charges group by family_id,invoice_id) c
 on c.family_id=i.family_id and c.invoice_id=i.id
left join (select family_id,invoice_id,sum(amount) total_paid from public.credit_card_invoice_payments group by family_id,invoice_id) p
 on p.family_id=i.family_id and p.invoice_id=i.id;
grant select on public.v_invoice_balances to authenticated;
