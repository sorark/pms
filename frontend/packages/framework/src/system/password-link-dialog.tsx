import { CheckIcon, CopyIcon, LinkIcon, MailIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { copyText } from '../core/clipboard'
import { formatDateTime } from '../core/datetime'
import { Button } from '../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Input } from '../ui/input'
import { usePasswordLink } from './api'
import type { PasswordLinkDelivery, PasswordLinkResponse } from './types'

/** 发出链接的对象用户（SysUser 或业务画面中的账号信息） */
export interface PasswordLinkTarget {
  id: string
  name: string
  email?: string | null
  /** 已设置密码：发出的是重置链接；否则为首次设置（邀请） */
  passwordSet: boolean
}

export interface PasswordLinkDialogProps {
  /** null 时关闭 */
  user: PasswordLinkTarget | null
  onClose: () => void
  /** 刚创建用户后打开：在说明前显示「已创建用户」 */
  justCreated?: boolean
}

/** 后台未配置 base-url 时返回的是路径：补上当前网址，便于直接转交 */
const absoluteUrl = (url: string) => (url.startsWith('/') ? window.location.origin + url : url)

/**
 * 设置密码链接对话框：有邮箱时可以邮件发给本人，也可以生成链接（只显示一次）由管理员转交。
 * 用户管理的「重置密码」、新建用户后，以及业务画面中创建账号后使用。
 */
export function PasswordLinkDialog({ user, onClose, justCreated }: PasswordLinkDialogProps) {
  return (
    <Dialog open={user !== null} onOpenChange={(o) => !o && onClose()}>
      {/* 换了对象或关闭后重新打开时，从选择方式开始 */}
      {user && (
        <PasswordLinkContent
          key={user.id}
          user={user}
          onClose={onClose}
          justCreated={justCreated}
        />
      )}
    </Dialog>
  )
}

function PasswordLinkContent({
  user,
  onClose,
  justCreated,
}: PasswordLinkDialogProps & { user: PasswordLinkTarget }) {
  const { t } = useTranslation()
  const issue = usePasswordLink()
  const [result, setResult] = useState<PasswordLinkResponse | null>(null)
  const [copied, setCopied] = useState(false)

  const k = user.passwordSet ? 'reset' : 'invite'
  const send = async (delivery: PasswordLinkDelivery) => {
    try {
      setResult(await issue.mutateAsync({ id: user.id, delivery }))
    } catch {
      // 错误已由请求层提示（如未配置邮件），可以改为生成链接
    }
  }
  const url = result?.url ? absoluteUrl(result.url) : ''
  const urlInput = useRef<HTMLInputElement>(null)
  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true)
      toast.success(t('system.user.passwordLink.copied'))
    } else {
      // 浏览器不允许自动复制：选中链接，让用户自己复制
      urlInput.current?.focus()
      urlInput.current?.select()
      toast.error(t('system.user.passwordLink.copyFailed'))
    }
  }
  const expiresAt = result ? formatDateTime(result.expiresAt) : ''

  return (
    // 子元素可以收缩（min-w-0）：长的文字、按钮不会把对话框撑宽
    <DialogContent data-testid="password-link-dialog" className="*:min-w-0">
      <DialogHeader>
        <DialogTitle>{t(`system.user.passwordLink.${k}Title`, { name: user.name })}</DialogTitle>
        <DialogDescription>
          {justCreated && (
            <span className="block font-medium text-foreground">
              {t('system.user.passwordLink.created', { name: user.name })}
            </span>
          )}
          {t(`system.user.passwordLink.${k}Description`)}
        </DialogDescription>
      </DialogHeader>

      {!result &&
        (user.email ? (
          <p className="text-sm wrap-anywhere" data-testid="password-link-mail-to">
            {t('system.user.passwordLink.mailTo', { email: user.email })}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('system.user.passwordLink.noEmail')}</p>
        ))}
      {result?.delivery === 'mail' && (
        <p className="text-sm wrap-anywhere" role="status">
          {t('system.user.passwordLink.mailSent', { email: result.email ?? '', expiresAt })}
        </p>
      )}
      {result?.delivery === 'link' && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Input
              ref={urlInput}
              readOnly
              value={url}
              aria-label={t('system.user.passwordLink.linkLabel')}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono text-xs"
              data-testid="password-link-url"
            />
            <Button variant="outline" onClick={copy}>
              {copied ? <CheckIcon /> : <CopyIcon />}
              {t('system.user.passwordLink.copy')}
            </Button>
          </div>
          <p className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
            {t('system.user.passwordLink.linkShown', { expiresAt })}
          </p>
        </div>
      )}

      {/* 按钮放不下时换行 */}
      <DialogFooter className="sm:flex-wrap">
        {result ? (
          <Button onClick={onClose}>{t('common.close')}</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              {justCreated ? t('system.user.passwordLink.later') : t('common.cancel')}
            </Button>
            <Button
              variant={user.email ? 'outline' : 'default'}
              loading={issue.isPending && issue.variables?.delivery === 'link'}
              disabled={issue.isPending}
              onClick={() => send('link')}
            >
              <LinkIcon />
              {t('system.user.passwordLink.link')}
            </Button>
            {user.email && (
              <Button
                loading={issue.isPending && issue.variables?.delivery === 'mail'}
                disabled={issue.isPending}
                onClick={() => send('mail')}
              >
                <MailIcon />
                {t('system.user.passwordLink.mail')}
              </Button>
            )}
          </>
        )}
      </DialogFooter>
    </DialogContent>
  )
}
