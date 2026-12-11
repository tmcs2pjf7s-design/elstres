import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Personal: oculta un mensaje de la sala pública (moderación) y borra su foto si la tiene. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
  try {
    await pool.query('UPDATE chat_publico SET oculto = true, foto = NULL WHERE id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('DELETE /api/chat/publico/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Personal: aprueba un mensaje con foto pendiente de revisión, que pasa a verse en la sala. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
  try {
    const { rowCount } = await pool.query(
      'UPDATE chat_publico SET pendiente = false WHERE id = $1 AND oculto = false',
      [params.id]
    )
    if (!rowCount) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/chat/publico/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
