'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { recordarMesa, useNombreMesa, clasesBoton } from './mesa'

export interface MesaLista { id: string; numero: number; tipo: 'mesa' | 'barra' }

const UUID_EN_URL = /\/mesa\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i

/**
 * Elegir desde qué mesa se juega: escaneando el QR de la mesa con la cámara
 * o seleccionándola de la lista.
 */
export default function SelectorMesa({ mesas, onElegida, onCancelar }: {
  mesas: MesaLista[]
  onElegida: (id: string) => void
  onCancelar?: () => void
}) {
  const { t } = useLanguage()
  const nombreMesa = useNombreMesa()
  const [modo, setModo] = useState<'elegir' | 'escanear'>('elegir')
  const [error, setError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)

  const elegir = useCallback((id: string) => {
    recordarMesa(id)
    onElegida(id)
  }, [onElegida])

  const pararCamara = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach(tr => tr.stop())
    streamRef.current = null
  }, [])

  useEffect(() => pararCamara, [pararCamara])

  // Refs para que la cámara no se reinicie cuando cambian las props o el idioma.
  const actual = useRef({ mesas, elegir, t })
  actual.current = { mesas, elegir, t }

  useEffect(() => {
    if (modo !== 'escanear') { pararCamara(); return }
    let cancelado = false
    setError('')
    ;(async () => {
      try {
        // jsqr solo se descarga cuando alguien quiere escanear.
        const [{ default: jsQR }, stream] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }),
        ])
        if (cancelado) { stream.getTracks().forEach(tr => tr.stop()); return }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d', { willReadFrequently: true })
        const tick = () => {
          if (!canvas || !ctx || !videoRef.current) return
          const v = videoRef.current
          if (v.readyState === v.HAVE_ENOUGH_DATA) {
            canvas.width = v.videoWidth
            canvas.height = v.videoHeight
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })
            if (code?.data) {
              const id = code.data.match(UUID_EN_URL)?.[1]?.toLowerCase()
              if (id && actual.current.mesas.some(m => m.id === id)) {
                pararCamara()
                actual.current.elegir(id)
                return
              }
              setError(actual.current.t('juegos.selector.qrNoValido'))
            }
          }
          rafRef.current = requestAnimationFrame(tick)
        }
        rafRef.current = requestAnimationFrame(tick)
      } catch {
        if (!cancelado) setError(actual.current.t('juegos.selector.errorCamara'))
      }
    })()
    return () => { cancelado = true; pararCamara() }
  }, [modo, pararCamara])

  const grupos: [string, MesaLista[]][] = [
    [t('mesa.label.mesa'), mesas.filter(m => m.tipo !== 'barra')],
    [t('mesa.label.barra'), mesas.filter(m => m.tipo === 'barra')],
  ]

  return (
    <div className="bg-surface rounded-2xl border border-amber/60 p-5 mb-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <p className="text-parchment font-bold">{t('juegos.selector.titulo')}</p>
          <p className="text-sand/70 text-sm">{t('juegos.selector.subtitulo')}</p>
        </div>
        {onCancelar && <button onClick={onCancelar} className="text-sand underline text-xs shrink-0">{t('juegos.selector.cancelar')}</button>}
      </div>

      <div className="flex gap-2 mb-4">
        {([['elegir', `🔢 ${t('juegos.selector.elegir')}`], ['escanear', `📷 ${t('juegos.selector.escanear')}`]] as const).map(([m, label]) => (
          <button key={m} onClick={() => setModo(m)} aria-pressed={modo === m}
            className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold border ${modo === m ? 'bg-amber text-ink border-amber' : 'bg-ink border-line text-sand'}`}>
            {label}
          </button>
        ))}
      </div>

      {modo === 'elegir' ? (
        mesas.length === 0 ? <p className="text-sand text-sm">{t('juegos.cargando')}</p> : (
          <div className="space-y-3">
            {grupos.filter(([, ms]) => ms.length > 0).map(([titulo, ms]) => (
              <div key={titulo}>
                <p className="text-xs text-sand/70 mb-1.5">{titulo}</p>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {ms.map(m => (
                    <button key={m.id} onClick={() => elegir(m.id)} title={nombreMesa(m)}
                      className="bg-ink border border-line hover:border-amber rounded-xl py-2.5 text-parchment font-bold">
                      {m.numero}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div>
          <canvas ref={canvasRef} className="hidden" />
          <div className="rounded-xl overflow-hidden bg-ink border border-line max-w-xs mx-auto">
            <video ref={videoRef} className="w-full aspect-square object-cover" muted playsInline />
          </div>
          <p className="text-sand/70 text-xs text-center mt-2">{t('juegos.selector.apunta')}</p>
          {error && (
            <div className="text-center mt-2">
              <p className="text-red-400 text-xs mb-2">{error}</p>
              <button onClick={() => setModo('elegir')} className={clasesBoton}>{t('juegos.selector.elegir')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
