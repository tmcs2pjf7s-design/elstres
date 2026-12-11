import { pool } from '@/lib/db'
import { UUID_RE } from '@/lib/chat'

/** Margen para respuestas que salen justo al acabar el tiempo (latencia de red). */
export const TRIVIAL_MARGEN_MS = 1500
/** Una partida terminada se sigue mostrando (clasificación final) durante este tiempo. */
export const TRIVIAL_MOSTRAR_FIN_HORAS = 2
export const TRIVIAL_PUNTOS_ACIERTO = 100
export const TRIVIAL_PUNTOS_RAPIDEZ = 50

export type Fase = 'espera' | 'pregunta' | 'respuesta' | 'fin'

export interface PartidaFila {
  id: string
  estado: 'espera' | 'pregunta' | 'fin'
  preguntas: string[]
  pregunta_idx: number
  segundos: number
  transcurrido_ms: number | null
}

/** Acierto: 100 puntos más hasta 50 por rapidez. Fallo: 0. */
export function calcularPuntos(correcta: boolean, ms: number, segundos: number): number {
  if (!correcta) return 0
  const rapidez = Math.max(0, 1 - ms / (segundos * 1000))
  return TRIVIAL_PUNTOS_ACIERTO + Math.round(TRIVIAL_PUNTOS_RAPIDEZ * rapidez)
}

export async function mesaValida(id: unknown): Promise<{ id: string; numero: number; tipo: 'mesa' | 'barra' } | null> {
  if (typeof id !== 'string' || !UUID_RE.test(id)) return null
  const { rows } = await pool.query('SELECT id, numero, tipo FROM mesas WHERE id = $1', [id])
  return rows[0] ?? null
}

/** La partida en marcha o, si no hay, la última terminada hace poco. */
export async function partidaActual(): Promise<PartidaFila | null> {
  const { rows } = await pool.query(
    `SELECT id, estado, preguntas, pregunta_idx, segundos,
            (extract(epoch FROM now() - pregunta_inicio) * 1000)::int AS transcurrido_ms
       FROM trivial_partidas
      WHERE estado <> 'fin' OR finished_at > now() - make_interval(hours => $1)
      ORDER BY (estado <> 'fin') DESC, created_at DESC
      LIMIT 1`,
    [TRIVIAL_MOSTRAR_FIN_HORAS]
  )
  return rows[0] ?? null
}

/**
 * La respuesta correcta se muestra cuando ya no se aceptan respuestas
 * (tiempo + margen), para que nadie pueda verla y contestar después.
 */
export function faseDe(p: PartidaFila): Fase {
  if (p.estado === 'espera' || p.estado === 'fin') return p.estado
  return (p.transcurrido_ms ?? 0) >= p.segundos * 1000 + TRIVIAL_MARGEN_MS ? 'respuesta' : 'pregunta'
}

/**
 * Estado del juego tal como lo ve una mesa (o el personal, que además ve la
 * respuesta correcta desde el principio y cuántas mesas han contestado).
 * La respuesta correcta y los puntos de la pregunta en juego no se envían a
 * los clientes hasta que se acaba el tiempo.
 */
export async function estadoTrivial(opts: { mesaId?: string | null; staff?: boolean }) {
  const p = await partidaActual()
  if (!p) return { partida: null }

  const fase = faseDe(p)
  const revelada = fase === 'respuesta'
  const ocultarActual = fase === 'pregunta'

  let pregunta: null | { categoria: string; texto: string; opciones: string[]; correcta: number | null } = null
  if (p.estado === 'pregunta') {
    const { rows } = await pool.query(
      'SELECT categoria, pregunta, opciones, correcta FROM trivial_preguntas WHERE id = $1',
      [p.preguntas[p.pregunta_idx]]
    )
    const q = rows[0]
    if (q) {
      pregunta = {
        categoria: q.categoria,
        texto: q.pregunta,
        opciones: q.opciones,
        correcta: revelada || opts.staff ? q.correcta : null,
      }
    }
  }

  const { rows: clasificacion } = await pool.query(
    `SELECT m.id AS mesa_id, m.numero, m.tipo,
            COALESCE(SUM(r.puntos) FILTER (WHERE NOT ($2 AND r.pregunta_idx = $3)), 0)::int AS puntos,
            COUNT(r.*) FILTER (WHERE r.correcta AND NOT ($2 AND r.pregunta_idx = $3))::int AS aciertos
       FROM trivial_equipos e
       JOIN mesas m ON m.id = e.mesa_id
       LEFT JOIN trivial_respuestas r ON r.partida_id = e.partida_id AND r.mesa_id = e.mesa_id
      WHERE e.partida_id = $1 AND NOT e.expulsada
      GROUP BY m.id, m.numero, m.tipo
      ORDER BY puntos DESC, aciertos DESC, m.numero`,
    [p.id, ocultarActual, p.pregunta_idx]
  )

  let miMesa: null | { unida: boolean; respuesta: number | null; correcta: boolean | null; puntos: number | null } = null
  if (opts.mesaId) {
    const unida = clasificacion.some(c => c.mesa_id === opts.mesaId)
    const { rows } = await pool.query(
      'SELECT opcion, correcta, puntos FROM trivial_respuestas WHERE partida_id = $1 AND mesa_id = $2 AND pregunta_idx = $3',
      [p.id, opts.mesaId, p.pregunta_idx]
    )
    const r = rows[0]
    miMesa = {
      unida,
      respuesta: r ? r.opcion : null,
      correcta: r && revelada ? r.correcta : null,
      puntos: r && revelada ? r.puntos : null,
    }
  }

  let respuestas: null | { total: number; reparto: number[] } = null
  if (opts.staff && p.estado === 'pregunta') {
    const { rows } = await pool.query(
      'SELECT opcion, count(*)::int AS n FROM trivial_respuestas WHERE partida_id = $1 AND pregunta_idx = $2 GROUP BY opcion',
      [p.id, p.pregunta_idx]
    )
    const reparto = [0, 0, 0, 0]
    for (const r of rows) reparto[r.opcion] = r.n
    respuestas = { total: reparto.reduce((a, b) => a + b, 0), reparto }
  }

  return {
    partida: {
      id: p.id,
      fase,
      numero: p.pregunta_idx + 1,
      total: p.preguntas.length,
      segundos: p.segundos,
      restante_ms: fase === 'pregunta' ? Math.max(0, p.segundos * 1000 - (p.transcurrido_ms ?? 0)) : 0,
      pregunta,
    },
    clasificacion: clasificacion.map(({ mesa_id, numero, tipo, puntos, aciertos }) =>
      opts.staff || mesa_id === opts.mesaId
        ? { mesa_id, numero, tipo, puntos, aciertos }
        : { numero, tipo, puntos, aciertos }),
    miMesa,
    respuestas,
  }
}
