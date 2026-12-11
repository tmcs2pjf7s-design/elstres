import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida, calcularPuntos, TRIVIAL_MARGEN_MS } from '@/lib/trivial'

export const dynamic = 'force-dynamic'

/**
 * Respuesta de una mesa a la pregunta en juego. Solo cuenta la primera de cada
 * mesa; el tiempo y el acierto se calculan en el servidor.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    const opcion = Number(body.opcion)
    if (!mesa || !Number.isInteger(opcion) || opcion < 0 || opcion > 3) {
      return NextResponse.json({ error: 'datos' }, { status: 400 })
    }
    const { rows } = await pool.query(
      `SELECT p.id, p.pregunta_idx, p.segundos, q.correcta, cardinality(q.opciones) AS n_opciones,
              (extract(epoch FROM now() - p.pregunta_inicio) * 1000)::int AS ms
         FROM trivial_partidas p
         JOIN trivial_preguntas q ON q.id = p.preguntas[p.pregunta_idx + 1]
        WHERE p.estado = 'pregunta'`
    )
    const p = rows[0]
    if (!p || Number(body.numero) !== p.pregunta_idx + 1) {
      return NextResponse.json({ error: 'cerrada' }, { status: 409 })
    }
    if (opcion >= p.n_opciones) return NextResponse.json({ error: 'datos' }, { status: 400 })
    if (p.ms > p.segundos * 1000 + TRIVIAL_MARGEN_MS) {
      return NextResponse.json({ error: 'tiempo' }, { status: 409 })
    }
    const ms = Math.min(p.ms, p.segundos * 1000)
    const correcta = opcion === p.correcta

    const { rows: eq } = await pool.query(
      `INSERT INTO trivial_equipos (partida_id, mesa_id) VALUES ($1, $2)
       ON CONFLICT (partida_id, mesa_id) DO UPDATE SET partida_id = EXCLUDED.partida_id
       RETURNING expulsada`,
      [p.id, mesa.id]
    )
    if (eq[0]?.expulsada) return NextResponse.json({ error: 'expulsada' }, { status: 403 })
    const { rowCount } = await pool.query(
      `INSERT INTO trivial_respuestas (partida_id, mesa_id, pregunta_idx, opcion, ms, correcta, puntos)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
      [p.id, mesa.id, p.pregunta_idx, opcion, ms, correcta, calcularPuntos(correcta, ms, p.segundos)]
    )
    if (!rowCount) return NextResponse.json({ error: 'ya' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('POST /api/trivial/responder failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
