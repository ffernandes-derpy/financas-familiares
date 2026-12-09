create table private.family_invitations (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 email text not null,
 token text not null unique default encode(gen_random_bytes(24),'hex'),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now() + interval '14 days'),
 accepted_at timestamptz,
 unique(family_id,email)
);
revoke all on private.family_invitations from public, anon, authenticated;

create or replace function public.create_family_invitation(invited_email text)
returns text language plpgsql security definer
set search_path=pg_catalog,private,public
as $$
declare family_id_value uuid; invitation_token text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if invited_email is null or position('@' in invited_email)=0 then raise exception 'A valid email is required'; end if;
 select fm.family_id into family_id_value from public.family_members fm
 where fm.user_id=(select auth.uid()) and fm.role='owner' order by fm.created_at limit 1;
 if family_id_value is null then raise exception 'Family owner permission required'; end if;
 if exists(select 1 from public.family_members fm join auth.users u on u.id=fm.user_id
 where fm.family_id=family_id_value and lower(u.email)=lower(trim(invited_email))) then
 raise exception 'This email is already a family member'; end if;
 insert into private.family_invitations(family_id,email,created_by)
 values(family_id_value,lower(trim(invited_email)),(select auth.uid()))
 on conflict(family_id,email) do update set token=encode(gen_random_bytes(24),'hex'),
 created_by=(select auth.uid()),created_at=now(),expires_at=now()+interval '14 days',accepted_at=null
 returning token into invitation_token;
 return invitation_token;
end;
$$;

create or replace function public.accept_family_invitation(invitation_token text)
returns table(family_id uuid,family_name text)
language plpgsql security definer
set search_path=pg_catalog,private,public,auth
as $$
declare current_email text; invitation private.family_invitations%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Sign in before accepting an invitation'; end if;
 select lower(u.email) into current_email from auth.users u where u.id=(select auth.uid());
 select * into invitation from private.family_invitations fi
 where fi.token=invitation_token and fi.accepted_at is null and fi.expires_at>now()
 and fi.email=current_email for update;
 if not found then raise exception 'Invitation is invalid, expired, or belongs to another email'; end if;
 insert into public.family_members(family_id,user_id,role)
 values(invitation.family_id,(select auth.uid()),'member') on conflict(family_id,user_id) do nothing;
 update private.family_invitations set accepted_at=now() where id=invitation.id;
 return query select f.id,f.name from public.families f where f.id=invitation.family_id;
end;
$$;

revoke all on function public.create_family_invitation(text) from public,anon;
revoke all on function public.accept_family_invitation(text) from public,anon;
grant execute on function public.create_family_invitation(text) to authenticated;
grant execute on function public.accept_family_invitation(text) to authenticated;
