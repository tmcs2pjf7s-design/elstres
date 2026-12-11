import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { getSession, requireRole, isSessionPayload } from '@/lib/session'
import { estadoTrivial, mesaValida } from '@/lib/trivial'

export const dynamic = 'force-dynamic'

/** Estado del trivial. ?mesa=<id> añade los datos de esa mesa; con sesión de personal, también la respuesta correcta. */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req)
    const staff = !!session && (session.rol === 'admin' || session.rol === 'camarero')
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const estado = await estadoTrivial({ mesaId: mesa?.id ?? null, staff })
    return NextResponse.json({ ...estado, mesa })
  } catch (e) {
    console.error('GET /api/trivial failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Personal: crea una partida nueva con preguntas al azar del banco. */
export async function POST(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const body = await req.json().catch(() => ({}))
    const n = Math.min(30, Math.max(3, Number(body.preguntas) || 10))
    const segundos = Math.min(60, Math.max(10, Number(body.segundos) || 20))
    const { rows: ids } = await pool.query(
      'SELECT id FROM trivial_preguntas WHERE activa ORDER BY random() LIMIT $1', [n]
    )
    if (ids.length === 0) return NextResponse.json({ error: 'No hay preguntas activas' }, { status: 400 })
    const { rows } = await pool.query(
      `INSERT INTO trivial_partidas (preguntas, segundos, creada_por) VALUES ($1, $2, $3) RETURNING id`,
      [ids.map(r => r.id), segundos, session.nombre]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'Ya hay una partida en marcha' }, { status: 409 })
    }
    console.error('POST /api/trivial failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
