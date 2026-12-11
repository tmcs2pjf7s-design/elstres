-- ============================================================
-- "Dibuja y adivina" entre mesas (/chat → Juegos).
-- Funciona solo: una mesa abre la partida, las demás se apuntan,
-- y por turnos cada mesa dibuja una palabra secreta mientras las
-- otras intentan adivinarla. Los trazos se guardan como listas de
-- puntos (coordenadas 0–1000) y los clientes los piden cada poco.
-- Todo se borra al día siguiente. No guarda datos personales.
-- Idempotente.
-- ============================================================

create table if not exists dibuja_partidas (
  id uuid default gen_random_uuid() primary key,
  estado text not null default 'espera' check (estado in ('espera','jugando','fin')),
  empieza_at timestamptz not null,
  segundos integer not null default 70 check (segundos between 20 and 180),
  -- se fijan al empezar: orden de las mesas que dibujan y palabra de cada ronda
  orden uuid[],
  palabras smallint[],
  ronda integer not null default -1,
  ronda_inicio timestamptz,
  ronda_fin_at timestamptz,
  cancelada boolean not null default false,
  created_at timestamptz default now(),
  finished_at timestamptz
);
create unique index if not exists dibuja_partidas_una_activa on dibuja_partidas ((true)) where estado <> 'fin';

create table if not exists dibuja_equipos (
  partida_id uuid not null references dibuja_partidas(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (partida_id, mesa_id)
);

create table if not exists dibuja_trazos (
  id bigserial primary key,
  partida_id uuid not null references dibuja_partidas(id) on delete cascade,
  ronda integer not null,
  -- null = "borrar todo"
  datos jsonb,
  created_at timestamptz default now()
);
create index if not exists dibuja_trazos_ronda_idx on dibuja_trazos (partida_id, ronda, id);

create table if not exists dibuja_intentos (
  id bigserial primary key,
  partida_id uuid not null references dibuja_partidas(id) on delete cascade,
  ronda integer not null,
  mesa_id uuid not null references mesas(id) on delete cascade,
  texto text not null,
  acierto boolean not null default false,
  puntos integer not null default 0,
  created_at timestamptz default now()
);
create index if not exists dibuja_intentos_ronda_idx on dibuja_intentos (partida_id, ronda, id);
create unique index if not exists dibuja_un_acierto on dibuja_intentos (partida_id, ronda, mesa_id) where acierto;
