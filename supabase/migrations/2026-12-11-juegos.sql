-- ============================================================
-- Más juegos entre mesas (/chat, pestaña "Juegos"):
--  · Encuesta en directo: el personal lanza una pregunta y cada
--    mesa vota una vez.
--  · Porra: el personal crea un partido, cada mesa apuesta el
--    resultado hasta que se cierran las apuestas y al final el
--    personal introduce el resultado.
--  · 3 en raya: una mesa reta, otra acepta y juegan por turnos.
-- Las mesas se identifican por el QR de /mesa/<id>. No guarda
-- datos personales. Idempotente.
-- ============================================================

create table if not exists encuestas (
  id uuid default gen_random_uuid() primary key,
  pregunta text not null,
  opciones text[] not null check (array_length(opciones, 1) between 2 and 6),
  estado text not null default 'abierta' check (estado in ('abierta','cerrada')),
  creada_por text,
  created_at timestamptz default now(),
  closed_at timestamptz
);
create unique index if not exists encuestas_una_abierta on encuestas ((true)) where estado = 'abierta';

create table if not exists encuesta_votos (
  encuesta_id uuid not null references encuestas(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  opcion smallint not null,
  created_at timestamptz default now(),
  primary key (encuesta_id, mesa_id)
);

create table if not exists porras (
  id uuid default gen_random_uuid() primary key,
  local text not null,
  visitante text not null,
  -- abierta: se aceptan apuestas · cerrada: partido en juego · resuelta: hay resultado
  estado text not null default 'abierta' check (estado in ('abierta','cerrada','resuelta')),
  goles_local smallint,
  goles_visitante smallint,
  creada_por text,
  created_at timestamptz default now(),
  resuelta_at timestamptz
);
create unique index if not exists porras_una_activa on porras ((true)) where estado <> 'resuelta';

create table if not exists porra_apuestas (
  porra_id uuid not null references porras(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  goles_local smallint not null check (goles_local between 0 and 20),
  goles_visitante smallint not null check (goles_visitante between 0 and 20),
  updated_at timestamptz default now(),
  primary key (porra_id, mesa_id)
);

create table if not exists tres_en_raya (
  id uuid default gen_random_uuid() primary key,
  mesa_x uuid not null references mesas(id) on delete cascade,
  mesa_o uuid references mesas(id) on delete cascade,
  tablero text not null default '---------' check (tablero ~ '^[-XO]{9}$'),
  turno char(1) not null default 'X' check (turno in ('X','O')),
  -- esperando: reto abierto · jugando · fin (ganador X, O, E = empate, A = abandonada)
  estado text not null default 'esperando' check (estado in ('esperando','jugando','fin')),
  ganador char(1) check (ganador in ('X','O','E','A')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists tres_en_raya_activas_idx on tres_en_raya (estado, updated_at) where estado <> 'fin';
