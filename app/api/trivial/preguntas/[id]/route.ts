import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/**
 * Personal: activa o desactiva una pregunta. No se borran para no romper
 * partidas que ya la usan; una pregunta desactivada no sale en partidas nuevas.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  try {
    const body = await req.json().catch(() => ({}))
    if (typeof body.activa !== 'boolean') return NextResponse.json({ error: 'Datos' }, { status: 400 })
    await pool.query('UPDATE trivial_preguntas SET activa = $2 WHERE id = $1', [params.id, body.activa])
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/trivial/preguntas/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
