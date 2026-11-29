-- Create table for per-user manager configuration
create table if not exists public.user_manager_configs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists user_manager_configs_updated_at_idx
  on public.user_manager_configs (updated_at desc);

alter table public.user_manager_configs enable row level security;

-- Users can only read/write their own config row
drop policy if exists "Users can read own manager config" on public.user_manager_configs;
create policy "Users can read own manager config"
  on public.user_manager_configs
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own manager config" on public.user_manager_configs;
create policy "Users can insert own manager config"
  on public.user_manager_configs
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own manager config" on public.user_manager_configs;
create policy "Users can update own manager config"
  on public.user_manager_configs
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own manager config" on public.user_manager_configs;
create policy "Users can delete own manager config"
  on public.user_manager_configs
  for delete
  using (auth.uid() = user_id);

-- Per-user 3D classroom app state (layout, lock state, component files)
create table if not exists public.user_classroom_states (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null default '',
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists user_classroom_states_username_idx
  on public.user_classroom_states (username);

create index if not exists user_classroom_states_updated_at_idx
  on public.user_classroom_states (updated_at desc);

alter table public.user_classroom_states enable row level security;

drop policy if exists "Users can read own classroom state" on public.user_classroom_states;
create policy "Users can read own classroom state"
  on public.user_classroom_states
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own classroom state" on public.user_classroom_states;
create policy "Users can insert own classroom state"
  on public.user_classroom_states
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own classroom state" on public.user_classroom_states;
create policy "Users can update own classroom state"
  on public.user_classroom_states
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own classroom state" on public.user_classroom_states;
create policy "Users can delete own classroom state"
  on public.user_classroom_states
  for delete
  using (auth.uid() = user_id);

do $$
begin
  alter publication supabase_realtime add table public.user_classroom_states;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

-- Global 3D classroom state controlled by manager users and shared to all users
create table if not exists public.classroom_global_states (
  app_id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by_user_id uuid references auth.users (id) on delete set null,
  updated_by_username text not null default ''
);

create index if not exists classroom_global_states_updated_at_idx
  on public.classroom_global_states (updated_at desc);

alter table public.classroom_global_states enable row level security;

create or replace function public.current_user_has_manager_role()
returns boolean
language sql
stable
as $$
  -- Manager grants must come from app_metadata; user_metadata can be changed by clients.
  select (
    lower(
      coalesce(
        auth.jwt() -> 'app_metadata' ->> 'role',
        ''
      )
    ) in ('manager', 'admin', 'owner')
    or lower(
      coalesce(
        auth.jwt() -> 'app_metadata' ->> 'is_manager',
        auth.jwt() -> 'app_metadata' ->> 'manager',
        'false'
      )
    ) in ('1', 'true', 'yes', 'on')
  );
$$;

drop policy if exists "Authenticated users can read classroom global state" on public.classroom_global_states;
create policy "Authenticated users can read classroom global state"
  on public.classroom_global_states
  for select
  using (auth.role() = 'authenticated');

drop policy if exists "Manager users can insert classroom global state" on public.classroom_global_states;
create policy "Manager users can insert classroom global state"
  on public.classroom_global_states
  for insert
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can update classroom global state" on public.classroom_global_states;
create policy "Manager users can update classroom global state"
  on public.classroom_global_states
  for update
  using (public.current_user_has_manager_role())
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can delete classroom global state" on public.classroom_global_states;
create policy "Manager users can delete classroom global state"
  on public.classroom_global_states
  for delete
  using (public.current_user_has_manager_role());

do $$
begin
  alter publication supabase_realtime add table public.classroom_global_states;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

-- Live HomepageAPP categories controlled by manager users
create table if not exists public.homepage_prop_categories (
  key text primary key,
  label text not null default '',
  slot_key text not null default 'headWear',
  equip_limit integer not null default 1,
  sort_order integer not null default 0,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by_user_id uuid references auth.users (id) on delete set null,
  updated_by_username text not null default ''
);

create index if not exists homepage_prop_categories_sort_order_idx
  on public.homepage_prop_categories (sort_order asc, label asc);

alter table public.homepage_prop_categories enable row level security;

drop policy if exists "Authenticated users can read homepage prop categories" on public.homepage_prop_categories;
create policy "Authenticated users can read homepage prop categories"
  on public.homepage_prop_categories
  for select
  using (auth.role() = 'authenticated');

drop policy if exists "Manager users can insert homepage prop categories" on public.homepage_prop_categories;
create policy "Manager users can insert homepage prop categories"
  on public.homepage_prop_categories
  for insert
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can update homepage prop categories" on public.homepage_prop_categories;
create policy "Manager users can update homepage prop categories"
  on public.homepage_prop_categories
  for update
  using (public.current_user_has_manager_role())
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can delete homepage prop categories" on public.homepage_prop_categories;
create policy "Manager users can delete homepage prop categories"
  on public.homepage_prop_categories
  for delete
  using (public.current_user_has_manager_role());

-- Live HomepageAPP props controlled by manager users
create table if not exists public.homepage_props (
  key text primary key,
  label text not null default '',
  category_key text not null references public.homepage_prop_categories (key) on delete cascade,
  rarity text not null default 'rare',
  asset_url text,
  storage_path text,
  attachment jsonb not null default '{}'::jsonb,
  eye_preset text,
  material_preset text,
  mystery_box_enabled boolean not null default true,
  active boolean not null default true,
  archived boolean not null default false,
  tags text[] not null default '{}'::text[],
  description text not null default '',
  preview jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by_user_id uuid references auth.users (id) on delete set null,
  updated_by_username text not null default ''
);

create index if not exists homepage_props_category_key_idx
  on public.homepage_props (category_key);

create index if not exists homepage_props_active_idx
  on public.homepage_props (active, archived, mystery_box_enabled);

alter table public.homepage_props enable row level security;

drop policy if exists "Authenticated users can read homepage props" on public.homepage_props;
create policy "Authenticated users can read homepage props"
  on public.homepage_props
  for select
  using (auth.role() = 'authenticated');

drop policy if exists "Manager users can insert homepage props" on public.homepage_props;
create policy "Manager users can insert homepage props"
  on public.homepage_props
  for insert
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can update homepage props" on public.homepage_props;
create policy "Manager users can update homepage props"
  on public.homepage_props
  for update
  using (public.current_user_has_manager_role())
  with check (public.current_user_has_manager_role());

drop policy if exists "Manager users can delete homepage props" on public.homepage_props;
create policy "Manager users can delete homepage props"
  on public.homepage_props
  for delete
  using (public.current_user_has_manager_role());

do $$
begin
  alter publication supabase_realtime add table public.homepage_prop_categories;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.homepage_props;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

insert into storage.buckets (id, name, public)
values ('homepage-props', 'homepage-props', true)
on conflict (id) do update
  set public = excluded.public;

drop policy if exists "Authenticated users can read homepage prop assets" on storage.objects;
create policy "Authenticated users can read homepage prop assets"
  on storage.objects
  for select
  using (
    bucket_id = 'homepage-props'
    and auth.role() = 'authenticated'
  );

drop policy if exists "Manager users can upload homepage prop assets" on storage.objects;
create policy "Manager users can upload homepage prop assets"
  on storage.objects
  for insert
  with check (
    bucket_id = 'homepage-props'
    and public.current_user_has_manager_role()
  );

drop policy if exists "Manager users can update homepage prop assets" on storage.objects;
create policy "Manager users can update homepage prop assets"
  on storage.objects
  for update
  using (
    bucket_id = 'homepage-props'
    and public.current_user_has_manager_role()
  )
  with check (
    bucket_id = 'homepage-props'
    and public.current_user_has_manager_role()
  );

drop policy if exists "Manager users can delete homepage prop assets" on storage.objects;
create policy "Manager users can delete homepage prop assets"
  on storage.objects
  for delete
  using (
    bucket_id = 'homepage-props'
    and public.current_user_has_manager_role()
  );

-- Per-user cumulative points totals and idempotent game point events
create table if not exists public.user_points_totals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  total_points bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint user_points_totals_nonnegative check (total_points >= 0)
);

create index if not exists user_points_totals_updated_at_idx
  on public.user_points_totals (updated_at desc);

alter table public.user_points_totals enable row level security;

drop policy if exists "Users can read own points total" on public.user_points_totals;
create policy "Users can read own points total"
  on public.user_points_totals
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own points total" on public.user_points_totals;
drop policy if exists "Users can update own points total" on public.user_points_totals;
revoke insert, update, delete on public.user_points_totals from public, anon, authenticated;

create table if not exists public.user_points_events (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null,
  session_id text not null,
  event_id text not null,
  points integer not null,
  label text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint user_points_events_nonzero_points check (points <> 0),
  constraint user_points_events_unique_event unique (user_id, game_id, session_id, event_id)
);

do $$
begin
  alter table public.user_points_events
    drop constraint if exists user_points_events_positive_points;
exception
  when undefined_table then null;
end;
$$;

do $$
begin
  alter table public.user_points_events
    add constraint user_points_events_nonzero_points check (points <> 0);
exception
  when duplicate_object then null;
  when undefined_table then null;
end;
$$;

create index if not exists user_points_events_user_created_idx
  on public.user_points_events (user_id, created_at desc);

alter table public.user_points_events enable row level security;

drop policy if exists "Users can read own points events" on public.user_points_events;
create policy "Users can read own points events"
  on public.user_points_events
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own points events" on public.user_points_events;
revoke insert, update, delete on public.user_points_events from public, anon, authenticated;

-- Keep this points catalog in parity with the two packaged zoo catalogs.
create or replace function public.animal_zoo_catalog()
returns table (id text, habitat text, visitors integer, price integer, threshold integer, species text[])
language sql immutable set search_path = '' as $$
  values
    ('beaver', 'Woodland', 3, 20, 0, null::text[]),
    ('raccoon', 'Woodland', 3, 30, 0, null::text[]),
    ('skunk', 'Woodland', 3, 20, 0, null::text[]),
    ('moose', 'Woodland', 7, 80, 0, null::text[]),
    ('woodpecker', 'Woodland', 7, 50, 0, null::text[]),
    ('puffin', 'Coast', 7, 50, 0, null::text[]),
    ('sea-otter', 'Coast', 7, 70, 0, null::text[]),
    ('lobster', 'Coast', 7, 50, 0, null::text[]),
    ('seahorse', 'Coast', 14, 100, 0, null::text[]),
    ('walrus', 'Coast', 14, 120, 0, null::text[]),
    ('swan', 'Wetlands', 3, 30, 0, null::text[]),
    ('heron', 'Wetlands', 7, 50, 0, null::text[]),
    ('shoebill', 'Wetlands', 14, 120, 0, null::text[]),
    ('kingfisher', 'Wetlands', 14, 100, 0, null::text[]),
    ('dragonfly', 'Wetlands', 7, 40, 0, null::text[]),
    ('butterfly', 'Grassland', 3, 10, 0, null::text[]),
    ('bee', 'Grassland', 3, 10, 0, null::text[]),
    ('ladybug', 'Grassland', 3, 10, 0, null::text[]),
    ('saiga', 'Grassland', 14, 120, 0, null::text[]),
    ('secretary-bird', 'Grassland', 14, 110, 0, null::text[]),
    ('map-birch', 'Woodland', 0, 40, 12, array['beaver','raccoon','skunk','moose','woodpecker']),
    ('map-fjord', 'Coast', 0, 65, 38, array['puffin','sea-otter','lobster']),
    ('map-lagoon', 'Wetlands', 0, 80, 55, array['swan','heron','shoebill','kingfisher','dragonfly']),
    ('map-meadow', 'Grassland', 0, 50, 22, array['bee','butterfly','ladybug']),
    ('map-aurora', 'Coast', 0, 110, 105, array['walrus']),
    ('map-eelgrass', 'Coast', 0, 90, 80, array['seahorse','lobster']),
    ('map-kopje', 'Grassland', 0, 130, 135, array['secretary-bird']),
    ('map-steppe', 'Grassland', 0, 150, 160, array['saiga'])
$$;

-- The animal's purchase row also holds its current map. Older rows use their home exhibit.
create or replace function public.animal_zoo_placements(p_animal text default null, p_map text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  player uuid := auth.uid();
  placements jsonb;
begin
  if player is null then raise exception 'Not authenticated'; end if;
  if p_animal is not null or p_map is not null then
    if p_map is null or not exists (select 1 from public.animal_zoo_catalog() where id = p_animal and visitors > 0)
       or (p_map <> 'home' and not exists (
         select 1 from public.animal_zoo_catalog() m join public.user_points_events e on e.event_id = m.id
         where m.id = p_map and p_animal = any(m.species) and e.user_id = player and e.points = -m.price
           and e.game_id = 'animal-champion' and e.session_id = 'your-zoo-v1'
       )) then raise exception 'Invalid zoo placement'; end if;
    update public.user_points_events
       set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('zoo_map', p_map)
     where user_id = player and game_id = 'animal-champion' and session_id = 'your-zoo-v1'
       and event_id = p_animal and points < 0;
    if not found then raise exception 'Animal not owned'; end if;
  end if;
  select coalesce(jsonb_object_agg(event_id, metadata->>'zoo_map'), '{}'::jsonb) into placements
    from public.user_points_events where user_id = player and game_id = 'animal-champion'
      and session_id = 'your-zoo-v1' and points < 0 and metadata ? 'zoo_map';
  return placements;
end;
$$;
revoke all on function public.animal_zoo_placements(text,text) from public, anon;
grant execute on function public.animal_zoo_placements(text,text) to authenticated;

create or replace function public.apply_game_points_event(
  p_game_id text,
  p_session_id text,
  p_event_id text,
  p_points integer,
  p_metadata jsonb default '{}'::jsonb,
  p_occurred_at timestamptz default now()
)
returns table (accepted boolean, total_points bigint, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  inserted_event boolean := false;
  event_accepted boolean := false;
  current_total bigint := 0;
  result_reason text := null;
begin
  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if trim(p_game_id) = 'math-car-king' and trim(p_session_id) = 'garage-v1' then
    raise exception 'Use the Car King garage transaction for these events';
  end if;

  if trim(p_game_id) = 'animal-champion' and trim(p_session_id) = 'your-zoo-v1' then
    if not exists (select 1 from public.animal_zoo_catalog() where id = trim(p_event_id) and p_points = -price) then
      raise exception 'Invalid zoo adoption price or animal';
    end if;
    if exists (
      select 1 from public.animal_zoo_catalog() m where m.id = trim(p_event_id) and m.threshold > 0
        and m.threshold > (
          select coalesce(sum(daily + case when n >= 5 then 20 when n >= 3 then 8 else 0 end), 0)
          from (
            select sum(a.visitors) as daily, count(*) as n
            from public.animal_zoo_catalog() a join public.user_points_events e on e.event_id = a.id
            where a.visitors > 0 and e.user_id = current_user_id and e.game_id = 'animal-champion'
              and e.session_id = 'your-zoo-v1' and e.points = -a.price group by a.habitat
          ) regions
        )
    ) then raise exception 'Zoo visitor milestone required'; end if;
  end if;

  if coalesce(trim(p_game_id), '') = '' then
    raise exception 'Game id is required';
  end if;

  if coalesce(trim(p_session_id), '') = '' then
    raise exception 'Session id is required';
  end if;

  if coalesce(trim(p_event_id), '') = '' then
    raise exception 'Event id is required';
  end if;

  if p_points is null or p_points = 0 then
    raise exception 'Points delta must be a non-zero integer';
  end if;

  insert into public.user_points_events (
    user_id,
    game_id,
    session_id,
    event_id,
    points,
    label,
    metadata,
    occurred_at
  )
  values (
    current_user_id,
    trim(p_game_id),
    trim(p_session_id),
    trim(p_event_id),
    p_points,
    '',
    coalesce(p_metadata, '{}'::jsonb),
    coalesce(p_occurred_at, now())
  )
  on conflict on constraint user_points_events_unique_event do nothing
  returning true into inserted_event;

  insert into public.user_points_totals (
    user_id,
    total_points,
    updated_at
  )
  values (
    current_user_id,
    0,
    now()
  )
  on conflict (user_id) do nothing;

  select upt.total_points
  into current_total
  from public.user_points_totals as upt
  where upt.user_id = current_user_id
  for update;

  current_total := coalesce(current_total, 0);

  if coalesce(inserted_event, false) then
    if (current_total + p_points) < 0 then
      delete from public.user_points_events
      where user_id = current_user_id
        and game_id = trim(p_game_id)
        and session_id = trim(p_session_id)
        and event_id = trim(p_event_id);
      result_reason := 'insufficient_points';
    else
      update public.user_points_totals
      set total_points = current_total + p_points,
          updated_at = now()
      where user_id = current_user_id;

      current_total := current_total + p_points;
      event_accepted := true;
    end if;
  else
    result_reason := 'duplicate';
  end if;

  return query
    select event_accepted, current_total, result_reason;
end;
$$;

-- The RPC is the only client write path; keep its execution scoped to signed-in users.
revoke all on function public.apply_game_points_event(text, text, text, integer, jsonb, timestamptz) from public, anon;
grant execute on function public.apply_game_points_event(text, text, text, integer, jsonb, timestamptz) to authenticated;
