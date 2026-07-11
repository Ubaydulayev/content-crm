# Контент-CRM

Личный инструмент для планирования контента: идеи → сценарии → публикация на Instagram, YouTube, Telegram, TikTok, с AI-помощником (Claude) прямо в редакторе сценария.

## Запуск

1. Установить зависимости:
   ```bash
   npm install
   ```
2. Создать проект на [supabase.com](https://supabase.com), применить схему из `supabase/migrations/0001_init.sql` (SQL Editor → вставить и выполнить).
3. Заполнить `.env.local` (см. `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — из Project Settings → API.
   - `ANTHROPIC_API_KEY` — из console.anthropic.com → Settings → API Keys.
4. Запустить dev-сервер:
   ```bash
   npm run dev
   ```
5. Открыть http://localhost:3000 — редиректит на доску `/board`.

## Структура

- `/board` — канбан-доска по стадиям (Идея → В разработке → Сценарий готов → Съёмка/Монтаж → Запланировано → Опубликовано).
- `/items/[id]` — карточка контента: заметки идеи, платформы, текст сценария, AI-помощник.
- `/api/chat` — стриминговый эндпоинт для чата с Claude, с контекстом текущего сценария.

## Важно про доступ к данным

RLS в Supabase включён без публичных policy — все запросы идут только через сервер (Server Actions / Route Handler) с service-role ключом. Анонимный ключ Supabase нигде не используется.
