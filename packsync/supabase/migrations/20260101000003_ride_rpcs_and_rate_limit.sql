-- Create ride with collision-free random 4-digit PIN among active rides
create or replace function public.create_ride(
  _role public.rider_role,
  _dest_place_id text default null,
  _dest_name text default null,
  _dest_formatted_address text default null,
  _dest_lat double precision default null,
  _dest_lng double precision default null
)
returns table (
  id uuid,
  pin char(4),
  status public.ride_status,
  host_id uuid,
  destination_place_id text,
  destination_name text,
  destination_formatted_address text,
  destination_lat double precision,
  destination_lng double precision,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  _uid uuid := auth.uid();
  _pin char(4);
  _ride public.rides;
  _geog extensions.geography(Point, 4326);
  _attempts int := 0;
begin
  if _uid is null then raise exception 'UNAUTHENTICATED'; end if;

  -- Close expired rides first so stale PINs are recycled
  update public.rides set status = 'ended'
  where public.rides.status = 'active' and public.rides.expires_at <= now();

  if _dest_lat is not null and _dest_lng is not null then
    _geog := extensions.ST_SetSRID(extensions.ST_MakePoint(_dest_lng, _dest_lat), 4326)::extensions.geography;
  end if;

  loop
    _attempts := _attempts + 1;
    if _attempts > 25 then raise exception 'PIN_GENERATION_EXHAUSTED'; end if;
    _pin := lpad((floor(random() * 10000))::int::text, 4, '0');
    begin
      insert into public.rides (
        pin,
        host_id,
        destination_place_id,
        destination_name,
        destination_formatted_address,
        destination_geog
      )
      values (
        _pin,
        _uid,
        _dest_place_id,
        _dest_name,
        _dest_formatted_address,
        _geog
      )
      returning * into _ride;
      exit;
    exception when unique_violation then
      continue;
    end;
  end loop;

  insert into public.ride_members (ride_id, user_id, role)
  values (_ride.id, _uid, _role);

  return query
  select
    _ride.id,
    _ride.pin,
    _ride.status,
    _ride.host_id,
    _ride.destination_place_id,
    _ride.destination_name,
    _ride.destination_formatted_address,
    case when _ride.destination_geog is not null then extensions.ST_Y(_ride.destination_geog::extensions.geometry) else null end,
    case when _ride.destination_geog is not null then extensions.ST_X(_ride.destination_geog::extensions.geometry) else null end,
    _ride.created_at,
    _ride.expires_at;
end;
$$;

-- Join ride by 4-digit PIN with per-user sliding-window rate limit (max 5 failed attempts / 5 min)
create or replace function public.join_ride_by_pin(
  _pin text,
  _role public.rider_role default 'rider'
)
returns table (
  id uuid,
  pin char(4),
  status public.ride_status,
  host_id uuid,
  destination_place_id text,
  destination_name text,
  destination_formatted_address text,
  destination_lat double precision,
  destination_lng double precision,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  _uid uuid := auth.uid();
  _fail_count int;
  _ride public.rides;
begin
  if _uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if _pin !~ '^[0-9]{4}$' then raise exception 'INVALID_PIN_FORMAT'; end if;

  select count(*) into _fail_count
  from public.ride_join_attempts rja
  where rja.user_id = _uid
    and rja.succeeded = false
    and rja.attempted_at > now() - interval '5 minutes';

  if _fail_count >= 5 then
    raise exception 'RATE_LIMITED';
  end if;

  select * into _ride
  from public.rides r
  where r.pin = _pin
    and r.status = 'active'
    and r.expires_at > now()
  limit 1;

  if _ride.id is null then
    insert into public.ride_join_attempts (user_id, succeeded) values (_uid, false);
    raise exception 'RIDE_NOT_FOUND';
  end if;

  insert into public.ride_join_attempts (user_id, succeeded) values (_uid, true);

  -- Enforce unique Lead/Sweep constraints via partial unique indexes
  insert into public.ride_members (ride_id, user_id, role, joined_at, left_at)
  values (_ride.id, _uid, _role, now(), null)
  on conflict (ride_id, user_id) do update
    set role = excluded.role, joined_at = now(), left_at = null;

  return query
  select
    _ride.id,
    _ride.pin,
    _ride.status,
    _ride.host_id,
    _ride.destination_place_id,
    _ride.destination_name,
    _ride.destination_formatted_address,
    case when _ride.destination_geog is not null then extensions.ST_Y(_ride.destination_geog::extensions.geometry) else null end,
    case when _ride.destination_geog is not null then extensions.ST_X(_ride.destination_geog::extensions.geometry) else null end,
    _ride.created_at,
    _ride.expires_at;
end;
$$;

-- Leave or end ride when host departs
create or replace function public.leave_ride(_ride_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _is_host boolean;
begin
  if _uid is null then raise exception 'UNAUTHENTICATED'; end if;

  update public.ride_members
  set left_at = now()
  where ride_id = _ride_id and user_id = _uid and left_at is null;

  select (r.host_id = _uid) into _is_host from public.rides r where r.id = _ride_id;
  if coalesce(_is_host, false) then
    update public.rides set status = 'ended' where id = _ride_id;
    update public.ride_members set left_at = coalesce(left_at, now())
    where ride_id = _ride_id and left_at is null;
  end if;
end;
$$;
