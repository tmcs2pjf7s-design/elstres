'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useLanguage } from '@/context/LanguageContext'
import { mesaGuardada, useNombreMesa } from './juegos/mesa'
import SelectorMesa, { MesaLista } from './juegos/SelectorMesa'

// Cada juego se descarga solo cuando se abre, para que /chat siga siendo ligero.
const Cargando = () => <p className="text-sand text-sm">…</p>
const Trivial = dynamic(() => import('./juegos/Trivial'), { ssr: false, loading: Cargando })
const Bingo = dynamic(() => import('./juegos/Bingo'), { ssr: false, loading: Cargando })
const Dibuja = dynamic(() => import('./juegos/Dibuja'), { ssr: false, loading: Cargando })
const TresEnRaya = dynamic(() => import('./juegos/TresEnRaya'), { ssr: false, loading: Cargando })
const Encuesta = dynamic(() => import('./juegos/Encuesta'), { ssr: false, loading: Cargando })
const Porra = dynamic(() => import('./juegos/Porra'), { ssr: false, loading: Cargando })

type Juego = 'trivial' | 'bingo' | 'dibuja' | 'tres' | 'encuesta' | 'porra'
const JUEGOS: Juego[] = ['trivial', 'bingo', 'dibuja', 'tres', 'encuesta', 'porra']
const JUEGO_KEY = 'chat_juego'

/** Pestaña "Juegos" de /chat: menú con los juegos entre mesas. */
export default function Juegos() {
  const { t } = useLanguage()
  const [mesaId, setMesaId] = useState<string | null>(null)
  const [juego, setJuego] = useState<Juego>('trivial')
  const [listo, setListo] = useState(false)
  const [mesas, setMesas] = useState<MesaLista[]>([])
  const [cambiando, setCambiando] = useState(false)
  const nombreMesa = useNombreMesa()

  useEffect(() => {
    setMesaId(mesaGuardada())
    try {
      const g = new URLSearchParams(window.location.search).get('juego') ?? localStorage.getItem(JUEGO_KEY)
      if (JUEGOS.includes(g as Juego)) setJuego(g as Juego)
    } catch {}
    setListo(true)
    fetch('/api/data/mesas', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : []))
      .then((ms: MesaLista[]) => setMesas(ms.map(({ id, numero, tipo }) => ({ id, numero, tipo }))))
      .catch(() => {})
  }, [])

  const elegir = (j: Juego) => {
    setJuego(j)
    try { localStorage.setItem(JUEGO_KEY, j) } catch {}
  }

  if (!listo) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>

  const mesa = mesas.find(m => m.id === mesaId)

  return (
    <>
      {!mesaId || cambiando ? (
        <SelectorMesa
          mesas={mesas}
          onElegida={id => { setMesaId(id); setCambiando(false) }}
          onCancelar={mesaId ? () => setCambiando(false) : undefined}
        />
      ) : (
        <div className="flex items-center justify-between gap-3 bg-surface border border-line rounded-xl px-4 py-2.5 mb-4 text-sm">
          <span className="text-sand">
            {t('juegos.selector.jugandoComo')} <strong className="text-amber">{mesa ? nombreMesa(mesa) : '…'}</strong>
          </span>
          <button onClick={() => setCambiando(true)} className="text-sand underline text-xs">{t('juegos.selector.cambiar')}</button>
        </div>
      )}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-5">
        {([
          ['trivial', '🧠', t('juegos.menu.trivial')],
          ['bingo', '🎱', t('juegos.menu.bingo')],
          ['dibuja', '🎨', t('juegos.menu.dibuja')],
          ['tres', '⭕', t('juegos.menu.tres')],
          ['encuesta', '📊', t('juegos.menu.encuesta')],
          ['porra', '⚽', t('juegos.menu.porra')],
        ] as [Juego, string, string][]).map(([j, icono, label]) => (
          <button
            key={j}
            onClick={() => elegir(j)}
            aria-pressed={juego === j}
            className={`rounded-xl px-3 py-2.5 text-sm font-semibold border transition-colors ${
              juego === j ? 'bg-amber/15 border-amber text-amber' : 'bg-surface border-line text-sand hover:text-parchment'}`}
          >
            <span className="mr-1.5">{icono}</span>{label}
          </button>
        ))}
      </div>
      {juego === 'trivial' && <Trivial mesaId={mesaId} />}
      {juego === 'bingo' && <Bingo mesaId={mesaId} />}
      {juego === 'dibuja' && <Dibuja mesaId={mesaId} />}
      {juego === 'tres' && <TresEnRaya mesaId={mesaId} />}
      {juego === 'encuesta' && <Encuesta mesaId={mesaId} />}
      {juego === 'porra' && <Porra mesaId={mesaId} />}
    </>
  )
}
