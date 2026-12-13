-- =====================================================================
-- SwissProperty private collection: its OWN Supabase project.
-- Run once in the SQL Editor of the new, empty Supabase project,
-- then run seed_davos_2027.sql to load the 23 Davos properties.
--
-- Security: RLS is ON and there are NO policies, so the public anon key
-- cannot read or write any of these tables. Only this site's server
-- functions (service-role key, server-side env only) touch them.
-- =====================================================================

create extension if not exists pgcrypto;

-- The property list lives here (not in the main rebooksp database).
create table if not exists public.pc_properties (
  id                  uuid primary key default gen_random_uuid(),
  code                text unique not null,                 -- e.g. "DQ189DP"
  pos                 int,                                  -- serial number shown on the page
  address             text not null default '',
  place               text not null default '',             -- Davos Platz / Davos Dorf / Davos Wolfgang
  walk_min            int,                                  -- minutes on foot to the Congress Centre
  by_public_transport boolean not null default false,       -- walk time is by bus/train instead
  car_min             int,                                  -- minutes by car to the Congress Centre
  bedrooms            int not null default 0 check (bedrooms between 0 and 20),   -- 0 = studio
  bathrooms           text not null default '',             -- free text: "1", "2", "1+WC"
  lift                text not null default '',             -- "Yes" / "No" / "" (ask)
  parking             text not null default '',             -- free text, "" = ask
  status              text not null default 'Available'
                      check (status in ('Available', 'Prov. reserved', 'Offered', 'Booked')),
  price_chf           int,                                  -- single price for the stay
  price_low_chf       int,                                  -- price range, lower end
  price_high_chf      int,                                  -- price range, higher end
  brochure_pages      int,
  brochure_url        text,                                 -- admin only, never sent to visitors
  images              jsonb not null default '[]'::jsonb,   -- [{ "url": "...", "label": "..." }]
  note                text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists public.pc_collections (
  id           uuid primary key default gen_random_uuid(),
  slug         text unique not null,
  name         text not null,                             -- page title
  intro        text,                                      -- optional line under the title
  stay_label   text not null default '6 nights, 16–22 January 2027',
  check_in     date,                                      -- pre-filled in the enquiry form
  check_out    date,
  notes        text,                                      -- shown under the list on every tab (one note per line)
  price_notes  text,                                      -- shown on the Price range and Price tabs
  range_notes  text,                                      -- shown on the Price range tab only
  tab_request  boolean not null default true,             -- tab 1: "Price request" (no prices)
  tab_range    boolean not null default true,             -- tab 2: "Price range"
  tab_price    boolean not null default true,             -- tab 3: "Price" (single price)
  show_address boolean not null default true,             -- street + number on the page
  link_mode    text not null default 'device'
               check (link_mode in ('device', 'once')),    -- 'device' = first device only, 'once' = one single open
  ip_strict    boolean not null default false,             -- also block a different IP address
  active       boolean not null default true,              -- master switch for the whole page
  created_at   timestamptz not null default now()
);

create table if not exists public.pc_collection_properties (
  collection_id uuid not null references public.pc_collections(id) on delete cascade,
  property_id   uuid not null references public.pc_properties(id) on delete cascade,
  visible       boolean not null default true,              -- instant on/off per property
  sort_order    int not null default 0,
  note          text,                                       -- optional extra line on the card
  primary key (collection_id, property_id)
);

create table if not exists public.pc_links (
  id               uuid primary key default gen_random_uuid(),
  collection_id    uuid not null references public.pc_collections(id) on delete cascade,
  token_hash       text unique not null,          -- sha256 of the token; the token itself is never stored
  recipient_name   text not null,
  recipient_email  text,
  tabs             text[],                        -- tabs this person may see; null = every tab that is on
  created_at       timestamptz not null default now(),
  expires_at       timestamptz,
  revoked          boolean not null default false,
  bound_device     text,                          -- sha256 of the first device's cookie
  bound_ip         text,
  first_opened_at  timestamptz,
  last_opened_at   timestamptz,
  open_count       int not null default 0,
  blocked_count    int not null default 0,        -- tries from another device / after use
  last_blocked_at  timestamptz,
  last_blocked_ip  text,
  constraint pc_links_tabs_check check (tabs is null or tabs <@ array['request','range','price']::text[])
);

create table if not exists public.pc_enquiries (
  id            uuid primary key default gen_random_uuid(),
  collection_id uuid references public.pc_collections(id) on delete set null,
  link_id       uuid references public.pc_links(id) on delete set null,
  property_id   uuid references public.pc_properties(id) on delete set null,
  kind          text not null default 'booking' check (kind in ('booking', 'price', 'brochure')),
  tab           text,                              -- which tab the visitor was on
  name          text not null,
  email         text,
  phone         text,
  check_in      date,
  check_out     date,
  guests        int,
  message       text,
  ip            text,
  emailed       boolean not null default false,
  created_at    timestamptz not null default now()
);

create table if not exists public.pc_admin_attempts (
  ip           text primary key,
  fails        int not null default 0,
  locked_until timestamptz
);

create index if not exists pc_links_collection_idx on public.pc_links (collection_id);
create index if not exists pc_enquiries_collection_idx on public.pc_enquiries (collection_id, created_at desc);
create index if not exists pc_enquiries_link_idx on public.pc_enquiries (link_id, created_at desc);

create or replace function public.pc_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists pc_properties_touch on public.pc_properties;
create trigger pc_properties_touch before update on public.pc_properties
  for each row execute function public.pc_touch_updated_at();

alter table public.pc_properties            enable row level security;
alter table public.pc_collections           enable row level security;
alter table public.pc_collection_properties enable row level security;
alter table public.pc_links                 enable row level security;
alter table public.pc_enquiries             enable row level security;
alter table public.pc_admin_attempts        enable row level security;
-- No policies on purpose: anon and authenticated roles get nothing.
-- The server's service_role key does need table rights (some new projects don't grant them by default).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.pc_properties, public.pc_collections, public.pc_collection_properties,
  public.pc_links, public.pc_enquiries, public.pc_admin_attempts to service_role;
revoke all on public.pc_properties, public.pc_collections, public.pc_collection_properties,
              public.pc_links, public.pc_enquiries, public.pc_admin_attempts from anon, authenticated;
