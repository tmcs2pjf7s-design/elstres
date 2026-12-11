-- ============================================================
-- Bingo automático entre mesas (/chat → Juegos → Bingo).
-- Cualquier mesa abre la partida; tras una cuenta atrás para que
-- se apunten otras mesas, las bolas salen solas cada pocos
-- segundos. El orden de las bolas se sortea al crear la partida y
-- no se envía a los clientes; con él se calcula, al repartir cada
-- cartón, en qué bola completa la línea y el bingo. Así no hace
-- falta ningún proceso en segundo plano ni personal.
-- Bingo español: 90 bolas, cartón de 3 filas × 9 columnas con 15
-- números. No guarda datos personales. Idempotente.
-- ============================================================

create table if not exists bingo_partidas (
  id uuid default gen_random_uuid() primary key,
  estado text not null default 'espera' check (estado in ('espera','jugando','fin')),
  bolas smallint[] not null check (cardinality(bolas) = 90),
  empieza_at timestamptz not null,
  intervalo_seg integer not null default 6 check (intervalo_seg between 2 and 30),
  abierta_por uuid references mesas(id) on delete set null,
  cancelada boolean not null default false,
  created_at timestamptz default now(),
  finished_at timestamptz
);
create unique index if not exists bingo_partidas_una_activa on bingo_partidas ((true)) where estado <> 'fin';

create table if not exists bingo_cartones (
  partida_id uuid not null references bingo_partidas(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  -- 27 casillas (3 filas × 9 columnas, por filas); 0 = casilla vacía
  numeros smallint[] not null check (cardinality(numeros) = 27),
  -- posición (desde 0) de la bola con la que el cartón completa línea / bingo
  linea_idx smallint not null,
  bingo_idx smallint not null,
  created_at timestamptz default now(),
  primary key (partida_id, mesa_id)
);
