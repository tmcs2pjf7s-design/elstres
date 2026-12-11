import { NextRequest, NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { requireRole, isSessionPayload } from '@/lib/session'
import { UUID_RE } from '@/lib/chat'
import { TRIVIAL_MARGEN_MS } from '@/lib/trivial'

export const dynamic = 'force-dynamic'

/**
 * Personal: dirige la partida.
 * - empezar: lanza la primera pregunta
 * - revelar: acaba el tiempo de la pregunta actual y muestra la respuesta
 * - siguiente: pasa a la siguiente pregunta (o termina tras la última)
 * - terminar: acaba la partida
 * - expulsar: saca una mesa (body.mesa) de la partida, borra sus puntos y no la deja volver
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requireRole(req, ['admin', 'camarero'])
  if (!isSessionPayload(session)) return session
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  try {
    const body = await req.json().catch(() => ({}))
    let sql: string
    let args: unknown[] = [params.id]
    switch (body.accion) {
      case 'empezar':
        sql = `UPDATE trivial_partidas SET estado = 'pregunta', pregunta_idx = 0, pregunta_inicio = now()
                WHERE id = $1 AND estado = 'espera'`
        break
      case 'revelar':
        // Se adelanta el inicio más allá del tiempo + margen: se cierran las respuestas y se muestra la correcta.
        sql = `UPDATE trivial_partidas SET pregunta_inicio = now() - make_interval(secs => segundos + $2::double precision / 1000)
                WHERE id = $1 AND estado = 'pregunta'`
        args = [params.id, TRIVIAL_MARGEN_MS + 500]
        break
      case 'siguiente':
        sql = `UPDATE trivial_partidas SET
                 estado = CASE WHEN pregunta_idx + 1 < cardinality(preguntas) THEN 'pregunta' ELSE 'fin' END,
                 finished_at = CASE WHEN pregunta_idx + 1 < cardinality(preguntas) THEN NULL ELSE now() END,
                 pregunta_idx = LEAST(pregunta_idx + 1, cardinality(preguntas) - 1),
                 pregunta_inicio = now()
                WHERE id = $1 AND estado = 'pregunta'`
        break
      case 'terminar':
        sql = `UPDATE trivial_partidas SET estado = 'fin', finished_at = now() WHERE id = $1 AND estado <> 'fin'`
        break
      case 'expulsar':
        if (typeof body.mesa !== 'string' || !UUID_RE.test(body.mesa)) {
          return NextResponse.json({ error: 'Mesa no válida' }, { status: 400 })
        }
        await pool.query('DELETE FROM trivial_respuestas WHERE partida_id = $1 AND mesa_id = $2', [params.id, body.mesa])
        sql = 'UPDATE trivial_equipos SET expulsada = true WHERE partida_id = $1 AND mesa_id = $2'
        args = [params.id, body.mesa]
        break
      default:
        return NextResponse.json({ error: 'Acción no válida' }, { status: 400 })
    }
    const { rowCount } = await pool.query(sql, args)
    if (!rowCount) return NextResponse.json({ error: 'No se puede en este momento' }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('PATCH /api/trivial/[id] failed:', e)
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
