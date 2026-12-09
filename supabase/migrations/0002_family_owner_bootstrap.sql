-- Bootstrap seguro do primeiro membro da família.
-- Ao criar uma família autenticado, o usuário criador passa a ser seu owner.
create or replace function public.bootstrap_family_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to create a family';
  end if;

  insert into public.family_members (family_id, user_id, role)
  values (new.id, auth.uid(), 'owner');

  return new;
end;
$$;

drop trigger if exists trg_bootstrap_family_owner on public.families;
create trigger trg_bootstrap_family_owner
after insert on public.families
for each row execute function public.bootstrap_family_owner();

revoke all on function public.bootstrap_family_owner() from public;
