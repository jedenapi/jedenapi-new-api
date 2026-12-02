import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const installLabels: Record<string, string> = {
  de: 'App installieren',
  en: 'Install app',
  fr: 'Installer l’application',
  ja: 'アプリをインストール',
  ko: '앱 설치',
  pl: 'Zainstaluj aplikację',
  ru: 'Установить приложение',
  vi: 'Cài đặt ứng dụng',
  zh: '安装应用',
  'zh-tw': '安裝應用程式',
}

export function PwaInstallButton({ className }: { className?: string }) {
  const { i18n } = useTranslation()
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true)
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    const onAppInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [])

  if (!installPrompt || isInstalled) return null

  const language = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase()
  const label =
    installLabels[language] ||
    installLabels[language.split('-')[0]] ||
    installLabels.en

  const handleInstall = async () => {
    const prompt = installPrompt
    await prompt.prompt()
    await prompt.userChoice
    setInstallPrompt(null)
  }

  return (
    <Button
      type='button'
      size='sm'
      variant='outline'
      className={cn(
        'h-8 rounded-lg px-3.5 text-xs font-medium',
        className
      )}
      onClick={() => void handleInstall()}
    >
      {label}
    </Button>
  )
}
