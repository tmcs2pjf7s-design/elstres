import { randomInt } from 'crypto'
import { pool } from '@/lib/db'
import { PALABRAS } from '@/lib/dibujaPalabras'

export const DIBUJA_ESPERA_SEG = 45
export const DIBUJA_SEGUNDOS = 70
/** Tras cada ronda se enseña la palabra durante este tiempo. */
export const DIBUJA_REVELAR_SEG = 6
export const DIBUJA_MIN_MESAS = 2
export const DIBUJA_MAX_RONDAS = 8
export const DIBUJA_MOSTRAR_FIN_MIN = 30
/** Puntos: quien acierta, 50 + hasta 50 por rapidez; quien dibuja, 25 por cada mesa que acierta. */
export const DIBUJA_PUNTOS_DIBUJANTE = 25

export type FaseDibuja = 'espera' | 'dibujando' | 'revelando' | 'fin'

function barajar<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function puntosAcierto(transcurridoMs: number, segundos: number): number {
  const rapidez = Math.max(0, 1 - transcurridoMs / (segundos * 1000))
  return 50 + Math.round(50 * rapidez)
}

interface Fila {
  id: string
  estado: 'espera' | 'jugando' | 'fin'
  segundos: number
  orden: string[] | null
  palabras: number[] | null
  ronda: number
  cancelada: boolean
  desde_empieza: number
  transcurrido: number | null
  desde_fin: number | null
}

async function leer(): Promise<Fila | null> {
  const { rows } = await pool.query(
    `SELECT id, estado, segundos, orden, palabras, ronda, cancelada,
            (extract(epoch FROM now() - empieza_at) * 1000)::int AS desde_empieza,
            (extract(epoch FROM now() - ronda_inicio) * 1000)::int AS transcurrido,
            (extract(epoch FROM now() - ronda_fin_at) * 1000)::int AS desde_fin
       FROM dibuja_partidas
      WHERE estado <> 'fin' OR finished_at > now() - make_interval(mins => $1)
      ORDER BY (estado <> 'fin') DESC, created_at DESC LIMIT 1`,
    [DIBUJA_MOSTRAR_FIN_MIN]
  )
  return rows[0] ?? null
}

/**
 * Partida actual con su estado al día. Las transiciones (empezar, acabar
 * ronda, siguiente ronda, fin) se hacen aquí, al consultarla, protegidas con
 * condiciones en el UPDATE para que dos peticiones a la vez no avancen dos veces.
 */
export async function partidaDibuja() {
  let p = await leer()
  for (let vuelta = 0; p && vuelta < 4; vuelta++) {
    const { rows: equipos } = await pool.query(
      'SELECT mesa_id FROM dibuja_equipos WHERE partida_id = $1 ORDER BY created_at', [p.id]
    )
    let cambio = false

    if (p.estado === 'espera' && p.desde_empieza >= 0) {
      if (equipos.length < DIBUJA_MIN_MESAS) {
        await pool.query(
          `UPDATE dibuja_partidas SET estado = 'fin', cancelada = true, finished_at = now() WHERE id = $1 AND estado = 'espera'`,
          [p.id]
        )
      } else {
        const orden = barajar(equipos.map(e => e.mesa_id)).slice(0, DIBUJA_MAX_RONDAS)
        const palabras = barajar(PALABRAS.map((_, i) => i)).slice(0, orden.length)
        await pool.query(
          `UPDATE dibuja_partidas SET estado = 'jugando', orden = $2, palabras = $3, ronda = 0, ronda_inicio = now()
            WHERE id = $1 AND estado = 'espera'`,
          [p.id, orden, palabras]
        )
      }
      cambio = true
    } else if (p.estado === 'jugando' && p.orden) {
      if (p.desde_fin === null) {
        const { rows } = await pool.query(
          'SELECT count(*)::int AS n FROM dibuja_intentos WHERE partida_id = $1 AND ronda = $2 AND acierto',
          [p.id, p.ronda]
        )
        const adivinan = equipos.length - 1
        if ((p.transcurrido ?? 0) >= p.segundos * 1000 || (adivinan > 0 && rows[0].n >= adivinan)) {
          await pool.query(
            `UPDATE dibuja_partidas SET ronda_fin_at = LEAST(now(), ronda_inicio + make_interval(secs => segundos))
              WHERE id = $1 AND ronda = $2 AND ronda_fin_at IS NULL`,
            [p.id, p.ronda]
          )
          cambio = true
        }
      } else if (p.desde_fin >= DIBUJA_REVELAR_SEG * 1000) {
        if (p.ronda + 1 < p.orden.length) {
          await pool.query(
            `UPDATE dibuja_partidas SET ronda = ronda + 1, ronda_inicio = now(), ronda_fin_at = NULL
              WHERE id = $1 AND ronda = $2`,
            [p.id, p.ronda]
          )
        } else {
          await pool.query(
            `UPDATE dibuja_partidas SET estado = 'fin', finished_at = now() WHERE id = $1 AND estado = 'jugando'`, [p.id]
          )
        }
        cambio = true
      }
    }
    if (!cambio) break
    p = await leer()
  }
  return p
}

export function faseDe(p: Fila): FaseDibuja {
  if (p.estado === 'espera') return 'espera'
  if (p.estado === 'fin') return 'fin'
  return p.desde_fin === null ? 'dibujando' : 'revelando'
}

export type PartidaDibuja = Fila
