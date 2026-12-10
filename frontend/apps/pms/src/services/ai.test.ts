import { aiApi, useAuthStore } from '@sorark/raku/core'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

describe('AI 助手（mock）', () => {
  it('全员（一般社員的权限由权限规则自动分配）和管理员都可以使用', async () => {
    loginAs('member')
    await expect(aiApi.settings()).resolves.toMatchObject({ chat: true })
    loginAs('admin')
    await expect(aiApi.settings()).resolves.toMatchObject({ chat: true })
  })

  it('对话：mock 按画面名称给出链接（真正的回答由后台的 AI 工具完成）', async () => {
    loginAs('member')
    const answer = await aiApi.chat({
      messages: [{ role: 'user', content: '受注在哪里？' }],
      screens: [{ title: '受注', path: '/orders' }],
    })
    expect(answer.content).toContain('/orders')
  })
})
