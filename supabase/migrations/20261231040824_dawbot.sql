-- DAWbot's data. Only the edge function reads it: the schema is not part of the public API,
-- and row level security with no policies keeps everyone else out even if it were.
create schema if not exists dawbot;
revoke all on schema dawbot from public, anon, authenticated;

create table dawbot.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created timestamptz not null default now()
);
create table dawbot.tokens (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique,
  user_id uuid not null references dawbot.users on delete cascade,
  kind text not null default 'phone' check (kind in ('phone', 'computer')),
  name text,
  seen timestamptz not null default now()
);
create index on dawbot.tokens (user_id);
create table dawbot.codes (
  user_id uuid not null references dawbot.users on delete cascade,
  email text not null,
  hash text not null,
  expires timestamptz not null,
  tries int not null default 0,
  primary key (user_id, email)
);
create table dawbot.links (
  user_id uuid primary key references dawbot.users on delete cascade,
  hash text not null unique,
  expires timestamptz not null
);
create table dawbot.usage (
  who text not null,
  day date not null,
  kind text not null,
  n int not null,
  primary key (who, day, kind)
);
create table dawbot.states (
  user_id uuid primary key references dawbot.users on delete cascade,
  rev int not null,
  state jsonb not null
);
create table dawbot.files (
  user_id uuid not null references dawbot.users on delete cascade,
  name text not null,
  size bigint not null,
  primary key (user_id, name)
);
create table dawbot.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references dawbot.users on delete cascade,
  kind text not null,
  -- waiting: for the person's own computer to pick it up
  status text not null check (status in ('waiting', 'working', 'done', 'failed')),
  input jsonb,
  info jsonb,
  audio text,
  type text,
  error text,
  day date not null default (now() at time zone 'utc')::date,
  at timestamptz not null default now()
);
create index on dawbot.jobs (user_id, status);
create index on dawbot.jobs (at);
create table dawbot.speech (hash text primary key);

alter table dawbot.users enable row level security;
alter table dawbot.tokens enable row level security;
alter table dawbot.codes enable row level security;
alter table dawbot.links enable row level security;
alter table dawbot.usage enable row level security;
alter table dawbot.states enable row level security;
alter table dawbot.files enable row level security;
alter table dawbot.jobs enable row level security;
alter table dawbot.speech enable row level security;
revoke all on all tables in schema dawbot from public, anon, authenticated;

-- Private: no storage policies, so only the edge function can open it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('dawbot', 'dawbot', false, 52428800)
on conflict (id) do nothing;
