import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { getSession } from '@/lib/session'
import {
  hashToken, hashIp, ipDe, limpiarTexto, contieneEnlace,
  CHAT_AUTOR_HEADER, CHAT_MAX_NOMBRE, PUBLICO_MAX_TEXTO, PUBLICO_VENTANA_HORAS,
  PUBLICO_MAX_RAFAGA, PUBLICO_RAFAGA_SEG,
  limpiarChatAntiguo,
} from '@/lib/chat'

export const dynamic = 'force-dynamic'

function autorHash(req: NextRequest): string | null {
  const t = req.headers.get(CHAT_AUTOR_HEADER)
  return t && /^[0-9a-f]{64}$/.test(t) ? hashToken(t) : null
}

/** Últimos mensajes visibles de la sala (24 h). `mio` marca los del propio navegador. */
export async function GET(req: NextRequest) {
  try {
    const yo = autorHash(req)
    const { rows } = await pool.query(
      `SELECT id, autor_nombre, es_staff, texto, created_at,
              (autor_hash IS NOT NULL AND autor_hash = $1) AS mio
         FROM (
           SELECT * FROM chat_publico
            WHERE oculto = false AND created_at > now() - make_interval(hours => $2)
            ORDER BY created_at DESC LIMIT 100
         ) t
        ORDER BY created_at ASC`,
      [yo, PUBLICO_VENTANA_HORAS]
    )
    return NextResponse.json(rows)
  } catch (e) {
    console.error('GET /api/chat/publico failed:', e)
    return NextResponse.json([], { status: 500 })
  }
}

/** Publica un mensaje: cliente (con su identificador) o personal (con sesión). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const texto = limpiarTexto(body.texto, PUBLICO_MAX_TEXTO)
    if (!texto) return NextResponse.json({ error: 'Mensaje vacío' }, { status: 400 })

    await limpiarChatAntiguo()
    const session = await getSession(req)
    const esStaff = !!session && (session.rol === 'admin' || session.rol === 'camarero') && body.comoStaff === true

    if (esStaff) {
      const { rows } = await pool.query(
        `INSERT INTO chat_publico (autor_nombre, es_staff, texto) VALUES ($1, true, $2)
         RETURNING id, autor_nombre, es_staff, texto, created_at, true AS mio`,
        [session!.nombre, texto]
      )
      return NextResponse.json(rows[0])
    }

    const yo = autorHash(req)
    const nombre = limpiarTexto(body.nombre, CHAT_MAX_NOMBRE)
    if (!yo || !nombre) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })
    if (contieneEnlace(texto)) {
      return NextResponse.json({ error: 'enlaces' }, { status: 422 })
    }

    const ip = hashIp(ipDe(req.headers))
    const recientes = await pool.query(
      `SELECT count(*)::int AS n FROM chat_publico
        WHERE (autor_hash = $1 OR ip_hash = $2) AND created_at > now() - make_interval(secs => $3)`,
      [yo, ip, PUBLICO_RAFAGA_SEG]
    )
    if (recientes.rows[0].n >= PUBLICO_MAX_RAFAGA) {
      return NextResponse.json({ error: 'rapido' }, { status: 429 })
    }

    const { rows } = await pool.query(
      `INSERT INTO chat_publico (autor_nombre, autor_hash, ip_hash, texto) VALUES ($1, $2, $3, $4)
       RETURNING id, autor_nombre, es_staff, texto, created_at, true AS mio`,
      [nombre, yo, ip, texto]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    console.error('POST /api/chat/publico failed:', e)
    return NextResponse.json({ error: 'Error al enviar' }, { status: 500 })
  }
}
