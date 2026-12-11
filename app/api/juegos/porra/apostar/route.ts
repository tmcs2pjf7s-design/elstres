import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida } from '@/lib/juegos'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Apuesta de una mesa. Se puede cambiar mientras la porra siga abierta. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    const l = Number(body.goles_local), v = Number(body.goles_visitante)
    if (!mesa || typeof body.porra !== 'string' || !UUID_RE.test(body.porra)
      || ![l, v].every(n => Number.isInteger(n) && n >= 0 && n <= 20)) {
      return NextResponse.json({ error: 'datos' }, { status: 400 })
    }
    const { rowCount } = await pool.query(
      `INSERT INTO porra_apuestas (porra_id, mesa_id, goles_local, goles_visitante)
       SELECT id, $2, $3, $4 FROM porras WHERE id = $1 AND estado = 'abierta'
       ON CONFLICT (porra_id, mesa_id) DO UPDATE
         SET goles_local = EXCLUDED.goles_local, goles_visitante = EXCLUDED.goles_visitante, updated_at = now()`,
      [body.porra, mesa.id, l, v]
    )
    if (!rowCount) return NextResponse.json({ error: 'cerrada' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('POST /api/juegos/porra/apostar failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
