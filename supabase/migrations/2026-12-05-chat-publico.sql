-- ============================================================
-- Sala de chat pública entre clientes (pestaña "General" de /chat).
-- El personal puede escribir (es_staff) y ocultar mensajes.
-- autor_hash: hash del identificador aleatorio que guarda el
-- navegador del cliente (para marcar "mis mensajes" y limitar
-- spam). ip_hash: hash con sal de la IP, solo para limitar spam.
-- Idempotente.
-- ============================================================

create table if not exists chat_publico (
  id uuid default gen_random_uuid() primary key,
  autor_nombre text not null,
  autor_hash text,
  ip_hash text,
  es_staff boolean not null default false,
  texto text not null,
  oculto boolean not null default false,
  created_at timestamptz default now()
);

create index if not exists chat_publico_created_idx on chat_publico (created_at desc);
