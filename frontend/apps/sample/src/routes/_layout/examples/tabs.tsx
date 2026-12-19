import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { TabsExample } from '@/components/tabs-example'

export const Route = createFileRoute('/_layout/examples/tabs')({
  component: function TabsOverviewPage() {
    const { t } = useTranslation()
    return <TabsExample text={t('tabsExample.overviewText')} />
  },
})
