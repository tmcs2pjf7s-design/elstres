-- ============================================================
-- Trivial entre mesas (/chat, pestaña "Juegos").
-- El personal crea y dirige la partida desde /comandero/trivial.
-- Juega cada mesa (identificada por el QR de /mesa/<id>), con una
-- sola respuesta por mesa y pregunta. No guarda datos personales.
-- Incluye un banco inicial de preguntas (solo si está vacío).
-- Idempotente.
-- ============================================================

create table if not exists trivial_preguntas (
  id uuid default gen_random_uuid() primary key,
  categoria text not null default 'General',
  pregunta text not null,
  opciones text[] not null check (array_length(opciones, 1) between 2 and 4),
  correcta smallint not null check (correcta >= 0 and correcta < 4),
  activa boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists trivial_partidas (
  id uuid default gen_random_uuid() primary key,
  -- espera: las mesas se apuntan · pregunta: hay una pregunta en juego · fin: terminada
  estado text not null default 'espera' check (estado in ('espera','pregunta','fin')),
  preguntas uuid[] not null,
  pregunta_idx integer not null default -1,
  pregunta_inicio timestamptz,
  segundos integer not null default 20 check (segundos between 5 and 120),
  creada_por text,
  created_at timestamptz default now(),
  finished_at timestamptz
);

-- Como mucho una partida en marcha a la vez.
create unique index if not exists trivial_partidas_una_activa on trivial_partidas ((true)) where estado <> 'fin';

create table if not exists trivial_equipos (
  partida_id uuid not null references trivial_partidas(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  -- el personal puede sacar a una mesa (p. ej. alguien jugando desde fuera)
  expulsada boolean not null default false,
  created_at timestamptz default now(),
  primary key (partida_id, mesa_id)
);

create table if not exists trivial_respuestas (
  partida_id uuid not null references trivial_partidas(id) on delete cascade,
  mesa_id uuid not null references mesas(id) on delete cascade,
  pregunta_idx integer not null,
  opcion smallint not null,
  ms integer not null,
  correcta boolean not null,
  puntos integer not null,
  created_at timestamptz default now(),
  primary key (partida_id, mesa_id, pregunta_idx)
);

insert into trivial_preguntas (categoria, pregunta, opciones, correcta)
select v.categoria, v.pregunta, v.opciones, v.correcta
from (values
  ('Geografía', '¿Cuál es el río más largo de la península ibérica?', array['Ebro','Tajo','Duero','Guadalquivir'], 1),
  ('Geografía', '¿Cuál es la capital de Australia?', array['Canberra','Sídney','Melbourne','Perth'], 0),
  ('Geografía', '¿En qué país está la ciudad de Oporto?', array['España','Portugal','Italia','Brasil'], 1),
  ('Geografía', '¿Cuál es el pico más alto de España?', array['Mulhacén','Aneto','Veleta','Teide'], 3),
  ('Geografía', '¿Cuántas provincias tiene Cataluña?', array['3','4','5','6'], 1),
  ('Geografía', '¿Qué océano baña la costa oeste de Estados Unidos?', array['Atlántico','Índico','Pacífico','Ártico'], 2),
  ('Geografía', '¿Cuál es el país más grande del mundo por superficie?', array['Canadá','China','Estados Unidos','Rusia'], 3),
  ('Geografía', '¿Cuál es la capital de Canadá?', array['Toronto','Ottawa','Montreal','Vancouver'], 1),
  ('Geografía', '¿En qué continente está Egipto?', array['Asia','África','Europa','Oceanía'], 1),
  ('Geografía', '¿Qué mar separa Europa de África?', array['Mar Rojo','Mar Negro','Mar Mediterráneo','Mar Caspio'], 2),
  ('Deporte', '¿Cuántos jugadores tiene en el campo un equipo de fútbol?', array['9','10','11','12'], 2),
  ('Deporte', '¿En qué país se jugó el Mundial de fútbol de 2010, el que ganó España?', array['Alemania','Brasil','Sudáfrica','Japón'], 2),
  ('Deporte', '¿Cuántos puntos vale un triple en baloncesto?', array['1','2','3','4'], 2),
  ('Deporte', '¿Cada cuántos años se celebran los Juegos Olímpicos de verano?', array['2','3','4','5'], 2),
  ('Deporte', '¿Qué tenista ha ganado más veces Roland Garros?', array['Roger Federer','Novak Djokovic','Rafa Nadal','Carlos Alcaraz'], 2),
  ('Deporte', '¿En qué deporte se usa un volante (o “pluma”)?', array['Tenis','Bádminton','Squash','Pádel'], 1),
  ('Deporte', '¿Cuántos hoyos tiene un recorrido completo de golf?', array['9','12','18','21'], 2),
  ('Deporte', '¿En qué ciudad se celebraron los Juegos Olímpicos de 1992?', array['Madrid','Sevilla','Barcelona','Valencia'], 2),
  ('Arte y cultura', '¿Quién pintó “Las Meninas”?', array['Goya','El Greco','Murillo','Velázquez'], 3),
  ('Arte y cultura', '¿Quién escribió “Don Quijote de la Mancha”?', array['Lope de Vega','Quevedo','Cervantes','Calderón de la Barca'], 2),
  ('Arte y cultura', '¿Qué arquitecto diseñó la Sagrada Familia?', array['Antoni Gaudí','Lluís Domènech i Montaner','Santiago Calatrava','Josep Puig i Cadafalch'], 0),
  ('Música', '¿De qué país es el grupo ABBA?', array['Suecia','Noruega','Dinamarca','Finlandia'], 0),
  ('Música', '¿Cuántas cuerdas tiene una guitarra española?', array['4','5','6','7'], 2),
  ('Arte y cultura', '¿Quién pintó “La noche estrellada”?', array['Monet','Picasso','Dalí','Van Gogh'], 3),
  ('Música', '¿Qué instrumento tocaba Paco de Lucía?', array['Piano','Guitarra','Violín','Cajón'], 1),
  ('Cine', 'En “El Señor de los Anillos”, ¿qué hobbit lleva el Anillo Único a Mordor?', array['Bilbo','Sam','Frodo','Pippin'], 2),
  ('Arte y cultura', '¿En qué ciudad está el Museo del Prado?', array['Barcelona','Sevilla','Madrid','Bilbao'], 2),
  ('Cine', '¿Qué película de animación protagoniza un pez payaso?', array['Buscando a Nemo','Toy Story','Shrek','Cars'], 0),
  ('Gastronomía', '¿De qué país es originaria la salchicha de Frankfurt?', array['Austria','Alemania','Suiza','Polonia'], 1),
  ('Gastronomía', '¿Cuál es el ingrediente principal del guacamole?', array['Aguacate','Tomate','Cebolla','Pimiento'], 0),
  ('Gastronomía', '¿De dónde es típico el pa amb tomàquet?', array['Galicia','Andalucía','Cataluña','Asturias'], 2),
  ('Gastronomía', '¿Qué cereal se usa sobre todo para hacer cerveza?', array['Cebada','Trigo','Maíz','Arroz'], 0),
  ('Gastronomía', '¿De qué país es típico el sushi?', array['China','Corea','Japón','Tailandia'], 2),
  ('Gastronomía', '¿Qué queso lleva la pizza margarita?', array['Mozzarella','Parmesano','Gorgonzola','Manchego'], 0),
  ('Gastronomía', '¿Qué fruto seco es la base del turrón de Jijona?', array['Nuez','Almendra','Avellana','Pistacho'], 1),
  ('Gastronomía', '¿De qué está hecho principalmente el hummus?', array['Lentejas','Judías','Guisantes','Garbanzos'], 3),
  ('Gastronomía', '¿Qué especia da el color amarillo a la paella tradicional?', array['Pimentón','Cúrcuma','Azafrán','Comino'], 2),
  ('Ciencia', '¿Cuál es el planeta más grande del sistema solar?', array['Júpiter','Saturno','Neptuno','Urano'], 0),
  ('Ciencia', '¿Cuántos huesos tiene el cuerpo humano adulto?', array['186','206','226','246'], 1),
  ('Ciencia', '¿Cuál es el símbolo químico del oro?', array['Ag','Fe','Pb','Au'], 3),
  ('Ciencia', '¿A cuántos grados hierve el agua a nivel del mar?', array['90 °C','100 °C','110 °C','120 °C'], 1),
  ('Ciencia', '¿Cuál es el animal terrestre más rápido?', array['León','Caballo','Antílope','Guepardo'], 3),
  ('Ciencia', '¿Cuántos lados tiene un hexágono?', array['5','6','7','8'], 1),
  ('Ciencia', '¿Qué gas absorben las plantas para hacer la fotosíntesis?', array['Oxígeno','Nitrógeno','Dióxido de carbono','Helio'], 2),
  ('General', '¿Cuántos minutos tiene un día?', array['1.240','1.440','1.640','1.840'], 1),
  ('Ciencia', '¿Quién formuló la teoría de la relatividad?', array['Albert Einstein','Isaac Newton','Galileo Galilei','Nikola Tesla'], 0),
  ('Historia', '¿En qué año pisó el ser humano la Luna por primera vez?', array['1965','1969','1972','1975'], 1),
  ('General', '¿Qué idioma tiene más hablantes nativos del mundo?', array['Inglés','Español','Chino mandarín','Hindi'], 2),
  ('Ciencia', '¿Cuántas patas tiene una araña?', array['6','8','10','12'], 1),
  ('Ciencia', '¿Qué vitamina produce el cuerpo al tomar el sol?', array['A','C','D','K'], 2)
) as v(categoria, pregunta, opciones, correcta)
where not exists (select 1 from trivial_preguntas);
