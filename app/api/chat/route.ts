import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { nuevoToken, limpiarTexto, CHAT_MAX_NOMBRE, CHAT_MAX_TEXTO, limpiarChatAntiguo } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/** Personal: lista de conversaciones con su último mensaje y si hay mensajes sin leer. */
export async function GET(req: NextRequest) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  try {
    const estado = new URL(req.url).searchParams.get('estado') === 'cerrada' ? 'cerrada' : 'abierta'
    const { rows } = await pool.query(
      `SELECT c.id, c.nombre, c.estado, c.ultimo_mensaje_at, c.created_at,
              (c.leido_staff_at IS NULL OR c.ultimo_cliente_at > c.leido_staff_at) AS no_leido,
              m.texto AS ultimo_texto, m.autor AS ultimo_autor
         FROM chat_conversaciones c
         LEFT JOIN LATERAL (
           SELECT texto, autor FROM chat_mensajes
            WHERE conversacion_id = c.id ORDER BY created_at DESC LIMIT 1
         ) m ON true
        WHERE c.estado = $1
        ORDER BY c.ultimo_mensaje_at DESC
        LIMIT 100`,
      [estado]
    )
    return NextResponse.json(rows)
  } catch (e) {
    console.error('GET /api/chat failed:', e)
    return NextResponse.json([], { status: 500 })
  }
}

/** Cliente: abre una conversación nueva con su primer mensaje. Devuelve el token secreto. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const nombre = limpiarTexto(body.nombre, CHAT_MAX_NOMBRE)
    const texto = limpiarTexto(body.texto, CHAT_MAX_TEXTO)
    if (!nombre || !texto) {
      return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })
    }
    await limpiarChatAntiguo()
    const { token, hash } = nuevoToken()
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows } = await client.query(
        `INSERT INTO chat_conversaciones (nombre, token_hash) VALUES ($1, $2) RETURNING id`,
        [nombre, hash]
      )
      const id = rows[0].id
      await client.query(
        `INSERT INTO chat_mensajes (conversacion_id, autor, texto) VALUES ($1, 'cliente', $2)`,
        [id, texto]
      )
      await client.query('COMMIT')
      return NextResponse.json({ id, token })
    } catch (e) {
      await client.query('ROLLBACK')
      throw e
    } finally {
      client.release()
    }
  } catch (e) {
    console.error('POST /api/chat failed:', e)
    return NextResponse.json({ error: 'Error al abrir el chat' }, { status: 500 })
  }
}
