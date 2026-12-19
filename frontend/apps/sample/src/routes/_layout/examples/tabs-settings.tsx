import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { TabsExample } from '@/components/tabs-example'

export const Route = createFileRoute('/_layout/examples/tabs-settings')({
  beforeLoad: requirePermission('system:user:view'),
  component: function TabsSettingsPage() {
    const { t } = useTranslation()
    return <TabsExample text={t('tabsExample.settingsText')} />
  },
})
