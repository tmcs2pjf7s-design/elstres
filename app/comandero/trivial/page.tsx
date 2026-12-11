'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'

const POLL_MS = 2000
const LETRAS = ['A', 'B', 'C', 'D']

interface Fila { mesa_id: string; numero: number; tipo: 'mesa' | 'barra'; puntos: number; aciertos: number }
interface Estado {
  partida: null | {
    id: string
    fase: 'espera' | 'pregunta' | 'respuesta' | 'fin'
    numero: number
    total: number
    segundos: number
    restante_ms: number
    pregunta: null | { categoria: string; texto: string; opciones: string[]; correcta: number | null }
  }
  clasificacion?: Fila[]
  respuestas?: null | { total: number; reparto: number[] }
}
interface Pregunta { id: string; categoria: string; pregunta: string; opciones: string[]; correcta: number; activa: boolean }

const nombreMesa = (f: { numero: number; tipo: 'mesa' | 'barra' }) => `${f.tipo === 'barra' ? 'Barra' : 'Mesa'} ${f.numero}`

export default function TrivialStaffPage() {
  const [estado, setEstado] = useState<Estado | null>(null)
  const [fin, setFin] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  const [numPreguntas, setNumPreguntas] = useState(10)
  const [segundos, setSegundos] = useState(20)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [verBanco, setVerBanco] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/trivial', { cache: 'no-store' })
      if (!res.ok) return
      const e: Estado = await res.json()
      setEstado(e)
      setFin(Date.now() + (e.partida?.restante_ms ?? 0))
    } catch {}
  }, [])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  useEffect(() => {
    if (estado?.partida?.fase !== 'pregunta') return
    const iv = setInterval(() => setAhora(Date.now()), 250)
    return () => clearInterval(iv)
  }, [estado?.partida?.fase])

  const llamar = async (url: string, method: string, body: unknown) => {
    setOcupado(true)
    setError('')
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: '' }))
        setError(msg || 'No se ha podido hacer')
      }
      await cargar()
    } finally {
      setOcupado(false)
    }
  }

  const crear = () => llamar('/api/trivial', 'POST', { preguntas: numPreguntas, segundos })
  const accion = (a: string, extra: Record<string, unknown> = {}) =>
    estado?.partida && llamar(`/api/trivial/${estado.partida.id}`, 'PATCH', { accion: a, ...extra })

  const p = estado?.partida
  const clasif = estado?.clasificacion ?? []
  const enMarcha = p && p.fase !== 'fin'
  const restante = p?.fase === 'pregunta' ? Math.max(0, Math.ceil((fin - ahora) / 1000)) : 0

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link href="/comandero/juegos" className="text-gray-400 text-sm font-medium">← Juegos</Link>
            <span className="font-black text-lg">🧠 Trivial entre mesas</span>
          </div>
          <button onClick={() => setVerBanco(v => !v)}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${verBanco ? 'bg-accent text-white' : 'bg-gray-100 text-gray-600'}`}>
            📚 Preguntas
          </button>
        </div>
      </header>

      {verBanco ? <BancoPreguntas /> : (
      <main className="max-w-5xl w-full mx-auto px-4 py-4 flex-1 grid md:grid-cols-[1fr_300px] gap-4 items-start">
        <section className="bg-white rounded-2xl border border-gray-100 p-5">
          {!estado ? <p className="text-gray-400 text-sm">Cargando…</p> : !enMarcha ? (
            <>
              <p className="font-bold mb-1">{p?.fase === 'fin' ? 'Partida terminada' : 'No hay ninguna partida'}</p>
              <p className="text-sm text-gray-500 mb-4">
                Las mesas juegan desde <strong>/chat → Juegos</strong> después de escanear el QR de su mesa
                (en la carta de la mesa hay un botón «Juegos»). Crea la partida, espera a que se apunten y pulsa «Empezar».
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  <span className="block text-xs text-gray-500 mb-1">Preguntas</span>
                  <input type="number" min={3} max={30} value={numPreguntas} onChange={e => setNumPreguntas(Number(e.target.value))}
                    className="w-24 border border-gray-200 rounded-lg px-3 py-2" />
                </label>
                <label className="text-sm">
                  <span className="block text-xs text-gray-500 mb-1">Segundos por pregunta</span>
                  <input type="number" min={10} max={60} value={segundos} onChange={e => setSegundos(Number(e.target.value))}
                    className="w-24 border border-gray-200 rounded-lg px-3 py-2" />
                </label>
                <button onClick={crear} disabled={ocupado} className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">
                  Nueva partida
                </button>
              </div>
            </>
          ) : p.fase === 'espera' ? (
            <>
              <p className="font-bold mb-1">Esperando mesas…</p>
              <p className="text-sm text-gray-500 mb-4">
                {clasif.length === 0 ? 'Todavía no se ha apuntado ninguna mesa.' : `${clasif.length} mesa${clasif.length > 1 ? 's' : ''} apuntada${clasif.length > 1 ? 's' : ''}.`}
                {' '}{p.total} preguntas · {p.segundos} s cada una.
              </p>
              <div className="flex gap-2">
                <button onClick={() => accion('empezar')} disabled={ocupado} className="bg-green-600 text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">▶ Empezar</button>
                <button onClick={() => confirm('¿Cancelar la partida?') && accion('terminar')} disabled={ocupado} className="bg-gray-100 text-gray-600 font-semibold text-sm px-4 py-2.5 rounded-xl">Cancelar</button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
                <span>Pregunta {p.numero} de {p.total}{p.pregunta && ` · ${p.pregunta.categoria}`}</span>
                {p.fase === 'pregunta'
                  ? <span className={`font-bold text-base ${restante <= 5 ? 'text-red-500' : 'text-accent'}`}>⏱ {restante}s</span>
                  : <span className="font-semibold text-green-700">Respuesta visible para las mesas</span>}
              </div>
              {p.pregunta ? (
                <>
                  <p className="text-lg font-bold mb-3">{p.pregunta.texto}</p>
                  <div className="grid sm:grid-cols-2 gap-2 mb-3">
                    {p.pregunta.opciones.map((o, i) => (
                      <div key={i} className={`border rounded-xl px-3 py-2 text-sm flex justify-between gap-2 ${p.pregunta!.correcta === i ? 'border-green-500 bg-green-50 font-semibold' : 'border-gray-200'}`}>
                        <span><span className="text-gray-400 mr-1">{LETRAS[i]}</span>{o}{p.pregunta!.correcta === i && ' ✓'}</span>
                        <span className="text-gray-500">{estado.respuestas?.reparto[i] ?? 0}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : <p className="text-sm text-gray-500 mb-3">(Pregunta no disponible)</p>}
              <p className="text-sm text-gray-500 mb-4">
                Han respondido {estado.respuestas?.total ?? 0} de {clasif.length} mesas.
              </p>
              <div className="flex flex-wrap gap-2">
                {p.fase === 'pregunta' && (
                  <button onClick={() => accion('revelar')} disabled={ocupado} className="bg-yellow-500 text-white font-bold text-sm px-4 py-2.5 rounded-xl disabled:opacity-50">
                    Mostrar respuesta ya
                  </button>
                )}
                <button onClick={() => accion('siguiente')} disabled={ocupado} className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">
                  {p.numero >= p.total ? '🏁 Terminar y ver ganadores' : 'Siguiente pregunta →'}
                </button>
                <button onClick={() => confirm('¿Terminar la partida ahora?') && accion('terminar')} disabled={ocupado} className="bg-gray-100 text-gray-600 font-semibold text-sm px-4 py-2.5 rounded-xl">
                  Terminar
                </button>
              </div>
            </>
          )}
          {error && <p className="text-red-500 text-sm mt-3">{error}</p>}
        </section>

        <aside className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="font-bold text-sm mb-2">{p?.fase === 'fin' ? '🏆 Clasificación final' : 'Clasificación'}</p>
          {clasif.length === 0 ? <p className="text-gray-400 text-sm">Sin mesas.</p> : (
            <ol className="space-y-1">
              {clasif.map((f, i) => (
                <li key={f.mesa_id} className="group flex items-center gap-2 text-sm">
                  <span className="w-5 text-right text-gray-400">{i + 1}.</span>
                  <span className="flex-1">{nombreMesa(f)}</span>
                  <span className="text-gray-400 text-xs">{f.aciertos} ✓</span>
                  <span className="w-12 text-right font-bold">{f.puntos}</span>
                  {enMarcha && (
                    <button title="Expulsar de la partida"
                      onClick={() => confirm(`¿Expulsar a ${nombreMesa(f)} de la partida? Pierde sus puntos y no podrá volver a entrar.`) && accion('expulsar', { mesa: f.mesa_id })}
                      className="text-gray-300 hover:text-red-500 text-xs">✕</button>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p className="text-[11px] text-gray-400 mt-3">Acierto: 100 puntos + hasta 50 por rapidez. Pulsa ✕ para expulsar a una mesa que no está en el local.</p>
        </aside>
      </main>
      )}
    </div>
  )
}

/** Banco de preguntas: añadir nuevas y activar o desactivar las existentes. */
function BancoPreguntas() {
  const [preguntas, setPreguntas] = useState<Pregunta[]>([])
  const [form, setForm] = useState({ categoria: '', pregunta: '', opciones: ['', '', '', ''], correcta: 0 })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(async () => {
    const res = await fetch('/api/trivial/preguntas', { cache: 'no-store' })
    if (res.ok) setPreguntas(await res.json())
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    // Quita las opciones vacías y ajusta el índice de la correcta.
    const llenas = form.opciones.map((o, i) => ({ o: o.trim(), i })).filter(x => x.o)
    const correcta = llenas.findIndex(x => x.i === form.correcta)
    if (correcta < 0) { setError('La opción marcada como correcta está vacía'); return }
    setGuardando(true)
    try {
      const res = await fetch('/api/trivial/preguntas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoria: form.categoria, pregunta: form.pregunta, opciones: llenas.map(x => x.o), correcta }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Error'); return }
      setPreguntas(ps => [...ps, data])
      setForm({ categoria: form.categoria, pregunta: '', opciones: ['', '', '', ''], correcta: 0 })
    } finally {
      setGuardando(false)
    }
  }

  const alternar = async (q: Pregunta) => {
    const res = await fetch(`/api/trivial/preguntas/${q.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activa: !q.activa }),
    })
    if (res.ok) setPreguntas(ps => ps.map(x => x.id === q.id ? { ...x, activa: !q.activa } : x))
  }

  const activas = preguntas.filter(q => q.activa).length

  return (
    <main className="max-w-3xl w-full mx-auto px-4 py-4 space-y-4">
      <form onSubmit={guardar} className="bg-white rounded-2xl border border-gray-100 p-5 space-y-3">
        <p className="font-bold">Añadir pregunta</p>
        <div className="flex gap-2">
          <input value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} maxLength={40}
            placeholder="Categoría (p. ej. Deporte)" className="w-48 border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <input value={form.pregunta} onChange={e => setForm({ ...form, pregunta: e.target.value })} maxLength={200}
            placeholder="Pregunta" className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {form.opciones.map((o, i) => (
            <label key={i} className={`flex items-center gap-2 border rounded-lg px-2 ${form.correcta === i ? 'border-green-500 bg-green-50' : 'border-gray-200'}`}>
              <input type="radio" name="correcta" checked={form.correcta === i} onChange={() => setForm({ ...form, correcta: i })} title="Respuesta correcta" />
              <input value={o} maxLength={80}
                onChange={e => setForm({ ...form, opciones: form.opciones.map((x, j) => j === i ? e.target.value : x) })}
                placeholder={`Opción ${LETRAS[i]}${i >= 2 ? ' (opcional)' : ''}`} className="flex-1 py-2 text-sm bg-transparent focus:outline-none" />
            </label>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={guardando} className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">Añadir</button>
          <p className="text-xs text-gray-500">Marca con el círculo la respuesta correcta.</p>
        </div>
        {error && <p className="text-red-500 text-sm">{error}</p>}
      </form>

      <section className="bg-white rounded-2xl border border-gray-100 p-5">
        <p className="font-bold mb-1">Banco de preguntas</p>
        <p className="text-xs text-gray-500 mb-3">{activas} activas de {preguntas.length}. Las desactivadas no salen en partidas nuevas.</p>
        <ul className="divide-y divide-gray-100">
          {preguntas.map(q => (
            <li key={q.id} className={`py-2 flex items-start gap-3 text-sm ${q.activa ? '' : 'opacity-50'}`}>
              <div className="flex-1">
                <p><span className="text-xs text-gray-400 mr-2">{q.categoria}</span>{q.pregunta}</p>
                <p className="text-xs text-gray-500">
                  {q.opciones.map((o, i) => <span key={i} className={i === q.correcta ? 'text-green-700 font-semibold' : ''}>{i > 0 && ' · '}{o}</span>)}
                </p>
              </div>
              <button onClick={() => alternar(q)} className={`shrink-0 text-xs font-semibold px-3 py-1 rounded-lg ${q.activa ? 'bg-gray-100 text-gray-600' : 'bg-green-600 text-white'}`}>
                {q.activa ? 'Desactivar' : 'Activar'}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
