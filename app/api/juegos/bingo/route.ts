import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida, esPersonal } from '@/lib/juegos'
import {
  partidaBingo, sortearBolas, generarCarton, indicesCarton,
  BINGO_ESPERA_SEG, BINGO_INTERVALO_SEG, BINGO_MIN_MESAS,
} from '@/lib/bingo'

export const dynamic = 'force-dynamic'

const mesaPublica = (c: { numero: number; tipo: string }) => ({ numero: c.numero, tipo: c.tipo })

/**
 * Estado del bingo para una mesa: bolas que han salido (nunca las siguientes),
 * su cartón y quién ha cantado línea y bingo.
 */
export async function GET(req: NextRequest) {
  try {
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const staff = await esPersonal(req)
    const b = await partidaBingo()
    if (!b) return NextResponse.json({ mesa, partida: null, carton: null, minMesas: BINGO_MIN_MESAS })

    const mio = mesa ? b.cartones.find(c => c.mesa_id === mesa.id) : undefined
    return NextResponse.json({
      mesa,
      minMesas: BINGO_MIN_MESAS,
      partida: {
        id: b.p.id,
        fase: b.p.estado,
        cancelada: b.p.cancelada,
        empiezaEnMs: b.p.estado === 'espera' ? Math.max(0, -b.p.transcurrido_ms) : 0,
        siguienteEnMs: b.siguienteMs,
        mesas: b.cartones.map(mesaPublica),
        bolas: b.p.bolas.slice(0, b.salidas),
        linea: b.lineaCantada ? b.ganadoresLinea.map(mesaPublica) : null,
        bingo: b.bingoCantado ? b.ganadoresBingo.map(mesaPublica) : null,
        ...(staff ? { staff: true } : {}),
      },
      carton: mio ? mio.numeros : null,
    })
  } catch (e) {
    console.error('GET /api/juegos/bingo failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

async function repartirCarton(partidaId: string, bolas: number[], mesaId: string): Promise<boolean> {
  const carton = generarCarton()
  const { linea, bingo } = indicesCarton(carton, bolas)
  const { rowCount } = await pool.query(
    `INSERT INTO bingo_cartones (partida_id, mesa_id, numeros, linea_idx, bingo_idx)
     SELECT id, $2, $3, $4, $5 FROM bingo_partidas WHERE id = $1 AND estado = 'espera'
     ON CONFLICT DO NOTHING`,
    [partidaId, mesaId, carton, linea, bingo]
  )
  return !!rowCount
}

/** Una mesa abre una partida (si no hay ninguna en marcha) o se apunta a la que está esperando. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    if (!mesa) return NextResponse.json({ error: 'mesa' }, { status: 400 })

    const actual = await partidaBingo()
    if (actual && actual.p.estado === 'jugando') return NextResponse.json({ error: 'empezada' }, { status: 409 })

    let partida = actual && actual.p.estado === 'espera' ? { id: actual.p.id, bolas: actual.p.bolas } : null
    if (!partida) {
      const bolas = sortearBolas()
      try {
        const { rows } = await pool.query(
          `INSERT INTO bingo_partidas (bolas, empieza_at, intervalo_seg, abierta_por)
           VALUES ($1, now() + make_interval(secs => $2), $3, $4) RETURNING id`,
          [bolas, BINGO_ESPERA_SEG, BINGO_INTERVALO_SEG, mesa.id]
        )
        partida = { id: rows[0].id, bolas }
      } catch (e) {
        // Otra mesa la ha abierto a la vez: nos apuntamos a esa.
        if ((e as { code?: string }).code !== '23505') throw e
        const { rows } = await pool.query(`SELECT id, bolas FROM bingo_partidas WHERE estado = 'espera'`)
        if (!rows[0]) return NextResponse.json({ error: 'empezada' }, { status: 409 })
        partida = rows[0]
      }
    }
    await repartirCarton(partida!.id, partida!.bolas, mesa.id)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('POST /api/juegos/bingo failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
