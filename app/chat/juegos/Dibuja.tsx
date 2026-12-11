'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { Caja, clasesBoton, useNombreMesa, MesaInfo } from './mesa'

const POLL_ESTADO_MS = 1500
const POLL_TRAZOS_MS = 800
const ENVIO_MS = 300
/** Lienzo lógico: las coordenadas viajan en 0–1000 (ancho) × 0–750 (alto). */
const ANCHO = 1000
const ALTO = 750
const COLORES = ['#120D06', '#E53935', '#1E88E5', '#43A047', '#FDD835', '#FB8C00', '#8E24AA', '#FFFFFF']
const GROSORES = [5, 12, 30]

type Segmento = { c: number; w: number; p: number[] }
interface Equipo extends MesaInfo { puntos: number; acertado: boolean; dibuja: boolean; yo: boolean }
interface Intento extends MesaInfo { id: number; acierto: boolean; texto: string | null; yo: boolean }
interface Estado {
  mesa: MesaInfo | null
  minMesas: number
  partida: null | {
    id: string
    fase: 'espera' | 'dibujando' | 'revelando' | 'fin'
    cancelada: boolean
    empiezaEnMs: number
    ronda: number
    totalRondas: number
    restanteMs: number
    siguienteEnMs: number
    dibujante: MesaInfo | null
    soyDibujante: boolean
    palabra: { es: string; ca: string; en: string } | null
    apuntada: boolean
    yoAcerte: boolean
    equipos: Equipo[]
    intentos: Intento[]
  }
}

function pintar(ctx: CanvasRenderingContext2D, s: Segmento) {
  ctx.strokeStyle = ctx.fillStyle = COLORES[s.c] ?? COLORES[0]
  ctx.lineWidth = GROSORES[s.w] ?? GROSORES[0]
  ctx.lineCap = ctx.lineJoin = 'round'
  if (s.p.length === 2) {
    ctx.beginPath()
    ctx.arc(s.p[0], s.p[1], ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(s.p[0], s.p[1])
  for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i], s.p[i + 1])
  ctx.stroke()
}

function limpiar(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ANCHO, ALTO)
}

export default function Dibuja({ mesaId }: { mesaId: string | null }) {
  const { t, locale } = useLanguage()
  const nombreMesa = useNombreMesa()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [recibido, setRecibido] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [intento, setIntento] = useState('')
  const [color, setColor] = useState(0)
  const [grosor, setGrosor] = useState(1)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ultimoId = useRef(0)
  const clave = useRef('')
  const pendientes = useRef<Segmento[]>([])
  const actual = useRef<Segmento | null>(null)
  const enviandoTrazos = useRef(false)

  const p = estado?.partida
  const rondaClave = p && (p.fase === 'dibujando' || p.fase === 'revelando') ? `${p.id}:${p.ronda}` : ''

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/juegos/dibuja${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (res.ok) { setEstado(await res.json()); setRecibido(Date.now()) }
    } catch {}
  }, [mesaId])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_ESTADO_MS)
    return () => clearInterval(iv)
  }, [cargar])

  useEffect(() => {
    const iv = setInterval(() => setAhora(Date.now()), 500)
    return () => clearInterval(iv)
  }, [])

  // Nueva ronda: lienzo en blanco y se piden sus trazos desde el principio.
  useEffect(() => {
    if (rondaClave === clave.current) return
    clave.current = rondaClave
    ultimoId.current = 0
    pendientes.current = []
    actual.current = null
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) limpiar(ctx)
  }, [rondaClave])

  // Trazos de la ronda (también para quien dibuja: así los recupera si recarga).
  useEffect(() => {
    if (!rondaClave) return
    const [partida, ronda] = rondaClave.split(':')
    let vivo = true
    const pedir = async () => {
      try {
        const res = await fetch(`/api/juegos/dibuja/trazos?partida=${partida}&ronda=${ronda}&desde=${ultimoId.current}`, { cache: 'no-store' })
        if (!res.ok || !vivo || clave.current !== rondaClave) return
        const filas: { id: number; d: Segmento | null }[] = await res.json()
        const ctx = canvasRef.current?.getContext('2d')
        if (!ctx) return
        for (const f of filas) {
          if (f.d) pintar(ctx, f.d)
          else limpiar(ctx)
          ultimoId.current = Math.max(ultimoId.current, f.id)
        }
      } catch {}
    }
    pedir()
    const iv = setInterval(pedir, POLL_TRAZOS_MS)
    return () => { vivo = false; clearInterval(iv) }
  }, [rondaClave])

  // Quien dibuja envía lo pendiente cada poco, en orden.
  const enviarTrazos = useCallback(async () => {
    if (enviandoTrazos.current || !p) return
    if (actual.current && actual.current.p.length >= 4) {
      const s = actual.current
      pendientes.current.push(s)
      // El siguiente trozo empieza en el último punto, para que la línea siga unida.
      actual.current = { c: s.c, w: s.w, p: s.p.slice(-2) }
    }
    if (!pendientes.current.length) return
    const lote = pendientes.current.splice(0, 30)
    enviandoTrazos.current = true
    try {
      await fetch('/api/juegos/dibuja/trazos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa: mesaId, ronda: p.ronda, trazos: lote }),
      })
    } catch {} finally {
      enviandoTrazos.current = false
    }
  }, [mesaId, p])

  const dibujando = !!p && p.fase === 'dibujando' && p.soyDibujante
  useEffect(() => {
    if (!dibujando) return
    const iv = setInterval(enviarTrazos, ENVIO_MS)
    return () => clearInterval(iv)
  }, [dibujando, enviarTrazos])

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [
      Math.max(0, Math.min(ANCHO, Math.round(((e.clientX - r.left) / r.width) * ANCHO))),
      Math.max(0, Math.min(ALTO, Math.round(((e.clientY - r.top) / r.height) * ALTO))),
    ]
  }

  const empezarTrazo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = punto(e)
    actual.current = { c: color, w: grosor, p: [x, y] }
    const ctx = e.currentTarget.getContext('2d')
    if (ctx) pintar(ctx, actual.current)
  }

  const moverTrazo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = actual.current
    if (!dibujando || !s) return
    const [x, y] = punto(e)
    const [lx, ly] = s.p.slice(-2)
    if (Math.abs(x - lx) + Math.abs(y - ly) < 3) return
    const ctx = e.currentTarget.getContext('2d')
    if (ctx) pintar(ctx, { c: s.c, w: s.w, p: [lx, ly, x, y] })
    s.p.push(x, y)
    if (s.p.length >= 398) { // tope por trozo: se cierra y sigue en otro
      pendientes.current.push(s)
      actual.current = { c: s.c, w: s.w, p: [x, y] }
    }
  }

  const acabarTrazo = () => {
    if (actual.current) {
      if (actual.current.p.length >= 2) pendientes.current.push(actual.current)
      actual.current = null
    }
  }

  const borrar = async () => {
    if (!p) return
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) limpiar(ctx)
    pendientes.current = []
    actual.current = null
    await fetch('/api/juegos/dibuja/trazos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mesa: mesaId, ronda: p.ronda, borrar: true }),
    }).catch(() => {})
  }

  const apuntarse = async () => {
    if (enviando) return
    setEnviando(true)
    setError('')
    try {
      const res = await fetch('/api/juegos/dibuja', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesa: mesaId }),
      })
      if (!res.ok) setError(t('juegos.errorGeneral'))
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const adivinar = async (e: React.FormEvent) => {
    e.preventDefault()
    const texto = intento.trim()
    if (!texto || enviando) return
    setEnviando(true)
    setError('')
    setAviso('')
    try {
      const res = await fetch('/api/juegos/dibuja/adivinar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesa: mesaId, texto }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setIntento('')
        setAviso(data.acierto ? `🎉 ${t('juegos.dibuja.correcto')}` : data.casi ? `🔥 ${t('juegos.dibuja.casi')}` : '')
      } else {
        setError(t(data.error === 'rapido' ? 'juegos.dibuja.errorRapido'
          : data.error === 'enlaces' ? 'chat.general.errorEnlace'
          : data.error === 'cerrada' ? 'juegos.dibuja.errorCerrada' : 'juegos.errorGeneral'))
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const cabecera = (
    <div className="mb-4">
      <h2 className="text-xl font-black text-parchment">🎨 {t('juegos.dibuja.titulo')}</h2>
      <p className="text-sand/70 text-sm">{t('juegos.dibuja.subtitulo')}</p>
    </div>
  )

  if (!estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>
  const sinMesa = !mesaId || !estado.mesa
  const seg = (ms: number) => Math.max(0, Math.ceil((ms - (ahora - recibido)) / 1000))
  const palabra = (w: { es: string; ca: string; en: string }) => w[locale as 'es' | 'ca' | 'en'] ?? w.es
  const botonAbrir = sinMesa
    ? <p>📱 {t('juegos.escaneaQr')}</p>
    : <button onClick={apuntarse} disabled={enviando} className={clasesBoton}>{t('juegos.dibuja.abrir')}</button>

  const clasificacion = p && p.equipos.length > 0 && (
    <div className="bg-surface rounded-2xl border border-line p-4 mt-4">
      <p className="text-parchment font-bold text-sm mb-2">{p.fase === 'fin' ? `🏆 ${t('juegos.clasificacionFinal')}` : t('juegos.clasificacion')}</p>
      <ol className="space-y-1">
        {p.equipos.map((e, i) => (
          <li key={`${e.tipo}-${e.numero}`} className={`flex items-center gap-2 text-sm rounded-lg px-2 py-1 ${e.yo ? 'bg-amber text-ink font-bold' : 'text-parchment'}`}>
            <span className="w-5 text-right">{i + 1}.</span>
            <span className="flex-1">{nombreMesa(e)}{e.dibuja && p.fase !== 'fin' && ' ✏️'}{e.acertado && ' ✓'}</span>
            <span className="font-bold">{e.puntos}</span>
          </li>
        ))}
      </ol>
    </div>
  )

  if (!p || (p.fase === 'fin' && p.cancelada)) {
    return (
      <>
        {cabecera}
        <Caja>
          <p className="mb-3">{p?.cancelada ? t('juegos.dibuja.cancelada') : t('juegos.dibuja.sin')}</p>
          {botonAbrir}
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </Caja>
      </>
    )
  }

  if (p.fase === 'fin') {
    return <>{cabecera}<Caja><p className="mb-3">🏁 {t('juegos.dibuja.fin')}</p>{botonAbrir}</Caja>{clasificacion}</>
  }

  if (p.fase === 'espera') {
    const faltan = Math.max(0, estado.minMesas - p.equipos.length)
    return (
      <>
        {cabecera}
        <div className="bg-surface rounded-2xl border border-line p-5">
          <p className="text-parchment font-bold text-lg mb-1">⏳ {t('juegos.bingo.empiezaEn').replace('{s}', String(seg(p.empiezaEnMs)))}</p>
          <p className="text-sand text-sm mb-3">
            {p.equipos.length ? `${t('juegos.bingo.apuntadas')}: ${p.equipos.map(nombreMesa).join(', ')}` : t('juegos.bingo.nadie')}
            {faltan > 0 && ` · ${t('juegos.bingo.faltan').replace('{n}', String(faltan))}`}
          </p>
          {p.apuntada ? <p className="text-sand text-sm">✅ {t('juegos.dibuja.apuntados')}</p>
            : sinMesa ? <p className="text-sand text-sm">📱 {t('juegos.escaneaQr')}</p>
            : <button onClick={apuntarse} disabled={enviando} className={clasesBoton}>{t('juegos.dibuja.apuntarse')}</button>}
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </div>
      </>
    )
  }

  // dibujando o revelando
  return (
    <>
      {cabecera}
      <div className="bg-surface rounded-2xl border border-line p-4">
        <div className="flex items-center justify-between text-xs text-sand mb-2 gap-2">
          <span>
            {t('juegos.dibuja.ronda').replace('{n}', String(p.ronda + 1)).replace('{total}', String(p.totalRondas))}
            {p.dibujante && ` · ✏️ ${p.soyDibujante ? t('juegos.dibuja.tuMesa') : nombreMesa(p.dibujante)}`}
          </span>
          {p.fase === 'dibujando'
            ? <span className={`font-bold text-base ${seg(p.restanteMs) <= 10 ? 'text-red-400' : 'text-amber'}`}>⏱ {seg(p.restanteMs)}s</span>
            : <span>{t('juegos.dibuja.siguiente').replace('{s}', String(seg(p.siguienteEnMs)))}</span>}
        </div>

        {p.palabra && (
          <p className={`text-center rounded-xl py-2 mb-3 font-black text-lg ${p.fase === 'revelando' ? 'bg-ink text-amber' : 'bg-amber text-ink'}`}>
            {p.fase === 'revelando' ? `${t('juegos.dibuja.era')} ` : `${t('juegos.dibuja.dibuja')} `}
            {palabra(p.palabra).toUpperCase()}
          </p>
        )}

        <canvas
          ref={canvasRef}
          width={ANCHO}
          height={ALTO}
          onPointerDown={empezarTrazo}
          onPointerMove={moverTrazo}
          onPointerUp={acabarTrazo}
          onPointerCancel={acabarTrazo}
          className={`w-full rounded-xl bg-white border border-line ${dibujando ? 'cursor-crosshair' : ''}`}
          style={{ touchAction: dibujando ? 'none' : 'auto', aspectRatio: `${ANCHO} / ${ALTO}` }}
        />

        {dibujando && (
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {COLORES.map((c, i) => (
              <button key={c} onClick={() => setColor(i)} aria-label={i === 7 ? t('juegos.dibuja.goma') : `${t('juegos.dibuja.color')} ${i + 1}`}
                className={`w-8 h-8 rounded-full border-2 ${color === i ? 'border-amber scale-110' : 'border-line'} ${i === 7 ? 'text-xs' : ''}`}
                style={{ background: c }}>
                {i === 7 ? '🧽' : ''}
              </button>
            ))}
            <span className="w-px h-6 bg-line mx-1" />
            {GROSORES.map((g, i) => (
              <button key={g} onClick={() => setGrosor(i)} aria-label={`${t('juegos.dibuja.grosor')} ${i + 1}`}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center ${grosor === i ? 'border-amber' : 'border-line'} bg-ink`}>
                <span className="rounded-full bg-parchment" style={{ width: 4 + i * 6, height: 4 + i * 6 }} />
              </button>
            ))}
            <button onClick={() => confirm(t('juegos.dibuja.confirmarBorrar')) && borrar()} className="ml-auto text-sand underline text-xs">
              🗑 {t('juegos.dibuja.borrar')}
            </button>
          </div>
        )}

        {!p.soyDibujante && p.fase === 'dibujando' && (
          p.yoAcerte ? <p className="text-amber font-bold text-sm mt-3">🎉 {t('juegos.dibuja.acertasteEspera')}</p>
          : !p.apuntada ? (
            sinMesa ? <p className="text-sand text-sm mt-3">📱 {t('juegos.escaneaQr')}</p>
            : <button onClick={apuntarse} disabled={enviando} className={`${clasesBoton} mt-3`}>{t('juegos.dibuja.unirse')}</button>
          ) : (
            <form onSubmit={adivinar} className="flex gap-2 mt-3">
              <input value={intento} onChange={e => setIntento(e.target.value)} maxLength={40} autoComplete="off"
                placeholder={t('juegos.dibuja.placeholder')}
                className="flex-1 bg-ink border border-line rounded-xl px-4 py-2.5 text-sm text-parchment placeholder:text-sand/50 focus:outline-none focus:border-amber" />
              <button type="submit" disabled={enviando || !intento.trim()} className={clasesBoton}>{t('juegos.dibuja.probar')}</button>
            </form>
          )
        )}
        {aviso && <p className="text-amber text-sm mt-2">{aviso}</p>}
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}

        {p.intentos.length > 0 && (
          <ul className="mt-3 space-y-0.5 text-sm max-h-36 overflow-y-auto">
            {p.intentos.slice().reverse().map(i => (
              <li key={i.id} className={i.acierto ? 'text-amber font-semibold' : 'text-sand'}>
                <span className="text-sand/60">{nombreMesa(i)}:</span>{' '}
                {i.acierto ? `✓ ${t('juegos.dibuja.haAcertado')}` : i.texto}
              </li>
            ))}
          </ul>
        )}
      </div>
      {clasificacion}
    </>
  )
}
