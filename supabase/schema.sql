-- Nexus AI 3D v2.1 — Optional Enterprise Cloud Sync Schema (Supabase / PostgreSQL)
-- Strict Row-Level Security (RLS): every record is isolated by `auth.uid() = user_id`.
-- Default deployments run 100% local-first in IndexedDB with zero DB cost.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan_tier text not null default 'free' check (plan_tier in ('free', 'pro', 'team')),
  billing_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chats (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  folder_id text,
  persona_id text not null,
  model_id text not null,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.messages (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null references public.chats (id) on delete cascade,
  parent_id text,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.artifacts (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null references public.chats (id) on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.folders (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.personas (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.memories (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

create table if not exists public.prompts (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint
);

-- Indexes for fast cursor pagination & sync reconciliation
create index if not exists idx_chats_user_updated on public.chats (user_id, updated_at desc);
create index if not exists idx_messages_chat on public.messages (user_id, chat_id);
create index if not exists idx_artifacts_chat on public.artifacts (user_id, chat_id);

-- Strict RLS policies (zero fail-open anonymous access)
alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.artifacts enable row level security;
alter table public.folders enable row level security;
alter table public.personas enable row level security;
alter table public.memories enable row level security;
alter table public.prompts enable row level security;

create policy "profiles_own_row" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "chats_own_rows" on public.chats
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "messages_own_rows" on public.messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "artifacts_own_rows" on public.artifacts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "folders_own_rows" on public.folders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "personas_own_rows" on public.personas
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "memories_own_rows" on public.memories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "prompts_own_rows" on public.prompts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
