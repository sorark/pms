import { useTranslation } from 'react-i18next'
import { PageContainer, RouteTabs } from '@sorark/raku/pro'
import { Card, CardContent } from '@sorark/raku/ui/card'

/**
 * 路由页签示例：两个画面合成一个菜单项（menu.ts 的 match），各画面的 PageContainer tabs 放同样的 RouteTabs。
 * 第二个页签需要用户管理的查看权限，只有一个页签可见时不显示页签栏
 */
export function TabsExample({ text }: { text: string }) {
  const { t } = useTranslation()
  return (
    <PageContainer
      title={t('tabsExample.title')}
      description={t('tabsExample.description')}
      tabs={
        <RouteTabs
          items={[
            { to: '/examples/tabs', label: t('tabsExample.overview') },
            {
              to: '/examples/tabs-settings',
              label: t('tabsExample.settings'),
              permission: 'system:user:view',
            },
          ]}
        />
      }
    >
      <Card>
        <CardContent>{text}</CardContent>
      </Card>
    </PageContainer>
  )
}
