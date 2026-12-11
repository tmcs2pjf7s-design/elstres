import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { UUID_RE } from '@/lib/chat'
import { mesaValida } from '@/lib/juegos'
import { partidaDibuja, faseDe } from '@/lib/dibuja'

export const dynamic = 'force-dynamic'

const MAX_POR_RONDA = 4000
const MAX_SEGMENTOS = 30
const MAX_COORDS = 400

/** Trazos de una ronda posteriores a `desde` (id del último recibido). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const partida = sp.get('partida') ?? ''
  const ronda = Number(sp.get('ronda'))
  const desde = Number(sp.get('desde') ?? 0)
  if (!UUID_RE.test(partida) || !Number.isInteger(ronda) || !Number.isFinite(desde)) {
    return NextResponse.json({ error: 'datos' }, { status: 400 })
  }
  try {
    const { rows } = await pool.query(
      `SELECT id, datos FROM dibuja_trazos WHERE partida_id = $1 AND ronda = $2 AND id > $3 ORDER BY id LIMIT 500`,
      [partida, ronda, desde]
    )
    return NextResponse.json(rows.map(r => ({ id: Number(r.id), d: r.datos })))
  } catch (e) {
    console.error('GET /api/juegos/dibuja/trazos failed:', e)
    return NextResponse.json([], { status: 500 })
  }
}

type Segmento = { c: number; w: number; p: number[] }

function segmentoValido(s: unknown): s is Segmento {
  if (!s || typeof s !== 'object') return false
  const { c, w, p } = s as Segmento
  return Number.isInteger(c) && c >= 0 && c <= 7
    && Number.isInteger(w) && w >= 0 && w <= 2
    && Array.isArray(p) && p.length >= 2 && p.length <= MAX_COORDS && p.length % 2 === 0
    && p.every(n => Number.isInteger(n) && n >= 0 && n <= 1000)
}

/** La mesa que dibuja envía trazos nuevos (o borra el lienzo). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    if (!mesa) return NextResponse.json({ error: 'mesa' }, { status: 400 })
    const p = await partidaDibuja()
    if (!p || faseDe(p) !== 'dibujando' || p.orden?.[p.ronda] !== mesa.id || body.ronda !== p.ronda) {
      return NextResponse.json({ error: 'no_dibujas' }, { status: 409 })
    }
    if (body.borrar === true) {
      await pool.query('INSERT INTO dibuja_trazos (partida_id, ronda, datos) VALUES ($1, $2, NULL)', [p.id, p.ronda])
      return NextResponse.json({ ok: true })
    }
    const segs: unknown[] = Array.isArray(body.trazos) ? body.trazos : []
    if (!segs.length || segs.length > MAX_SEGMENTOS || !segs.every(segmentoValido)) {
      return NextResponse.json({ error: 'datos' }, { status: 400 })
    }
    const { rows } = await pool.query(
      'SELECT count(*)::int AS n FROM dibuja_trazos WHERE partida_id = $1 AND ronda = $2', [p.id, p.ronda]
    )
    if (rows[0].n + segs.length > MAX_POR_RONDA) return NextResponse.json({ error: 'lleno' }, { status: 429 })
    await pool.query(
      `INSERT INTO dibuja_trazos (partida_id, ronda, datos) SELECT $1, $2, x FROM unnest($3::jsonb[]) AS x`,
      [p.id, p.ronda, (segs as Segmento[]).map(s => JSON.stringify({ c: s.c, w: s.w, p: s.p }))]
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('POST /api/juegos/dibuja/trazos failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
