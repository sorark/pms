import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  KeyRoundIcon,
  LogOutIcon,
  MenuIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftIcon,
  SunIcon,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../ui/breadcrumb'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { findMenuTrail, useLayoutConfig, useMenuTitle } from './menu'
import { authApi } from '../core/auth-api'
import { useAppStore, type Theme } from '../core/stores/app'
import { useAuthStore } from '../core/stores/auth'
import { queryClient } from '../core/query-client'
import { LanguageSwitcher } from './language-switcher'
import { AiAssistant } from './ai-assistant'
import { JobCenter } from '../system/job-center'
import { NotificationCenter } from '../system/notification-center'
import { ModalForm } from '../pro/modal-form'
import { passwordChangeSchema } from '../system/types'
import { usePasswordPolicy } from '../system/password-policy'
import { tr } from '../i18n/translate'

function AppBreadcrumb() {
  const menuTitle = useMenuTitle()
  const { menu } = useLayoutConfig()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const trail = findMenuTrail(pathname, menu)
  if (!trail.length) return null
  return (
    <Breadcrumb className="hidden sm:block">
      <BreadcrumbList>
        {trail.map((item, i) => (
          <Fragment key={item.title}>
            {i > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {/* 当前页是菜单项本身时不是链接；在其下级页面（详细、编辑等）时可点击返回 */}
              {i === trail.length - 1 && pathname.replace(/\/$/, '') === item.to ? (
                <BreadcrumbPage>{menuTitle(item.title)}</BreadcrumbPage>
              ) : item.to ? (
                <BreadcrumbLink asChild>
                  <Link to={item.to}>{menuTitle(item.title)}</Link>
                </BreadcrumbLink>
              ) : (
                <span>{menuTitle(item.title)}</span>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

function ThemeToggle() {
  const { t } = useTranslation()
  const { theme, setTheme } = useAppStore()
  const Icon = theme === 'dark' ? MoonIcon : theme === 'light' ? SunIcon : MonitorIcon
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('layout.theme')}>
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          <DropdownMenuRadioItem value="light">{t('layout.themeLight')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">{t('layout.themeDark')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">{t('layout.themeSystem')}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function UserMenu() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const { userInfo } = useLayoutConfig()
  const logout = useAuthStore((s) => s.logout)
  const navigate = useNavigate()
  const [changingPassword, setChangingPassword] = useState(false)
  usePasswordPolicy()
  const handleLogout = async () => {
    await authApi.logout().catch(() => undefined)
    logout()
    queryClient.clear()
    navigate({ to: '/login' })
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="gap-2 px-2" aria-label={t('layout.userMenu')}>
            <Avatar className="size-7">
              <AvatarImage src={user?.avatar ?? undefined} alt={user?.name} />
              <AvatarFallback className="text-xs">{user?.name?.[0]}</AvatarFallback>
            </Avatar>
            <span className="hidden flex-col items-start leading-tight sm:flex">
              <span className="text-sm">{user?.name}</span>
              {userInfo && (
                <span
                  className="max-w-48 truncate text-xs font-normal text-muted-foreground"
                  data-testid="user-info"
                >
                  {userInfo}
                </span>
              )}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="text-sm font-medium">{user?.name}</div>
            {userInfo && <div className="text-xs wrap-anywhere">{userInfo}</div>}
            <div className="text-xs text-muted-foreground">{user?.username}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setChangingPassword(true)}>
            <KeyRoundIcon />
            {t('layout.changePassword')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={handleLogout}>
            <LogOutIcon />
            {t('layout.logout')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ModalForm
        title={t('system.password.title')}
        open={changingPassword}
        onOpenChange={setChangingPassword}
        schema={passwordChangeSchema}
        fields={[
          { name: 'oldPassword', label: t('system.password.old'), type: 'password' },
          { name: 'newPassword', label: t('system.password.new'), type: 'password' },
          { name: 'confirm', label: t('system.password.confirm'), type: 'password' },
        ]}
        defaultValues={{ oldPassword: '', newPassword: '', confirm: '' }}
        onSubmit={async ({ oldPassword, newPassword }) => {
          await authApi.changePassword({ oldPassword, newPassword })
          toast.success(tr('system.password.success'))
        }}
      />
    </>
  )
}

export function Header({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { t } = useTranslation()
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        aria-label={t('layout.openMenu')}
        onClick={onOpenMobileNav}
      >
        <MenuIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="hidden md:inline-flex"
        aria-label={t('layout.toggleSidebar')}
        onClick={toggleSidebar}
      >
        <PanelLeftIcon />
      </Button>
      <AppBreadcrumb />
      <div className="ml-auto flex items-center gap-1">
        <AiAssistant />
        <NotificationCenter />
        <JobCenter />
        <LanguageSwitcher />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  )
}
