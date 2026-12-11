-- ============================================================
-- Fotos en la sala general del chat (/chat, pestaña "General").
-- Los mensajes con foto entran con pendiente = true y solo los ve
-- su autor (como "pendiente de revisión") y el personal, que los
-- aprueba o rechaza desde /comandero/chat. La foto (JPEG ya
-- reducido y sin metadatos) se guarda en la propia fila y se borra
-- a las 24 h o al rechazarla. Idempotente.
-- ============================================================

alter table chat_publico add column if not exists foto bytea;
alter table chat_publico add column if not exists pendiente boolean not null default false;
alter table chat_publico alter column texto set default '';

create index if not exists chat_publico_pendiente_idx on chat_publico (created_at) where pendiente;
