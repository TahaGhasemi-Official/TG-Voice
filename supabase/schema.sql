-- TG Voice 1.0.0 - shared rooms schema. Run the complete script in Supabase SQL Editor.
-- Enable Authentication -> Providers -> Anonymous Sign-Ins after running this script.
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
  owner_id uuid not null references public.profiles(id) on delete cascade,
  password_hash text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.rooms add column if not exists password_hash text;
alter table public.rooms add column if not exists is_active boolean not null default true;
create table if not exists public.room_members (
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create table if not exists public.room_signaling (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  signal_type text not null check (signal_type in ('offer','answer','ice','leave')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists rooms_active_created_idx on public.rooms (is_active, created_at desc);
create index if not exists room_members_user_idx on public.room_members (user_id);
create index if not exists room_signaling_room_created_idx on public.room_signaling (room_id, created_at);

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_signaling enable row level security;
drop policy if exists "profiles readable by authenticated" on public.profiles;
drop policy if exists "profile owner manages own profile" on public.profiles;
drop policy if exists "active rooms readable" on public.rooms;
drop policy if exists "owner creates room" on public.rooms;
drop policy if exists "owner updates room" on public.rooms;
drop policy if exists "members readable" on public.room_members;
drop policy if exists "user joins as self" on public.room_members;
drop policy if exists "user leaves self" on public.room_members;
drop policy if exists "signaling participants read" on public.room_signaling;
drop policy if exists "room participants signal" on public.room_signaling;

create or replace function public.tg_register_profile(p_public_id text, p_display_name text, p_platform text default null, p_architecture text default null)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_public_id !~ '^[0-9]{6}$' then raise exception 'Public ID must contain six digits'; end if;
  if char_length(trim(p_display_name)) not between 1 and 24 then raise exception 'Display name must be 1-24 characters'; end if;
  insert into public.profiles (id, public_id, display_name, platform, architecture)
  values (auth.uid(), p_public_id, trim(p_display_name), p_platform, p_architecture)
  on conflict (id) do update set display_name = excluded.display_name, platform = excluded.platform, architecture = excluded.architecture;
end; $$;

create or replace function public.tg_list_rooms()
returns table (id uuid, room_code text, name text, owner_name text, members text[], member_count integer, password_required boolean, created_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select r.id, r.room_code::text, r.name, coalesce(op.display_name, 'TG Voice user'),
    coalesce(array_agg(mp.display_name order by rm.joined_at) filter (where rm.user_id is not null), array[]::text[]),
    count(rm.user_id)::integer, (r.password_hash is not null), r.created_at
  from public.rooms r join public.profiles op on op.id = r.owner_id
  left join public.room_members rm on rm.room_id = r.id
  left join public.profiles mp on mp.id = rm.user_id
  where r.is_active and auth.uid() is not null
  group by r.id, r.room_code, r.name, op.display_name, r.password_hash, r.created_at
  order by r.created_at desc;
$$;

create or replace function public.tg_create_room(p_name text, p_password text default '')
returns table (id uuid, room_code text, name text, owner_name text, members text[], member_count integer, password_required boolean, created_at timestamptz)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_room_id uuid; v_code text; v_attempt integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then raise exception 'Profile not registered'; end if;
  if char_length(trim(p_name)) not between 1 and 40 then raise exception 'Room name must be 1-40 characters'; end if;
  loop
    v_code := lpad(floor(random() * 1000000)::integer::text, 6, '0');
    exit when not exists (select 1 from public.rooms r where r.room_code = v_code);
    v_attempt := v_attempt + 1;
    if v_attempt > 20 then raise exception 'Could not generate a unique room ID'; end if;
  end loop;
  insert into public.rooms (room_code, name, owner_id, password_hash)
  values (v_code, trim(p_name), auth.uid(), case when coalesce(p_password, '') = '' then null else crypt(p_password, gen_salt('bf')) end)
  returning rooms.id into v_room_id;
  insert into public.room_members (room_id, user_id) values (v_room_id, auth.uid());
  return query select * from public.tg_list_rooms() listed where listed.id = v_room_id;
end; $$;

create or replace function public.tg_join_room(p_room_code text, p_password text default '')
returns table (id uuid, room_code text, name text, owner_name text, members text[], member_count integer, password_required boolean, created_at timestamptz)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_room public.rooms%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then raise exception 'Profile not registered'; end if;
  select * into v_room from public.rooms r where r.room_code = trim(p_room_code) and r.is_active;
  if not found then raise exception 'Room not found'; end if;
  if v_room.password_hash is not null and crypt(coalesce(p_password, ''), v_room.password_hash) <> v_room.password_hash then raise exception 'Incorrect room password'; end if;
  insert into public.room_members (room_id, user_id) values (v_room.id, auth.uid()) on conflict (room_id, user_id) do nothing;
  return query select * from public.tg_list_rooms() listed where listed.id = v_room.id;
end; $$;

create or replace function public.tg_leave_room(p_room_id uuid)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists (select 1 from public.rooms r where r.id = p_room_id and r.owner_id = auth.uid()) then
    update public.rooms set is_active = false where rooms.id = p_room_id;
    delete from public.room_members where room_id = p_room_id;
  else
    delete from public.room_members where room_id = p_room_id and user_id = auth.uid();
  end if;
end; $$;

revoke all on function public.tg_register_profile(text,text,text,text) from public;
revoke all on function public.tg_list_rooms() from public;
revoke all on function public.tg_create_room(text,text) from public;
revoke all on function public.tg_join_room(text,text) from public;
revoke all on function public.tg_leave_room(uuid) from public;
grant execute on function public.tg_register_profile(text,text,text,text) to authenticated;
grant execute on function public.tg_list_rooms() to authenticated;
grant execute on function public.tg_create_room(text,text) to authenticated;
grant execute on function public.tg_join_room(text,text) to authenticated;
grant execute on function public.tg_leave_room(uuid) to authenticated;
grant usage on schema public to authenticated;
select 'TG Voice 1.0.0 shared room functions installed. Enable Anonymous Sign-Ins in Supabase Auth settings.' as status;
