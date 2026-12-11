'use client'
import { useLanguage } from '@/context/LanguageContext'

/** Mesa desde la que se juega: la guarda la página del QR (/mesa/<id>). */
export const MESA_KEY = 'chat_mesa'
/** Pasado este tiempo hay que volver a escanear el QR (para no jugar con la mesa de otro día). */
const MESA_VALIDA_MS = 6 * 60 * 60 * 1000

export interface MesaInfo { numero: number; tipo: 'mesa' | 'barra' | string }

export function recordarMesa(id: string) {
  try { localStorage.setItem(MESA_KEY, JSON.stringify({ id, ts: Date.now() })) } catch {}
}

export function mesaGuardada(): string | null {
  try {
    const raw = localStorage.getItem(MESA_KEY)
    if (!raw) return null
    const { id, ts } = JSON.parse(raw)
    return typeof id === 'string' && Date.now() - ts < MESA_VALIDA_MS ? id : null
  } catch {
    return null
  }
}

/** "Mesa 5" / "Barra 2" en el idioma actual. */
export function useNombreMesa() {
  const { t } = useLanguage()
  return (m: MesaInfo) => `${m.tipo === 'barra' ? t('mesa.label.barra') : t('mesa.label.mesa')} ${m.numero}`
}

export function Caja({ children }: { children: React.ReactNode }) {
  return <div className="bg-surface rounded-2xl border border-line p-6 text-sand text-sm">{children}</div>
}

export const clasesBoton = 'bg-amber text-ink font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-50'
