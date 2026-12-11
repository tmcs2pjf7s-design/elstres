'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useLanguage } from '@/context/LanguageContext'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import SalaGeneral from './SalaGeneral'
import ChatPrivado from './ChatPrivado'
import Juegos from './Juegos'

type Pestana = 'general' | 'privado' | 'juegos'
const PESTANAS: Pestana[] = ['general', 'privado', 'juegos']
const PESTANA_KEY = 'chat_pestana'

export default function ChatContent() {
  const { t } = useLanguage()
  const [pestana, setPestana] = useState<Pestana>('general')

  useEffect(() => {
    try {
      const deUrl = new URLSearchParams(window.location.search).get('tab')
      const guardada = deUrl ?? localStorage.getItem(PESTANA_KEY)
      if (PESTANAS.includes(guardada as Pestana)) setPestana(guardada as Pestana)
    } catch {}
  }, [])

  const elegir = (p: Pestana) => {
    setPestana(p)
    try { localStorage.setItem(PESTANA_KEY, p) } catch {}
  }

  return (
    <div className="min-h-screen bg-ink font-sans flex flex-col">
      <header className="bg-surface border-b border-line">
        <div className="max-w-3xl mx-auto px-5 h-14 flex items-center gap-3">
          <Link href="/" className="text-sand text-sm font-medium hover:text-parchment">{t('legal.backHome')}</Link>
          <span className="font-display uppercase font-normal text-lg text-parchment">Frankfurt Els Tr3s</span>
          <LanguageSwitcher className="ml-auto" />
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto px-5 py-8 flex-1 flex flex-col">
        <h1 className="text-3xl font-black mb-4 text-parchment">{t('chat.title')}</h1>

        <div className="flex flex-wrap gap-2 mb-4" role="tablist">
          {([
            ['general', t('chat.tab.general')],
            ['privado', t('chat.tab.privado')],
            ['juegos', t('chat.tab.juegos')],
          ] as [Pestana, string][]).map(([p, label]) => (
            <button
              key={p}
              role="tab"
              aria-selected={pestana === p}
              onClick={() => elegir(p)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
                pestana === p ? 'bg-amber text-ink' : 'bg-surface border border-line text-sand hover:text-parchment'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {pestana === 'general' ? <SalaGeneral /> : pestana === 'privado' ? <ChatPrivado /> : <Juegos />}
      </main>
    </div>
  )
}
