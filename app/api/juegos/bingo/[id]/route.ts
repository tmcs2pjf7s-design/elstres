import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Personal (opcional): cancela una partida de bingo que no debería estar en marcha. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  try {
    const { rowCount } = await pool.query(
      `UPDATE bingo_partidas SET estado = 'fin', cancelada = true, finished_at = now() WHERE id = $1 AND estado <> 'fin'`,
      [params.id]
    )
    if (!rowCount) return NextResponse.json({ error: 'Ya había terminado' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('DELETE /api/juegos/bingo/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
