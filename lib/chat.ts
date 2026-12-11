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

// ---- Fotos en la sala pública (requieren aprobación del personal) ----
/** Tamaño máximo de la foto ya reducida en el navegador. */
export const PUBLICO_FOTO_MAX_BYTES = 1024 * 1024
/** Máximo de fotos por persona (identificador o IP) en PUBLICO_FOTOS_VENTANA_MIN minutos. */
export const PUBLICO_MAX_FOTOS = 3
export const PUBLICO_FOTOS_VENTANA_MIN = 10
/** Las fotos se borran (no solo se ocultan) pasado este plazo. */
export const PUBLICO_FOTO_HORAS = 24

/**
 * Valida que `buf` es un JPEG y devuelve una copia sin los segmentos APP1–APP15
 * ni comentarios (EXIF con GPS, XMP, miniaturas…). El navegador ya re-codifica
 * la foto, pero esto lo garantiza aunque alguien llame a la API directamente.
 * Devuelve null si el archivo no es un JPEG bien formado.
 */
export function limpiarJpeg(buf: Buffer): Buffer | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null
  const partes: Buffer[] = [buf.subarray(0, 2)]
  let i = 2
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null
    const marcador = buf[i + 1]
    if (marcador === 0xff) { i++; continue } // relleno
    const largo = buf.readUInt16BE(i + 2)
    if (largo < 2 || i + 2 + largo > buf.length) return null
    if (marcador === 0xda) { // SOS: a partir de aquí son los datos de la imagen
      partes.push(buf.subarray(i))
      return Buffer.concat(partes)
    }
    const quitar = (marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe
    if (!quitar) partes.push(buf.subarray(i, i + 2 + largo))
    i += 2 + largo
  }
  return null
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ---- Conservación (debe coincidir con la política de privacidad) ----
export const PUBLICO_CONSERVAR_DIAS = 30
export const PRIVADO_CONSERVAR_MESES = 12
let ultimaLimpieza = 0

/**
 * Borra definitivamente los mensajes de la sala pública con más de 30 días, las
 * fotos con más de 24 h y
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
      `UPDATE chat_publico SET foto = NULL
        WHERE foto IS NOT NULL AND created_at < now() - make_interval(hours => $1)`,
      [PUBLICO_FOTO_HORAS]
    )
    await pool.query(
      'DELETE FROM chat_conversaciones WHERE ultimo_mensaje_at < now() - make_interval(months => $1)',
      [PRIVADO_CONSERVAR_MESES]
    )
  } catch (e) {
    console.error('limpiarChatAntiguo failed:', e)
  }
}
