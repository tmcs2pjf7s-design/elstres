'use client'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'

/** Mesa desde la que se juega: la guarda la página del QR (/mesa/<id>). */
export const MESA_KEY = 'chat_mesa'
/** Pasado este tiempo hay que volver a escanear el QR (para no jugar con la mesa de otro día). */
const MESA_VALIDA_MS = 6 * 60 * 60 * 1000
const POLL_MS = 2000
const LETRAS = ['A', 'B', 'C', 'D']

export function recordarMesa(id: string) {
  try { localStorage.setItem(MESA_KEY, JSON.stringify({ id, ts: Date.now() })) } catch {}
}

function mesaGuardada(): string | null {
  try {
    const raw = localStorage.getItem(MESA_KEY)
    if (!raw) return null
    const { id, ts } = JSON.parse(raw)
    return typeof id === 'string' && Date.now() - ts < MESA_VALIDA_MS ? id : null
  } catch {
    return null
  }
}

interface Fila { mesa_id?: string; numero: number; tipo: 'mesa' | 'barra'; puntos: number; aciertos: number }
interface Estado {
  mesa: { id: string; numero: number; tipo: 'mesa' | 'barra' } | null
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
  miMesa?: null | { unida: boolean; respuesta: number | null; correcta: boolean | null; puntos: number | null }
}

export default function Juegos() {
  const { t } = useLanguage()
  const [mesaId, setMesaId] = useState<string | null>(null)
  const [listo, setListo] = useState(false)
  const [estado, setEstado] = useState<Estado | null>(null)
  const [fin, setFin] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  /** Respuesta enviada desde este móvil, para marcarla antes del siguiente refresco. */
  const [elegida, setElegida] = useState<{ numero: number; opcion: number } | null>(null)

  useEffect(() => {
    setMesaId(mesaGuardada())
    setListo(true)
  }, [])

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/trivial${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (!res.ok) return
      const e: Estado = await res.json()
      setEstado(e)
      setFin(Date.now() + (e.partida?.restante_ms ?? 0))
    } catch {}
  }, [mesaId])

  useEffect(() => {
    if (!listo) return
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [listo, cargar])

  // Cuenta atrás local entre refrescos.
  useEffect(() => {
    if (estado?.partida?.fase !== 'pregunta') return
    const iv = setInterval(() => setAhora(Date.now()), 250)
    return () => clearInterval(iv)
  }, [estado?.partida?.fase])

  const unirse = async () => {
    setError('')
    const res = await fetch('/api/trivial/unirse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesa: mesaId }),
    })
    if (res.status === 403) setError(t('juegos.errorExpulsada'))
    else if (!res.ok) setError(t('juegos.errorGeneral'))
    cargar()
  }

  const responder = async (opcion: number) => {
    const p = estado?.partida
    if (!p || enviando) return
    setEnviando(true)
    setError('')
    setElegida({ numero: p.numero, opcion })
    try {
      const res = await fetch('/api/trivial/responder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa: mesaId, numero: p.numero, opcion }),
      })
      if (!res.ok) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setElegida(null)
        setError(t(motivo === 'tiempo' ? 'juegos.errorTiempo'
          : motivo === 'ya' ? 'juegos.errorYa'
          : motivo === 'expulsada' ? 'juegos.errorExpulsada'
          : 'juegos.errorGeneral'))
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const nombreMesa = (f: { numero: number; tipo: 'mesa' | 'barra' }) =>
    `${f.tipo === 'barra' ? t('mesa.label.barra') : t('mesa.label.mesa')} ${f.numero}`

  if (!listo || !estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>

  const p = estado.partida
  const mesa = estado.mesa
  const mi = estado.miMesa
  const clasif = estado.clasificacion ?? []

  const cabecera = (
    <div className="flex items-center justify-between gap-3 mb-4">
      <div>
        <h2 className="text-xl font-black text-parchment">🧠 {t('juegos.trivial.titulo')}</h2>
        <p className="text-sand/70 text-sm">{t('juegos.trivial.subtitulo')}</p>
      </div>
      {mesa && <span className="shrink-0 bg-surface border border-amber/60 text-amber text-sm font-bold rounded-xl px-3 py-1.5">{nombreMesa(mesa)}</span>}
    </div>
  )

  const tabla = clasif.length > 0 && (
    <div className="bg-surface rounded-2xl border border-line p-4 mt-4">
      <p className="text-parchment font-bold text-sm mb-2">{p?.fase === 'fin' ? `🏆 ${t('juegos.clasificacionFinal')}` : t('juegos.clasificacion')}</p>
      <ol className="space-y-1">
        {clasif.map((f, i) => {
          const mia = mesa && f.mesa_id === mesa.id
          return (
            <li key={`${f.tipo}-${f.numero}`} className={`flex items-center gap-3 text-sm rounded-lg px-2 py-1 ${mia ? 'bg-amber text-ink font-bold' : 'text-parchment'}`}>
              <span className="w-6 text-right">{i === 0 && f.puntos > 0 ? '🥇' : i === 1 && f.puntos > 0 ? '🥈' : i === 2 && f.puntos > 0 ? '🥉' : `${i + 1}.`}</span>
              <span className="flex-1">{nombreMesa(f)}</span>
              <span className={mia ? 'text-ink/70' : 'text-sand/70'}>{f.aciertos} ✓</span>
              <span className="w-14 text-right font-bold">{f.puntos}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )

  if (!p) {
    return <>{cabecera}<Caja>{t('juegos.sinPartida')}</Caja></>
  }

  if (!mesa) {
    return <>{cabecera}<Caja>📱 {t('juegos.escaneaQr')}</Caja>{tabla}</>
  }

  if (p.fase === 'fin') {
    return <>{cabecera}<Caja>{t('juegos.fin')}</Caja>{tabla}</>
  }

  if (mi && !mi.unida) {
    return (
      <>
        {cabecera}
        <Caja>
          <p className="mb-3">{p.fase === 'espera' ? t('juegos.esperaUnirse') : t('juegos.enCurso')}</p>
          <button onClick={unirse} className="bg-amber text-ink font-bold text-sm px-5 py-2.5 rounded-xl">
            {t('juegos.unirse').replace('{mesa}', nombreMesa(mesa))}
          </button>
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </Caja>
        {tabla}
      </>
    )
  }

  if (p.fase === 'espera' || !p.pregunta) {
    return <>{cabecera}<Caja>✅ {t('juegos.apuntados')}</Caja>{tabla}</>
  }

  const q = p.pregunta
  const respuesta = mi?.respuesta ?? (elegida?.numero === p.numero ? elegida.opcion : null)
  const restante = p.fase === 'pregunta' ? Math.max(0, Math.ceil((fin - ahora) / 1000)) : 0
  const revelada = p.fase === 'respuesta'

  return (
    <>
      {cabecera}
      <div className="bg-surface rounded-2xl border border-line p-5">
        <div className="flex items-center justify-between text-xs text-sand/70 mb-2">
          <span>{t('juegos.preguntaN').replace('{n}', String(p.numero)).replace('{total}', String(p.total))} · {q.categoria}</span>
          {!revelada && <span className={`font-bold text-base ${restante <= 5 ? 'text-red-400' : 'text-amber'}`}>⏱ {restante}s</span>}
        </div>
        {!revelada && (
          <div className="h-1.5 bg-ink rounded-full overflow-hidden mb-4">
            <div className="h-full bg-amber transition-all duration-300" style={{ width: `${(restante / p.segundos) * 100}%` }} />
          </div>
        )}
        <p className="text-parchment text-lg font-bold mb-4">{q.texto}</p>
        <div className="grid sm:grid-cols-2 gap-2">
          {q.opciones.map((o, i) => {
            const esCorrecta = revelada && q.correcta === i
            const esMia = respuesta === i
            const estilo = esCorrecta ? 'bg-green-600 border-green-500 text-white'
              : revelada && esMia ? 'bg-red-600/80 border-red-500 text-white'
              : esMia ? 'bg-amber border-amber text-ink'
              : 'bg-ink border-line text-parchment hover:border-amber'
            return (
              <button
                key={i}
                disabled={respuesta !== null || revelada || restante === 0 || enviando}
                onClick={() => responder(i)}
                className={`text-left border rounded-xl px-4 py-3 text-sm font-semibold transition-colors disabled:cursor-default ${estilo} ${respuesta !== null && !esMia && !esCorrecta ? 'opacity-50' : ''}`}
              >
                <span className="mr-2 opacity-70">{LETRAS[i]}</span>{o}
              </button>
            )
          })}
        </div>
        <p className="text-sm mt-4 text-sand">
          {revelada
            ? (mi?.correcta ? `🎉 ${t('juegos.acierto').replace('{puntos}', String(mi.puntos ?? 0))}`
              : respuesta !== null ? `❌ ${t('juegos.fallo')}` : `⌛ ${t('juegos.sinResponder')}`)
              + ` ${t('juegos.esperaSiguiente')}`
            : respuesta !== null ? `✅ ${t('juegos.respondido')}` : t('juegos.unaRespuesta')}
        </p>
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      </div>
      {tabla}
    </>
  )
}

function Caja({ children }: { children: React.ReactNode }) {
  return <div className="bg-surface rounded-2xl border border-line p-6 text-sand text-sm">{children}</div>
}
