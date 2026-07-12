-- Telegram повторно шлёт update, если не получил "ok" вовремя (например,
-- если наша обработка не уложилась в 60-секундный лимit Vercel). Без защиты
-- от дублей это приводило к повторному выполнению одной и той же команды
-- (например, генерация постов запускалась заново поверх уже начатой).

create table telegram_processed_updates (
  update_id bigint primary key,
  created_at timestamptz not null default now()
);

alter table telegram_processed_updates enable row level security;
