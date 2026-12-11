'use client'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { Caja, clasesBoton, useNombreMesa, MesaInfo } from './mesa'

const POLL_MS = 2000

interface Estado {
  mesa: MesaInfo | null
  partida: null | {
    id: string
    tablero: string
    turno: 'X' | 'O'
    estado: 'esperando' | 'jugando' | 'fin'
    ganador: 'X' | 'O' | 'E' | 'A' | null
    yo: 'X' | 'O'
    x: MesaInfo
    o: MesaInfo | null
  }
  retos: ({ id: string } & MesaInfo)[]
}

export default function TresEnRaya({ mesaId }: { mesaId: string | null }) {
  const { t } = useLanguage()
  const nombreMesa = useNombreMesa()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/juegos/tres-en-raya${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (res.ok) setEstado(await res.json())
    } catch {}
  }, [mesaId])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const accion = async (body: Record<string, unknown>) => {
    if (enviando) return
    setEnviando(true)
    setError('')
    try {
      const res = await fetch('/api/juegos/tres-en-raya', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesa: mesaId, ...body }),
      })
      if (!res.ok) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setError(t(motivo === 'no_disponible' ? 'juegos.tres.errorNoDisponible'
          : motivo === 'ocupada' ? 'juegos.tres.errorOcupada'
          : motivo === 'turno' ? 'juegos.tres.errorTurno' : 'juegos.errorGeneral'))
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const cabecera = (
    <div className="mb-4">
      <h2 className="text-xl font-black text-parchment">⭕ {t('juegos.tres.titulo')}</h2>
      <p className="text-sand/70 text-sm">{t('juegos.tres.subtitulo')}</p>
    </div>
  )

  if (!estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>
  if (!mesaId || !estado.mesa) return <>{cabecera}<Caja>📱 {t('juegos.escaneaQr')}</Caja></>

  const p = estado.partida
  const enJuego = p && p.estado !== 'fin'

  const listaRetos = !enJuego && (
    <div className="bg-surface rounded-2xl border border-line p-4 mt-4">
      <p className="text-parchment font-bold text-sm mb-2">{t('juegos.tres.retos')}</p>
      {estado.retos.length === 0
        ? <p className="text-sand/70 text-sm">{t('juegos.tres.sinRetos')}</p>
        : (
          <ul className="space-y-2">
            {estado.retos.map(r => (
              <li key={r.id} className="flex items-center justify-between gap-3 text-sm text-parchment">
                <span>{t('juegos.tres.retaA').replace('{mesa}', nombreMesa(r))}</span>
                <button onClick={() => accion({ accion: 'aceptar', id: r.id })} disabled={enviando} className={clasesBoton}>
                  {t('juegos.tres.aceptar')}
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )

  if (!p || (p.estado === 'fin' && !p.o)) {
    return (
      <>
        {cabecera}
        <Caja>
          {p?.estado === 'fin' && <p className="mb-3">{t('juegos.tres.retoCaducado')}</p>}
          <button onClick={() => accion({ accion: 'crear' })} disabled={enviando} className={clasesBoton}>
            {t('juegos.tres.crear')}
          </button>
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </Caja>
        {listaRetos}
      </>
    )
  }

  if (p.estado === 'esperando') {
    return (
      <>
        {cabecera}
        <Caja>
          <p className="mb-3">⏳ {t('juegos.tres.esperandoRival')}</p>
          <button onClick={() => accion({ accion: 'abandonar', id: p.id })} disabled={enviando} className="text-sand underline text-xs">
            {t('juegos.tres.cancelar')}
          </button>
          {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </Caja>
      </>
    )
  }

  const rival = p.yo === 'X' ? p.o! : p.x
  const miTurno = p.estado === 'jugando' && p.turno === p.yo
  const mensaje = p.estado === 'jugando'
    ? (miTurno ? `👉 ${t('juegos.tres.tuTurno')}` : `⏳ ${t('juegos.tres.turnoRival').replace('{mesa}', nombreMesa(rival))}`)
    : p.ganador === p.yo ? `🎉 ${t('juegos.tres.ganas')}`
    : p.ganador === 'E' ? `🤝 ${t('juegos.tres.empate')}`
    : p.ganador === 'A' ? t('juegos.tres.abandonada')
    : `😅 ${t('juegos.tres.pierdes').replace('{mesa}', nombreMesa(rival))}`

  return (
    <>
      {cabecera}
      <div className="bg-surface rounded-2xl border border-line p-5">
        <p className="text-sm text-sand mb-1">
          {t('juegos.tres.vs').replace('{yo}', p.yo).replace('{mesa}', nombreMesa(rival))}
        </p>
        <p className="text-parchment font-bold mb-4">{mensaje}</p>
        <div className="grid grid-cols-3 gap-2 w-64 max-w-full mx-auto">
          {p.tablero.split('').map((c, i) => (
            <button
              key={i}
              onClick={() => accion({ accion: 'mover', id: p.id, casilla: i })}
              disabled={!miTurno || c !== '-' || enviando}
              aria-label={`${t('juegos.tres.casilla')} ${i + 1}`}
              className={`aspect-square rounded-xl border text-4xl font-black flex items-center justify-center ${
                c === '-' ? (miTurno ? 'bg-ink border-line hover:border-amber' : 'bg-ink border-line') : 'bg-ink border-line'}
                ${c === 'X' ? 'text-amber' : 'text-parchment'}`}
            >
              {c === '-' ? '' : c}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-center gap-3">
          {p.estado === 'jugando' ? (
            <button onClick={() => confirm(t('juegos.tres.confirmarRendirse')) && accion({ accion: 'abandonar', id: p.id })} disabled={enviando} className="text-sand underline text-xs">
              {t('juegos.tres.rendirse')}
            </button>
          ) : (
            <button onClick={() => accion({ accion: 'crear' })} disabled={enviando} className={clasesBoton}>
              {t('juegos.tres.otra')}
            </button>
          )}
        </div>
        {error && <p className="text-red-400 text-xs mt-2 text-center">{error}</p>}
      </div>
      {listaRetos}
    </>
  )
}
