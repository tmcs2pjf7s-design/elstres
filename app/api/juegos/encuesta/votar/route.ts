import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida } from '@/lib/juegos'

export const dynamic = 'force-dynamic'

/** Voto de una mesa en la encuesta abierta. Un voto por mesa; no se puede cambiar. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    const opcion = Number(body.opcion)
    if (!mesa || !Number.isInteger(opcion) || opcion < 0) return NextResponse.json({ error: 'datos' }, { status: 400 })
    const { rows } = await pool.query(
      `SELECT id, cardinality(opciones) AS n FROM encuestas WHERE estado = 'abierta' AND id = $1`, [body.encuesta]
    ).catch(() => ({ rows: [] as { id: string; n: number }[] }))
    const e = rows[0]
    if (!e) return NextResponse.json({ error: 'cerrada' }, { status: 409 })
    if (opcion >= e.n) return NextResponse.json({ error: 'datos' }, { status: 400 })
    const { rowCount } = await pool.query(
      'INSERT INTO encuesta_votos (encuesta_id, mesa_id, opcion) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [e.id, mesa.id, opcion]
    )
    if (!rowCount) return NextResponse.json({ error: 'ya' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('POST /api/juegos/encuesta/votar failed:', err)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
