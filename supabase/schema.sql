-- TG Voice starter schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  public_id char(6) unique not null,
  display_name text not null check (char_length(display_name) between 1 and 24),
  platform text,
  architecture text,
  created_at timestamptz not null default now()
);
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code char(6) unique not null,
  name text not null check (char_length(name) between 1 and 40),
  owner_id uuid not null references public.profiles(id),
  password_hash text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.room_members (
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key(room_id,user_id)
);
create table if not exists public.room_signaling (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  signal_type text not null check(signal_type in ('offer','answer','ice','leave')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_signaling enable row level security;
-- Authenticated users can read public profiles and active room metadata.
create policy "profiles readable by authenticated" on public.profiles for select to authenticated using (true);
create policy "profile owner manages own profile" on public.profiles for all to authenticated using (auth.uid()=id) with check (auth.uid()=id);
create policy "active rooms readable" on public.rooms for select to authenticated using (is_active);
create policy "owner creates room" on public.rooms for insert to authenticated with check (auth.uid()=owner_id);
create policy "owner updates room" on public.rooms for update to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
create policy "members readable" on public.room_members for select to authenticated using (true);
create policy "user joins as self" on public.room_members for insert to authenticated with check (auth.uid()=user_id);
create policy "user leaves self" on public.room_members for delete to authenticated using (auth.uid()=user_id);
create policy "signaling participants read" on public.room_signaling for select to authenticated using (
 exists(select 1 from public.room_members m where m.room_id=room_signaling.room_id and m.user_id=auth.uid())
);
create policy "room participants signal" on public.room_signaling for insert to authenticated with check (
 sender_id=auth.uid() and exists(select 1 from public.room_members m where m.room_id=room_signaling.room_id and m.user_id=auth.uid())
);
-- Enable Realtime for signaling table in the Supabase dashboard if not already enabled.
