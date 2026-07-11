-- Состояние диалога Telegram-бота: что бот ждёт от пользователя дальше
-- (ввод названия идеи, текста заметок/сценария, режим AI-чата) и с какой
-- карточкой сейчас работает конкретный chat_id.

create table telegram_sessions (
  chat_id bigint primary key,
  state text not null default 'idle'
    check (state in ('idle', 'new_title', 'edit_notes', 'edit_script', 'chat')),
  item_id uuid references content_items(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table telegram_sessions enable row level security;
