import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { limpiarTexto } from '@/lib/chat'
import { mesaValida, esPersonal, JUEGOS_MOSTRAR_HORAS } from '@/lib/juegos'

export const dynamic = 'force-dynamic'

/**
 * Encuesta en curso (o la última cerrada hace poco). Una mesa solo ve los
 * resultados después de votar, para no influir en el voto; el personal, siempre.
 */
export async function GET(req: NextRequest) {
  try {
    const staff = await esPersonal(req)
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const { rows } = await pool.query(
      `SELECT id, pregunta, opciones, estado FROM encuestas
        WHERE estado = 'abierta' OR closed_at > now() - make_interval(hours => $1)
        ORDER BY (estado = 'abierta') DESC, created_at DESC LIMIT 1`,
      [JUEGOS_MOSTRAR_HORAS]
    )
    const e = rows[0]
    if (!e) return NextResponse.json({ encuesta: null, mesa })

    let miVoto: number | null = null
    if (mesa) {
      const v = await pool.query('SELECT opcion FROM encuesta_votos WHERE encuesta_id = $1 AND mesa_id = $2', [e.id, mesa.id])
      miVoto = v.rows[0]?.opcion ?? null
    }
    let votos: number[] | null = null
    if (staff || miVoto !== null || e.estado === 'cerrada') {
      const r = await pool.query('SELECT opcion, count(*)::int AS n FROM encuesta_votos WHERE encuesta_id = $1 GROUP BY opcion', [e.id])
      votos = e.opciones.map(() => 0)
      for (const x of r.rows) votos![x.opcion] = x.n
    }
    return NextResponse.json({ encuesta: { ...e, votos }, miVoto, mesa })
  } catch (err) {
    console.error('GET /api/juegos/encuesta failed:', err)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Personal: lanza una encuesta (2 a 6 opciones). */
export async function POST(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const body = await req.json().catch(() => ({}))
    const pregunta = limpiarTexto(body.pregunta, 200)
    const opciones = Array.isArray(body.opciones)
      ? body.opciones.map((o: unknown) => limpiarTexto(o, 60)).filter(Boolean)
      : []
    if (!pregunta || opciones.length < 2 || opciones.length > 6) {
      return NextResponse.json({ error: 'Escribe la pregunta y entre 2 y 6 opciones' }, { status: 400 })
    }
    const { rows } = await pool.query(
      'INSERT INTO encuestas (pregunta, opciones, creada_por) VALUES ($1, $2, $3) RETURNING id',
      [pregunta, opciones, session.nombre]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'Ya hay una encuesta abierta: ciérrala antes' }, { status: 409 })
    }
    console.error('POST /api/juegos/encuesta failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
