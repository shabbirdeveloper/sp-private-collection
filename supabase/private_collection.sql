-- =====================================================================
-- Private collections (standalone page, separate Vercel project)
-- Additive only: creates NEW tables, never changes existing ones.
-- Run once in the Supabase SQL Editor of the SwissProperty project.
--
-- Security: RLS is ON and there are NO policies, so the public anon key
-- cannot read or write these tables at all. Only the collection site's
-- server functions (service-role key, server-side env only) touch them.
-- =====================================================================

create table if not exists public.pc_collections (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null,              -- e.g. "davos-dec-12"
  name        text not null,                     -- shown as page title
  intro       text,                              -- optional line under title
  price_mode  text not null default 'request'    -- 'request' = no price, "Request price" button
              check (price_mode in ('request', 'range')),  -- 'range' = show price range
  link_mode   text not null default 'device'     -- 'device' = opens only on the first device
              check (link_mode in ('device', 'once')),     -- 'once'   = opens a single time, ever
  ip_strict   boolean not null default false,    -- also block a different IP address
  active      boolean not null default true,     -- master switch: false hides the whole page
  created_at  timestamptz not null default now()
);

create table if not exists public.pc_collection_properties (
  collection_id uuid not null references public.pc_collections(id) on delete cascade,
  property_id   uuid not null references public.properties(id) on delete cascade,
  visible       boolean not null default true,   -- instant on/off per property
  sort_order    int not null default 0,
  price_range   text,                            -- e.g. "CHF 900 – 1,200 / night" (range mode)
  lift          text,                            -- override: "Yes" / "No"
  parking       text,                            -- override, else properties.parking
  note          text,                            -- optional extra line on the card
  primary key (collection_id, property_id)
);

create table if not exists public.pc_links (
  id               uuid primary key default gen_random_uuid(),
  collection_id    uuid not null references public.pc_collections(id) on delete cascade,
  token_hash       text unique not null,          -- sha256 of the token; the token itself is never stored
  recipient_name   text not null,
  recipient_email  text,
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
  last_blocked_ip  text
);

create table if not exists public.pc_enquiries (
  id            uuid primary key default gen_random_uuid(),
  collection_id uuid references public.pc_collections(id) on delete set null,
  link_id       uuid references public.pc_links(id) on delete set null,
  property_id   uuid references public.properties(id) on delete set null,
  kind          text not null default 'booking',  -- 'booking' | 'price'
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
  ip         text primary key,
  fails      int not null default 0,
  locked_until timestamptz
);

create index if not exists pc_links_collection_idx on public.pc_links (collection_id);
create index if not exists pc_enquiries_collection_idx on public.pc_enquiries (collection_id, created_at desc);

alter table public.pc_collections           enable row level security;
alter table public.pc_collection_properties enable row level security;
alter table public.pc_links                 enable row level security;
alter table public.pc_enquiries             enable row level security;
alter table public.pc_admin_attempts        enable row level security;
-- No policies on purpose: anon and authenticated roles get nothing.
