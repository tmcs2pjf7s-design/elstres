'use client'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { Caja } from './mesa'

const POLL_MS = 3000

interface Estado {
  mesa: unknown
  encuesta: null | { id: string; pregunta: string; opciones: string[]; estado: 'abierta' | 'cerrada'; votos: number[] | null }
  miVoto: number | null
}

export default function Encuesta({ mesaId }: { mesaId: string | null }) {
  const { t } = useLanguage()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/juegos/encuesta${mesaId ? `?mesa=${mesaId}` : ''}`, { cache: 'no-store' })
      if (res.ok) setEstado(await res.json())
    } catch {}
  }, [mesaId])

  useEffect(() => {
    cargar()
    const iv = setInterval(cargar, POLL_MS)
    return () => clearInterval(iv)
  }, [cargar])

  const votar = async (opcion: number) => {
    if (!estado?.encuesta || enviando) return
    setEnviando(true)
    setError('')
    try {
      const res = await fetch('/api/juegos/encuesta/votar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa: mesaId, encuesta: estado.encuesta.id, opcion }),
      })
      if (!res.ok) {
        const { error: motivo } = await res.json().catch(() => ({ error: '' }))
        setError(t(motivo === 'ya' ? 'juegos.encuesta.errorYa' : motivo === 'cerrada' ? 'juegos.encuesta.errorCerrada' : 'juegos.errorGeneral'))
      }
      await cargar()
    } finally {
      setEnviando(false)
    }
  }

  const cabecera = (
    <div className="mb-4">
      <h2 className="text-xl font-black text-parchment">📊 {t('juegos.encuesta.titulo')}</h2>
      <p className="text-sand/70 text-sm">{t('juegos.encuesta.subtitulo')}</p>
    </div>
  )

  if (!estado) return <p className="text-sand text-sm">{t('juegos.cargando')}</p>
  const e = estado.encuesta
  if (!e) return <>{cabecera}<Caja>{t('juegos.encuesta.sin')}</Caja></>

  const total = e.votos?.reduce((a, b) => a + b, 0) ?? 0
  const puedeVotar = e.estado === 'abierta' && !!mesaId && !!estado.mesa && estado.miVoto === null
  const max = e.votos ? Math.max(...e.votos) : 0

  return (
    <>
      {cabecera}
      <div className="bg-surface rounded-2xl border border-line p-5">
        <p className="text-parchment text-lg font-bold mb-4">{e.pregunta}</p>
        <div className="space-y-2">
          {e.opciones.map((o, i) => {
            const n = e.votos?.[i] ?? 0
            const pct = total ? Math.round((n / total) * 100) : 0
            return puedeVotar ? (
              <button key={i} onClick={() => votar(i)} disabled={enviando}
                className="w-full text-left bg-ink border border-line hover:border-amber rounded-xl px-4 py-3 text-sm font-semibold text-parchment">
                {o}
              </button>
            ) : (
              <div key={i} className={`relative overflow-hidden rounded-xl border px-4 py-3 text-sm ${estado.miVoto === i ? 'border-amber' : 'border-line'} bg-ink`}>
                <div className="absolute inset-y-0 left-0 bg-amber/20" style={{ width: `${pct}%` }} />
                <div className="relative flex justify-between gap-3 text-parchment">
                  <span className={e.estado === 'cerrada' && n === max && n > 0 ? 'font-bold' : ''}>
                    {e.estado === 'cerrada' && n === max && n > 0 && '🏆 '}{o}{estado.miVoto === i && ` · ${t('juegos.encuesta.tuVoto')}`}
                  </span>
                  {e.votos && <span className="text-sand">{pct}% ({n})</span>}
                </div>
              </div>
            )
          })}
        </div>
        <p className="text-sm mt-4 text-sand">
          {e.estado === 'cerrada' ? t('juegos.encuesta.cerrada')
            : !mesaId || !estado.mesa ? `📱 ${t('juegos.escaneaQr')}`
            : estado.miVoto !== null ? `✅ ${t('juegos.encuesta.votado')}`
            : t('juegos.encuesta.unVoto')}
          {e.votos && ` · ${t('juegos.encuesta.votos').replace('{n}', String(total))}`}
        </p>
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      </div>
    </>
  )
}
