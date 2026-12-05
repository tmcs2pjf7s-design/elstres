-- ============================================================
-- Chat entre clientes (web pública /chat) y personal
-- (/comandero/chat). El cliente no tiene cuenta: al abrir la
-- conversación recibe un token secreto que guarda en su navegador;
-- aquí solo se almacena su hash SHA-256.
-- Idempotente.
-- ============================================================

create table if not exists chat_conversaciones (
  id uuid default gen_random_uuid() primary key,
  nombre text not null,
  token_hash text not null,
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada')),
  ultimo_mensaje_at timestamptz default now(),
  ultimo_cliente_at timestamptz default now(),
  leido_staff_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists chat_conversaciones_estado_idx
  on chat_conversaciones (estado, ultimo_mensaje_at desc);

create table if not exists chat_mensajes (
  id uuid default gen_random_uuid() primary key,
  conversacion_id uuid not null references chat_conversaciones(id) on delete cascade,
  autor text not null check (autor in ('cliente', 'staff')),
  staff_nombre text,
  texto text not null,
  created_at timestamptz default now()
);

create index if not exists chat_mensajes_conv_idx
  on chat_mensajes (conversacion_id, created_at);
