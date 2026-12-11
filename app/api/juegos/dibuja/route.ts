import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { mesaValida } from '@/lib/juegos'
import { PALABRAS } from '@/lib/dibujaPalabras'
import {
  partidaDibuja, faseDe, DIBUJA_ESPERA_SEG, DIBUJA_SEGUNDOS, DIBUJA_REVELAR_SEG,
  DIBUJA_MIN_MESAS, DIBUJA_PUNTOS_DIBUJANTE,
} from '@/lib/dibuja'

export const dynamic = 'force-dynamic'

/**
 * Estado de "Dibuja y adivina" para una mesa. La palabra solo se envía a la
 * mesa que dibuja mientras dibuja, y a todas cuando acaba la ronda.
 */
export async function GET(req: NextRequest) {
  try {
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const p = await partidaDibuja()
    if (!p) return NextResponse.json({ mesa, partida: null, minMesas: DIBUJA_MIN_MESAS })

    const fase = faseDe(p)
    const { rows: equipos } = await pool.query(
      `SELECT e.mesa_id, m.numero, m.tipo FROM dibuja_equipos e JOIN mesas m ON m.id = e.mesa_id
        WHERE e.partida_id = $1 ORDER BY m.numero`,
      [p.id]
    )
    const { rows: aciertos } = await pool.query(
      'SELECT ronda, mesa_id, puntos FROM dibuja_intentos WHERE partida_id = $1 AND acierto', [p.id]
    )
    const puntos = new Map<string, number>()
    for (const a of aciertos) {
      puntos.set(a.mesa_id, (puntos.get(a.mesa_id) ?? 0) + a.puntos)
      const dibujante = p.orden?.[a.ronda]
      if (dibujante) puntos.set(dibujante, (puntos.get(dibujante) ?? 0) + DIBUJA_PUNTOS_DIBUJANTE)
    }
    const dibujanteId = p.orden?.[p.ronda] ?? null
    const aciertanAhora = new Set(aciertos.filter(a => a.ronda === p.ronda).map(a => a.mesa_id))
    const soyDibujante = !!mesa && mesa.id === dibujanteId
    const indice = p.palabras?.[p.ronda]
    const verPalabra = indice !== undefined && ((fase === 'dibujando' && soyDibujante) || fase === 'revelando' || fase === 'fin')

    const { rows: intentos } = p.estado === 'jugando' ? await pool.query(
      `SELECT * FROM (
         SELECT i.id, i.mesa_id, m.numero, m.tipo, i.texto, i.acierto
           FROM dibuja_intentos i JOIN mesas m ON m.id = i.mesa_id
          WHERE i.partida_id = $1 AND i.ronda = $2
          ORDER BY i.id DESC LIMIT 25
       ) t ORDER BY id`,
      [p.id, p.ronda]
    ) : { rows: [] }

    const dibujante = equipos.find(e => e.mesa_id === dibujanteId)
    return NextResponse.json({
      mesa,
      minMesas: DIBUJA_MIN_MESAS,
      partida: {
        id: p.id,
        fase,
        cancelada: p.cancelada,
        empiezaEnMs: fase === 'espera' ? Math.max(0, -p.desde_empieza) : 0,
        ronda: p.ronda,
        totalRondas: p.orden?.length ?? 0,
        restanteMs: fase === 'dibujando' ? Math.max(0, p.segundos * 1000 - (p.transcurrido ?? 0)) : 0,
        siguienteEnMs: fase === 'revelando' ? Math.max(0, DIBUJA_REVELAR_SEG * 1000 - (p.desde_fin ?? 0)) : 0,
        dibujante: dibujante ? { numero: dibujante.numero, tipo: dibujante.tipo } : null,
        soyDibujante,
        palabra: verPalabra ? PALABRAS[indice!] : null,
        apuntada: !!mesa && equipos.some(e => e.mesa_id === mesa.id),
        yoAcerte: !!mesa && aciertanAhora.has(mesa.id),
        equipos: equipos
          .map(e => ({
            numero: e.numero, tipo: e.tipo, puntos: puntos.get(e.mesa_id) ?? 0,
            acertado: aciertanAhora.has(e.mesa_id), dibuja: e.mesa_id === dibujanteId,
            yo: !!mesa && e.mesa_id === mesa.id,
          }))
          .sort((a, b) => b.puntos - a.puntos || a.numero - b.numero),
        intentos: intentos.map(i => ({
          id: Number(i.id), numero: i.numero, tipo: i.tipo, acierto: i.acierto,
          // El texto de un acierto no se enseña (revelaría la palabra).
          texto: i.acierto ? null : i.texto,
          yo: !!mesa && i.mesa_id === mesa.id,
        })),
      },
    })
  } catch (e) {
    console.error('GET /api/juegos/dibuja failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Una mesa abre una partida (si no hay ninguna) o se apunta a la que hay; con la partida empezada entra a adivinar. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    if (!mesa) return NextResponse.json({ error: 'mesa' }, { status: 400 })

    let p = await partidaDibuja()
    if (!p || p.estado === 'fin') {
      // Limpieza: las partidas de días anteriores se borran (con sus trazos e intentos).
      await pool.query(`DELETE FROM dibuja_partidas WHERE created_at < now() - interval '1 day'`)
      try {
        await pool.query(
          `INSERT INTO dibuja_partidas (empieza_at, segundos) VALUES (now() + make_interval(secs => $1), $2)`,
          [DIBUJA_ESPERA_SEG, DIBUJA_SEGUNDOS]
        )
      } catch (e) {
        if ((e as { code?: string }).code !== '23505') throw e // otra mesa la abrió a la vez
      }
      p = await partidaDibuja()
      if (!p || p.estado === 'fin') return NextResponse.json({ error: 'Error' }, { status: 500 })
    }
    await pool.query(
      'INSERT INTO dibuja_equipos (partida_id, mesa_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.id, mesa.id]
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('POST /api/juegos/dibuja failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
