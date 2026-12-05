'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLanguage } from '@/context/LanguageContext'
import LanguageSwitcher from '@/components/LanguageSwitcher'

const STORAGE_KEY = 'chat_conversacion'
const POLL_MS = 4000

interface Guardada { id: string; token: string; nombre: string }
interface Mensaje { id: string; autor: 'cliente' | 'staff'; staff_nombre: string | null; texto: string; created_at: string }

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function ChatContent() {
  const { t } = useLanguage()
  const [conv, setConv] = useState<Guardada | null>(null)
  const [cargado, setCargado] = useState(false)
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [cerrada, setCerrada] = useState(false)
  const [nombre, setNombre] = useState('')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const finRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) setConv(JSON.parse(raw))
    } catch {}
    setCargado(true)
  }, [])

  const olvidar = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY) } catch {}
    setConv(null)
    setMensajes([])
    setCerrada(false)
  }, [])

  const cargar = useCallback(async () => {
    if (!conv) return
    try {
      const res = await fetch(`/api/chat/${conv.id}`, { headers: { 'x-chat-token': conv.token }, cache: 'no-store' })
      if (res.status === 401 || res.status === 404) { olvidar(); return }
      if (!res.ok) return
      const data = await res.json()
      setMensajes(data.mensajes ?? [])
      setCerrada(data.estado === 'cerrada')
    } catch {}
  }, [conv, olvidar])

  useEffect(() => {
    if (!conv) return
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [conv, cargar])

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes.length])

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    const msg = texto.trim()
    if (!msg || enviando) return
    setEnviando(true)
    setError('')
    try {
      if (!conv) {
        const nom = nombre.trim()
        if (!nom) { setError(t('chat.errorNombre')); return }
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: nom, texto: msg }),
        })
        if (!res.ok) throw new Error()
        const { id, token } = await res.json()
        const nueva = { id, token, nombre: nom }
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nueva)) } catch {}
        setConv(nueva)
      } else {
        const res = await fetch(`/api/chat/${conv.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-chat-token': conv.token },
          body: JSON.stringify({ texto: msg }),
        })
        if (res.status === 429) { setError(t('chat.errorRapido')); return }
        if (res.status === 409) { setCerrada(true); return }
        if (!res.ok) throw new Error()
        const nuevo: Mensaje = await res.json()
        setMensajes(m => [...m, nuevo])
      }
      setTexto('')
    } catch {
      setError(t('chat.errorEnvio'))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="min-h-screen bg-ink font-sans flex flex-col">
      <header className="bg-surface border-b border-line">
        <div className="max-w-3xl mx-auto px-5 h-14 flex items-center gap-3">
          <Link href="/" className="text-sand text-sm font-medium hover:text-parchment">{t('legal.backHome')}</Link>
          <span className="font-display uppercase font-normal text-lg text-parchment">Frankfurt Els Tr3s</span>
          <LanguageSwitcher className="ml-auto" />
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto px-5 py-8 flex-1 flex flex-col">
        <h1 className="text-3xl font-black mb-2 text-parchment">{t('chat.title')}</h1>
        <p className="text-sand/70 text-sm mb-6">{t('chat.subtitle')}</p>

        <div className="bg-surface rounded-2xl border border-line flex-1 flex flex-col min-h-[420px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[60vh]">
            {cargado && !conv && (
              <p className="text-sand text-sm">{t('chat.intro')}</p>
            )}
            {mensajes.map(m => (
              <div key={m.id} className={`flex ${m.autor === 'cliente' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.autor === 'cliente' ? 'bg-amber text-ink' : 'bg-ink border border-line text-parchment'}`}>
                  {m.autor === 'staff' && (
                    <p className="text-xs font-semibold text-amber mb-0.5">{m.staff_nombre || t('chat.staff')}</p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                  <p className={`text-[10px] mt-1 text-right ${m.autor === 'cliente' ? 'text-ink/60' : 'text-sand/60'}`}>{hora(m.created_at)}</p>
                </div>
              </div>
            ))}
            {conv && mensajes.length > 0 && mensajes.every(m => m.autor === 'cliente') && (
              <p className="text-sand/70 text-xs text-center">{t('chat.esperando')}</p>
            )}
            <div ref={finRef} />
          </div>

          {cerrada ? (
            <div className="border-t border-line p-4 text-center space-y-2">
              <p className="text-sand text-sm">{t('chat.cerrada')}</p>
              <button onClick={olvidar} className="text-amber text-sm font-semibold hover:underline">{t('chat.nueva')}</button>
            </div>
          ) : (
            <form onSubmit={enviar} className="border-t border-line p-4 space-y-3">
              {cargado && !conv && (
                <input
                  value={nombre}
                  onChange={e => setNombre(e.target.value)}
                  maxLength={60}
                  placeholder={t('chat.nombre')}
                  className="w-full bg-ink border border-line rounded-xl px-4 py-2.5 text-sm text-parchment placeholder:text-sand/50 focus:outline-none focus:border-amber"
                />
              )}
              <div className="flex gap-2">
                <textarea
                  value={texto}
                  onChange={e => setTexto(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(e) } }}
                  maxLength={1000}
                  rows={2}
                  placeholder={t('chat.placeholder')}
                  className="flex-1 resize-none bg-ink border border-line rounded-xl px-4 py-2.5 text-sm text-parchment placeholder:text-sand/50 focus:outline-none focus:border-amber"
                />
                <button
                  type="submit"
                  disabled={enviando || !texto.trim()}
                  className="self-end bg-amber text-ink font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50"
                >
                  {t('chat.enviar')}
                </button>
              </div>
              {error && <p className="text-red-400 text-xs">{error}</p>}
              <p className="text-sand/60 text-[11px]">
                {t('chat.aviso')} <Link href="/privacidad" className="underline hover:text-sand">{t('home.footer.privacy')}</Link>
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
