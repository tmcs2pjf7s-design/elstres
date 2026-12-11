import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { limpiarTexto, contieneEnlace } from '@/lib/chat'
import { mesaValida } from '@/lib/juegos'
import { esAcierto, casiAcierto } from '@/lib/dibujaPalabras'
import { partidaDibuja, faseDe, puntosAcierto } from '@/lib/dibuja'

export const dynamic = 'force-dynamic'

/** Intento de una mesa. Se ve en la partida salvo que acierte (entonces solo se dice que ha acertado). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    const texto = limpiarTexto(body.texto, 40)
    if (!mesa || !texto) return NextResponse.json({ error: 'datos' }, { status: 400 })
    if (contieneEnlace(texto)) return NextResponse.json({ error: 'enlaces' }, { status: 422 })

    const p = await partidaDibuja()
    if (!p || faseDe(p) !== 'dibujando') return NextResponse.json({ error: 'cerrada' }, { status: 409 })
    if (p.orden?.[p.ronda] === mesa.id) return NextResponse.json({ error: 'dibujas' }, { status: 409 })

    const { rows } = await pool.query(
      `SELECT (SELECT 1 FROM dibuja_equipos WHERE partida_id = $1 AND mesa_id = $2) AS apuntada,
              (SELECT 1 FROM dibuja_intentos WHERE partida_id = $1 AND ronda = $3 AND mesa_id = $2 AND acierto) AS acerto,
              (SELECT 1 FROM dibuja_intentos WHERE partida_id = $1 AND ronda = $3 AND mesa_id = $2
                  AND created_at > now() - interval '1200 milliseconds') AS reciente`,
      [p.id, mesa.id, p.ronda]
    )
    if (!rows[0].apuntada) return NextResponse.json({ error: 'no_apuntada' }, { status: 409 })
    if (rows[0].acerto) return NextResponse.json({ error: 'ya' }, { status: 409 })
    if (rows[0].reciente) return NextResponse.json({ error: 'rapido' }, { status: 429 })

    const indice = p.palabras![p.ronda]
    const acierto = esAcierto(texto, indice)
    try {
      await pool.query(
        `INSERT INTO dibuja_intentos (partida_id, ronda, mesa_id, texto, acierto, puntos) VALUES ($1, $2, $3, $4, $5, $6)`,
        [p.id, p.ronda, mesa.id, texto, acierto, acierto ? puntosAcierto(p.transcurrido ?? 0, p.segundos) : 0]
      )
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return NextResponse.json({ error: 'ya' }, { status: 409 })
      throw e
    }
    return NextResponse.json({ acierto, casi: !acierto && casiAcierto(texto, indice) })
  } catch (e) {
    console.error('POST /api/juegos/dibuja/adivinar failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
