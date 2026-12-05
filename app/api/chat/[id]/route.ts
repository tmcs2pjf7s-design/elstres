import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { getSession, requireRole, isSessionPayload, SessionPayload } from '@/lib/session'
import {
  tokenValido, limpiarTexto, UUID_RE,
  CHAT_TOKEN_HEADER, CHAT_MAX_TEXTO, CHAT_MAX_POR_MINUTO,
} from '@/lib/chat'

export const dynamic = 'force-dynamic'

type Quien = { tipo: 'cliente' } | { tipo: 'staff'; session: SessionPayload }

/**
 * Identifica quién llama: el cliente dueño de la conversación (cabecera con
 * su token) o alguien del personal con sesión de admin/camarero.
 */
async function identificar(req: NextRequest, id: string): Promise<Quien | null> {
  const token = req.headers.get(CHAT_TOKEN_HEADER)
  if (token) return (await tokenValido(id, token)) ? { tipo: 'cliente' } : null
  const session = await getSession(req)
  if (session && (session.rol === 'admin' || session.rol === 'camarero')) return { tipo: 'staff', session }
  return null
}

const noAutorizado = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 })

/** Conversación + mensajes. Si lo abre el personal, la marca como leída. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!UUID_RE.test(params.id)) return noAutorizado()
  try {
    const quien = await identificar(req, params.id)
    if (!quien) return noAutorizado()

    const conv = await pool.query(
      'SELECT id, nombre, estado, created_at FROM chat_conversaciones WHERE id = $1',
      [params.id]
    )
    if (!conv.rows[0]) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })

    const { rows: mensajes } = await pool.query(
      `SELECT id, autor, staff_nombre, texto, created_at FROM (
         SELECT * FROM chat_mensajes WHERE conversacion_id = $1
          ORDER BY created_at DESC LIMIT 200
       ) t ORDER BY created_at ASC`,
      [params.id]
    )

    if (quien.tipo === 'staff') {
      await pool.query('UPDATE chat_conversaciones SET leido_staff_at = now() WHERE id = $1', [params.id])
    }
    return NextResponse.json({ ...conv.rows[0], mensajes })
  } catch (e) {
    console.error('GET /api/chat/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

/** Envía un mensaje (cliente con token o personal con sesión). */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!UUID_RE.test(params.id)) return noAutorizado()
  try {
    const quien = await identificar(req, params.id)
    if (!quien) return noAutorizado()

    const body = await req.json().catch(() => ({}))
    const texto = limpiarTexto(body.texto, CHAT_MAX_TEXTO)
    if (!texto) return NextResponse.json({ error: 'Mensaje vacío' }, { status: 400 })

    const conv = await pool.query('SELECT estado FROM chat_conversaciones WHERE id = $1', [params.id])
    if (!conv.rows[0]) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })

    if (quien.tipo === 'cliente') {
      if (conv.rows[0].estado === 'cerrada') {
        return NextResponse.json({ error: 'Conversación cerrada' }, { status: 409 })
      }
      const recientes = await pool.query(
        `SELECT count(*)::int AS n FROM chat_mensajes
          WHERE conversacion_id = $1 AND autor = 'cliente' AND created_at > now() - interval '1 minute'`,
        [params.id]
      )
      if (recientes.rows[0].n >= CHAT_MAX_POR_MINUTO) {
        return NextResponse.json({ error: 'Demasiados mensajes, espera un momento' }, { status: 429 })
      }
      const { rows } = await pool.query(
        `INSERT INTO chat_mensajes (conversacion_id, autor, texto) VALUES ($1, 'cliente', $2)
         RETURNING id, autor, staff_nombre, texto, created_at`,
        [params.id, texto]
      )
      await pool.query(
        'UPDATE chat_conversaciones SET ultimo_mensaje_at = now(), ultimo_cliente_at = now() WHERE id = $1',
        [params.id]
      )
      return NextResponse.json(rows[0])
    }

    // Personal: responder reabre la conversación si estaba cerrada.
    const { rows } = await pool.query(
      `INSERT INTO chat_mensajes (conversacion_id, autor, staff_nombre, texto) VALUES ($1, 'staff', $2, $3)
       RETURNING id, autor, staff_nombre, texto, created_at`,
      [params.id, quien.session.nombre, texto]
    )
    await pool.query(
      `UPDATE chat_conversaciones SET ultimo_mensaje_at = now(), leido_staff_at = now(), estado = 'abierta' WHERE id = $1`,
      [params.id]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    console.error('POST /api/chat/[id] failed:', e)
    return NextResponse.json({ error: 'Error al enviar' }, { status: 500 })
  }
}

/** Personal: cerrar o reabrir una conversación. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
  try {
    const { estado } = await req.json().catch(() => ({}))
    if (estado !== 'abierta' && estado !== 'cerrada') {
      return NextResponse.json({ error: 'Estado no válido' }, { status: 400 })
    }
    await pool.query('UPDATE chat_conversaciones SET estado = $1 WHERE id = $2', [estado, params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/chat/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
