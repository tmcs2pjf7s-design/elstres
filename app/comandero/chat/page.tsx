'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

const POLL_LISTA_MS = 5000
const POLL_CONV_MS = 3000

interface Resumen {
  id: string
  nombre: string
  estado: 'abierta' | 'cerrada'
  ultimo_mensaje_at: string
  no_leido: boolean
  ultimo_texto: string | null
  ultimo_autor: 'cliente' | 'staff' | null
}
interface Mensaje { id: string; autor: 'cliente' | 'staff'; staff_nombre: string | null; texto: string; created_at: string }
interface Detalle { id: string; nombre: string; estado: 'abierta' | 'cerrada'; mensajes: Mensaje[] }

function cuando(iso: string) {
  const d = new Date(iso)
  const hoy = new Date().toDateString() === d.toDateString()
  return hoy
    ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })
}

export default function ChatStaffPage() {
  const [filtro, setFiltro] = useState<'abierta' | 'cerrada' | 'general'>('abierta')
  const [lista, setLista] = useState<Resumen[]>([])
  const [selId, setSelId] = useState<string | null>(null)
  const [detalle, setDetalle] = useState<Detalle | null>(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const finRef = useRef<HTMLDivElement>(null)

  const cargarLista = useCallback(async () => {
    if (filtro === 'general') return
    try {
      const res = await fetch(`/api/chat?estado=${filtro}`, { cache: 'no-store' })
      if (res.ok) setLista(await res.json())
    } catch {}
  }, [filtro])

  const cargarDetalle = useCallback(async () => {
    if (!selId) return
    try {
      const res = await fetch(`/api/chat/${selId}`, { cache: 'no-store' })
      if (res.ok) setDetalle(await res.json())
    } catch {}
  }, [selId])

  useEffect(() => {
    cargarLista()
    const iv = setInterval(cargarLista, POLL_LISTA_MS)
    return () => clearInterval(iv)
  }, [cargarLista])

  useEffect(() => {
    setDetalle(null)
    if (!selId) return
    cargarDetalle()
    const iv = setInterval(cargarDetalle, POLL_CONV_MS)
    return () => clearInterval(iv)
  }, [selId, cargarDetalle])

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [detalle?.mensajes.length])

  const responder = async (e: React.FormEvent) => {
    e.preventDefault()
    const msg = texto.trim()
    if (!msg || !selId || enviando) return
    setEnviando(true)
    try {
      const res = await fetch(`/api/chat/${selId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: msg }),
      })
      if (res.ok) {
        setTexto('')
        await Promise.all([cargarDetalle(), cargarLista()])
      }
    } finally {
      setEnviando(false)
    }
  }

  const cambiarEstado = async (estado: 'abierta' | 'cerrada') => {
    if (!selId) return
    await fetch(`/api/chat/${selId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    })
    setSelId(null)
    cargarLista()
  }

  const sinLeer = lista.filter(c => c.no_leido).length

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link href="/comandero" className="text-gray-400 text-sm font-medium">← Comandero</Link>
            <span className="font-black text-lg">💬 Chat clientes</span>
            {sinLeer > 0 && filtro === 'abierta' && (
              <span className="bg-red-500 text-white text-xs font-bold rounded-full px-2 py-0.5">{sinLeer}</span>
            )}
          </div>
          <div className="flex gap-1">
            {(['abierta', 'cerrada', 'general'] as const).map(f => (
              <button key={f} onClick={() => { setFiltro(f); setSelId(null) }}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${filtro === f ? 'bg-accent text-white' : 'bg-gray-100 text-gray-600'}`}>
                {f === 'abierta' ? 'Privados' : f === 'cerrada' ? 'Cerrados' : 'Sala general'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {filtro === 'general' ? <SalaGeneralStaff /> : (
      <main className="max-w-5xl w-full mx-auto px-4 py-4 flex-1 grid md:grid-cols-[300px_1fr] gap-4">
        {/* Lista de conversaciones (en móvil se oculta al abrir una) */}
        <aside className={`bg-white rounded-2xl border border-gray-100 overflow-y-auto max-h-[calc(100vh-7rem)] ${selId ? 'hidden md:block' : ''}`}>
          {lista.length === 0 && (
            <p className="text-gray-400 text-sm p-5">No hay conversaciones {filtro === 'abierta' ? 'abiertas' : 'cerradas'}.</p>
          )}
          {lista.map(c => (
            <button key={c.id} onClick={() => setSelId(c.id)}
              className={`w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-gray-50 ${selId === c.id ? 'bg-gray-50' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm truncate ${c.no_leido ? 'font-black' : 'font-semibold'}`}>{c.nombre}</span>
                <span className="text-[11px] text-gray-400 shrink-0">{cuando(c.ultimo_mensaje_at)}</span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-xs text-gray-500 truncate flex-1">
                  {c.ultimo_autor === 'staff' && 'Tú: '}{c.ultimo_texto}
                </p>
                {c.no_leido && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />}
              </div>
            </button>
          ))}
        </aside>

        {/* Conversación */}
        <section className={`bg-white rounded-2xl border border-gray-100 flex flex-col max-h-[calc(100vh-7rem)] ${selId ? '' : 'hidden md:flex'}`}>
          {!selId && <p className="text-gray-400 text-sm p-5 m-auto">Elige una conversación.</p>}
          {selId && !detalle && <p className="text-gray-400 text-sm p-5 m-auto">Cargando…</p>}
          {detalle && (
            <>
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button onClick={() => setSelId(null)} className="md:hidden text-gray-400 text-sm">←</button>
                  <span className="font-bold">{detalle.nombre}</span>
                </div>
                {detalle.estado === 'abierta' ? (
                  <button onClick={() => cambiarEstado('cerrada')} className="text-xs bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg font-medium hover:bg-gray-200">
                    Cerrar conversación
                  </button>
                ) : (
                  <button onClick={() => cambiarEstado('abierta')} className="text-xs bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg font-medium hover:bg-gray-200">
                    Reabrir
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {detalle.mensajes.map(m => (
                  <div key={m.id} className={`flex ${m.autor === 'staff' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.autor === 'staff' ? 'bg-accent text-white' : 'bg-gray-100 text-gray-800'}`}>
                      {m.autor === 'staff' && m.staff_nombre && (
                        <p className="text-[11px] font-semibold text-white/70 mb-0.5">{m.staff_nombre}</p>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                      <p className={`text-[10px] mt-1 text-right ${m.autor === 'staff' ? 'text-white/60' : 'text-gray-400'}`}>{cuando(m.created_at)}</p>
                    </div>
                  </div>
                ))}
                <div ref={finRef} />
              </div>
              <form onSubmit={responder} className="border-t border-gray-100 p-3 flex gap-2">
                <textarea
                  value={texto}
                  onChange={e => setTexto(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); responder(e) } }}
                  maxLength={1000}
                  rows={2}
                  placeholder="Escribe una respuesta…"
                  className="flex-1 resize-none border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-accent"
                />
                <button type="submit" disabled={enviando || !texto.trim()}
                  className="self-end bg-accent text-white font-bold text-sm px-4 py-2.5 rounded-xl disabled:opacity-50">
                  Enviar
                </button>
              </form>
            </>
          )}
        </section>
      </main>
      )}
    </div>
  )
}

interface MensajePublico {
  id: string; autor_nombre: string; es_staff: boolean; texto: string; created_at: string
  tiene_foto: boolean; pendiente: boolean
}

/**
 * Sala pública de clientes: el personal la lee, escribe como personal, borra
 * mensajes y revisa las fotos, que no se publican hasta que alguien las aprueba.
 */
function SalaGeneralStaff() {
  const [mensajes, setMensajes] = useState<MensajePublico[]>([])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const finRef = useRef<HTMLDivElement>(null)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/publico', { cache: 'no-store' })
      if (res.ok) setMensajes(await res.json())
    } catch {}
  }, [])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_CONV_MS)
    return () => clearInterval(iv)
  }, [cargar])

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes.length])

  const borrar = async (m: MensajePublico) => {
    const que = m.pendiente ? `¿Rechazar la foto de ${m.autor_nombre}? No se publicará.` : `¿Borrar el mensaje de ${m.autor_nombre}?`
    if (!confirm(m.texto ? `${que}\n\n"${m.texto}"` : que)) return
    const res = await fetch(`/api/chat/publico/${m.id}`, { method: 'DELETE' })
    if (res.ok) setMensajes(ms => ms.filter(x => x.id !== m.id))
  }

  const aprobar = async (m: MensajePublico) => {
    const res = await fetch(`/api/chat/publico/${m.id}`, { method: 'PATCH' })
    if (res.ok) setMensajes(ms => ms.map(x => x.id === m.id ? { ...x, pendiente: false } : x))
  }

  const pendientes = mensajes.filter(m => m.pendiente).length

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    const msg = texto.trim()
    if (!msg || enviando) return
    setEnviando(true)
    try {
      const res = await fetch('/api/chat/publico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: msg, comoStaff: true }),
      })
      if (res.ok) { setTexto(''); await cargar() }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="max-w-3xl w-full mx-auto px-4 py-4 flex-1">
      <section className="bg-white rounded-2xl border border-gray-100 flex flex-col max-h-[calc(100vh-7rem)]">
        <div className="px-4 py-3 border-b border-gray-100">
          <p className="font-bold flex items-center gap-2">
            Sala general
            {pendientes > 0 && (
              <span className="bg-yellow-500 text-white text-xs font-bold rounded-full px-2 py-0.5">{pendientes} foto{pendientes > 1 ? 's' : ''} por revisar</span>
            )}
          </p>
          <p className="text-xs text-gray-500">Visible para todos los clientes (últimas 24 h). Pulsa 🗑 para borrar un mensaje inapropiado. Las fotos no se publican hasta que pulses «Aprobar».</p>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-[300px]">
          {mensajes.length === 0 && <p className="text-gray-400 text-sm">No hay mensajes en las últimas 24 h.</p>}
          {mensajes.map(m => (
            <div key={m.id} className={`group flex items-start gap-2 ${m.es_staff ? 'justify-end' : 'justify-start'}`}>
              {m.es_staff && (
                <button onClick={() => borrar(m)} title="Borrar" className="text-gray-300 hover:text-red-500 text-sm mt-2">🗑</button>
              )}
              <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.es_staff ? 'bg-accent text-white'
                : m.pendiente ? 'bg-yellow-50 text-gray-800 border-2 border-yellow-400' : 'bg-gray-100 text-gray-800'}`}>
                <p className={`text-[11px] font-semibold mb-0.5 ${m.es_staff ? 'text-white/70' : 'text-gray-500'}`}>
                  {m.autor_nombre}{m.es_staff && ' · personal'}{m.pendiente && ' · pendiente de revisión (solo lo ve el personal)'}
                </p>
                {m.tiene_foto && (
                  <a href={`/api/chat/publico/${m.id}/foto`} target="_blank" rel="noopener noreferrer" className="block mb-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/chat/publico/${m.id}/foto`} alt={`Foto de ${m.autor_nombre}`} loading="lazy" className="rounded-lg max-h-60 w-auto" />
                  </a>
                )}
                {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
                {m.pendiente && (
                  <div className="flex gap-2 mt-2">
                    <button onClick={() => aprobar(m)} className="bg-green-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">✓ Aprobar</button>
                    <button onClick={() => borrar(m)} className="bg-red-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg">✕ Rechazar</button>
                  </div>
                )}
                <p className={`text-[10px] mt-1 text-right ${m.es_staff ? 'text-white/60' : 'text-gray-400'}`}>{cuando(m.created_at)}</p>
              </div>
              {!m.es_staff && (
                <button onClick={() => borrar(m)} title="Borrar" className="text-gray-300 hover:text-red-500 text-sm mt-2">🗑</button>
              )}
            </div>
          ))}
          <div ref={finRef} />
        </div>
        <form onSubmit={enviar} className="border-t border-gray-100 p-3 flex gap-2">
          <textarea
            value={texto}
            onChange={e => setTexto(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(e) } }}
            maxLength={300}
            rows={2}
            placeholder="Escribir en la sala como personal…"
            className="flex-1 resize-none border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-accent"
          />
          <button type="submit" disabled={enviando || !texto.trim()}
            className="self-end bg-accent text-white font-bold text-sm px-4 py-2.5 rounded-xl disabled:opacity-50">
            Enviar
          </button>
        </form>
      </section>
    </main>
  )
}
