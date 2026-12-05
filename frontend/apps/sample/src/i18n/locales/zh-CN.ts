import type { Widen } from '@sorark/raku/i18n'

/**
 * 示例系统文案（简体中文，基准语言）。框架通用文案（common、table、validation 等）由 @sorark/raku 提供，
 * 这里只放本系统的文案，顶层 key 不能与框架重名。
 */
const zhCN = {
  app: {
    name: 'Raku Admin',
    demoAccounts: '演示用户 admin / admin123 或 viewer / viewer123',
  },
  menu: {
    dashboard: '仪表盘',
    business: '业务示例',
    customers: '客户管理',
    approvals: '申请与承认',
    examples: '组件示例',
    formExample: '表单控件',
  },
  dashboard: {
    title: '仪表盘',
    description: '业务数据概览',
    vsYesterday: '较昨日',
    trendTitle: '近 14 天趋势',
    trendDescription: '访问量与订单量',
    visits: '访问量',
    orders: '订单量',
    cards: {
      users: '用户总数',
      visits: '今日访问',
      orders: '今日订单',
      revenue: '今日收入',
    },
  },
  creditLimit: {
    apply: '信用额度变更申请',
    current: '当前额度',
    newLimit: '变更后的额度',
    newLimitHint: '不填表示取消额度',
    removeHint: '当前未填写：承认后该客户将没有信用额度',
    reason: '申请理由',
    submit: '提交申请',
    applied: '已提交申请，等待承认',
  },
  customer: {
    title: '客户管理',
    description: '示例业务模块：客户的增删改查（演示 crud-module 的标准写法）',
    create: '新建客户',
    export: '导出',
    import: '导入',
    importTitle: '导入客户',
    importDescription:
      'CSV 文件（UTF-8）：第 1 行为表头，列依次为名称、邮箱、等级、状态、信用额度。等级、状态用编码（如 key、active），与导出文件的格式相同。',
    importFile: 'CSV 文件',
    sendMail: '发送邮件',
    mail: { subject: '标题', text: '正文', send: '发送' },
    share: {
      action: '分享给同事',
      title: '分享客户',
      description: '对方会在右上角的通知中收到',
      user: '通知谁',
      mail: '同时发送邮件',
      submit: '分享',
      done: '已通知 {{count}} 人',
    },
    importFileRequired: '请选择要导入的文件',
    edit: '编辑客户',
    deleteConfirm: '删除客户「{{name}}」？',
    selected: '已选择 {{count}} 项',
    keyword: '关键字',
    keywordPlaceholder: '名称 / 邮箱',
    fields: {
      name: '名称',
      email: '邮箱',
      level: '等级',
      status: '状态',
      createdAt: '创建时间',
      creditLimit: '信用额度',
      currency: '币种',
    },
    levels: {
      key: '重点客户',
      normal: '普通客户',
      potential: '潜在客户',
    },
    statuses: {
      active: '合作中',
      inactive: '已停止',
    },
  },
  examples: {
    title: '表单控件',
    description: 'SchemaForm 配置驱动表单：zod 校验 + 多种字段类型 + 自定义渲染',
    drawer: '抽屉表单',
    drawerDescription: '字段较多时使用 DrawerForm',
    openDrawer: '打开抽屉表单',
    sections: { basic: '基本信息', schedule: '日程与联系人', other: '其他设置' },
    submitted: '已提交：{{name}}',
    validated: '校验通过',
    /** 项目间检查的示例 */
    crossCheck: {
      endBeforePublish: '结束日期不能早于发布日期',
      contactRequired: '联系电话和联系邮箱至少填写一项',
    },
    newProject: '新建项目',
    allFieldTypes: '所有字段类型示例',
    result: '提交结果',
    resultDescription: 'Descriptions 详情展示',
    resultEmpty: '提交表单后显示',
    others: '其他控件',
    fields: {
      name: '名称',
      note: '备注',
      title: '标题',
      titlePlaceholder: '项目标题',
      category: '分类',
      region: '地区',
      owner: '负责人',
      budget: '预算（元）',
      publishAt: '发布日期',
      endAt: '结束日期',
      phone: '联系电话',
      contactEmail: '联系邮箱',
      priority: '优先级',
      public: '公开',
      publicHint: '公开后所有人可见',
      remark: '备注',
      files: '附件',
      agree: '我已阅读并同意相关条款',
    },
    categories: {
      product: '产品',
      ops: '运营',
      tech: '技术',
    },
    priorities: {
      low: '低',
      medium: '中',
      high: '高',
    },
    tags: {
      default: '默认',
      processing: '进行中',
      success: '成功',
      warning: '警告',
      error: '失败',
    },
  },
} as const

export default zhCN

export type AppMessages = Widen<typeof zhCN>
