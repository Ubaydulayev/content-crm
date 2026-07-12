-- Входящие комментарии и личные сообщения Instagram, ожидающие ответа.
-- Тот же алгоритм одобрения, что и draft_posts: бот находит новое,
-- готовит черновик ответа через Claude, показывает карточку в Telegram,
-- и только после подтверждения реально отвечает через Graph API.

create table ig_interactions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('comment', 'dm')),
  external_id text not null unique,          -- id комментария или id сообщения (дедупликация)
  media_id text,                             -- для комментариев: под каким постом
  conversation_id text,                      -- для dm: какой диалог
  sender_id text,                            -- для dm: IGSID получателя ответа
  sender_username text,
  original_text text not null,
  suggested_reply text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'replied', 'failed')),
  error text,
  telegram_message_id bigint,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);

create index on ig_interactions (status, created_at);

alter table ig_interactions enable row level security;
