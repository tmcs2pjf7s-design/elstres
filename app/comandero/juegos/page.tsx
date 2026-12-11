'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'

const POLL_MS = 3000

const nombreMesa = (m: { numero: number; tipo: string }) => `${m.tipo === 'barra' ? 'Barra' : 'Mesa'} ${m.numero}`

async function llamar(url: string, method: string, body?: unknown): Promise<string> {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.ok) return ''
  const { error } = await res.json().catch(() => ({ error: '' }))
  return error || 'No se ha podido hacer'
}

/** Panel del personal para los juegos entre mesas de /chat → Juegos. */
export default function JuegosStaffPage() {
  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/comandero" className="text-gray-400 text-sm font-medium">← Comandero</Link>
          <span className="font-black text-lg">🎮 Juegos entre mesas</span>
        </div>
      </header>
      <main className="max-w-5xl w-full mx-auto px-4 py-4 grid md:grid-cols-2 gap-4 items-start">
        <section className="bg-white rounded-2xl border border-gray-100 p-5 md:col-span-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold">Cómo juegan los clientes</p>
            <p className="text-sm text-gray-500">
              Escanean el QR de su mesa y pulsan <strong>🎮 Juegos</strong> (o van a /chat → Juegos). El bingo, Dibuja y
              adivina y el 3 en raya funcionan solos, sin personal; el trivial, la encuesta y la porra los lanzas tú desde aquí.
            </p>
          </div>
          <Link href="/comandero/trivial" className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl">🧠 Dirigir el trivial →</Link>
        </section>
        <BingoStaff />
        <EncuestaStaff />
        <PorraStaff />
      </main>
    </div>
  )
}

interface Encuesta { id: string; pregunta: string; opciones: string[]; estado: 'abierta' | 'cerrada'; votos: number[] | null }

function EncuestaStaff() {
  const [encuesta, setEncuesta] = useState<Encuesta | null>(null)
  const [pregunta, setPregunta] = useState('')
  const [opciones, setOpciones] = useState(['', '', '', ''])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/juegos/encuesta', { cache: 'no-store' })
      if (res.ok) setEncuesta((await res.json()).encuesta)
    } catch {}
  }, [])
  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const hacer = async (fn: () => Promise<string>) => {
    setOcupado(true)
    setError('')
    try { setError(await fn()); await cargar() } finally { setOcupado(false) }
  }

  const crear = (e: React.FormEvent) => {
    e.preventDefault()
    hacer(async () => {
      const err = await llamar('/api/juegos/encuesta', 'POST', { pregunta, opciones: opciones.filter(o => o.trim()) })
      if (!err) { setPregunta(''); setOpciones(['', '', '', '']) }
      return err
    })
  }

  const total = encuesta?.votos?.reduce((a, b) => a + b, 0) ?? 0
  const abierta = encuesta?.estado === 'abierta'

  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-5">
      <p className="font-bold mb-3">📊 Encuesta en directo</p>
      {encuesta && (
        <div className="mb-4">
          <p className="text-xs text-gray-500 mb-1">{abierta ? 'Votación abierta' : 'Última encuesta (cerrada)'} · {total} votos</p>
          <p className="font-semibold mb-2">{encuesta.pregunta}</p>
          <div className="space-y-1.5">
            {encuesta.opciones.map((o, i) => {
              const n = encuesta.votos?.[i] ?? 0
              const pct = total ? Math.round((n / total) * 100) : 0
              return (
                <div key={i} className="relative overflow-hidden rounded-lg border border-gray-200 px-3 py-1.5 text-sm">
                  <div className="absolute inset-y-0 left-0 bg-green-100" style={{ width: `${pct}%` }} />
                  <div className="relative flex justify-between"><span>{o}</span><span className="text-gray-500">{pct}% ({n})</span></div>
                </div>
              )
            })}
          </div>
          {abierta && (
            <button onClick={() => hacer(() => llamar(`/api/juegos/encuesta/${encuesta.id}`, 'PATCH'))} disabled={ocupado}
              className="mt-3 bg-gray-800 text-white font-bold text-sm px-4 py-2 rounded-xl disabled:opacity-50">
              Cerrar votación
            </button>
          )}
        </div>
      )}
      {!abierta && (
        <form onSubmit={crear} className="space-y-2">
          <input value={pregunta} onChange={e => setPregunta(e.target.value)} maxLength={200}
            placeholder="Pregunta (p. ej. ¿Qué canción ponemos ahora?)" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            {opciones.map((o, i) => (
              <input key={i} value={o} maxLength={60}
                onChange={e => setOpciones(opciones.map((x, j) => j === i ? e.target.value : x))}
                placeholder={`Opción ${i + 1}${i >= 2 ? ' (opcional)' : ''}`} className="border border-gray-200 rounded-lg px-3 py-2 text-sm" />
            ))}
          </div>
          <button type="submit" disabled={ocupado} className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">
            Lanzar encuesta
          </button>
        </form>
      )}
      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
    </section>
  )
}

interface Porra {
  id: string; local: string; visitante: string
  estado: 'abierta' | 'cerrada' | 'resuelta'
  goles_local: number | null; goles_visitante: number | null
  total: number
  apuestas: { numero: number; tipo: string; goles_local: number; goles_visitante: number; puntos: number | null }[] | null
}

function PorraStaff() {
  const [porra, setPorra] = useState<Porra | null>(null)
  const [local, setLocal] = useState('')
  const [visitante, setVisitante] = useState('')
  const [gl, setGl] = useState(0)
  const [gv, setGv] = useState(0)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/juegos/porra', { cache: 'no-store' })
      if (res.ok) setPorra((await res.json()).porra)
    } catch {}
  }, [])
  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const hacer = async (fn: () => Promise<string>) => {
    setOcupado(true)
    setError('')
    try { setError(await fn()); await cargar() } finally { setOcupado(false) }
  }

  const crear = (e: React.FormEvent) => {
    e.preventDefault()
    hacer(async () => {
      const err = await llamar('/api/juegos/porra', 'POST', { local, visitante })
      if (!err) { setLocal(''); setVisitante(''); setGl(0); setGv(0) }
      return err
    })
  }

  const accion = (body: Record<string, unknown>) => porra && hacer(() => llamar(`/api/juegos/porra/${porra.id}`, 'PATCH', body))
  const activa = porra && porra.estado !== 'resuelta'
  const numero = 'w-16 border border-gray-200 rounded-lg px-2 py-2 text-sm text-center'

  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-5">
      <p className="font-bold mb-3">⚽ Porra del partido</p>
      {porra && (
        <div className="mb-4">
          <p className="text-xs text-gray-500 mb-1">
            {porra.estado === 'abierta' ? 'Apuestas abiertas' : porra.estado === 'cerrada' ? 'Apuestas cerradas, partido en juego' : 'Resuelta'}
            {' · '}{porra.total} mesas han apostado
          </p>
          <p className="font-semibold mb-2">
            {porra.local} {porra.estado === 'resuelta' ? `${porra.goles_local} – ${porra.goles_visitante}` : 'vs'} {porra.visitante}
          </p>
          {porra.apuestas && porra.apuestas.length > 0 && (
            <ul className="text-sm space-y-0.5 mb-3 max-h-48 overflow-y-auto">
              {porra.apuestas.map((a, i) => (
                <li key={i} className="flex justify-between">
                  <span>{nombreMesa(a)}</span>
                  <span>{a.goles_local} – {a.goles_visitante}{a.puntos !== null && <strong className="ml-2">{a.puntos === 3 ? '🎯 exacto' : a.puntos === 1 ? '✓ ganador' : ''}</strong>}</span>
                </li>
              ))}
            </ul>
          )}
          {activa && (
            <div className="flex flex-wrap items-center gap-2">
              {porra.estado === 'abierta' && (
                <button onClick={() => accion({ accion: 'cerrar' })} disabled={ocupado} className="bg-gray-800 text-white font-bold text-sm px-4 py-2 rounded-xl disabled:opacity-50">
                  Cerrar apuestas
                </button>
              )}
              <span className="text-sm text-gray-500 ml-1">Resultado:</span>
              <input type="number" min={0} max={20} value={gl} onChange={e => setGl(Number(e.target.value))} className={numero} />
              <span>–</span>
              <input type="number" min={0} max={20} value={gv} onChange={e => setGv(Number(e.target.value))} className={numero} />
              <button onClick={() => confirm(`¿Resultado final ${porra.local} ${gl} – ${gv} ${porra.visitante}?`) && accion({ accion: 'resolver', goles_local: gl, goles_visitante: gv })}
                disabled={ocupado} className="bg-green-600 text-white font-bold text-sm px-4 py-2 rounded-xl disabled:opacity-50">
                Dar resultado
              </button>
              <button onClick={() => confirm('¿Cancelar la porra? Se borran todas las apuestas.') && accion({ accion: 'cancelar' })}
                disabled={ocupado} className="text-gray-400 hover:text-red-500 text-xs underline">
                Cancelar
              </button>
            </div>
          )}
        </div>
      )}
      {!activa && (
        <form onSubmit={crear} className="flex flex-wrap items-center gap-2">
          <input value={local} onChange={e => setLocal(e.target.value)} maxLength={40} placeholder="Equipo local" className="flex-1 min-w-[8rem] border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <span className="text-gray-400">vs</span>
          <input value={visitante} onChange={e => setVisitante(e.target.value)} maxLength={40} placeholder="Visitante" className="flex-1 min-w-[8rem] border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <button type="submit" disabled={ocupado} className="bg-accent text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">
            Crear porra
          </button>
        </form>
      )}
      <p className="text-[11px] text-gray-400 mt-3">Sin dinero. Cierra las apuestas cuando empiece el partido. Puntos: 3 por resultado exacto, 1 por acertar ganador o empate.</p>
      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
    </section>
  )
}

interface BingoEstado {
  partida: null | {
    id: string; fase: 'espera' | 'jugando' | 'fin'; cancelada: boolean
    mesas: { numero: number; tipo: string }[]; bolas: number[]
    linea: { numero: number; tipo: string }[] | null; bingo: { numero: number; tipo: string }[] | null
  }
}

/** El bingo funciona solo; aquí solo se ve cómo va y se puede cancelar si hace falta. */
function BingoStaff() {
  const [estado, setEstado] = useState<BingoEstado | null>(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/juegos/bingo', { cache: 'no-store' })
      if (res.ok) setEstado(await res.json())
    } catch {}
  }, [])
  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const p = estado?.partida
  const lista = (ms: { numero: number; tipo: string }[]) => ms.map(nombreMesa).join(', ')
  const cancelar = async () => {
    if (!p || !confirm('¿Cancelar la partida de bingo en curso?')) return
    setError(await llamar(`/api/juegos/bingo/${p.id}`, 'DELETE'))
    cargar()
  }

  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-5 md:col-span-2">
      <p className="font-bold mb-1">🎱 Bingo automático</p>
      <p className="text-xs text-gray-500 mb-3">
        Lo abre cualquier mesa desde Juegos → Bingo. Tras 60 s para apuntarse (mínimo 2 mesas) las bolas salen solas cada 6 s
        y el sistema canta la línea y el bingo. No tienes que hacer nada.
      </p>
      {!p ? <p className="text-sm text-gray-400">No hay partidas recientes.</p> : (
        <div className="text-sm space-y-1">
          <p>
            <strong>{p.cancelada ? 'Cancelada' : p.fase === 'espera' ? 'Esperando mesas' : p.fase === 'jugando' ? 'En juego' : 'Terminada'}</strong>
            {' · '}{p.mesas.length} mesas{p.mesas.length > 0 && ` (${lista(p.mesas)})`}
            {p.bolas.length > 0 && ` · ${p.bolas.length} bolas`}
          </p>
          {p.linea && <p>📣 Línea: {lista(p.linea)}</p>}
          {p.bingo && <p>🎉 Bingo: {lista(p.bingo)}</p>}
          {p.fase !== 'fin' && (
            <button onClick={cancelar} className="text-gray-400 hover:text-red-500 text-xs underline">Cancelar partida</button>
          )}
        </div>
      )}
      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
    </section>
  )
}
