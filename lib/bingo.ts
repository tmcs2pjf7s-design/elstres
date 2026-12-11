import { randomInt } from 'crypto'
import { pool } from '@/lib/db'

export const BINGO_ESPERA_SEG = 60
export const BINGO_INTERVALO_SEG = 6
export const BINGO_MIN_MESAS = 2
/** Una partida terminada se sigue mostrando este tiempo (si no se abre otra). */
export const BINGO_MOSTRAR_FIN_MIN = 30

function barajar<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Orden secreto de las 90 bolas de una partida. */
export function sortearBolas(): number[] {
  return barajar(Array.from({ length: 90 }, (_, i) => i + 1))
}

/**
 * Cartón de bingo español: 3 filas × 9 columnas, 5 números por fila, al menos
 * uno por columna. Columna 0: 1–9, columna c: c·10…c·10+9, columna 8: 80–90.
 * Devuelve 27 casillas por filas (0 = vacía), con cada columna ordenada de arriba abajo.
 */
export function generarCarton(): number[] {
  let filas: number[][]
  do {
    filas = [0, 1, 2].map(() => barajar([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 5))
  } while (new Set(filas.flat()).size < 9)

  const carton = new Array(27).fill(0)
  for (let c = 0; c < 9; c++) {
    const enFilas = [0, 1, 2].filter(f => filas[f].includes(c))
    const desde = c === 0 ? 1 : c * 10
    const hasta = c === 8 ? 90 : c * 10 + 9
    const rango = Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i)
    const elegidos = barajar(rango).slice(0, enFilas.length).sort((a, b) => a - b)
    enFilas.forEach((f, k) => { carton[f * 9 + c] = elegidos[k] })
  }
  return carton
}

/** Con qué bola (posición desde 0) completa el cartón su primera línea y el bingo. */
export function indicesCarton(carton: number[], bolas: number[]): { linea: number; bingo: number } {
  const pos = new Map(bolas.map((n, i) => [n, i]))
  const filas = [0, 1, 2].map(f =>
    Math.max(...carton.slice(f * 9, f * 9 + 9).filter(n => n > 0).map(n => pos.get(n)!)))
  return { linea: Math.min(...filas), bingo: Math.max(...filas) }
}

interface PartidaFila {
  id: string
  estado: 'espera' | 'jugando' | 'fin'
  bolas: number[]
  intervalo_seg: number
  cancelada: boolean
  /** ms desde empieza_at (negativo si aún no ha empezado) */
  transcurrido_ms: number
}

/**
 * Partida actual con su estado al día: pasa de espera a jugando (o la cancela
 * si no hay mesas suficientes) y la termina cuando sale la bola del bingo.
 */
export async function partidaBingo() {
  const { rows } = await pool.query(
    `SELECT id, estado, bolas, intervalo_seg, cancelada,
            (extract(epoch FROM now() - empieza_at) * 1000)::int AS transcurrido_ms
       FROM bingo_partidas
      WHERE estado <> 'fin' OR finished_at > now() - make_interval(mins => $1)
      ORDER BY (estado <> 'fin') DESC, created_at DESC LIMIT 1`,
    [BINGO_MOSTRAR_FIN_MIN]
  )
  const p: PartidaFila | undefined = rows[0]
  if (!p) return null

  const { rows: cartones } = await pool.query(
    `SELECT c.mesa_id, c.numeros, c.linea_idx, c.bingo_idx, m.numero, m.tipo
       FROM bingo_cartones c JOIN mesas m ON m.id = c.mesa_id
      WHERE c.partida_id = $1 ORDER BY m.numero`,
    [p.id]
  )

  if (p.estado === 'espera' && p.transcurrido_ms >= 0) {
    if (cartones.length < BINGO_MIN_MESAS) {
      await pool.query(
        `UPDATE bingo_partidas SET estado = 'fin', cancelada = true, finished_at = now() WHERE id = $1 AND estado = 'espera'`,
        [p.id]
      )
      p.estado = 'fin'
      p.cancelada = true
    } else {
      await pool.query(`UPDATE bingo_partidas SET estado = 'jugando' WHERE id = $1 AND estado = 'espera'`, [p.id])
      p.estado = 'jugando'
    }
  }

  const minLinea = cartones.length ? Math.min(...cartones.map(c => c.linea_idx)) : 89
  const minBingo = cartones.length ? Math.min(...cartones.map(c => c.bingo_idx)) : 89
  const intervalo = p.intervalo_seg * 1000
  // Bolas que han salido: una al empezar y otra cada intervalo, hasta la del bingo.
  let salidas = 0
  if (!p.cancelada && p.transcurrido_ms >= 0) {
    salidas = Math.min(Math.floor(p.transcurrido_ms / intervalo) + 1, minBingo + 1, 90)
  }

  if (p.estado === 'jugando' && salidas >= minBingo + 1) {
    await pool.query(
      `UPDATE bingo_partidas SET estado = 'fin',
              finished_at = empieza_at + make_interval(secs => $2 * intervalo_seg)
        WHERE id = $1 AND estado = 'jugando'`,
      [p.id, minBingo]
    )
    p.estado = 'fin'
  }

  const lineaCantada = salidas > minLinea
  const bingoCantado = salidas > minBingo
  return {
    p,
    cartones,
    salidas,
    lineaCantada,
    bingoCantado,
    ganadoresLinea: lineaCantada ? cartones.filter(c => c.linea_idx === minLinea) : [],
    ganadoresBingo: bingoCantado ? cartones.filter(c => c.bingo_idx === minBingo) : [],
    siguienteMs: p.estado === 'jugando' ? intervalo - (p.transcurrido_ms % intervalo) : 0,
  }
}
