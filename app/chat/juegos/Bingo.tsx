'use client'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { Caja, clasesBoton, useNombreMesa, MesaInfo } from './mesa'

const POLL_MS = 2000

interface Estado {
  mesa: MesaInfo | null
  minMesas: number
  partida: null | {
    id: string
    fase: 'espera' | 'jugando' | 'fin'
    cancelada: boolean
    empiezaEnMs: number
    siguienteEnMs: number
    mesas: MesaInfo[]
    bolas: number[]
    linea: MesaInfo[] | null
    bingo: MesaInfo[] | null
  }
  carton: number[] | null
}

function Carton({ numeros, salidas }: { numeros: number[]; salidas: Set<number> }) {
  return (
    <div className="grid grid-cols-9 gap-1">
      {numeros.map((n, i) => (
        <div key={i} className={`aspect-square rounded-md flex items-center justify-center text-sm sm:text-base font-bold ${
          n === 0 ? 'bg-ink/40'
          : salidas.has(n) ? 'bg-amber text-ink'
          : 'bg-parchment text-ink'}`}>
          {n || ''}
        </div>
      ))}
    </div>
  )
}

export default function Bingo({ mesaId }: { mesaId: string | null }) {
  const { t } = useLanguage()
  const nombreMesa = useNombreMesa()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [recibido, setRecibido] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/juegos/bingo${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (res.ok) { setEstado(await res.json()); setRecibido(Date.now()) }
    } catch {}
  }, [mesaId])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  useEffect(() => {
    const iv = setInterval(() => setAhora(Date.now()), 500)
    return () => clearInterval(iv)
  }, [])

  const apuntarse = async () => {
    if (enviando) return
    setEnviando(true)
    setError('')
    try {
      const res = await fetch('/api/juegos/bingo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesa: mesaId }),
      })
      if (!res.ok) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setError(t(motivo === 'empezada' ? 'juegos.bingo.errorEmpezada' : 'juegos.errorGeneral'))
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const cabecera = (
    <div className="mb-4">
      <h2 className="text-xl font-black text-parchment">🎱 {t('juegos.bingo.titulo')}</h2>
      <p className="text-sand/70 text-sm">{t('juegos.bingo.subtitulo')}</p>
    </div>
  )

  if (!estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>
  const sinMesa = !mesaId || !estado.mesa
  const p = estado.partida
  const carton = estado.carton
  const listaMesas = (ms: MesaInfo[]) => ms.map(nombreMesa).join(', ')
  const seg = (ms: number) => Math.max(0, Math.ceil((ms - (ahora - recibido)) / 1000))

  const botonAbrir = sinMesa
    ? <p>📱 {t('juegos.escaneaQr')}</p>
    : <button onClick={apuntarse} disabled={enviando} className={clasesBoton}>{t('juegos.bingo.abrir')}</button>

  if (!p) {
    return <>{cabecera}<Caja><p className="mb-3">{t('juegos.bingo.sin')}</p>{botonAbrir}{error && <p className="text-red-400 text-xs mt-2">{error}</p>}</Caja></>
  }

  if (p.fase === 'espera') {
    const faltan = Math.max(0, estado.minMesas - p.mesas.length)
    return (
      <>
        {cabecera}
        <div className="bg-surface rounded-2xl border border-line p-5">
          <p className="text-parchment font-bold text-lg mb-1">⏳ {t('juegos.bingo.empiezaEn').replace('{s}', String(seg(p.empiezaEnMs)))}</p>
          <p className="text-sand text-sm mb-3">
            {p.mesas.length ? `${t('juegos.bingo.apuntadas')}: ${listaMesas(p.mesas)}` : t('juegos.bingo.nadie')}
            {faltan > 0 && ` · ${t('juegos.bingo.faltan').replace('{n}', String(faltan))}`}
          </p>
          {carton ? (
            <>
              <p className="text-sand text-xs mb-2">{t('juegos.bingo.tuCarton')}</p>
              <Carton numeros={carton} salidas={new Set()} />
            </>
          ) : sinMesa ? <p className="text-sand text-sm">📱 {t('juegos.escaneaQr')}</p> : (
            <button onClick={apuntarse} disabled={enviando} className={clasesBoton}>{t('juegos.bingo.apuntarse')}</button>
          )}
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </div>
      </>
    )
  }

  if (p.cancelada) {
    return <>{cabecera}<Caja><p className="mb-3">{t('juegos.bingo.cancelada')}</p>{botonAbrir}{error && <p className="text-red-400 text-xs mt-2">{error}</p>}</Caja></>
  }

  const salidas = new Set(p.bolas)
  const ultima = p.bolas[p.bolas.length - 1]
  const anteriores = p.bolas.slice(-6, -1).reverse()
  const quedan = carton ? carton.filter(n => n > 0 && !salidas.has(n)).length : 0
  const gane = (ms: MesaInfo[] | null) => !!estado.mesa && !!ms?.some(m => m.numero === estado.mesa!.numero && m.tipo === estado.mesa!.tipo)

  return (
    <>
      {cabecera}
      {p.bingo && (
        <div className={`rounded-2xl p-5 mb-4 text-center ${gane(p.bingo) ? 'bg-amber text-ink' : 'bg-surface border border-amber text-parchment'}`}>
          <p className="text-2xl font-black">🎉 {gane(p.bingo) ? t('juegos.bingo.ganasBingo') : t('juegos.bingo.bingoDe').replace('{mesas}', listaMesas(p.bingo))}</p>
          <p className="text-sm mt-1 opacity-80">{t('juegos.bingo.conBolas').replace('{n}', String(p.bolas.length))}</p>
          {!sinMesa && <button onClick={apuntarse} disabled={enviando} className="mt-3 bg-ink text-amber font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50">{t('juegos.bingo.otra')}</button>}
        </div>
      )}

      <div className="bg-surface rounded-2xl border border-line p-5">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-20 h-20 shrink-0 rounded-full bg-amber text-ink flex items-center justify-center text-4xl font-black shadow-lg">
            {ultima ?? '–'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sand text-xs mb-1">
              {p.fase === 'jugando'
                ? t('juegos.bingo.siguiente').replace('{s}', String(seg(p.siguienteEnMs)))
                : t('juegos.bingo.terminada')}
              {' · '}{t('juegos.bingo.bolaN').replace('{n}', String(p.bolas.length))}
            </p>
            <div className="flex gap-1.5 flex-wrap">
              {anteriores.map(n => (
                <span key={n} className="w-8 h-8 rounded-full bg-ink border border-line text-parchment text-sm font-bold flex items-center justify-center">{n}</span>
              ))}
            </div>
          </div>
        </div>

        {p.linea && (
          <p className={`text-sm font-bold mb-3 rounded-lg px-3 py-2 ${gane(p.linea) ? 'bg-amber text-ink' : 'bg-ink text-amber'}`}>
            📣 {gane(p.linea) ? t('juegos.bingo.ganasLinea') : t('juegos.bingo.lineaDe').replace('{mesas}', listaMesas(p.linea))}
          </p>
        )}

        {carton ? (
          <>
            <div className="flex justify-between text-xs text-sand mb-2">
              <span>{t('juegos.bingo.tuCarton')}</span>
              {!p.bingo && <span>{t('juegos.bingo.quedan').replace('{n}', String(quedan))}</span>}
            </div>
            <Carton numeros={carton} salidas={salidas} />
          </>
        ) : (
          <p className="text-sand text-sm">{t('juegos.bingo.sinCarton')}</p>
        )}

        <details className="mt-4">
          <summary className="text-sand text-xs cursor-pointer">{t('juegos.bingo.panel')}</summary>
          <div className="grid grid-cols-10 gap-1 mt-2">
            {Array.from({ length: 90 }, (_, i) => i + 1).map(n => (
              <span key={n} className={`text-[11px] text-center rounded py-0.5 ${salidas.has(n) ? 'bg-amber text-ink font-bold' : 'bg-ink text-sand/50'}`}>{n}</span>
            ))}
          </div>
        </details>
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      </div>
    </>
  )
}
