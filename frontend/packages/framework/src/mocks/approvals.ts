/**
 * 承认机制的 MSW 模拟（与后台 raku-system ApprovalService 一致）。由 createSystemMocks 组装，
 * 业务系统通过 createSystemMocks({ approvalTypes }) 定义申请种类，在提交接口中调用 system.submitApproval。
 */
import { http, HttpResponse } from 'msw'
import type {
  ApprovalActionType,
  ApprovalDetail,
  ApprovalRequest,
  ApprovalStatus,
  ApprovalStepStatus,
  SysUser,
} from '../system/types'

type Lang = 'zh-CN' | 'ja' | 'en'
type Localized = Record<Lang, string>

/** 承认路线中的一步：有某权限的人，或指定的用户 */
export interface MockApprovalStep {
  name: Localized
  permission?: string
  userIds?: string[]
}

/** 申请种类（对应后台的 ApprovalHandler） */
export interface MockApprovalType {
  type: string
  name: Localized
  /** 承认路线（提交、再申请时计算） */
  route: (payload: Record<string, unknown>, applicant: SysUser) => MockApprovalStep[]
  /** 可查看这种申请全部记录的权限 */
  viewPermission?: string
  /**
   * 最后一步承认时执行（与后台 ApprovalHandler.onApproved 对应）；
   * 返回 Response（错误响应）时承认失败，什么都不改变
   */
  onApproved?: (
    payload: Record<string, unknown>,
    request: Request,
    context: { snapshot: Record<string, unknown> | null; applicantId: string },
  ) => Response | void
}

/** 对象的进行中申请（后台 ApprovalRef） */
export interface MockApprovalRef {
  id: string
  subjectKey: string
  status: ApprovalStatus
  version: number
}

/** system.submitApproval / resubmitApproval 的参数 */
export interface MockApprovalSubmit {
  summary: string
  payload: Record<string, unknown>
  snapshot?: Record<string, unknown> | null
  /** 同一对象只允许一个进行中的申请 */
  subjectKey?: string
}

interface Deps {
  api: string
  types: MockApprovalType[]
  users: () => SysUser[]
  currentUser: (request: Request) => SysUser | undefined
  permissionsOf: (user: SysUser) => string[]
  notify: (
    request: Request,
    userIds: string[],
    options: { type: string; title: Localized; link?: string },
  ) => number
  langOf: (request: Request) => Lang
  newId: (prefix: string) => string
}

interface MockStep {
  stepNo: number
  name: Localized
  permission?: string
  userIds: string[]
  status: ApprovalStepStatus
  actedBy?: SysUser
  actedAt?: string
  comment?: string
}

interface MockApproval {
  request: Omit<ApprovalRequest, 'typeName' | 'stepName'>
  payload: Record<string, unknown>
  snapshot: Record<string, unknown> | null
  subjectKey?: string
  /** 各回的步骤（下标 0 为第 1 回） */
  rounds: MockStep[][]
  actions: {
    round: number
    stepNo?: number
    action: ApprovalActionType
    actorId: string
    actorName: string
    actedAt: string
    comment?: string
  }[]
}

const L = (zh: string, ja: string, en: string): Localized => ({ 'zh-CN': zh, ja, en })

const ERRORS = {
  notFound: [
    'error.approvalNotFound',
    L('申请不存在', '申請が見つかりません', 'Request not found'),
  ],
  duplicate: [
    'error.approvalDuplicate',
    L(
      '该对象已有处理中的申请',
      'この対象には処理中の申請がすでにあります',
      'There is already an open request for this item',
    ),
  ],
  noApprover: [
    'error.approvalNoApprover',
    L(
      '没有人能承认这个申请，请联系管理员',
      'この申請を承認できる人がいません。管理者に連絡してください。',
      'No one can approve this request. Please contact the administrator.',
    ),
  ],
  notPending: [
    'error.approvalNotPending',
    L(
      '该申请不在待承认状态',
      'この申請は承認待ちではありません',
      'This request is not awaiting approval',
    ),
  ],
  notReturned: [
    'error.approvalNotReturned',
    L(
      '只有被退回的申请可以重新提交',
      '差し戻された申請のみ再申請できます',
      'Only returned requests can be resubmitted',
    ),
  ],
  finished: [
    'error.approvalFinished',
    L(
      '该申请已经结束',
      'この申請はすでに完了しています',
      'This request has already been completed',
    ),
  ],
  notApprover: [
    'error.approvalNotApprover',
    L(
      '你不是这一步的承认人',
      'このステップの承認者ではありません',
      'You are not an approver for this step',
    ),
  ],
  commentRequired: [
    'error.approvalCommentRequired',
    L('请填写理由', '理由を入力してください', 'Please enter a reason'),
  ],
  forbidden: ['error.forbidden', L('无权限', '権限がありません', 'Permission denied')],
  optimisticLock: [
    'error.optimisticLock',
    L(
      '该数据已被他人修改，你的修改未保存。请重新打开后再编辑',
      'このデータは他のユーザーによって変更されています。変更は保存されていません。開き直してから編集してください',
      'This data has been changed by someone else. Your changes were not saved; please reopen it and try again',
    ),
  ],
} as const satisfies Record<string, readonly [string, Localized]>

const NOTIFICATION = {
  requested: (actor: string, type: Localized, summary: string) =>
    L(
      `${actor} 提交了待承认的申请：${type['zh-CN']}「${summary}」`,
      `${actor} さんから承認依頼が届きました：${type.ja}「${summary}」`,
      `${actor} sent a request for approval: ${type.en} "${summary}"`,
    ),
  approved: (_actor: string, type: Localized, summary: string) =>
    L(
      `申请已承认：${type['zh-CN']}「${summary}」`,
      `申請が承認されました：${type.ja}「${summary}」`,
      `Your request was approved: ${type.en} "${summary}"`,
    ),
  returned: (actor: string, type: Localized, summary: string) =>
    L(
      `${actor} 退回了你的申请：${type['zh-CN']}「${summary}」`,
      `${actor} さんが申請を差し戻しました：${type.ja}「${summary}」`,
      `${actor} returned your request: ${type.en} "${summary}"`,
    ),
  rejected: (actor: string, type: Localized, summary: string) =>
    L(
      `${actor} 驳回了你的申请：${type['zh-CN']}「${summary}」`,
      `${actor} さんが申請を却下しました：${type.ja}「${summary}」`,
      `${actor} rejected your request: ${type.en} "${summary}"`,
    ),
  withdrawn: (actor: string, type: Localized, summary: string) =>
    L(
      `${actor} 撤回了申请：${type['zh-CN']}「${summary}」`,
      `${actor} さんが申請を取り下げました：${type.ja}「${summary}」`,
      `${actor} withdrew the request: ${type.en} "${summary}"`,
    ),
}

const now = () => new Date().toISOString()

export function createApprovalMocks(deps: Deps) {
  const { api, types } = deps
  let approvals: MockApproval[] = []

  function reset() {
    approvals = []
  }

  const typeOf = (type: string) => types.find((x) => x.type === type)

  function error(request: Request, key: keyof typeof ERRORS, status: number, field?: string) {
    const [code, text] = ERRORS[key]
    const message = text[deps.langOf(request)]
    return HttpResponse.json(
      field ? { message, code, fieldErrors: { [field]: message } } : { message, code },
      { status },
    )
  }

  const perms = (user?: SysUser) => (user ? deps.permissionsOf(user) : [])
  const has = (user: SysUser | undefined, permission: string) => {
    const p = perms(user)
    return p.includes('*') || p.includes(permission)
  }

  /** 拥有权限的启用中的用户（申请人除外）：明确拥有的人优先，没有时为超级管理员 */
  function holders(permission: string, applicantId: string, includeWildcard: boolean) {
    const active = deps.users().filter((u) => u.status === 'active' && u.id !== applicantId)
    const explicit = active.filter((u) => perms(u).includes(permission))
    const all = active.filter((u) => perms(u).includes(permission) || perms(u).includes('*'))
    return includeWildcard || !explicit.length ? all : explicit
  }

  function resolveRoute(
    type: MockApprovalType,
    payload: Record<string, unknown>,
    applicant: SysUser,
  ) {
    const steps: MockStep[] = []
    for (const [i, def] of type.route(payload, applicant).entries()) {
      const userIds = def.permission
        ? []
        : (def.userIds ?? []).filter((id) =>
            deps.users().some((u) => u.id === id && u.status === 'active' && u.id !== applicant.id),
          )
      const empty = def.permission
        ? !holders(def.permission, applicant.id, true).length
        : !userIds.length
      if (empty) return null
      steps.push({
        stepNo: i + 1,
        name: def.name,
        permission: def.permission,
        userIds,
        status: i === 0 ? 'pending' : 'waiting',
      })
    }
    return steps
  }

  const currentSteps = (a: MockApproval) => a.rounds[a.request.round - 1]
  const currentStep = (a: MockApproval) =>
    currentSteps(a).find((s) => s.stepNo === a.request.currentStep)

  function currentApprovers(a: MockApproval) {
    const step = currentStep(a)
    if (!step) return []
    return step.permission
      ? holders(step.permission, a.request.applicantId, false).map((u) => u.id)
      : step.userIds
  }

  function canAct(a: MockApproval, user?: SysUser) {
    if (!user || a.request.status !== 'pending' || user.id === a.request.applicantId) return false
    const step = currentStep(a)
    if (!step) return false
    return step.permission ? has(user, step.permission) : step.userIds.includes(user.id)
  }

  function visible(a: MockApproval, user?: SysUser) {
    if (!user) return false
    if (user.id === a.request.applicantId || has(user, 'system:approval:view')) return true
    const viewPermission = typeOf(a.request.type)?.viewPermission
    if (viewPermission && has(user, viewPermission)) return true
    return a.rounds
      .flat()
      .some(
        (s) =>
          (s.permission && has(user, s.permission)) ||
          s.userIds.includes(user.id) ||
          s.actedBy?.id === user.id,
      )
  }

  function json(request: Request, a: MockApproval): ApprovalRequest {
    const lang = deps.langOf(request)
    const type = typeOf(a.request.type)
    return {
      ...a.request,
      typeName: type?.name[lang] ?? a.request.type,
      stepName: currentStep(a)?.name[lang] ?? null,
    }
  }

  function detail(request: Request, a: MockApproval): ApprovalDetail {
    const lang = deps.langOf(request)
    const me = deps.currentUser(request)
    const isApplicant = me?.id === a.request.applicantId
    const active = a.request.status === 'pending' || a.request.status === 'returned'
    const nameOf = (id: string) => deps.users().find((u) => u.id === id)?.name ?? ''
    return {
      request: json(request, a),
      payload: a.payload,
      snapshot: a.snapshot,
      steps: currentSteps(a).map((s) => ({
        stepNo: s.stepNo,
        name: s.name[lang],
        status: s.status,
        approverNames: s.userIds.map(nameOf),
        actedByName: s.actedBy?.name ?? null,
        actedAt: s.actedAt ?? null,
        comment: s.comment ?? null,
      })),
      actions: a.actions.map((x) => ({
        round: x.round,
        stepNo: x.stepNo ?? null,
        stepName: x.stepNo ? (a.rounds[x.round - 1][x.stepNo - 1]?.name[lang] ?? null) : null,
        action: x.action,
        actorName: x.actorName,
        actedAt: x.actedAt,
        comment: x.comment ?? null,
      })),
      canApprove: canAct(a, me),
      canWithdraw: isApplicant && active,
      canResubmit: isApplicant && a.request.status === 'returned',
    }
  }

  function notifyFor(
    request: Request,
    a: MockApproval,
    userIds: string[],
    kind: keyof typeof NOTIFICATION,
  ) {
    const type = typeOf(a.request.type)
    const name = type?.name ?? L(a.request.type, a.request.type, a.request.type)
    deps.notify(request, userIds, {
      type: `approval.${kind}`,
      title: NOTIFICATION[kind](deps.currentUser(request)?.name ?? '', name, a.request.summary),
      link: `/approvals/${a.request.id}`,
    })
  }

  function touch(a: MockApproval, patch: Partial<MockApproval['request']> = {}) {
    Object.assign(a.request, { updatedAt: now(), version: a.request.version + 1 }, patch)
  }

  function hasActive(type: string, subjectKey?: string, exclude?: string) {
    return (
      !!subjectKey &&
      approvals.some(
        (x) =>
          x.request.type === type &&
          x.subjectKey === subjectKey &&
          x.request.id !== exclude &&
          (x.request.status === 'pending' || x.request.status === 'returned'),
      )
    )
  }

  /**
   * 提交申请（业务系统的 mock 提交接口中调用），返回 201 响应或错误响应：
   * return system.submitApproval(request, 'customer.creditLimit', { summary, payload, snapshot, subjectKey })
   */
  function submitApproval(request: Request, typeCode: string, data: MockApprovalSubmit) {
    const me = deps.currentUser(request)
    if (!me) return error(request, 'forbidden', 401)
    const type = typeOf(typeCode)
    if (!type) throw new Error(`unknown approval type: ${typeCode}`)
    if (hasActive(typeCode, data.subjectKey)) return error(request, 'duplicate', 409)
    const steps = resolveRoute(type, data.payload, me)
    if (!steps) return error(request, 'noApprover', 400)
    const at = now()
    const a: MockApproval = {
      request: {
        id: deps.newId('apv'),
        type: typeCode,
        summary: data.summary,
        status: 'pending',
        round: 1,
        currentStep: 1,
        applicantId: me.id,
        applicantName: me.name,
        submittedAt: at,
        completedAt: null,
        updatedAt: at,
        version: 0,
      },
      payload: data.payload,
      snapshot: data.snapshot ?? null,
      subjectKey: data.subjectKey,
      rounds: [steps],
      actions: [{ round: 1, action: 'submit', actorId: me.id, actorName: me.name, actedAt: at }],
    }
    approvals.unshift(a)
    notifyFor(request, a, currentApprovers(a), 'requested')
    return HttpResponse.json(json(request, a), { status: 201 })
  }

  /** 差し戻し后修改再申请：从第 1 步重新开始 */
  function resubmitApproval(
    request: Request,
    id: string,
    version: number | undefined,
    data: Partial<MockApprovalSubmit> & { payload: Record<string, unknown> },
  ) {
    const me = deps.currentUser(request)
    const a = approvals.find((x) => x.request.id === id)
    if (!a || !visible(a, me)) return error(request, 'notFound', 404)
    if (me?.id !== a.request.applicantId) return error(request, 'forbidden', 403)
    if (version !== a.request.version) return error(request, 'optimisticLock', 409)
    if (a.request.status !== 'returned') return error(request, 'notReturned', 409)
    const subjectKey = data.subjectKey ?? a.subjectKey
    if (hasActive(a.request.type, subjectKey, id)) return error(request, 'duplicate', 409)
    const steps = resolveRoute(typeOf(a.request.type)!, data.payload, me)
    if (!steps) return error(request, 'noApprover', 400)
    const round = a.request.round + 1
    a.payload = data.payload
    if (data.snapshot !== undefined) a.snapshot = data.snapshot
    a.subjectKey = subjectKey
    a.rounds.push(steps)
    a.actions.push({
      round,
      action: 'resubmit',
      actorId: me.id,
      actorName: me.name,
      actedAt: now(),
    })
    touch(a, {
      status: 'pending',
      round,
      currentStep: 1,
      submittedAt: now(),
      summary: data.summary ?? a.request.summary,
    })
    notifyFor(request, a, currentApprovers(a), 'requested')
    return HttpResponse.json(json(request, a))
  }

  /** 申请内容（业务系统的 mock 再申请接口中读取对象 ID 等） */
  function approvalPayload(id: string) {
    return approvals.find((x) => x.request.id === id)?.payload
  }

  /** 对象的进行中（承认中・差し戻し中）申请（与后台 ApprovalService.active 对应） */
  function activeApproval(type: string, subjectKey: string): MockApprovalRef | undefined {
    const a = approvals.find(
      (x) =>
        x.request.type === type &&
        x.subjectKey === subjectKey &&
        (x.request.status === 'pending' || x.request.status === 'returned'),
    )
    return (
      a && { id: a.request.id, subjectKey, status: a.request.status, version: a.request.version }
    )
  }

  function cancelOpen(a: MockApproval) {
    currentSteps(a)
      .filter((s) => s.status === 'waiting' || s.status === 'pending')
      .forEach((s) => (s.status = 'cancelled'))
  }

  async function operate(request: Request, id: string, op: 'approve' | 'return' | 'reject') {
    const me = deps.currentUser(request)
    const a = approvals.find((x) => x.request.id === id)
    if (!a || !visible(a, me)) return error(request, 'notFound', 404)
    const body = (await request.json()) as { version?: number; comment?: string }
    if (body.version !== a.request.version) return error(request, 'optimisticLock', 409)
    if (a.request.status !== 'pending') return error(request, 'notPending', 409)
    if (!canAct(a, me)) return error(request, 'notApprover', 403)
    const comment = body.comment?.trim() || undefined
    if (op !== 'approve' && !comment) return error(request, 'commentRequired', 400, 'comment')
    const step = currentStep(a)!
    const next = currentSteps(a).find((s) => s.stepNo === step.stepNo + 1)
    if (op === 'approve' && !next) {
      const failed = typeOf(a.request.type)?.onApproved?.(a.payload, request, {
        snapshot: a.snapshot,
        applicantId: a.request.applicantId,
      })
      if (failed) return failed
    }
    const at = now()
    Object.assign(step, {
      status: op === 'approve' ? 'approved' : op === 'return' ? 'returned' : 'rejected',
      actedBy: me,
      actedAt: at,
      comment,
    })
    a.actions.push({
      round: a.request.round,
      stepNo: step.stepNo,
      action: op,
      actorId: me!.id,
      actorName: me!.name,
      actedAt: at,
      comment,
    })
    if (op === 'approve' && next) {
      next.status = 'pending'
      touch(a, { currentStep: next.stepNo })
      notifyFor(request, a, currentApprovers(a), 'requested')
    } else {
      const status: ApprovalStatus =
        op === 'approve' ? 'approved' : op === 'return' ? 'returned' : 'rejected'
      cancelOpen(a)
      touch(a, {
        status,
        currentStep: null,
        completedAt: status === 'returned' ? null : at,
      })
      notifyFor(
        request,
        a,
        [a.request.applicantId],
        op === 'approve' ? 'approved' : op === 'return' ? 'returned' : 'rejected',
      )
    }
    return HttpResponse.json(detail(request, a))
  }

  async function withdraw(request: Request, id: string) {
    const me = deps.currentUser(request)
    const a = approvals.find((x) => x.request.id === id)
    if (!a || !visible(a, me)) return error(request, 'notFound', 404)
    if (me?.id !== a.request.applicantId) return error(request, 'forbidden', 403)
    const body = (await request.json()) as { version?: number }
    if (body.version !== a.request.version) return error(request, 'optimisticLock', 409)
    if (a.request.status !== 'pending' && a.request.status !== 'returned')
      return error(request, 'finished', 409)
    const recipients = new Set(
      currentSteps(a)
        .map((s) => s.actedBy?.id)
        .filter((x): x is string => !!x),
    )
    if (a.request.status === 'pending') currentApprovers(a).forEach((u) => recipients.add(u))
    cancelOpen(a)
    a.actions.push({
      round: a.request.round,
      action: 'withdraw',
      actorId: me.id,
      actorName: me.name,
      actedAt: now(),
    })
    touch(a, { status: 'withdrawn', currentStep: null, completedAt: now() })
    notifyFor(request, a, [...recipients], 'withdrawn')
    return HttpResponse.json(detail(request, a))
  }

  function list(request: Request, filter: (a: MockApproval, me: SysUser) => boolean) {
    const me = deps.currentUser(request)
    if (!me) return error(request, 'forbidden', 401)
    const params = new URL(request.url).searchParams
    const type = params.get('type')
    const status = params.get('status')
    const keyword = params.get('keyword')?.trim().toLowerCase()
    const rows = approvals.filter(
      (a) =>
        filter(a, me) &&
        (!type || a.request.type === type) &&
        (!status || a.request.status === status) &&
        (!keyword ||
          a.request.summary.toLowerCase().includes(keyword) ||
          (a.request.applicantName ?? '').toLowerCase().includes(keyword)),
    )
    const page = Number(params.get('page') ?? 1)
    const pageSize = Number(params.get('pageSize') ?? 20)
    return HttpResponse.json({
      list: rows.slice((page - 1) * pageSize, page * pageSize).map((a) => json(request, a)),
      total: rows.length,
      page,
      pageSize,
    })
  }

  const inInbox = (a: MockApproval, me: SysUser) => canAct(a, me)
  const viewableTypes = (me?: SysUser) =>
    types.filter(
      (x) => has(me, 'system:approval:view') || (x.viewPermission && has(me, x.viewPermission)),
    )

  const handlers = [
    http.get(`${api}/approvals/inbox/count`, ({ request }) => {
      const me = deps.currentUser(request)
      if (!me) return error(request, 'forbidden', 401)
      return HttpResponse.json({ count: approvals.filter((a) => inInbox(a, me)).length })
    }),
    http.get(`${api}/approvals/inbox`, ({ request }) => list(request, inInbox)),
    http.get(`${api}/approvals/processed`, ({ request }) =>
      list(request, (a, me) =>
        a.actions.some(
          (x) => x.actorId === me.id && ['approve', 'return', 'reject'].includes(x.action),
        ),
      ),
    ),
    http.get(`${api}/approvals/mine`, ({ request }) =>
      list(request, (a, me) => a.request.applicantId === me.id),
    ),
    http.get(`${api}/approvals/types`, ({ request }) => {
      const me = deps.currentUser(request)
      const viewable = viewableTypes(me).map((x) => x.type)
      return HttpResponse.json(
        types.map((x) => ({
          type: x.type,
          name: x.name[deps.langOf(request)],
          viewable: viewable.includes(x.type),
        })),
      )
    }),
    http.get(`${api}/approvals`, ({ request }) => {
      const me = deps.currentUser(request)
      const viewable = viewableTypes(me).map((x) => x.type)
      if (me && !viewable.length) return error(request, 'forbidden', 403)
      return list(request, (a) => viewable.includes(a.request.type))
    }),
    http.get(`${api}/approvals/:id`, ({ params, request }) => {
      const a = approvals.find((x) => x.request.id === params.id)
      if (!a || !visible(a, deps.currentUser(request))) return error(request, 'notFound', 404)
      return HttpResponse.json(detail(request, a))
    }),
    http.post(`${api}/approvals/:id/approve`, ({ params, request }) =>
      operate(request, String(params.id), 'approve'),
    ),
    http.post(`${api}/approvals/:id/return`, ({ params, request }) =>
      operate(request, String(params.id), 'return'),
    ),
    http.post(`${api}/approvals/:id/reject`, ({ params, request }) =>
      operate(request, String(params.id), 'reject'),
    ),
    http.post(`${api}/approvals/:id/withdraw`, ({ params, request }) =>
      withdraw(request, String(params.id)),
    ),
  ]

  return { handlers, reset, submitApproval, resubmitApproval, approvalPayload, activeApproval }
}
