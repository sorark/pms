/**
 * 登录相关结构：框架与后台约定的接口（/api/auth/login、/api/auth/me）。
 * 业务系统应在自己的类型文件中用 AssertEqual 校验与后台 OpenAPI 生成的类型一致。
 */
export interface CurrentUser {
  id: string
  username: string
  name: string
  avatar?: string | null
  roles: string[]
  /** 权限码，'*' 表示全部权限 */
  permissions: string[]
}

export interface LoginParams {
  username: string
  password: string
}

export interface LoginResult {
  token: string
  user: CurrentUser
}
