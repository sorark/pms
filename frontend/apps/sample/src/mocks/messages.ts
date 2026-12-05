/** 本系统接口的本地化错误信息（框架接口的错误由 @sorark/raku/mocks 提供） */
export const MESSAGES = {
  customerNotFound: { 'zh-CN': '客户不存在', ja: '顧客が存在しません', en: 'Customer not found' },
  emailExists: {
    'zh-CN': '邮箱已存在',
    ja: 'このメールアドレスは既に使用されています',
    en: 'Email already exists',
  },
  creditLimitUnchanged: {
    'zh-CN': '与当前的信用额度相同',
    ja: '現在の与信限度額と同じです',
    en: 'The credit limit is the same as the current value',
  },
  approvalTargetChanged: {
    'zh-CN': '申请提交后对象数据已被修改，请退回申请让申请人重新提交',
    ja: '申請後に対象のデータが変更されました。差し戻して再申請してもらってください。',
    en: 'The data was changed after the request was submitted. Please return the request so it can be resubmitted.',
  },
}
