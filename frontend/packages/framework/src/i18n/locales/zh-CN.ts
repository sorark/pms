/**
 * 框架通用文案（简体中文，基准语言）。业务系统的文案放在各自的 src/i18n/locales，与这里合并使用。
 * 其他语言文件必须与此结构完全一致，缺 key 会编译报错。插值语法：{{name}}
 */
const zhCN = {
  common: {
    ok: '确定',
    cancel: '取消',
    confirm: '确认操作？',
    search: '查询',
    reset: '重置',
    submit: '提交',
    all: '全部',
    pleaseSelect: '请选择',
    pleaseInput: '请输入{{label}}',
    yes: '是',
    no: '否',
    close: '关闭',
    more: '更多',
    edit: '编辑',
    delete: '删除',
    actions: '操作',
    backHome: '返回首页',
    createSuccess: '创建成功',
    saveSuccess: '保存成功',
    deleteSuccess: '删除成功',
    irreversible: '删除后不可恢复',
  },
  table: {
    empty: '暂无数据',
    selectAll: '全选',
    selectRow: '选择行',
    selectedSummary: '已选 {{count}} 项，',
    total: '共 {{total}} 条',
    perPage: '每页',
    pageSize: '每页条数',
    pageOf: '第 {{page}} / {{pageCount}} 页',
    firstPage: '首页',
    prevPage: '上一页',
    nextPage: '下一页',
    lastPage: '末页',
    columns: '列设置',
    showColumns: '显示列',
  },
  date: {
    pick: '选择日期',
    pickRange: '选择日期范围',
    clear: '清除日期',
  },
  upload: {
    hint: '点击或拖拽文件到此处',
    limit: '单个文件不超过 {{size}}MB',
    tooLarge: '{{name}} 超过 {{size}}MB',
    remove: '移除 {{name}}',
  },
  validation: {
    required: '必填',
    minLength: '至少 {{count}} 个字符',
    maxLength: '最多 {{count}} 个字符',
    email: '邮箱格式不正确',
    number: '请输入数字',
    select: '请选择{{label}}',
    input: '请输入{{label}}',
    agree: '请勾选同意',
    passwordMin: '密码至少 {{count}} 位',
  },
  errors: {
    requestFailed: '请求失败（{{status}}）',
    timeout: '请求超时',
    network: '网络异常',
    loginFailed: '登录失败',
    forbidden: '没有访问该页面的权限',
    notFound: '页面不存在',
  },
  layout: {
    mainNav: '主导航',
    navMenu: '导航菜单',
    openMenu: '打开菜单',
    toggleSidebar: '折叠侧边栏',
    theme: '切换主题',
    themeLight: '浅色',
    themeDark: '深色',
    themeSystem: '跟随系统',
    language: '切换语言',
    userMenu: '用户菜单',
    logout: '退出登录',
  },
  auth: {
    username: '用户名',
    password: '密码',
    login: '登录',
    welcome: '欢迎回来，{{name}}',
  },
} as const

export default zhCN

/** 把字面量类型放宽为 string，供其他语言文件使用 */
export type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> }
export type FrameworkMessages = Widen<typeof zhCN>
