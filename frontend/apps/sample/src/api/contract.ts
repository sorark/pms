import type { AssertEqual, CurrentUser, LoginResult } from '@raku/framework/core'
import type { Schemas } from '.'

// 编译期检查：框架约定的登录接口结构与本系统后台（OpenAPI）一致，后台改动后这里会报错
export const _authContract: [
  AssertEqual<CurrentUser, Schemas['CurrentUser']>,
  AssertEqual<LoginResult, Schemas['LoginResponse']>,
] = [true, true]
