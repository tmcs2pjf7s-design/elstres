import { NextRequest } from 'next/server'
import { pool } from '@/lib/db'
import { getSession } from '@/lib/session'

export { mesaValida } from '@/lib/trivial'

/** Una encuesta cerrada o una porra resuelta se siguen mostrando este tiempo. */
export const JUEGOS_MOSTRAR_HORAS = 3
/** Un reto o partida de 3 en raya sin movimientos en este tiempo se da por abandonado. */
export const TRES_INACTIVIDAD_MIN = 10

export async function esPersonal(req: NextRequest): Promise<boolean> {
  const s = await getSession(req)
  return !!s && (s.rol === 'admin' || s.rol === 'camarero')
}

export type Celda = '-' | 'X' | 'O'
const LINEAS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]

/** 'X' u 'O' si alguien ha hecho 3 en raya, 'E' si el tablero está lleno, null si sigue la partida. */
export function resultadoTres(tablero: string): 'X' | 'O' | 'E' | null {
  for (const [a, b, c] of LINEAS) {
    if (tablero[a] !== '-' && tablero[a] === tablero[b] && tablero[a] === tablero[c]) return tablero[a] as 'X' | 'O'
  }
  return tablero.includes('-') ? null : 'E'
}

/** Cierra como abandonadas las partidas y retos sin actividad. */
export async function caducarTres(): Promise<void> {
  await pool.query(
    `UPDATE tres_en_raya SET estado = 'fin', ganador = 'A', updated_at = now()
      WHERE estado <> 'fin' AND updated_at < now() - make_interval(mins => $1)`,
    [TRES_INACTIVIDAD_MIN]
  )
}

/** Puntos de una apuesta de porra: 3 por resultado exacto, 1 por acertar ganador o empate. */
export function puntosPorra(apuesta: { l: number; v: number }, real: { l: number; v: number }): number {
  if (apuesta.l === real.l && apuesta.v === real.v) return 3
  return Math.sign(apuesta.l - apuesta.v) === Math.sign(real.l - real.v) ? 1 : 0
}
