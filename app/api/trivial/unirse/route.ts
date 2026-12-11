import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida } from '@/lib/trivial'

export const dynamic = 'force-dynamic'

/** Apunta una mesa a la partida en marcha. Idempotente. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    if (!mesa) return NextResponse.json({ error: 'mesa' }, { status: 400 })
    const { rowCount } = await pool.query(
      `INSERT INTO trivial_equipos (partida_id, mesa_id)
       SELECT id, $1 FROM trivial_partidas WHERE estado <> 'fin'
       ON CONFLICT DO NOTHING`,
      [mesa.id]
    )
    const { rows } = await pool.query(
      `SELECT e.expulsada FROM trivial_partidas p
         LEFT JOIN trivial_equipos e ON e.partida_id = p.id AND e.mesa_id = $1
        WHERE p.estado <> 'fin'`,
      [mesa.id]
    )
    if (!rows.length) return NextResponse.json({ error: 'sin_partida' }, { status: 409 })
    if (rows[0].expulsada) return NextResponse.json({ error: 'expulsada' }, { status: 403 })
    return NextResponse.json({ ok: true, nueva: !!rowCount })
  } catch (e) {
    console.error('POST /api/trivial/unirse failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
