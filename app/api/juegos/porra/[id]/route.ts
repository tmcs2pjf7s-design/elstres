import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/**
 * Personal: cerrar (se acaban las apuestas, p. ej. al empezar el partido),
 * resolver (con el resultado final) o cancelar.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  try {
    const body = await req.json().catch(() => ({}))
    let res
    if (body.accion === 'cerrar') {
      res = await pool.query(`UPDATE porras SET estado = 'cerrada' WHERE id = $1 AND estado = 'abierta'`, [params.id])
    } else if (body.accion === 'resolver') {
      const l = Number(body.goles_local), v = Number(body.goles_visitante)
      if (![l, v].every(n => Number.isInteger(n) && n >= 0 && n <= 20)) {
        return NextResponse.json({ error: 'Resultado no válido' }, { status: 400 })
      }
      res = await pool.query(
        `UPDATE porras SET estado = 'resuelta', goles_local = $2, goles_visitante = $3, resuelta_at = now()
          WHERE id = $1 AND estado <> 'resuelta'`,
        [params.id, l, v]
      )
    } else if (body.accion === 'cancelar') {
      res = await pool.query(`DELETE FROM porras WHERE id = $1 AND estado <> 'resuelta'`, [params.id])
    } else {
      return NextResponse.json({ error: 'Acción no válida' }, { status: 400 })
    }
    if (!res.rowCount) return NextResponse.json({ error: 'No se puede en este momento' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/juegos/porra/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
