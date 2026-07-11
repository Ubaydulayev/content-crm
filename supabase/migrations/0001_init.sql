-- Контент-CRM: базовая схема
-- Стадии хранятся как text + CHECK, а не Postgres enum, чтобы было проще переименовать/добавить стадию позже

create table content_items (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  idea_notes text not null default '',
  script_body text not null default '',
  stage text not null default 'idea'
    check (stage in ('idea','developing','script_ready','recording_editing','scheduled','published')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table platforms (
  id text primary key,
  label_ru text not null,
  color text not null
);

insert into platforms (id, label_ru, color) values
  ('instagram', 'Instagram', '#E1306C'),
  ('youtube',   'YouTube',   '#FF0000'),
  ('telegram',  'Telegram',  '#26A5E4'),
  ('tiktok',    'TikTok',    '#000000');

create table content_item_platforms (
  content_item_id uuid not null references content_items(id) on delete cascade,
  platform_id text not null references platforms(id),
  primary key (content_item_id, platform_id)
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index on content_item_platforms (platform_id);
create index on chat_messages (content_item_id, created_at);
create index on content_items (stage, position);

create or replace function set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

create trigger content_items_set_updated_at
  before update on content_items
  for each row execute function set_updated_at();

-- RLS включён на всех таблицах, публичных policy нет: доступ только через
-- серверный код (service role key), анонимный ключ ничего сделать не может.
alter table content_items enable row level security;
alter table platforms enable row level security;
alter table content_item_platforms enable row level security;
alter table chat_messages enable row level security;
