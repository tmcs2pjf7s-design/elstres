import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Personal: cierra la votación. Los resultados finales quedan visibles un rato. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  try {
    const { rowCount } = await pool.query(
      `UPDATE encuestas SET estado = 'cerrada', closed_at = now() WHERE id = $1 AND estado = 'abierta'`, [params.id]
    )
    if (!rowCount) return NextResponse.json({ error: 'Ya estaba cerrada' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/juegos/encuesta/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
