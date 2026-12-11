'use client'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { Caja, clasesBoton, useNombreMesa, MesaInfo } from './mesa'

const POLL_MS = 4000

interface Apuesta extends MesaInfo { goles_local: number; goles_visitante: number; mia: boolean; puntos: number | null }
interface Estado {
  mesa: unknown
  porra: null | {
    id: string; local: string; visitante: string
    estado: 'abierta' | 'cerrada' | 'resuelta'
    goles_local: number | null; goles_visitante: number | null
    total: number
    apuestas: Apuesta[] | null
  }
  miApuesta: null | { goles_local: number; goles_visitante: number }
}

function Goles({ valor, onChange }: { valor: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => onChange(Math.max(0, valor - 1))} className="w-8 h-8 rounded-lg bg-ink border border-line text-parchment">−</button>
      <span className="w-8 text-center text-2xl font-black text-parchment">{valor}</span>
      <button type="button" onClick={() => onChange(Math.min(20, valor + 1))} className="w-8 h-8 rounded-lg bg-ink border border-line text-parchment">+</button>
    </div>
  )
}

export default function Porra({ mesaId }: { mesaId: string | null }) {
  const { t } = useLanguage()
  const nombreMesa = useNombreMesa()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [local, setLocal] = useState(0)
  const [visitante, setVisitante] = useState(0)
  const [editando, setEditando] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/juegos/porra${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (res.ok) setEstado(await res.json())
    } catch {}
  }, [mesaId])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const apostar = async () => {
    if (!estado?.porra || enviando) return
    setEnviando(true)
    setError('')
    try {
      const res = await fetch('/api/juegos/porra/apostar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa: mesaId, porra: estado.porra.id, goles_local: local, goles_visitante: visitante }),
      })
      if (!res.ok) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setError(t(motivo === 'cerrada' ? 'juegos.porra.errorCerrada' : 'juegos.errorGeneral'))
      } else {
        setEditando(false)
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const cabecera = (
    <div className="mb-4">
      <h2 className="text-xl font-black text-parchment">⚽ {t('juegos.porra.titulo')}</h2>
      <p className="text-sand/70 text-sm">{t('juegos.porra.subtitulo')}</p>
    </div>
  )

  if (!estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>
  const p = estado.porra
  if (!p) return <>{cabecera}<Caja>{t('juegos.porra.sin')}</Caja></>

  const mia = estado.miApuesta
  const puedeApostar = p.estado === 'abierta' && !!mesaId && !!estado.mesa
  const mostrarFormulario = puedeApostar && (!mia || editando)

  return (
    <>
      {cabecera}
      <div className="bg-surface rounded-2xl border border-line p-5">
        <div className="flex items-center justify-center gap-4 text-center mb-4">
          <p className="flex-1 text-parchment font-bold">{p.local}</p>
          {p.estado === 'resuelta'
            ? <p className="text-3xl font-black text-amber">{p.goles_local} – {p.goles_visitante}</p>
            : <p className="text-sand text-sm">vs</p>}
          <p className="flex-1 text-parchment font-bold">{p.visitante}</p>
        </div>

        {mostrarFormulario ? (
          <>
            <div className="flex items-center justify-center gap-6 mb-4">
              <Goles valor={local} onChange={setLocal} />
              <span className="text-sand">–</span>
              <Goles valor={visitante} onChange={setVisitante} />
            </div>
            <div className="text-center">
              <button onClick={apostar} disabled={enviando} className={clasesBoton}>{t('juegos.porra.apostar')}</button>
            </div>
          </>
        ) : (
          <p className="text-sm text-center text-sand">
            {!mesaId || !estado.mesa ? `📱 ${t('juegos.escaneaQr')}`
              : mia ? <>
                  {t('juegos.porra.tuApuesta')} <strong className="text-parchment">{mia.goles_local} – {mia.goles_visitante}</strong>
                  {puedeApostar && <> · <button onClick={() => { setLocal(mia.goles_local); setVisitante(mia.goles_visitante); setEditando(true) }} className="underline">{t('juegos.porra.cambiar')}</button></>}
                </>
              : t('juegos.porra.sinApuesta')}
          </p>
        )}

        <p className="text-xs text-sand/70 text-center mt-3">
          {p.estado === 'abierta' ? t('juegos.porra.abierta')
            : p.estado === 'cerrada' ? t('juegos.porra.cerrada')
            : t('juegos.porra.resuelta')}
          {' · '}{t('juegos.porra.apuestas').replace('{n}', String(p.total))}
        </p>
        {error && <p className="text-red-400 text-xs mt-2 text-center">{error}</p>}
      </div>

      {p.apuestas && p.apuestas.length > 0 && (
        <div className="bg-surface rounded-2xl border border-line p-4 mt-4">
          <p className="text-parchment font-bold text-sm mb-2">{p.estado === 'resuelta' ? `🏆 ${t('juegos.porra.ganadores')}` : t('juegos.porra.todas')}</p>
          <ul className="space-y-1">
            {p.apuestas.map((a, i) => (
              <li key={i} className={`flex items-center gap-3 text-sm rounded-lg px-2 py-1 ${a.mia ? 'bg-amber text-ink font-bold' : 'text-parchment'}`}>
                <span className="flex-1">{nombreMesa(a)}</span>
                <span>{a.goles_local} – {a.goles_visitante}</span>
                {a.puntos !== null && (
                  <span className="w-20 text-right">
                    {a.puntos === 3 ? `🎯 ${t('juegos.porra.exacto')}` : a.puntos === 1 ? `✓ ${t('juegos.porra.signo')}` : '—'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
