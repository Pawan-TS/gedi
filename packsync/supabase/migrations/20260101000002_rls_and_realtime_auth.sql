alter table public.profiles enable row level security;
alter table public.rides enable row level security;
alter table public.ride_members enable row level security;
alter table public.ride_join_attempts enable row level security;

-- Helper: check active ride membership without RLS recursion
create or replace function public.is_active_ride_member(_ride_id uuid, _user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.ride_members rm
    join public.rides r on r.id = rm.ride_id
    where rm.ride_id = _ride_id
      and rm.user_id = _user_id
      and rm.left_at is null
      and r.status = 'active'
      and r.expires_at > now()
  );
$$;

-- PROFILES: riders can read co-riders in active rides and manage own profile
create policy "profiles_select_self_or_pack"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.ride_members rm_self
      join public.ride_members rm_other on rm_self.ride_id = rm_other.ride_id
      where rm_self.user_id = auth.uid()
        and rm_other.user_id = profiles.id
        and rm_self.left_at is null
        and rm_other.left_at is null
    )
  );

create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- RIDES: visible ONLY to active members (never expose active PINs to non-members)
create policy "rides_select_active_members"
  on public.rides for select to authenticated
  using (public.is_active_ride_member(id, auth.uid()));

create policy "rides_update_host_only"
  on public.rides for update to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

-- RIDE_MEMBERS: active members can view co-riders; users can update own row
create policy "ride_members_select_pack"
  on public.ride_members for select to authenticated
  using (public.is_active_ride_member(ride_id, auth.uid()));

create policy "ride_members_update_own_leave"
  on public.ride_members for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- RIDE_JOIN_ATTEMPTS: no direct client access
create policy "ride_join_attempts_deny_all"
  on public.ride_join_attempts for all to authenticated
  using (false) with check (false);

-- REALTIME PRIVATE CHANNEL AUTHORIZATION (realtime.messages)
-- Topic naming convention: 'ride:<ride_uuid>'
create policy "realtime_ride_members_can_subscribe"
  on realtime.messages for select to authenticated
  using (
    realtime.topic() ~ '^ride:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_active_ride_member(
      split_part(realtime.topic(), ':', 2)::uuid,
      auth.uid()
    )
  );

create policy "realtime_ride_members_can_broadcast"
  on realtime.messages for insert to authenticated
  with check (
    realtime.topic() ~ '^ride:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_active_ride_member(
      split_part(realtime.topic(), ':', 2)::uuid,
      auth.uid()
    )
  );
