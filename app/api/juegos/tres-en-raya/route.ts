import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { UUID_RE } from '@/lib/chat'
import { mesaValida, caducarTres, resultadoTres } from '@/lib/juegos'

export const dynamic = 'force-dynamic'

const VER_FIN_MIN = 3

interface Fila {
  id: string; mesa_x: string; mesa_o: string | null; tablero: string; turno: 'X' | 'O'
  estado: 'esperando' | 'jugando' | 'fin'; ganador: 'X' | 'O' | 'E' | 'A' | null
  num_x: number; tipo_x: string; num_o: number | null; tipo_o: string | null
}

const SELECT = `SELECT t.id, t.mesa_x, t.mesa_o, t.tablero, t.turno, t.estado, t.ganador,
                       mx.numero AS num_x, mx.tipo AS tipo_x, mo.numero AS num_o, mo.tipo AS tipo_o
                  FROM tres_en_raya t
                  JOIN mesas mx ON mx.id = t.mesa_x
                  LEFT JOIN mesas mo ON mo.id = t.mesa_o`

/** Partida de la mesa vista por ella (sin los identificadores de las mesas). */
function vista(t: Fila, mesaId: string) {
  return {
    id: t.id,
    tablero: t.tablero,
    turno: t.turno,
    estado: t.estado,
    ganador: t.ganador,
    yo: t.mesa_x === mesaId ? 'X' : 'O',
    x: { numero: t.num_x, tipo: t.tipo_x },
    o: t.num_o === null ? null : { numero: t.num_o, tipo: t.tipo_o },
  }
}

async function partidaDe(mesaId: string): Promise<Fila | null> {
  const { rows } = await pool.query(
    `${SELECT} WHERE (t.mesa_x = $1 OR t.mesa_o = $1)
        AND (t.estado <> 'fin' OR t.updated_at > now() - make_interval(mins => $2))
      ORDER BY (t.estado <> 'fin') DESC, t.updated_at DESC LIMIT 1`,
    [mesaId, VER_FIN_MIN]
  )
  return rows[0] ?? null
}

/** La partida de mi mesa y los retos abiertos de otras mesas. */
export async function GET(req: NextRequest) {
  try {
    await caducarTres()
    const mesa = await mesaValida(req.nextUrl.searchParams.get('mesa'))
    const { rows: abiertas } = await pool.query(
      `SELECT t.id, m.numero, m.tipo FROM tres_en_raya t JOIN mesas m ON m.id = t.mesa_x
        WHERE t.estado = 'esperando' AND ($1::uuid IS NULL OR t.mesa_x <> $1)
        ORDER BY t.created_at`,
      [mesa?.id ?? null]
    )
    const mia = mesa ? await partidaDe(mesa.id) : null
    return NextResponse.json({ mesa, partida: mia && mesa ? vista(mia, mesa.id) : null, retos: abiertas })
  } catch (e) {
    console.error('GET /api/juegos/tres-en-raya failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Acciones de una mesa: crear reto, aceptar reto, mover o abandonar. */
export async function POST(req: NextRequest) {
  const client = await pool.connect()
  try {
    const body = await req.json().catch(() => ({}))
    const mesa = await mesaValida(body.mesa)
    if (!mesa) return NextResponse.json({ error: 'mesa' }, { status: 400 })
    if (body.id !== undefined && (typeof body.id !== 'string' || !UUID_RE.test(body.id))) {
      return NextResponse.json({ error: 'datos' }, { status: 400 })
    }
    await caducarTres()
    const activa = async () => (await client.query(
      `SELECT 1 FROM tres_en_raya WHERE (mesa_x = $1 OR mesa_o = $1) AND estado <> 'fin'`, [mesa.id]
    )).rowCount

    if (body.accion === 'crear') {
      if (await activa()) return NextResponse.json({ error: 'ocupada' }, { status: 409 })
      await client.query('INSERT INTO tres_en_raya (mesa_x) VALUES ($1)', [mesa.id])
      return NextResponse.json({ ok: true })
    }

    if (body.accion === 'aceptar') {
      if (await activa()) return NextResponse.json({ error: 'ocupada' }, { status: 409 })
      const { rowCount } = await client.query(
        `UPDATE tres_en_raya SET mesa_o = $2, estado = 'jugando', updated_at = now()
          WHERE id = $1 AND estado = 'esperando' AND mesa_x <> $2`,
        [body.id, mesa.id]
      )
      if (!rowCount) return NextResponse.json({ error: 'no_disponible' }, { status: 409 })
      return NextResponse.json({ ok: true })
    }

    if (body.accion === 'mover' || body.accion === 'abandonar') {
      await client.query('BEGIN')
      const { rows } = await client.query(
        `SELECT * FROM tres_en_raya WHERE id = $1 AND (mesa_x = $2 OR mesa_o = $2) AND estado <> 'fin' FOR UPDATE`,
        [body.id, mesa.id]
      )
      const t = rows[0]
      if (!t) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'no_disponible' }, { status: 409 }) }
      const yo = t.mesa_x === mesa.id ? 'X' : 'O'

      if (body.accion === 'abandonar') {
        // Un reto sin rival se cancela; una partida empezada la gana el rival.
        const ganador = t.estado === 'esperando' ? 'A' : yo === 'X' ? 'O' : 'X'
        await client.query(`UPDATE tres_en_raya SET estado = 'fin', ganador = $2, updated_at = now() WHERE id = $1`, [t.id, ganador])
        await client.query('COMMIT')
        return NextResponse.json({ ok: true })
      }

      const casilla = Number(body.casilla)
      if (t.estado !== 'jugando' || t.turno !== yo) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'turno' }, { status: 409 }) }
      if (!Number.isInteger(casilla) || casilla < 0 || casilla > 8 || t.tablero[casilla] !== '-') {
        await client.query('ROLLBACK'); return NextResponse.json({ error: 'casilla' }, { status: 400 })
      }
      const tablero = t.tablero.slice(0, casilla) + yo + t.tablero.slice(casilla + 1)
      const fin = resultadoTres(tablero)
      await client.query(
        `UPDATE tres_en_raya SET tablero = $2, turno = $3, estado = $4, ganador = $5, updated_at = now() WHERE id = $1`,
        [t.id, tablero, yo === 'X' ? 'O' : 'X', fin ? 'fin' : 'jugando', fin]
      )
      await client.query('COMMIT')
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'accion' }, { status: 400 })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('POST /api/juegos/tres-en-raya failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  } finally {
    client.release()
  }
}
