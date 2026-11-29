import { LanguagesIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { LANGUAGES, type Language } from '../i18n/config'
import { useAppStore } from '../core/stores/app'

/** 语言切换下拉：写入 app store，由 i18n 模块订阅并切换 */
export function LanguageSwitcher({ showLabel = false }: { showLabel?: boolean }) {
  const { t, i18n } = useTranslation()
  const setLanguage = useAppStore((s) => s.setLanguage)
  const current = (i18n.resolvedLanguage ?? i18n.language) as Language
  const label = LANGUAGES.find((l) => l.code === current)?.label

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={showLabel ? 'sm' : 'icon'}
          aria-label={t('layout.language')}
          title={t('layout.language')}
        >
          <LanguagesIcon />
          {showLabel && label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={current} onValueChange={(v) => setLanguage(v as Language)}>
          {LANGUAGES.map((l) => (
            <DropdownMenuRadioItem key={l.code} value={l.code} lang={l.code}>
              {l.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
