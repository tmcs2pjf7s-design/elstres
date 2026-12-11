'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { NOMBRE_KEY } from './ChatPrivado'

const AUTOR_KEY = 'chat_autor'
const POLL_MS = 4000

interface MensajePublico {
  id: string
  autor_nombre: string
  es_staff: boolean
  texto: string
  created_at: string
  mio: boolean
  tiene_foto: boolean
  pendiente: boolean
}

const FOTO_MAX_LADO = 1280
const FOTO_MAX_BYTES = 1024 * 1024

/**
 * Reduce la foto y la vuelve a codificar como JPEG. Al pasar por un canvas se
 * pierden los metadatos (EXIF con la ubicación GPS, modelo del móvil…).
 */
async function prepararFoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const escala = Math.min(1, FOTO_MAX_LADO / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * escala))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * escala))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    for (const calidad of [0.82, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', calidad))
      if (blob && blob.size <= FOTO_MAX_BYTES) return blob
    }
    throw new Error('grande')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Identificador aleatorio del navegador: marca "mis mensajes" y sirve para limitar spam. */
function autorId(): string {
  let id = localStorage.getItem(AUTOR_KEY)
  if (!id || !/^[0-9a-f]{64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    id = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(AUTOR_KEY, id)
  }
  return id
}

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function SalaGeneral() {
  const { t } = useLanguage()
  const [autor, setAutor] = useState<string | null>(null)
  const [mensajes, setMensajes] = useState<MensajePublico[]>([])
  const [nombre, setNombre] = useState('')
  const [nombreFijado, setNombreFijado] = useState(false)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null)
  /** Vista previa local de mis fotos pendientes (el servidor no las sirve hasta que se aprueban). */
  const [previas, setPrevias] = useState<Record<string, string>>({})
  const finRef = useRef<HTMLDivElement>(null)
  const inputFotoRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      setAutor(autorId())
      const n = localStorage.getItem(NOMBRE_KEY)
      if (n) { setNombre(n); setNombreFijado(true) }
    } catch {}
  }, [])

  const cargar = useCallback(async () => {
    if (!autor) return
    try {
      const res = await fetch('/api/chat/publico', { headers: { 'x-chat-autor': autor }, cache: 'no-store' })
      if (res.ok) setMensajes(await res.json())
    } catch {}
  }, [autor])

  useEffect(() => {
    if (!autor) return
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [autor, cargar])

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes.length])

  const quitarFoto = () => {
    if (foto) URL.revokeObjectURL(foto.url)
    setFoto(null)
    if (inputFotoRef.current) inputFotoRef.current.value = ''
  }

  const elegirFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    try {
      const blob = await prepararFoto(file)
      if (foto) URL.revokeObjectURL(foto.url)
      setFoto({ blob, url: URL.createObjectURL(blob) })
    } catch (err) {
      setError(t(err instanceof Error && err.message === 'grande' ? 'chat.general.errorFotoGrande' : 'chat.general.errorFoto'))
      if (inputFotoRef.current) inputFotoRef.current.value = ''
    }
  }

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    const msg = texto.trim()
    const nom = nombre.trim()
    if ((!msg && !foto) || !autor || enviando) return
    if (!nom) { setError(t('chat.errorNombre')); return }
    setEnviando(true)
    setError('')
    try {
      let res: Response
      if (foto) {
        const form = new FormData()
        form.append('nombre', nom)
        form.append('texto', msg)
        form.append('foto', foto.blob, 'foto.jpg')
        res = await fetch('/api/chat/publico', { method: 'POST', headers: { 'x-chat-autor': autor }, body: form })
      } else {
        res = await fetch('/api/chat/publico', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-chat-autor': autor },
          body: JSON.stringify({ nombre: nom, texto: msg }),
        })
      }
      if (res.status === 429) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setError(t(motivo === 'fotos' ? 'chat.general.errorFotos' : 'chat.errorRapido'))
        return
      }
      if (res.status === 422) { setError(t('chat.general.errorEnlace')); return }
      if (res.status === 413) { setError(t('chat.general.errorFotoGrande')); return }
      if (res.status === 415) { setError(t('chat.general.errorFoto')); return }
      if (!res.ok) throw new Error()
      const nuevo: MensajePublico = await res.json()
      setMensajes(m => [...m, nuevo])
      setTexto('')
      if (foto) {
        // La URL local se conserva como vista previa del mensaje pendiente.
        setPrevias(p => ({ ...p, [nuevo.id]: foto.url }))
        setFoto(null)
        if (inputFotoRef.current) inputFotoRef.current.value = ''
      }
      if (!nombreFijado) {
        try { localStorage.setItem(NOMBRE_KEY, nom) } catch {}
        setNombreFijado(true)
      }
    } catch {
      setError(t('chat.errorEnvio'))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <p className="text-sand/70 text-sm mb-4">{t('chat.general.subtitle')}</p>
      <div className="bg-surface rounded-2xl border border-line flex-1 flex flex-col min-h-[420px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[60vh]">
          {mensajes.length === 0 && (
            <p className="text-sand text-sm">{t('chat.general.vacio')}</p>
          )}
          {mensajes.map(m => (
            <div key={m.id} className={`flex ${m.mio ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${
                m.mio ? 'bg-amber text-ink'
                : m.es_staff ? 'bg-ink border border-amber/60 text-parchment'
                : 'bg-ink border border-line text-parchment'}`}>
                {!m.mio && (
                  <p className="text-xs font-semibold text-amber mb-0.5">
                    {m.autor_nombre}{m.es_staff && ` · ${t('chat.general.staffTag')}`}
                  </p>
                )}
                {m.tiene_foto && (m.pendiente ? (
                  <div className="mb-1">
                    {previas[m.id] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={previas[m.id]} alt="" className="rounded-lg max-h-60 w-auto opacity-60 mb-1" />
                    )}
                    <p className="text-xs italic">⏳ {t('chat.general.fotoPendiente')}</p>
                  </div>
                ) : (
                  <a href={`/api/chat/publico/${m.id}/foto`} target="_blank" rel="noopener noreferrer" className="block mb-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/chat/publico/${m.id}/foto`} alt={t('chat.general.fotoAlt')} loading="lazy" className="rounded-lg max-h-60 w-auto" />
                  </a>
                ))}
                {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
                <p className={`text-[10px] mt-1 text-right ${m.mio ? 'text-ink/60' : 'text-sand/60'}`}>{hora(m.created_at)}</p>
              </div>
            </div>
          ))}
          <div ref={finRef} />
        </div>

        <form onSubmit={enviar} className="border-t border-line p-4 space-y-3">
          {nombreFijado ? (
            <p className="text-sand/70 text-xs">
              {t('chat.general.comoNombre')} <strong className="text-sand">{nombre}</strong>{' · '}
              <button type="button" onClick={() => setNombreFijado(false)} className="underline hover:text-sand">{t('chat.general.cambiarNombre')}</button>
            </p>
          ) : (
            <input
              value={nombre}
              onChange={e => setNombre(e.target.value)}
              maxLength={60}
              placeholder={t('chat.nombre')}
              className="w-full bg-ink border border-line rounded-xl px-4 py-2.5 text-sm text-parchment placeholder:text-sand/50 focus:outline-none focus:border-amber"
            />
          )}
          {foto && (
            <div className="flex items-start gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={foto.url} alt="" className="h-20 w-auto rounded-lg border border-line" />
              <button type="button" onClick={quitarFoto} className="text-sand/70 hover:text-sand text-xs underline">{t('chat.general.quitarFoto')}</button>
            </div>
          )}
          <div className="flex gap-2">
            <input ref={inputFotoRef} type="file" accept="image/*" onChange={elegirFoto} className="hidden" />
            <button
              type="button"
              onClick={() => inputFotoRef.current?.click()}
              title={t('chat.general.adjuntarFoto')}
              aria-label={t('chat.general.adjuntarFoto')}
              className="self-end border border-line rounded-xl px-3 py-2.5 text-sm hover:border-amber"
            >
              📷
            </button>
            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(e) } }}
              maxLength={300}
              rows={2}
              placeholder={t('chat.placeholder')}
              className="flex-1 resize-none bg-ink border border-line rounded-xl px-4 py-2.5 text-sm text-parchment placeholder:text-sand/50 focus:outline-none focus:border-amber"
            />
            <button
              type="submit"
              disabled={enviando || (!texto.trim() && !foto)}
              className="self-end bg-amber text-ink font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50"
            >
              {t('chat.enviar')}
            </button>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <p className="text-sand/60 text-[11px]">{t('chat.general.aviso')}</p>
        </form>
      </div>
    </>
  )
}
