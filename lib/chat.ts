import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { pool } from '@/lib/db'

export const CHAT_MAX_TEXTO = 1000
export const CHAT_MAX_NOMBRE = 60
/** Mensajes que un cliente puede enviar por minuto en una conversación. */
export const CHAT_MAX_POR_MINUTO = 10

export const CHAT_TOKEN_HEADER = 'x-chat-token'

export function nuevoToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('hex')
  return { token, hash: hashToken(token) }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Comprueba que el token del cliente corresponde a la conversación. */
export async function tokenValido(conversacionId: string, token: string | null): Promise<boolean> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return false
  const { rows } = await pool.query('SELECT token_hash FROM chat_conversaciones WHERE id = $1', [conversacionId])
  if (!rows[0]) return false
  const a = Buffer.from(rows[0].token_hash, 'hex')
  const b = Buffer.from(hashToken(token), 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

export function limpiarTexto(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

// ---- Sala pública ----
export const PUBLICO_MAX_TEXTO = 300
export const PUBLICO_VENTANA_HORAS = 24
/** Máximo de mensajes por persona (identificador o IP) en PUBLICO_RAFAGA_SEG segundos. */
export const PUBLICO_MAX_RAFAGA = 5
export const PUBLICO_RAFAGA_SEG = 30
export const CHAT_AUTOR_HEADER = 'x-chat-autor'

/** Rechaza enlaces para evitar spam en la sala pública. */
export function contieneEnlace(texto: string): boolean {
  return /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|es|net|org|io|info|xyz|ru|cat|link|ly|me)\b)/i.test(texto)
}

export function hashIp(ip: string): string {
  return createHash('sha256').update(`${ip}|${process.env.SESSION_SECRET ?? ''}`).digest('hex')
}

export function ipDe(headers: Headers): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'desconocida'
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ---- Conservación (debe coincidir con la política de privacidad) ----
export const PUBLICO_CONSERVAR_DIAS = 30
export const PRIVADO_CONSERVAR_MESES = 12
let ultimaLimpieza = 0

/**
 * Borra definitivamente los mensajes de la sala pública con más de 30 días y
 * las conversaciones privadas sin actividad en 12 meses. Se llama al escribir
 * en el chat y se ejecuta como mucho una vez por hora en cada instancia.
 */
export async function limpiarChatAntiguo(): Promise<void> {
  if (Date.now() - ultimaLimpieza < 60 * 60 * 1000) return
  ultimaLimpieza = Date.now()
  try {
    await pool.query(
      'DELETE FROM chat_publico WHERE created_at < now() - make_interval(days => $1)',
      [PUBLICO_CONSERVAR_DIAS]
    )
    await pool.query(
      'DELETE FROM chat_conversaciones WHERE ultimo_mensaje_at < now() - make_interval(months => $1)',
      [PRIVADO_CONSERVAR_MESES]
    )
  } catch (e) {
    console.error('limpiarChatAntiguo failed:', e)
  }
}
