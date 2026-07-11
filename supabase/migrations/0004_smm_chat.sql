-- История свободного диалога с "SMM-специалистом" (/smm ... /thanks),
-- отдельно от per-item AI-чата (chat_messages) — этот не привязан к идее,
-- общий на канал.

create table smm_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index on smm_messages (chat_id, created_at);

alter table smm_messages enable row level security;
