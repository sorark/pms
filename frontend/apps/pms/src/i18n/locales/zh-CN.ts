import type { Widen } from '@sorark/raku/i18n'

/**
 * PMS 文案（简体中文，基准语言）。框架通用文案（common、table、validation 等）由 @sorark/raku 提供，
 * 这里只放本系统的文案，顶层 key 不能与框架重名。
 */
const zhCN = {
  app: {
    name: 'PMS',
    demoAccounts:
      '开发用登录用户 admin / admin123、hr / viewer123（人事）、viewer / viewer123（只读）',
  },
  menu: {
    myPage: '我的信息',
    personnel: '人员管理',
    employees: '社员',
    depts: '部门',
    positions: '职务',
  },
  /** 本系统的业务校验文案（与后台 messages 一致） */
  rules: {
    codeFormat: '只能包含字母、数字、_ 和 -',
    range: '请输入 0～9999 的整数',
    kana: '请输入全角片假名',
    romaji: "只能包含字母、空格和 . , ' -",
    phone: '只能包含数字和 + - ( )',
    postalCode: '请按 123-4567 的格式输入',
  },
  dept: {
    title: '部门管理',
    description: '组织结构（可分上下级）。按部门查询社员时包含下级部门',
    create: '新建部门',
    createChild: '新建下级部门',
    edit: '编辑部门',
    deleteConfirm: '删除部门「{{name}}」？',
    root: '（无，作为最上级）',
    fields: { code: '部门编码', name: '部门名称', parent: '上级部门', sort: '排序' },
  },
  position: {
    title: '职务管理',
    description: '社员的职务。排序小的在前（一般按职位从高到低）',
    create: '新建职务',
    edit: '编辑职务',
    deleteConfirm: '删除职务「{{name}}」？',
    fields: { code: '职务编码', name: '职务名称', sort: '排序' },
  },
  employee: {
    title: '社员管理',
    description: '正式员工、合同工、个人事业主、BP（合作公司人员）。登录用户可以不关联',
    create: '新建社员',
    edit: '编辑社员「{{name}}」',
    deleteConfirm: '删除社员「{{name}}」？',
    detail: '社员详细',
    backToList: '返回社员一览',
    notFound: '社员不存在或已被删除',
    tabs: { basic: '基本信息' },
    keyword: '关键字',
    keywordPlaceholder: '编码、姓名、片假名、罗马字、邮箱',
    retireBeforeHire: '离职日不能早于入职日',
    sections: {
      basic: '基本信息',
      affiliation: '所属与在职',
      contact: '联系方式',
      account: '登录用户',
      other: '其他',
    },
    fields: {
      code: '社员编码',
      type: '社员类别',
      name: '姓名',
      nameKana: '姓名（片假名）',
      nameRomaji: '罗马字',
      gender: '性别',
      birthDate: '出生日期',
      dept: '部门',
      position: '职务',
      company: '所属公司',
      hireDate: '入职日',
      retireDate: '离职日',
      status: '在职状态',
      email: '公司邮箱',
      phone: '电话号码',
      postalCode: '邮政编码',
      address: '住址',
      nearestStation: '最近车站',
      user: '登录用户',
      note: '备注',
    },
    hints: {
      nameKana: '平假名、半角片假名会自动转换',
      company: 'BP、个人事业主的合同方',
      retireDate: '离职日之后视为离职',
    },
    account: {
      createWith: '同时创建登录用户',
      createWithHint: '姓名、邮箱、电话取自社员信息。创建后可以在「用户管理」中修改、停用',
      link: '关联已有用户',
      create: '创建登录用户',
      title: '为「{{name}}」创建登录用户',
      description: '姓名、邮箱、电话取自社员信息。创建后可以在「用户管理」中修改、停用',
      username: '用户名',
      password: '初始密码',
      roles: '角色',
      created: '已创建登录用户',
    },
    types: { regular: '正式员工', contract: '合同工', freelance: '个人事业主', partner: 'BP' },
    genders: { male: '男', female: '女', other: '其他' },
    statuses: { active: '在职', retired: '离职' },
  },
  /** マイページ：本人的社員信息 */
  me: {
    title: '我的信息',
    description:
      '电话、住址等联系方式可以直接修改，修改后会通知人事负责人。其他信息需要修改时请联系人事负责人',
    notLinked: '当前用户没有关联社员信息。如需使用请联系人事负责人',
    editContact: '修改联系方式',
    editContactDescription: '保存后会通知人事负责人',
    bankAccountDescription: '给与振込、报酬支付使用。需要修改时请联系人事负责人',
  },
  bankAccount: {
    title: '振込口座',
    description: '给与振込、个人事业主的报酬支付使用。登记或修改后会通知本人',
    notRegistered: '未登记',
    register: '登记',
    registerTitle: '登记「{{name}}」的振込口座',
    editTitle: '修改「{{name}}」的振込口座',
    deleteConfirm: '删除「{{name}}」的振込口座？',
    types: { ordinary: '普通', checking: '当座', savings: '储蓄' },
    fields: {
      bank: '金融机构',
      bankCode: '金融机构代码',
      bankName: '金融机构名称',
      branch: '支店',
      branchCode: '支店代码',
      branchName: '支店名称',
      accountType: '存款种类',
      accountNumber: '口座号码',
      accountHolder: '口座名义（片假名）',
    },
    hints: {
      bankCode: '4 位数字，如 0001（みずほ銀行）',
      branchCode: '3 位数字。ゆうちょ銀行请输入振込用的店号',
      accountNumber: '不足 7 位时前面自动补 0',
      accountHolder: '与存折上的片假名名义一致。平假名、半角片假名、小写字母会自动转换',
    },
    rules: {
      bankCode: '请输入 4 位数字',
      branchCode: '请输入 3 位数字',
      accountNumber: '请输入 7 位以内的数字',
      accountHolder: '请用片假名、大写英文字母、数字、空格及 ( ) . , / - 输入',
    },
  },
} as const

export default zhCN

export type AppMessages = Widen<typeof zhCN>
