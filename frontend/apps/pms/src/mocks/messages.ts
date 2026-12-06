/** 本系统接口的本地化错误信息（与后台 messages*.properties 一致；框架接口的错误由 @sorark/raku/mocks 提供） */
export const MESSAGES = {
  bankAccountNotFound: {
    'zh-CN': '尚未登记振込口座',
    ja: '振込口座が登録されていません',
    en: 'No bank account is registered',
  },
  bankNotFound: {
    'zh-CN': '该金融机构代码不存在',
    ja: 'この金融機関コードは存在しません',
    en: 'This financial institution code does not exist',
  },
  branchNotFound: {
    'zh-CN': '所选金融机构没有该支店',
    ja: '選択した金融機関にこの支店はありません',
    en: 'This branch does not exist at the selected financial institution',
  },
  badRequest: { 'zh-CN': '请求参数不正确', ja: 'リクエストが正しくありません', en: 'Bad request' },
  partnerNotFound: {
    'zh-CN': '取引先不存在',
    ja: '取引先が存在しません',
    en: 'Business partner not found',
  },
  partnerContactNotFound: {
    'zh-CN': '担当者不存在',
    ja: '担当者が存在しません',
    en: 'Contact person not found',
  },
  corporateNumberExists: {
    'zh-CN': '该法人番号已登记',
    ja: 'この法人番号は既に登録されています',
    en: 'This corporate number is already registered',
  },
  corporateNumberInvalid: {
    'zh-CN': '请输入正确的 13 位法人番号',
    ja: '正しい 13 桁の法人番号を入力してください',
    en: 'Enter a valid 13-digit corporate number',
  },
  partnerTypeRequired: {
    'zh-CN': '请至少选择顾客、协力会社中的一项',
    ja: '顧客・協力会社のいずれかを選択してください',
    en: 'Select customer, supplier or both',
  },
  partnerNotSupplier: {
    'zh-CN': '只能选择协力会社',
    ja: '協力会社のみ選択できます',
    en: 'Only suppliers can be selected',
  },
  partnerInUse: {
    'zh-CN': '该取引先是社员的所属会社，不能删除。请改为「取引停止」',
    ja: '社員の所属会社になっているため削除できません。状態を「取引停止」にしてください',
    en: 'This business partner is the company of employees and cannot be deleted. Set the status to suspended instead',
  },
  partnerSupplierInUse: {
    'zh-CN': '该取引先是社员的所属会社，不能取消「协力会社」',
    ja: '社員の所属会社になっているため、協力会社の区分を外せません',
    en: 'This business partner is the company of employees, so the supplier type cannot be removed',
  },
  paymentTermsIncomplete: {
    'zh-CN': '締日、支付月、支付日请一起填写',
    ja: '締日・支払月・支払日はすべて入力してください',
    en: 'Enter the closing day, payment month and payment day together',
  },
  codeExists: {
    'zh-CN': '该编码已被使用',
    ja: 'このコードは既に使用されています',
    en: 'This code is already in use',
  },
  emailExists: {
    'zh-CN': '该邮箱已被使用',
    ja: 'このメールアドレスは既に使用されています',
    en: 'This email is already in use',
  },
  deptNotFound: { 'zh-CN': '部门不存在', ja: '部署が存在しません', en: 'Department not found' },
  deptHasChildren: {
    'zh-CN': '请先删除下级部门',
    ja: '先に下位部署を削除してください',
    en: 'Delete the sub-departments first',
  },
  deptHasEmployees: {
    'zh-CN': '该部门下还有社员',
    ja: 'この部署にはまだ社員が所属しています',
    en: 'This department still has employees',
  },
  deptParentInvalid: {
    'zh-CN': '不能把部门移动到自己或下级部门下',
    ja: '部署を自身またはその下位部署の配下に移動することはできません',
    en: 'A department cannot be moved under itself or its sub-departments',
  },
  positionNotFound: { 'zh-CN': '职务不存在', ja: '役職が存在しません', en: 'Position not found' },
  positionInUse: {
    'zh-CN': '该职务已分配给社员',
    ja: 'この役職は社員に割り当てられています',
    en: 'This position is assigned to employees',
  },
  deptInRoleRule: {
    'zh-CN': '该部门已被权限规则使用',
    ja: 'この部署は権限ルールで使用されています',
    en: 'This department is used by a role rule',
  },
  positionInRoleRule: {
    'zh-CN': '该职位已被权限规则使用',
    ja: 'この役職は権限ルールで使用されています',
    en: 'This position is used by a role rule',
  },
  roleRuleNotFound: {
    'zh-CN': '权限规则不存在',
    ja: '権限ルールが存在しません',
    en: 'Role rule not found',
  },
  roleRuleEmpty: {
    'zh-CN': '请至少指定部门、职位、员工类别中的一项',
    ja: '部署・役職・社員種別のいずれかを指定してください',
    en: 'Specify at least one of department, position or employee type',
  },
  roleRuleBuiltIn: {
    'zh-CN': '超级管理员角色不能由规则分配',
    ja: 'スーパー管理者のロールはルールで付与できません',
    en: 'The super administrator role cannot be assigned by a rule',
  },
  employeeNotFound: { 'zh-CN': '社员不存在', ja: '社員が存在しません', en: 'Employee not found' },
  approvalTargetChanged: {
    'zh-CN': '申请提交后对象数据已被修改，请退回申请让申请人重新提交',
    ja: '申請後に対象のデータが変更されました。差し戻して再申請してもらってください。',
    en: 'The data was changed after the request was submitted. Please return the request so it can be resubmitted.',
  },
  profileUnchanged: {
    'zh-CN': '没有修改任何项目',
    ja: '変更された項目がありません',
    en: 'Nothing has been changed',
  },
  bankAccountUnchanged: {
    'zh-CN': '与当前的口座相同',
    ja: '現在の口座と同じです',
    en: 'The bank account is the same as the current one',
  },
  myEmployeeNotFound: {
    'zh-CN': '你的用户没有关联社员信息',
    ja: 'あなたのユーザーには社員情報が紐付けられていません',
    en: 'No employee information is linked to your user',
  },
  retireBeforeHire: {
    'zh-CN': '离职日不能早于入职日',
    ja: '退職日は入社日以降の日付を入力してください',
    en: 'The leaving date cannot be earlier than the joining date',
  },
  userLinked: {
    'zh-CN': '该用户已关联到其他社员',
    ja: 'このユーザーは既に他の社員に紐付けられています',
    en: 'This user is already linked to another employee',
  },
  accountExists: {
    'zh-CN': '该社员已有登录用户',
    ja: 'この社員には既にログインユーザーが紐付けられています',
    en: 'This employee already has a sign-in user',
  },
  usernameExists: {
    'zh-CN': '用户名已存在',
    ja: 'このユーザー名は既に使用されています',
    en: 'Username already exists',
  },
  passwordTooShort: {
    'zh-CN': '密码至少 8 位',
    ja: 'パスワードは 8 文字以上で入力してください',
    en: 'Password must be at least 8 characters',
  },
}
