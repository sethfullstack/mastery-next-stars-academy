-- MASTERY: provision Seth's administrator role in the application database.
-- Run this whole script in Supabase Dashboard > SQL Editor.
-- This does not change Supabase Auth's built-in `authenticated` role.

begin;

-- Let signed-in users read their own profile. Row Level Security still limits
-- which profile rows they can see.
grant usage on schema public to authenticated;
grant select on table public.profiles to authenticated;

-- Restore the intended self-or-staff profile read policy if it was changed.
alter table public.profiles enable row level security;
drop policy if exists "Profile owner or staff can read profiles" on public.profiles;
create policy "Profile owner or staff can read profiles"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_staff());

do $$
declare
  v_user_id uuid;
begin
  select u.id
    into v_user_id
  from auth.users as u
  where lower(u.email) = lower('sethfullstack@gmail.com')
  limit 1;

  if v_user_id is null then
    raise exception 'No Supabase Auth user exists for sethfullstack@gmail.com. Create/confirm that user in Authentication > Users first.';
  end if;

  insert into public.profiles (id, full_name, role)
  values (
    v_user_id,
    'Next Stars Academy Administrator',
    'admin'::public.app_role
  )
  on conflict (id) do update
    set full_name = 'Next Stars Academy Administrator',
        role = 'admin'::public.app_role,
        updated_at = now();
end;
$$;

-- Expected output: mastery_role = admin.
select
  u.email,
  u.role as supabase_auth_role,
  p.id as mastery_profile_id,
  p.role::text as mastery_role,
  p.full_name
from auth.users as u
left join public.profiles as p on p.id = u.id
where lower(u.email) = lower('sethfullstack@gmail.com');

commit;
