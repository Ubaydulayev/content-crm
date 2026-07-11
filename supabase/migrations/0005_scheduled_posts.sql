-- Время отложенной публикации черновика. Если задано и status='pending',
-- фоновая проверка (app/api/cron/publish-scheduled) опубликует пост сам,
-- без участия чата — работает даже после /thanks.

alter table draft_posts add column scheduled_at timestamptz;

create index on draft_posts (scheduled_at) where status = 'pending' and scheduled_at is not null;
