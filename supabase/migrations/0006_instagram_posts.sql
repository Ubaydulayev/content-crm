-- Расширяем draft_posts под тот же алгоритм "очередь -> одобрение -> публикация",
-- что уже работает для Telegram, но теперь и для Instagram (фото/видео).
-- Публикация в Instagram Graph API идёт по публичной ссылке на файл, поэтому
-- медиа сначала загружается в Supabase Storage (бакет draft-media).

alter table draft_posts
  add column platform text not null default 'telegram' check (platform in ('telegram', 'instagram')),
  add column media_url text,
  add column media_type text check (media_type in ('photo', 'video')),
  add column ig_media_id text,
  add column error text;

alter table draft_posts drop constraint draft_posts_status_check;
alter table draft_posts add constraint draft_posts_status_check
  check (status in ('pending', 'approved', 'rejected', 'published', 'failed'));

create index on draft_posts (platform, status);

insert into storage.buckets (id, name, public)
values ('draft-media', 'draft-media', true)
on conflict (id) do nothing;

-- Публичное чтение (нужно, чтобы Instagram мог забрать файл по ссылке),
-- запись только с service-role ключа (который и так обходит RLS).
create policy "draft-media public read"
  on storage.objects for select
  using (bucket_id = 'draft-media');
