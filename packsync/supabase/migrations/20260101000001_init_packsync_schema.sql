-- Enable required extensions
create extension if not exists pgcrypto with schema extensions;
create extension if not exists postgis with schema extensions;

-- Custom enums
do $$ begin
  create type public.ride_status as enum ('active', 'ended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.rider_role as enum ('lead', 'sweep', 'rider');
exception when duplicate_object then null; end $$;

-- 1. Rider profiles (1:1 with Supabase auth.users, supports anonymous auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Rides (UUID primary key; 4-digit PIN is join code only, never LiveKit/channel name)
create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  pin char(4) not null check (pin ~ '^[0-9]{4}$'),
  status public.ride_status not null default 'active',
  host_id uuid not null references public.profiles(id) on delete restrict,
  destination_place_id text,
  destination_name text,
  destination_formatted_address text,
  destination_geog extensions.geography(Point, 4326),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

-- Enforce PIN uniqueness ONLY among active rides
create unique index if not exists idx_rides_active_pin_unique
  on public.rides (pin)
  where (status = 'active');

create index if not exists idx_rides_status_expires
  on public.rides (status, expires_at);

create index if not exists idx_rides_destination_geog
  on public.rides using gist (destination_geog)
  where (destination_geog is not null);

-- 3. Ride members (soft-leave via left_at; supports role constraints & last-known PostGIS point)
create table if not exists public.ride_members (
  ride_id uuid not null references public.rides(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.rider_role not null default 'rider',
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_geog extensions.geography(Point, 4326),
  last_seen_at timestamptz,
  primary key (ride_id, user_id)
);

-- Enforce at most ONE active Lead and ONE active Sweep per ride
create unique index if not exists idx_ride_members_one_active_lead
  on public.ride_members (ride_id)
  where (left_at is null and role = 'lead');

create unique index if not exists idx_ride_members_one_active_sweep
  on public.ride_members (ride_id)
  where (left_at is null and role = 'sweep');

create index if not exists idx_ride_members_active_lookup
  on public.ride_members (user_id, ride_id)
  where (left_at is null);

create index if not exists idx_ride_members_last_geog
  on public.ride_members using gist (last_geog)
  where (left_at is null and last_geog is not null);

-- 4. Join attempt rate-limiting audit table (server-managed via RPC)
create table if not exists public.ride_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  succeeded boolean not null default false
);

create index if not exists idx_ride_join_attempts_user_time
  on public.ride_join_attempts (user_id, attempted_at desc);
