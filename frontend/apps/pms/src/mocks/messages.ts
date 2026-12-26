/** 本系统接口的本地化错误信息（与后台 messages*.properties 一致；框架接口的错误由 @sorark/raku/mocks 提供） */
export const MESSAGES = {
  paymentNotFound: {
    'zh-CN': '入金不存在',
    ja: '入金が存在しません',
    en: 'The payment does not exist',
  },
  paymentInvoiceNotOpen: {
    'zh-CN': '请选择同一顾客已确认的请求书',
    ja: '同じ顧客の確定した請求書を選択してください',
    en: 'Select an issued invoice of the same customer',
  },
  paymentCurrency: {
    'zh-CN': '币种必须与请求书相同',
    ja: '通貨は請求書と同じにしてください',
    en: 'The currency must be the same as the invoice',
  },
  paymentInvoiceDuplicated: {
    'zh-CN': '同一请求书被选择了多次',
    ja: '同じ請求書が複数の行で選択されています',
    en: 'The same invoice is selected more than once',
  },
  paymentAllocationZero: {
    'zh-CN': '请输入消込额或振込手数料',
    ja: '消込額または振込手数料を入力してください',
    en: 'Enter the amount or the bank fee',
  },
  paymentOverBalance: {
    'zh-CN': '消込额与手数料的合计超过余额（{0}）',
    ja: '消込額と手数料の合計が残高（{0}）を超えています',
    en: 'The amount plus the fee exceeds the outstanding balance ({0})',
  },
  paymentOverAllocated: {
    'zh-CN': '消込额的合计超过入金额',
    ja: '消込額の合計が入金額を超えています',
    en: 'The total matched amount exceeds the payment amount',
  },
  invoiceHasPayments: {
    'zh-CN': '该请求书已消込入金，不能取消。请先解除入金的消込',
    ja: '入金を消込済みのため取消できません。先に入金の消込を外してください',
    en: 'Payments are matched to this invoice. Remove the matching before cancelling it',
  },
  partnerHasPayments: {
    'zh-CN': '该取引先已有入金，不能删除。请将状态改为「停止交易」',
    ja: '入金があるため削除できません。状態を「取引停止」にしてください',
    en: 'This business partner has payments and cannot be deleted. Set the status to suspended instead',
  },
  invoiceNotFound: {
    'zh-CN': '请求书不存在',
    ja: '請求書が存在しません',
    en: 'The invoice does not exist',
  },
  invoiceNotDraft: {
    'zh-CN': '只有草稿状态的请求书可以修改或删除',
    ja: '変更・削除できるのは下書きの請求書だけです',
    en: 'Only draft invoices can be changed or deleted',
  },
  invoiceInApproval: {
    'zh-CN': '这张请求书有进行中的确认申请：承认中不能修改，撤回申请后才能删除',
    ja: 'この請求書は確定申請中です。承認中は変更できず、削除するには申請を取下げてください',
    en: 'This invoice has an issue request in progress. It cannot be changed while awaiting approval, or deleted until the request is withdrawn',
  },
  invoiceNotIssued: {
    'zh-CN': '只有已确认的请求书可以取消',
    ja: '取消できるのは確定した請求書だけです',
    en: 'Only issued invoices can be cancelled',
  },
  invoiceNotDeliverable: {
    'zh-CN': '只有已确认的请求书可以送付',
    ja: '送付できるのは確定した請求書だけです',
    en: 'Only issued invoices can be sent',
  },
  deliveredOnFuture: {
    'zh-CN': '送付日不能晚于今天',
    ja: '送付日に未来の日付は指定できません',
    en: 'The delivery date cannot be in the future',
  },
  invoiceQuantityZero: {
    'zh-CN': '第 {0} 行的数量为 0，请输入数量后再确认',
    ja: '{0} 行目の数量が 0 です。数量を入力してから確定してください',
    en: 'Line {0} has a quantity of 0. Enter the quantity before issuing',
  },
  invoiceHoursRequired: {
    'zh-CN': '请输入第 {0} 行的稼働時間后再确认',
    ja: '{0} 行目の稼働時間を入力してから確定してください',
    en: 'Enter the working hours of line {0} before issuing',
  },
  contactNotFound: {
    'zh-CN': '担当者不存在',
    ja: '担当者が存在しません',
    en: 'The contact does not exist',
  },
  invoiceOrderPartner: {
    'zh-CN': '请选择同一顾客的受注',
    ja: '同じ顧客の受注を選択してください',
    en: 'Select an order of the same customer',
  },
  invoiceOrderStatus: {
    'zh-CN': '只有状态为「受注」「完了」的受注可以做成请求书',
    ja: '請求書を作成できるのは状態が「受注」「完了」の受注だけです',
    en: 'Invoices can only be created for orders whose status is "Ordered" or "Completed"',
  },
  invoiceCurrency: {
    'zh-CN': '币种必须与受注相同',
    ja: '通貨は受注と同じにしてください',
    en: 'The currency must be the same as the order',
  },
  invoiceDueBeforeDate: {
    'zh-CN': '支付期限应在请求日当天或之后',
    ja: '支払期限は請求日以降の日付を入力してください',
    en: 'The due date must be on or after the invoice date',
  },
  invoiceOrderLineNotFound: {
    'zh-CN': '请选择受注的明细',
    ja: '受注の明細を選択してください',
    en: 'Select a line item of the order',
  },
  invoiceLineDuplicated: {
    'zh-CN': '同一受注明细被选择了多次',
    ja: '同じ受注明細が複数の行で選択されています',
    en: 'The same order line item is selected more than once',
  },
  invoiceLineInvoiced: {
    'zh-CN': '该受注明细 {0} 已经请求过',
    ja: 'この受注明細は {0} 分を請求済みです',
    en: 'This order line item has already been invoiced for {0}',
  },
  purchaseNotFound: {
    'zh-CN': '发注不存在',
    ja: '発注が存在しません',
    en: 'Purchase order not found',
  },
  orderNeedsApproval: {
    'zh-CN': '受注需要承认后才成为「受注」。请保存为见込み并提交承认申请',
    ja: '受注にするには承認が必要です。見込みで保存して承認申請してください',
    en: 'A sales order becomes Ordered when it is approved. Save it as Prospect and submit it for approval',
  },
  orderInApproval: {
    'zh-CN': '该受注正在承认申请中，等待承认期间不能修改（删除需先撤回申请）',
    ja: '承認申請中の受注です。承認待ちの間は変更できません（削除は申請を取り下げてから）',
    en: 'This sales order has an approval request in progress. It cannot be changed while awaiting approval, or deleted until the request is withdrawn',
  },
  orderNotProspect: {
    'zh-CN': '只有见込み状态的受注可以提交承认申请',
    ja: '承認申請できるのは見込みの受注だけです',
    en: 'Only sales orders in Prospect status can be submitted for approval',
  },
  purchaseNeedsApproval: {
    'zh-CN': '发注需要承认后才成为「已发注」。请保存为草稿并提交承认申请',
    ja: '発注済みにするには承認が必要です。下書きで保存して承認申請してください',
    en: 'A purchase order becomes Ordered when it is approved. Save it as a draft and submit it for approval',
  },
  purchaseOrderDateFuture: {
    'zh-CN': '发注日不能晚于今天',
    ja: '発注日に今日より後の日付は指定できません',
    en: 'The order date cannot be later than today',
  },
  purchaseInApproval: {
    'zh-CN': '该发注正在承认申请中，等待承认期间不能修改（删除需先撤回申请）',
    ja: '承認申請中の発注です。承認待ちの間は変更できません（削除は申請を取り下げてから）',
    en: 'This purchase order has an approval request in progress. It cannot be changed while awaiting approval, or deleted until the request is withdrawn',
  },
  purchaseCancelled: {
    'zh-CN': '已取消的发注不能修改',
    ja: '取消した発注は変更できません',
    en: 'Cancelled purchase orders cannot be changed',
  },
  purchaseNotDraft: {
    'zh-CN': '只有草稿状态的发注可以提交承认申请',
    ja: '承認申請できるのは下書きの発注だけです',
    en: 'Only draft purchase orders can be submitted for approval',
  },
  purchaseNotDeliverable: {
    'zh-CN': '只有已承认（已发注・完成）的发注可以送付',
    ja: '送付できるのは承認済み（発注済み・完了）の発注だけです',
    en: 'Only approved (ordered or completed) purchase orders can be sent',
  },
  salesLineNotFound: {
    'zh-CN': '请从受注的明细中选择',
    ja: '受注の明細から選択してください',
    en: 'Select a line of the sales order',
  },
  salesLineWithoutOrder: {
    'zh-CN': '选择受注明细时请指定受注',
    ja: '受注明細を選ぶときは受注を指定してください',
    en: 'Select the sales order before selecting its lines',
  },
  orderHasPurchases: {
    'zh-CN': '存在发注，不能删除',
    ja: '発注があるため削除できません',
    en: 'This order has purchase orders and cannot be deleted',
  },
  partnerHasPurchases: {
    'zh-CN': '该取引先已有发注，不能删除。请改为「取引停止」',
    ja: '発注があるため削除できません。状態を「取引停止」にしてください',
    en: 'This business partner has purchase orders and cannot be deleted. Set the status to suspended instead',
  },
  partnerSupplierHasPurchases: {
    'zh-CN': '该取引先已有发注，不能取消「协力会社」',
    ja: '発注があるため協力会社の区分を外せません',
    en: 'This business partner has purchase orders, so the supplier type cannot be removed',
  },
  deptHasPurchases: {
    'zh-CN': '该部门是发注的担当部门',
    ja: 'この部署は発注の担当部署になっています',
    en: 'This department is responsible for purchase orders',
  },
  orderHasInvoices: {
    'zh-CN': '该受注已有请求书，不能删除',
    ja: '請求書があるため削除できません',
    en: 'This order has invoices and cannot be deleted',
  },
  partnerHasInvoices: {
    'zh-CN': '该取引先已有请求书，不能删除。请将状态改为「停止交易」',
    ja: '請求書があるため削除できません。状態を「取引停止」にしてください',
    en: 'This business partner has invoices and cannot be deleted. Set the status to suspended instead',
  },
  required: { 'zh-CN': '必填', ja: '必須項目です', en: 'Required' },
  fileNotFound: { 'zh-CN': '文件不存在', ja: 'ファイルが存在しません', en: 'File not found' },
  worktimeProject: {
    'zh-CN': '社内开发请选择社内项目，项目作业・提案请选择顾客的项目（提案中・进行中）',
    ja: '社内開発は社内プロジェクト、プロジェクト作業・提案は顧客のプロジェクト（提案中・進行中）を選択してください',
    en: 'For internal development select an internal project; for project work and proposals select a customer project that is in proposal or active',
  },
  purchaseOrderProject: {
    'zh-CN': '与所选受注的项目不同',
    ja: '選択した受注のプロジェクトと異なります',
    en: 'The project differs from the project of the selected order',
  },
  expenseOrderProject: {
    'zh-CN': '与所选受注的项目不同',
    ja: '選択した受注のプロジェクトと異なります',
    en: 'The project differs from the project of the selected order',
  },
  projectInUse: {
    'zh-CN': '作业时间・经费精算・发注中使用了该项目，不能删除',
    ja: '作業時間・経費精算・発注で使われているため削除できません',
    en: 'This project is used by work time, expenses or purchase orders and cannot be deleted',
  },
  costRateExists: {
    'zh-CN': '该月已有适用开始的单价',
    ja: 'この月から適用する単価はすでに登録されています',
    en: 'A cost rate already starts in this month',
  },
  costRateNotFound: {
    'zh-CN': '找不到该原价单价',
    ja: '原価単価が見つかりません',
    en: 'The cost rate was not found',
  },
  costRateNotEligible: {
    'zh-CN': '只有正社员・契约社员可以设定原价单价（BP・个人事业主的原价通过发注计入）',
    ja: '原価単価は正社員・契約社員だけ設定できます（BP・個人事業主の原価は発注で計上します）',
    en: 'Cost rates can only be set for regular and contract employees (BP and freelancers are costed through purchase orders)',
  },
  salaryExists: {
    'zh-CN': '该月已有开始适用的工资设定',
    ja: 'この月から適用する給与設定はすでにあります',
    en: 'A salary setting already starts in this month',
  },
  salaryNotFound: {
    'zh-CN': '找不到工资设定',
    ja: '給与設定が見つかりません',
    en: 'The salary setting was not found',
  },
  salaryNotEligible: {
    'zh-CN': '只有正社员・契约社员可以设定工资',
    ja: '給与は正社員・契約社員だけ設定できます',
    en: 'Salaries can only be set for regular and contract employees',
  },
  fixedOvertimeIncomplete: {
    'zh-CN': '固定残业的包含时间和固定残业代请同时填写或同时留空',
    ja: '固定残業の対象時間と固定残業代は両方入力するか、両方空にしてください',
    en: 'Enter both the hours covered and the fixed overtime pay, or leave both empty',
  },
  managerialFixedOvertime: {
    'zh-CN': '管理監督者不能设定固定残业代',
    ja: '管理監督者には固定残業代を設定できません',
    en: 'Fixed overtime pay cannot be set for a managerial employee',
  },
  residentTaxExists: {
    'zh-CN': '该年度的住民税已登记',
    ja: 'この年度の住民税はすでに登録されています',
    en: 'Resident tax for this fiscal year is already registered',
  },
  residentTaxNotFound: {
    'zh-CN': '找不到住民税',
    ja: '住民税が見つかりません',
    en: 'The resident tax was not found',
  },
  priorPaymentExists: {
    'zh-CN': '该支付日的支付实绩已登记',
    ja: 'この支給日の支払実績はすでに登録されています',
    en: 'A payment on this pay date is already registered',
  },
  priorPaymentOverlap: {
    'zh-CN': '该支付月份的工资已在系统中计算。请只录入系统导入前支付的工资',
    ja: 'この支給月の給与はシステムで計算済みです。導入前に支払った給与だけを入力してください',
    en: 'Payroll for this pay month has already been calculated in the system. Enter only payments made before the system was introduced',
  },
  priorPaymentNotFound: {
    'zh-CN': '找不到该支付实绩',
    ja: '支払実績が見つかりません',
    en: 'The payment record was not found',
  },
  projectNotFound: {
    'zh-CN': '项目不存在',
    ja: 'プロジェクトが存在しません',
    en: 'The project does not exist',
  },
  partnerHasProjects: {
    'zh-CN': '存在项目，不能删除',
    ja: 'プロジェクトがあるため削除できません',
    en: 'This partner has projects and cannot be deleted',
  },
  deptHasProjects: {
    'zh-CN': '存在项目，不能删除',
    ja: 'プロジェクトがあるため削除できません',
    en: 'This department has projects and cannot be deleted',
  },
  projectHasOrders: {
    'zh-CN': '存在受注，不能删除',
    ja: '受注があるため削除できません',
    en: 'This project has orders and cannot be deleted',
  },
  projectInternalHasOrders: {
    'zh-CN': '有受注的项目不能改为社内项目',
    ja: '受注のあるプロジェクトは社内にできません',
    en: 'A project with orders cannot be changed to an internal project',
  },
  orderProjectInternal: {
    'zh-CN': '社内项目不能登记受注',
    ja: '社内プロジェクトには受注を登録できません',
    en: 'Orders cannot be registered to an internal project',
  },
  orderProjectPartner: {
    'zh-CN': '与项目的顾客不同',
    ja: 'プロジェクトの顧客と異なります',
    en: 'The customer differs from the project customer',
  },
  orderNotFound: {
    'zh-CN': '受注不存在',
    ja: '受注が存在しません',
    en: 'The order does not exist',
  },
  partnerNotCustomer: {
    'zh-CN': '只能选择区分为顾客的取引先',
    ja: '顧客の取引先のみ選択できます',
    en: 'Only business partners classified as customers can be selected',
  },
  partnerHasOrders: {
    'zh-CN': '该取引先已有受注，不能删除。请改为「取引停止」',
    ja: '受注があるため削除できません。状態を「取引停止」にしてください',
    en: 'This business partner has orders and cannot be deleted. Set the status to suspended instead',
  },
  partnerCustomerInUse: {
    'zh-CN': '该取引先已有受注，不能取消顾客区分',
    ja: '受注があるため、顧客の区分を外せません',
    en: 'This business partner has orders, so the customer classification cannot be removed',
  },
  deptHasOrders: {
    'zh-CN': '该部门是受注的担当部门',
    ja: 'この部署は受注の担当部署になっています',
    en: 'This department is assigned to orders',
  },
  orderEndBeforeStart: {
    'zh-CN': '结束日期不能早于开始日期',
    ja: '終了日は開始日以降の日付を入力してください',
    en: 'The end date must be on or after the start date',
  },
  orderDateRequired: {
    'zh-CN': '状态为「受注」「完了」时请输入受注日',
    ja: '状態が「受注」「完了」のときは受注日を入力してください',
    en: 'Enter the order date when the status is "Ordered" or "Completed"',
  },
  linePeriodOutside: {
    'zh-CN': '明细期间必须在受注期间内',
    ja: '明細期間は受注期間内で入力してください',
    en: 'The line period must be within the order period',
  },
  settlementMonthOnly: {
    'zh-CN': '只有单位为「人月」的明细可以设置精算',
    ja: '精算は単位が「人月」の明細だけ指定できます',
    en: 'Settlement can only be set for lines whose unit is "person-month"',
  },
  settlementHours: {
    'zh-CN': '上限时间必须大于下限时间',
    ja: '上限時間は下限時間より大きくしてください',
    en: 'The upper limit must be greater than the lower limit',
  },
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
  profitRange: {
    'zh-CN': '开始月不能晚于结束月',
    ja: '開始月は終了月以前にしてください',
    en: 'The start month must be on or before the end month',
  },
  profitRangeMax: {
    'zh-CN': '期间最多 36 个月',
    ja: '期間は最大 36 か月です',
    en: 'The period can be at most 36 months',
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
  supplierBillNotFound: {
    'zh-CN': '仕入不存在',
    ja: '仕入が存在しません',
    en: 'Supplier bill not found',
  },
  supplierBillNotDraft: {
    'zh-CN': '只能修改或删除下書き状态的仕入',
    ja: '変更・削除できるのは下書きの仕入だけです',
    en: 'Only draft supplier bills can be changed or deleted',
  },
  supplierBillNotConfirmed: {
    'zh-CN': '只有已确定的仕入才能退回下書き',
    ja: '下書きに戻せるのは確定した仕入だけです',
    en: 'Only confirmed supplier bills can be returned to draft',
  },
  supplierBillExists: {
    'zh-CN': '该发注 {0} 的仕入已经登记',
    ja: 'この発注の {0} の仕入はすでに登録されています',
    en: 'A supplier bill for {0} is already registered for this purchase order',
  },
  supplierBillOrderStatus: {
    'zh-CN': '只能为発注済み・完了的发注登记仕入',
    ja: '仕入を登録できるのは発注済み・完了の発注だけです',
    en: 'Supplier bills can only be registered for ordered or completed purchase orders',
  },
  supplierBillMonthOutside: {
    'zh-CN': '对象月不在发注期间内',
    ja: '対象月が発注期間外です',
    en: 'The billing month is outside the purchase order period',
  },
  supplierBillFixed: {
    'zh-CN': '发注和对象月不能修改，请另行登记仕入',
    ja: '発注と対象月は変更できません。新しく仕入を登録してください',
    en: 'The purchase order and billing month cannot be changed. Register a new supplier bill instead',
  },
  supplierBillNoLines: {
    'zh-CN': '该月没有对应的发注明细',
    ja: 'この月に該当する発注明細がありません',
    en: 'The purchase order has no line items in this month',
  },
  supplierBillLineNotFound: {
    'zh-CN': '请选择发注的明细',
    ja: '発注の明細を選択してください',
    en: 'Select a line item of the purchase order',
  },
  supplierBillLineDuplicated: {
    'zh-CN': '同一发注明细被选择了多次',
    ja: '同じ発注明細が複数の行で選択されています',
    en: 'The same purchase order line item is selected more than once',
  },
  supplierBillQuantityZero: {
    'zh-CN': '第 {0} 行的数量为 0，请输入数量后再确定',
    ja: '{0} 行目の数量が 0 です。数量を入力してから確定してください',
    en: 'Line {0} has a quantity of 0. Enter the quantity before confirming',
  },
  supplierBillHoursRequired: {
    'zh-CN': '请输入第 {0} 行的稼働時間后再确定',
    ja: '{0} 行目の稼働時間を入力してから確定してください',
    en: 'Enter the working hours of line {0} before confirming',
  },
  purchaseHasBills: {
    'zh-CN': '已登记仕入的发注不能删除，请改为取消',
    ja: '仕入を登録した発注は削除できません。取消にしてください',
    en: 'Purchase orders with supplier bills cannot be deleted. Cancel it instead',
  },
  supplierBillPaid: {
    'zh-CN': '已登记支付的仕入不能退回下書き，请先删除支付',
    ja: '支払を登録した仕入は下書きに戻せません。先に支払を削除してください',
    en: 'Supplier bills with payments cannot be returned to draft. Delete the payments first',
  },
  supplierPaymentNotFound: {
    'zh-CN': '支付不存在',
    ja: '支払が存在しません',
    en: 'Payment not found',
  },
  supplierPaymentBillNotOpen: {
    'zh-CN': '请选择该仕入先已确定且有余额的仕入',
    ja: 'この仕入先の確定した残高のある仕入を選択してください',
    en: 'Select a confirmed supplier bill of this supplier with a balance',
  },
  supplierPaymentBillClosed: {
    'zh-CN': '仕入 {0} 未确定或已全部支付',
    ja: '仕入 {0} は確定していないか、支払済みです',
    en: 'Supplier bill {0} is not confirmed or is already paid',
  },
  supplierPaymentBillDuplicated: {
    'zh-CN': '同一仕入被选择了多次',
    ja: '同じ仕入が複数の行で選択されています',
    en: 'The same supplier bill is selected more than once',
  },
  supplierPaymentCurrency: {
    'zh-CN': '币种必须与仕入相同',
    ja: '通貨は仕入と同じにしてください',
    en: 'The currency must be the same as the supplier bill',
  },
  supplierPaymentOverBalance: {
    'zh-CN': '消込额与手续费合计超过了余额（{0}）',
    ja: '消込額と手数料の合計が残高（{0}）を超えています',
    en: 'The amount plus the fee exceeds the balance ({0})',
  },
  supplierPaymentZero: {
    'zh-CN': '支付额必须大于 0',
    ja: '支払額は 0 より大きくしてください',
    en: 'The payment amount must be greater than 0',
  },
  zenginEmpty: {
    'zh-CN': '请选择要输出的支付',
    ja: '出力する支払を選択してください',
    en: 'Select the payments to export',
  },
  zenginTooMany: {
    'zh-CN': '一次最多输出 1000 件支付',
    ja: '一度に出力できる支払は 1000 件までです',
    en: 'Up to 1000 payments can be exported at a time',
  },
  zenginPayerMissing: {
    'zh-CN': '尚未设定振込元（委托者代码・振込元口座），请在自社情报中设定',
    ja: '振込元（委託者コード・振込元口座）が設定されていません。自社情報で設定してください',
    en: 'The remitter (client code and debit account) is not set. Set it in the company profile',
  },
  zenginNotTransfer: {
    'zh-CN': '只能输出支付方法为振込的支付',
    ja: '出力できるのは支払方法が振込の支払だけです',
    en: 'Only bank transfer payments can be exported',
  },
  zenginCurrency: {
    'zh-CN': '全银数据只能输出日元的支付',
    ja: '全銀データに出力できるのは円建ての支払だけです',
    en: 'Only JPY payments can be exported to Zengin data',
  },
  zenginDateMixed: {
    'zh-CN': '支付日不同的支付不能放在同一个文件中（取组日只能有一个）',
    ja: '支払日の異なる支払は同じファイルにできません（取組日は一つです）',
    en: 'Payments with different payment dates cannot be in the same file',
  },
  zenginAmount: {
    'zh-CN': '一笔振込金额不能超过 9,999,999,999',
    ja: '一件の振込金額は 9,999,999,999 までです',
    en: 'A single transfer cannot exceed 9,999,999,999',
  },
  zenginAccountMissing: {
    'zh-CN': '「{0}」尚未登记振込口座',
    ja: '「{0}」の振込口座が登録されていません',
    en: 'No bank account is registered for "{0}"',
  },
  zenginCharacters: {
    'zh-CN': '「{0}」的名义中含有全银数据不能使用的文字',
    ja: '「{0}」の名義に全銀データで使えない文字が含まれています',
    en: 'The account name of "{0}" contains characters that cannot be used in Zengin data',
  },
  worktimeEmpty: {
    'zh-CN': '请先录入并保存作业时间再申请',
    ja: '作業時間を入力・保存してから申請してください',
    en: 'Enter and save your work hours before submitting',
  },
  worktimeNotFound: {
    'zh-CN': '作业时间不存在',
    ja: '作業時間が見つかりません',
    en: 'Work hours not found',
  },
  worktimeDateOutOfMonth: {
    'zh-CN': '请输入对象月内的日期',
    ja: '対象月の日付を入力してください',
    en: 'Enter a date in the target month',
  },
  worktimeNotEmployed: {
    'zh-CN': '只能录入入职日至退职日之间的日期',
    ja: '入社日から退職日までの日だけ入力できます',
    en: 'Work time can only be entered for days between the hire date and the retirement date',
  },
  worktimeQuarter: {
    'zh-CN': '时间请以 15 分钟为单位输入',
    ja: '時刻は 15 分単位で入力してください',
    en: 'Enter times in 15-minute units',
  },
  worktimeTimeOrder: {
    'zh-CN': '结束时间必须晚于开始时间',
    ja: '終了時刻は開始時刻より後にしてください',
    en: 'The end time must be later than the start time',
  },
  worktimeBreak: {
    'zh-CN': '休憩时间超过了作业时间',
    ja: '休憩が作業時間より長くなっています',
    en: 'The break is longer than the working time',
  },
  worktimeOrderLine: {
    'zh-CN': '请选择本人担当、且期间包含该日的受注明细',
    ja: '本人が担当で、期間にこの日を含む受注明細を選択してください',
    en: 'Select an order line you are assigned to whose period includes this date',
  },
  worktimeOneWorkPerDay: {
    'zh-CN': '作业每天只能录入 1 行',
    ja: '作業は 1 日に 1 行だけ入力できます',
    en: 'Only one work entry can be entered per day',
  },
  worktimeReportLine: {
    'zh-CN': '受注明细不存在',
    ja: '受注明細が見つかりません',
    en: 'The order line was not found',
  },
  worktimeApproved: {
    'zh-CN': '已承认的作业时间不能修改，请联系承认人退回',
    ja: '承認済みの作業時間は変更できません。承認者に差し戻しを依頼してください',
    en: 'Approved work hours cannot be changed. Ask the approver to return them',
  },
  yearEndNotFound: {
    'zh-CN': '年末调整申告不存在',
    ja: '年末調整の申告が存在しません',
    en: 'The year-end tax adjustment declaration does not exist',
  },
  withholdingSlipNoPay: {
    'zh-CN': '该年没有支付的工资明细。',
    ja: 'この年に支給した給与明細がありません。',
    en: 'There are no payslips paid in this year.',
  },
  withholdingSlipNotReady: {
    'zh-CN': '该年的工资计算全部确定后才能查看源泉徴収票。',
    ja: '源泉徴収票は、この年の給与計算がすべて確定した後に表示できます。',
    en: "The withholding slip is available after this year's payroll is confirmed.",
  },
  yearEndNotEligible: {
    'zh-CN': '年末调整只适用于正社员・契约社员',
    ja: '年末調整は正社員・契約社員だけが対象です',
    en: 'Year-end tax adjustment is only for full-time and contract employees',
  },
  yearEndNotSaved: {
    'zh-CN': '请先保存申告再提交',
    ja: '申告を保存してから提出してください',
    en: 'Save the declaration before submitting it',
  },
  yearEndConfirmed: {
    'zh-CN': '已确定的申告不能修改，请联系人事退回',
    ja: '確定した申告は変更できません。人事に差し戻しを依頼してください',
    en: 'A confirmed declaration cannot be changed. Ask HR to return it',
  },
  yearEndPending: {
    'zh-CN': '承认中的申告不能修改',
    ja: '承認中の申告は変更できません',
    en: 'A declaration under review cannot be changed',
  },
  yearEndNotConfirmed: {
    'zh-CN': '申告还没有确定',
    ja: '申告はまだ確定していません',
    en: 'The declaration has not been confirmed',
  },
  yearEndSpouseDuplicate: {
    'zh-CN': '配偶者只能填写 1 人',
    ja: '配偶者は 1 人だけ入力できます',
    en: 'Only one spouse can be entered',
  },
  yearEndBirthDate: {
    'zh-CN': '出生日期不能晚于今天',
    ja: '生年月日に未来の日付は指定できません',
    en: 'The date of birth cannot be in the future',
  },
  yearEndAmountScale: {
    'zh-CN': 'JPY 的金额最多 0 位小数',
    ja: 'JPY の金額は小数点以下 0 桁までです',
    en: 'The amount for JPY can have at most 0 decimal places',
  },
  worktimePending: {
    'zh-CN': '承认中的作业时间不能修改',
    ja: '承認中の作業時間は変更できません',
    en: 'Work hours under approval cannot be changed',
  },
  worktimeNotApproved: {
    'zh-CN': '只有已承认的作业时间可以退回',
    ja: '承認済みの作業時間だけ差し戻せます',
    en: 'Only approved work hours can be returned',
  },
  expenseNotFound: {
    'zh-CN': '经费精算不存在',
    ja: '経費精算が見つかりません',
    en: 'Expense claim not found',
  },
  bankAccountNotEligible: {
    'zh-CN': '只有正社员・契约社员可以登记振込口座（BP・个人事业主的支付使用取引先的口座）',
    ja: '振込口座を登録できるのは正社員・契約社員だけです（BP・個人事業主への支払は取引先の口座へ）',
    en: "Bank accounts are registered only for regular and contract employees (BP and freelancers are paid to their business partner's account)",
  },
  expenseNotEligible: {
    'zh-CN': '只有正社员・契约社员可以申请经费精算',
    ja: '経費精算を申請できるのは正社員・契約社員です',
    en: 'Only regular and contract employees can submit expense claims',
  },
  expenseNotOpen: {
    'zh-CN': '只有承认前的经费精算可以修改',
    ja: '承認前の経費精算だけ変更できます',
    en: 'Only claims that have not been approved can be changed',
  },
  expensePending: {
    'zh-CN': '承认中的经费精算不能修改',
    ja: '承認中の経費精算は変更できません',
    en: 'Claims waiting for approval cannot be changed',
  },
  expenseNotApproved: {
    'zh-CN': '只有已承认的经费精算可以确认或退回',
    ja: '承認済みの経費精算だけ確認・差し戻しできます',
    en: 'Only approved claims can be checked or returned',
  },
  expenseNotConfirmed: {
    'zh-CN': '只有经理已确认的经费精算可以登记支付',
    ja: '支払を登録できるのは経理確認済みの経費精算だけです',
    en: 'Only claims checked by accounting can be paid',
  },
  expenseNotPaid: {
    'zh-CN': '只能选择已支付的经费精算',
    ja: '支払済みの経費精算だけ選択できます',
    en: 'Only paid claims can be selected',
  },
  expenseCategoryTravel: {
    'zh-CN': '交通费・住宿费请在旅费交通费精算中申请',
    ja: '交通費・宿泊費は旅費交通費精算で申請してください',
    en: 'Transportation and lodging go on the travel expense claim',
  },
  travelMonthExists: {
    'zh-CN': '该月的旅费交通费精算已存在',
    ja: 'この月の旅費交通費精算はすでにあります',
    en: 'A travel expense claim for this month already exists',
  },
  travelMonthFixed: {
    'zh-CN': '旅费交通费精算的对象月不能修改',
    ja: '旅費交通費精算の対象月は変更できません',
    en: 'The month of a travel expense claim cannot be changed',
  },
  travelLineMonth: {
    'zh-CN': '请输入对象月内的日期',
    ja: '対象月内の日付を入力してください',
    en: 'Enter a date within the claim month',
  },
  orderHasExpenses: {
    'zh-CN': '有经费精算明细关联了该受注，不能删除',
    ja: '経費精算の明細に関連付けられているため削除できません',
    en: 'This order cannot be deleted because expense claims are linked to it',
  },
  holidayExists: {
    'zh-CN': '该日期已登记为休日',
    ja: 'この日付はすでに休日として登録されています',
    en: 'This date is already registered as a holiday',
  },
  holidayNotFound: {
    'zh-CN': '休日不存在',
    ja: '休日が見つかりません',
    en: 'The holiday was not found',
  },
  worktimeStandard: {
    'zh-CN': '标准作业时间的结束必须晚于开始（15 分钟单位）',
    ja: '標準作業時間の終了は開始より後にしてください（15 分単位）',
    en: 'The standard end time must be after the start time (15-minute units)',
  },
  worktimeBreakPeriod: {
    'zh-CN': '休憩时间段的结束必须晚于开始、为 15 分钟单位且不能重叠',
    ja: '休憩時間帯は終了を開始より後に、15 分単位で、重ならないようにしてください',
    en: 'Breaks must end after they start, be in 15-minute units and not overlap',
  },
  worktimeShift: {
    'zh-CN': '所选的班次不存在',
    ja: '選択したシフトがありません',
    en: 'The selected shift does not exist',
  },
  worktimeLeaveNotEligible: {
    'zh-CN': '只有正社员・契约社员可以录入休假',
    ja: '休暇を入力できるのは正社員・契約社員だけです',
    en: 'Only regular and contract employees can enter leave',
  },
  worktimeLeaveHoliday: {
    'zh-CN': '休息日不能设定休假',
    ja: '休日に休暇は設定できません',
    en: 'Leave cannot be taken on a holiday',
  },
  worktimeLeaveConflict: {
    'zh-CN': '全天休假的日子不能同时录入作业或其他休假',
    ja: '終日の休暇の日に作業や他の休暇は入力できません',
    en: 'A full-day leave cannot be combined with work or other leave on the same day',
  },
  leaveInsufficient: {
    'zh-CN': '年休余额不足',
    ja: '年休の残日数が足りません',
    en: 'Not enough annual leave remaining',
  },
  leaveNotEligible: {
    'zh-CN': '年休只适用于正社员・契约社员',
    ja: '年休は正社員・契約社員が対象です',
    en: 'Annual leave applies only to regular and contract employees',
  },
  leaveGrantNotFound: {
    'zh-CN': '年休付与不存在',
    ja: '年休の付与が見つかりません',
    en: 'The leave grant was not found',
  },
  leaveGrantAuto: {
    'zh-CN': '自动付与不能删除，请调整天数',
    ja: '自動付与は削除できません。日数を調整してください',
    en: 'Automatic grants cannot be deleted. Adjust the number of days instead',
  },
  leaveGrantInUse: {
    'zh-CN': '修改后已录入的年休将不足',
    ja: '変更すると入力済みの年休が足りなくなります',
    en: 'Leave already entered would no longer be covered',
  },
  leaveHalfDay: {
    'zh-CN': '天数请以 0.5 天为单位',
    ja: '日数は 0.5 日単位で入力してください',
    en: 'Enter days in units of 0.5',
  },
  holidayDownload: {
    'zh-CN': '无法从内閣府下载祝日数据，请下载 CSV 后上传',
    ja: '内閣府から祝日データをダウンロードできませんでした。CSV をダウンロードしてアップロードしてください',
    en: 'Could not download the holiday data from the Cabinet Office. Download the CSV and upload it instead',
  },
  holidayCsvInvalid: {
    'zh-CN': 'CSV 第 {0} 行不是「日期（yyyy/M/d）,名称」的格式',
    ja: 'CSV の {0} 行目が「日付（yyyy/M/d）,名称」の形式ではありません',
    en: 'Line {0} of the CSV is not in the format "date (yyyy/M/d), name"',
  },
  holidayCsvTooLarge: {
    'zh-CN': 'CSV 文件不能超过 1 MB',
    ja: 'CSV ファイルは 1 MB 以下にしてください',
    en: 'The CSV file must be 1 MB or smaller',
  },
  payrollRateExists: {
    'zh-CN': '该月已有开始适用的料率设定',
    ja: 'この月から適用する料率はすでに登録されています',
    en: 'A payroll rate setting already starts in this month',
  },
  payrollRateNotFound: {
    'zh-CN': '找不到料率设定',
    ja: '料率の設定が見つかりません',
    en: 'The payroll rate setting was not found',
  },
  payrollRateMissing: {
    'zh-CN': '没有适用于该月的料率，请先登记料率',
    ja: 'この月に適用する料率がありません。先に料率を登録してください',
    en: 'No payroll rates apply to this month. Register the rates first',
  },
  payrollRunExists: {
    'zh-CN': '该月的工资计算已存在',
    ja: 'この月の給与計算はすでにあります',
    en: 'Payroll for this month already exists',
  },
  payrollRunNotFound: {
    'zh-CN': '找不到工资计算',
    ja: '給与計算が見つかりません',
    en: 'The payroll was not found',
  },
  payrollRunConfirmed: {
    'zh-CN': '工资计算已确定，不能修改。请先退回',
    ja: '給与計算は確定済みのため変更できません。先に差し戻してください',
    en: 'The payroll is confirmed and cannot be changed. Reopen it first',
  },
  payrollRunNotConfirmed: {
    'zh-CN': '工资计算尚未确定',
    ja: '給与計算はまだ確定していません',
    en: 'The payroll is not confirmed',
  },
  payrollRunEmpty: {
    'zh-CN': '没有可确定的工资明细',
    ja: '確定する給与明細がありません',
    en: 'There are no payslips to confirm',
  },
  payslipNotFound: {
    'zh-CN': '找不到工资明细',
    ja: '給与明細が見つかりません',
    en: 'The payslip was not found',
  },
  salaryMissing: {
    'zh-CN': '该社员没有适用于该月的给与设定',
    ja: 'この社員にはこの月の給与設定がありません',
    en: 'The employee has no salary setting for this month',
  },
  taxTableEmpty: {
    'zh-CN': '税额表 CSV 中没有数据行',
    ja: '税額表 CSV にデータ行がありません',
    en: 'The tax table CSV has no rows',
  },
}

/** 税額表 CSV の {0} 行目が不正（MESSAGES は文字列だけなので別に定義） */
export const taxTableInvalid = (line: number) => ({
  'zh-CN': `税额表 CSV 的第 ${line} 行格式不正确`,
  ja: `税額表 CSV の ${line} 行目の形式が正しくありません`,
  en: `Line ${line} of the tax table CSV is invalid`,
})
