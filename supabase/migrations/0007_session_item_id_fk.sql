-- telegram_sessions.item_id изначально ссылался только на content_items,
-- но теперь используется универсально для id из разных таблиц (черновики
-- конкурентов, черновики постов и т.д.) — внешний ключ на content_items
-- ломал сохранение сессии всякий раз, когда там оказывался id не оттуда
-- (например, "Изменить подпись" у Instagram-черновика).

alter table telegram_sessions drop constraint telegram_sessions_item_id_fkey;
