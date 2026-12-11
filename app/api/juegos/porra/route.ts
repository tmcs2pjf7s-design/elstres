import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { limpiarTexto } from '@/lib/chat'
import { mesaValida, esPersonal, puntosPorra, JUEGOS_MOSTRAR_HORAS } from '@/lib/juegos'

export const dynamic = 'force-dynamic'

/**
 * Porra en curso (o la última resuelta hace poco). Mientras está abierta, cada
 * mesa solo ve su apuesta y cuántas mesas han apostado; al cerrarse se ven
 * todas, y al resolverse, los puntos (3 exacto, 1 ganador o empate).
 */
export async function GET(req: NextRequest) {
  try {
    const staff = await esPersonal(req)
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const { rows } = await pool.query(
      `SELECT id, local, visitante, estado, goles_local, goles_visitante FROM porras
        WHERE estado <> 'resuelta' OR resuelta_at > now() - make_interval(hours => $1)
        ORDER BY (estado <> 'resuelta') DESC, created_at DESC LIMIT 1`,
      [JUEGOS_MOSTRAR_HORAS]
    )
    const p = rows[0]
    if (!p) return NextResponse.json({ porra: null, mesa })

    const { rows: apuestas } = await pool.query(
      `SELECT a.mesa_id, m.numero, m.tipo, a.goles_local, a.goles_visitante
         FROM porra_apuestas a JOIN mesas m ON m.id = a.mesa_id
        WHERE a.porra_id = $1 ORDER BY m.numero`,
      [p.id]
    )
    const mia = mesa ? apuestas.find(a => a.mesa_id === mesa.id) ?? null : null
    const verTodas = staff || p.estado !== 'abierta'
    const real = p.estado === 'resuelta' ? { l: p.goles_local, v: p.goles_visitante } : null
    const lista = verTodas
      ? apuestas
          .map(a => ({
            numero: a.numero, tipo: a.tipo, goles_local: a.goles_local, goles_visitante: a.goles_visitante,
            mia: !!mesa && a.mesa_id === mesa.id,
            puntos: real ? puntosPorra({ l: a.goles_local, v: a.goles_visitante }, real) : null,
          }))
          .sort((a, b) => (b.puntos ?? 0) - (a.puntos ?? 0) || a.numero - b.numero)
      : null
    return NextResponse.json({
      porra: { ...p, total: apuestas.length, apuestas: lista },
      miApuesta: mia ? { goles_local: mia.goles_local, goles_visitante: mia.goles_visitante } : null,
      mesa,
    })
  } catch (e) {
    console.error('GET /api/juegos/porra failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Personal: crea una porra para un partido. */
export async function POST(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const body = await req.json().catch(() => ({}))
    const local = limpiarTexto(body.local, 40)
    const visitante = limpiarTexto(body.visitante, 40)
    if (!local || !visitante) return NextResponse.json({ error: 'Escribe los dos equipos' }, { status: 400 })
    const { rows } = await pool.query(
      'INSERT INTO porras (local, visitante, creada_por) VALUES ($1, $2, $3) RETURNING id',
      [local, visitante, session.nombre]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'Ya hay una porra en marcha: resuélvela antes' }, { status: 409 })
    }
    console.error('POST /api/juegos/porra failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
