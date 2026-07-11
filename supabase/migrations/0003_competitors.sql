-- Конкуренты для сравнения канала и генерации черновиков постов.
-- telegram/youtube: посты подтягиваются автоматически (MTProto / YouTube Data API).
-- instagram/tiktok: официального доступа к чужим публичным аккаунтам нет,
-- посты добавляются вручную через бота (source = 'manual').

create table competitors (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('telegram', 'youtube', 'instagram', 'tiktok')),
  handle text not null,
  label text not null default '',
  created_at timestamptz not null default now()
);

create table competitor_posts (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references competitors(id) on delete cascade,
  text text not null,
  views integer,
  posted_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'auto')),
  created_at timestamptz not null default now()
);

create table draft_posts (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'published')),
  telegram_message_id bigint,
  created_at timestamptz not null default now()
);

create index on competitor_posts (competitor_id, created_at);
create index on draft_posts (status, created_at);

alter table competitors enable row level security;
alter table competitor_posts enable row level security;
alter table draft_posts enable row level security;

-- Сессии бота: раньше состояние ограничивалось фиксированным списком через
-- CHECK, теперь сценариев стало больше (добавление конкурентов, постов) —
-- убираем CHECK и добавляем универсальное поле context для деталей шага.
alter table telegram_sessions drop constraint telegram_sessions_state_check;
alter table telegram_sessions add column context jsonb not null default '{}'::jsonb;
