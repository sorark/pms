/** 模拟后端按 Accept-Language 返回本地化错误信息 */
const MESSAGES = {
  'zh-CN': {
    sessionExpired: '登录已过期，请重新登录',
    badCredentials: '用户名或密码错误',
    userNotFound: '用户不存在',
    forbidden: '无权限',
    emailExists: '邮箱已存在',
  },
  ja: {
    sessionExpired: 'セッションの有効期限が切れました。再度ログインしてください',
    badCredentials: 'ユーザー名またはパスワードが正しくありません',
    userNotFound: 'ユーザーが存在しません',
    forbidden: '権限がありません',
    emailExists: 'このメールアドレスは既に使用されています',
  },
  en: {
    sessionExpired: 'Your session has expired. Please sign in again',
    badCredentials: 'Incorrect username or password',
    userNotFound: 'User not found',
    forbidden: 'Permission denied',
    emailExists: 'Email already exists',
  },
} as const

export type MessageKey = keyof (typeof MESSAGES)['en']

export function serverMessage(request: Request, key: MessageKey) {
  const lang = request.headers.get('Accept-Language') ?? ''
  const table = lang.startsWith('zh')
    ? MESSAGES['zh-CN']
    : lang.startsWith('ja')
      ? MESSAGES.ja
      : MESSAGES.en
  return table[key]
}
