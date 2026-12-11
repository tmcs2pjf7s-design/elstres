'use client'
import { useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { mesaGuardada } from './juegos/mesa'
import Trivial from './juegos/Trivial'
import TresEnRaya from './juegos/TresEnRaya'
import Encuesta from './juegos/Encuesta'
import Porra from './juegos/Porra'

type Juego = 'trivial' | 'tres' | 'encuesta' | 'porra'
const JUEGOS: Juego[] = ['trivial', 'tres', 'encuesta', 'porra']
const JUEGO_KEY = 'chat_juego'

/** Pestaña "Juegos" de /chat: menú con los juegos entre mesas. */
export default function Juegos() {
  const { t } = useLanguage()
  const [mesaId, setMesaId] = useState<string | null>(null)
  const [juego, setJuego] = useState<Juego>('trivial')
  const [listo, setListo] = useState(false)

  useEffect(() => {
    setMesaId(mesaGuardada())
    try {
      const g = new URLSearchParams(window.location.search).get('juego') ?? localStorage.getItem(JUEGO_KEY)
      if (JUEGOS.includes(g as Juego)) setJuego(g as Juego)
    } catch {}
    setListo(true)
  }, [])

  const elegir = (j: Juego) => {
    setJuego(j)
    try { localStorage.setItem(JUEGO_KEY, j) } catch {}
  }

  if (!listo) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
        {([
          ['trivial', '🧠', t('juegos.menu.trivial')],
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
      {juego === 'tres' && <TresEnRaya mesaId={mesaId} />}
      {juego === 'encuesta' && <Encuesta mesaId={mesaId} />}
      {juego === 'porra' && <Porra mesaId={mesaId} />}
    </>
  )
}
