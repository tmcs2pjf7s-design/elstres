import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { getSession } from '@/lib/session'
import { UUID_RE, PUBLICO_FOTO_HORAS } from '@/lib/chat'

export const dynamic = 'force-dynamic'

/**
 * Sirve la foto de un mensaje de la sala pública. Las aprobadas son públicas;
 * las pendientes de revisión solo las ve el personal.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const noEncontrada = () => new NextResponse(null, { status: 404 })
  if (!UUID_RE.test(params.id)) return noEncontrada()
  try {
    const { rows } = await pool.query(
      `SELECT foto, pendiente FROM chat_publico
        WHERE id = $1 AND oculto = false AND foto IS NOT NULL
          AND created_at > now() - make_interval(hours => $2)`,
      [params.id, PUBLICO_FOTO_HORAS]
    )
    const fila = rows[0]
    if (!fila) return noEncontrada()
    if (fila.pendiente) {
      const session = await getSession(req)
      if (!session || (session.rol !== 'admin' && session.rol !== 'camarero')) return noEncontrada()
    }
    return new NextResponse(new Uint8Array(fila.foto), {
      headers: {
        'Content-Type': 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (e) {
    console.error('GET /api/chat/publico/[id]/foto failed:', e)
    return new NextResponse(null, { status: 500 })
  }
}
