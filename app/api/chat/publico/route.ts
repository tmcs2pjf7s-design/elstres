import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { getSession } from '@/lib/session'
import {
  hashToken, hashIp, ipDe, limpiarTexto, contieneEnlace, limpiarJpeg,
  CHAT_AUTOR_HEADER, CHAT_MAX_NOMBRE, PUBLICO_MAX_TEXTO, PUBLICO_VENTANA_HORAS,
  PUBLICO_MAX_RAFAGA, PUBLICO_RAFAGA_SEG,
  PUBLICO_FOTO_MAX_BYTES, PUBLICO_MAX_FOTOS, PUBLICO_FOTOS_VENTANA_MIN,
  limpiarChatAntiguo,
} from '@/lib/chat'

export const dynamic = 'force-dynamic'

const COLUMNAS = `id, autor_nombre, es_staff, texto, created_at, pendiente,
                  (foto IS NOT NULL) AS tiene_foto`

function autorHash(req: NextRequest): string | null {
  const t = req.headers.get(CHAT_AUTOR_HEADER)
  return t && /^[0-9a-f]{64}$/.test(t) ? hashToken(t) : null
}

async function esPersonal(req: NextRequest): Promise<boolean> {
  const session = await getSession(req)
  return !!session && (session.rol === 'admin' || session.rol === 'camarero')
}

/**
 * Últimos mensajes visibles de la sala (24 h). `mio` marca los del propio
 * navegador. Los mensajes pendientes de revisión solo los ven su autor y el personal.
 */
export async function GET(req: NextRequest) {
  try {
    const yo = autorHash(req)
    const staff = await esPersonal(req)
    const { rows } = await pool.query(
      `SELECT ${COLUMNAS}, (autor_hash IS NOT NULL AND autor_hash = $1) AS mio
         FROM (
           SELECT * FROM chat_publico
            WHERE oculto = false AND created_at > now() - make_interval(hours => $2)
              AND (pendiente = false OR $3 OR (autor_hash IS NOT NULL AND autor_hash = $1))
            ORDER BY created_at DESC LIMIT 100
         ) t
        ORDER BY created_at ASC`,
      [yo, PUBLICO_VENTANA_HORAS, staff]
    )
    return NextResponse.json(rows)
  } catch (e) {
    console.error('GET /api/chat/publico failed:', e)
    return NextResponse.json([], { status: 500 })
  }
}

/**
 * Publica un mensaje: cliente (con su identificador) o personal (con sesión).
 * Los clientes pueden adjuntar una foto enviando multipart/form-data; ese
 * mensaje queda pendiente hasta que el personal lo apruebe.
 */
export async function POST(req: NextRequest) {
  try {
    const multipart = (req.headers.get('content-type') ?? '').startsWith('multipart/form-data')
    let body: Record<string, unknown> = {}
    let archivo: Blob | null = null
    if (multipart) {
      const form = await req.formData().catch(() => null)
      if (!form) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })
      body = { nombre: form.get('nombre'), texto: form.get('texto') }
      const f = form.get('foto')
      // Blob y no File: File no es global en Node 18.
      archivo = f instanceof Blob && f.size > 0 ? f : null
    } else {
      body = await req.json().catch(() => ({}))
    }

    const texto = limpiarTexto(body.texto, PUBLICO_MAX_TEXTO)
    if (!texto && !archivo) return NextResponse.json({ error: 'Mensaje vacío' }, { status: 400 })

    await limpiarChatAntiguo()
    const session = await getSession(req)
    const esStaff = !archivo && !!session && (session.rol === 'admin' || session.rol === 'camarero') && body.comoStaff === true

    if (esStaff) {
      const { rows } = await pool.query(
        `INSERT INTO chat_publico (autor_nombre, es_staff, texto) VALUES ($1, true, $2)
         RETURNING ${COLUMNAS}, true AS mio`,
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

    let foto: Buffer | null = null
    if (archivo) {
      if (archivo.size > PUBLICO_FOTO_MAX_BYTES) return NextResponse.json({ error: 'grande' }, { status: 413 })
      foto = limpiarJpeg(Buffer.from(await archivo.arrayBuffer()))
      if (!foto) return NextResponse.json({ error: 'formato' }, { status: 415 })
    }

    const ip = hashIp(ipDe(req.headers))
    const recientes = await pool.query(
      `SELECT count(*) FILTER (WHERE created_at > now() - make_interval(secs => $3))::int AS n,
              count(*) FILTER (WHERE foto IS NOT NULL AND created_at > now() - make_interval(mins => $4))::int AS fotos
         FROM chat_publico
        WHERE (autor_hash = $1 OR ip_hash = $2)
          AND created_at > now() - make_interval(mins => $4)`,
      [yo, ip, PUBLICO_RAFAGA_SEG, PUBLICO_FOTOS_VENTANA_MIN]
    )
    if (recientes.rows[0].n >= PUBLICO_MAX_RAFAGA) {
      return NextResponse.json({ error: 'rapido' }, { status: 429 })
    }
    if (foto && recientes.rows[0].fotos >= PUBLICO_MAX_FOTOS) {
      return NextResponse.json({ error: 'fotos' }, { status: 429 })
    }

    const { rows } = await pool.query(
      `INSERT INTO chat_publico (autor_nombre, autor_hash, ip_hash, texto, foto, pendiente)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${COLUMNAS}, true AS mio`,
      [nombre, yo, ip, texto, foto, !!foto]
    )
    return NextResponse.json(rows[0])
  } catch (e) {
    console.error('POST /api/chat/publico failed:', e)
    return NextResponse.json({ error: 'Error al enviar' }, { status: 500 })
  }
}
