import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { limpiarTexto } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Personal: banco de preguntas del trivial. */
export async function GET(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const { rows } = await pool.query(
      'SELECT id, categoria, pregunta, opciones, correcta, activa FROM trivial_preguntas ORDER BY categoria, created_at'
    )
    return NextResponse.json(rows)
  } catch (e) {
    console.error('GET /api/trivial/preguntas failed:', e)
    return NextResponse.json([], { status: 500 })
  }
}

/** Personal: añade una pregunta (2 a 4 opciones; `correcta` es el índice de la buena). */
export async function POST(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const body = await req.json().catch(() => ({}))
    const pregunta = limpiarTexto(body.pregunta, 200)
    const categoria = limpiarTexto(body.categoria, 40) || 'General'
    const opciones = Array.isArray(body.opciones)
      ? body.opciones.map((o: unknown) => limpiarTexto(o, 80)).filter(Boolean)
      : []
    const correcta = Number(body.correcta)
    if (!pregunta || opciones.length < 2 || opciones.length > 4 || !Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) {
      return NextResponse.json({ error: 'Escribe la pregunta, entre 2 y 4 opciones y marca la correcta' }, { status: 400 })
    }
    const { rows } = await pool.query(
      `INSERT INTO trivial_preguntas (categoria, pregunta, opciones, correcta) VALUES ($1, $2, $3, $4)
       RETURNING id, categoria, pregunta, opciones, correcta, activa`,
      [categoria, pregunta, opciones, correcta]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    console.error('POST /api/trivial/preguntas failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
