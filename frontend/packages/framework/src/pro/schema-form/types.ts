import type { ReactNode } from 'react'
import type { FieldPath, FieldValues, UseFormReturn } from 'react-hook-form'
import type { AiFormField } from '../../core/ai'

export interface Option<V extends string = string> {
  /** 显示的名称。有 code 时只写名称，不要自己拼「Code 名称」 */
  label: ReactNode
  value: V
  /**
   * 编码。设置后下拉框显示为「灰色 code + 名称」（列表中 code 对齐），纯文字场合为「Code：名称」，
   * 搜索时也匹配 code。提交的仍是 value（可与 code 相同，如 { value: c.code, code: c.code, label: c.name }）
   */
  code?: string
  disabled?: boolean
  /**
   * 层级（0 起）。树形数据（部门等）在下拉列表中按层级缩进名称；选中后框内不缩进。
   * 不要自己在 label 前加空格缩进（选中后空格也会显示）
   */
  level?: number
  /** 可搜索下拉框（combobox）中额外参与匹配的文字，如读音、别名；label 不是纯文本时用它提供搜索文字 */
  keywords?: string[]
}

/**
 * 可搜索下拉框的远程搜索。数据量大、不便一次取全时使用，由后台按关键字筛选并限制条数。
 */
export interface RemoteOptions {
  /** 查询缓存的 key，同一数据源用同一个，如 ['users', 'options'] */
  queryKey: readonly unknown[]
  /**
   * 按关键字查询选项；keyword 为空时返回默认列表（如前 20 条）。
   * 失败时下拉框内显示「加载失败」，请求建议传 showError: false，避免再弹出提示
   */
  search: (keyword: string, signal: AbortSignal) => Promise<Option[]>
  /**
   * 按值取选项，用于显示不在搜索结果中的当前值（编辑表单回显、URL 中的筛选条件）。
   * 不提供或取不到时直接显示值本身
   */
  resolve?: (value: string, signal: AbortSignal) => Promise<Option | undefined>
  /** 输入停止多久后查询（毫秒），默认 300 */
  debounce?: number
}

export type FieldType =
  | 'input'
  | 'password'
  | 'number'
  | 'amount'
  | 'textarea'
  | 'select'
  | 'combobox'
  | 'radio'
  | 'checkbox'
  | 'switch'
  | 'date'
  | 'list'

/**
 * list 类型（明细行）中每一列 / 每一项的配置。name 是行内的字段名（如 'unitPrice'）。
 * 控件类型与 FieldConfig 相同（list 不能嵌套）
 */
export interface ListItemField<R extends FieldValues = FieldValues> extends Omit<
  FieldConfig<R>,
  | 'name'
  | 'type'
  | 'section'
  | 'span'
  | 'hidden'
  | 'disabled'
  | 'description'
  | 'currency'
  | 'itemFields'
> {
  name: string
  type?: Exclude<FieldType, 'list'>
  /** 表格布局：列宽（CSS 宽度，如 '8rem'）。不设置时自动分配 */
  width?: string
  /** 卡片布局：占几列（卡片为 4 列栅格，手机上 1 列），默认 1 */
  span?: 1 | 2 | 3 | 4
  /** 按本行的值决定是否显示（如只有某种区分才需要的项目）；表格中显示为空单元格 */
  hidden?: (row: R, values: FieldValues) => boolean
  /** 不可编辑。可按本行的值决定（如只有某种区分才能选择的项目） */
  disabled?: boolean | ((row: R, values: FieldValues) => boolean)
  /**
   * 不可编辑时的值：按行禁用后自动设为该值（如「无」），表格中仍显示该列。
   * 恢复可编辑后保留该值，由用户重新选择
   */
  disabledValue?: unknown
  /** amount 类型：币种，可按本行或整个表单的值决定 */
  currency?: string | ((row: R, values: FieldValues) => string | undefined)
  /** 输入项下方的说明（卡片布局、附属行中显示；表格的主行不显示） */
  description?: ReactNode
  /**
   * 表格布局：放在该行下方的附属行中（值为 itemGroups 的 name），不占表格的列。
   * 用于项目多的明细：主要项目放表格一行，按条件才需要的项目、备注等放附属行。
   * 卡片布局（含手机）中与其他项目一样按顺序显示
   */
  group?: string
}

/** list 类型的「AI 读取」 */
export interface ListAiRows {
  /** 内容的说明（如「作業報告書」「联系人」），帮助 AI 理解 */
  context?: string
  /**
   * 交给 AI 的项目。默认为 itemFields 中可以让 AI 填写的项目（自定义控件、远程搜索的下拉框除外）；
   * 自定义控件的项目（如只读显示的日期）要交给 AI 时在这里指定
   */
  fields?: AiFormField[]
  /**
   * 读取后的处理（如按日期合并到已有的行、保存附件）。不指定时在末尾追加（新行的初始值 + 读取的值，不超过 maxItems）。
   * 返回读取的行数，用于提示
   */
  apply?: (
    rows: Record<string, unknown>[],
    context: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      form: UseFormReturn<any, any, any>
      /** 附加的文件（没有时为空） */
      file?: File
    },
  ) => number | void | Promise<number | void>
}

/** list 类型的附属行分组（表格布局中显示在行下方） */
export interface ListItemGroup {
  name: string
  /** 分组标题（显示在该组项目的左侧） */
  label?: ReactNode
  /**
   * 可折叠：默认收起，点行右侧的展开按钮显示。有值（与 newItem 的初始值不同）的行、组内项目有错误的行自动展开。
   * 不设置时只要组内有显示的项目（hidden 为 false）就显示
   */
  collapsible?: boolean
  /** 组下方的说明 */
  description?: ReactNode
}

export interface FieldConfig<T extends FieldValues = FieldValues> {
  name: FieldPath<T>
  label?: ReactNode
  type?: FieldType
  placeholder?: string
  /**
   * 输入项下方的说明。可以按当前表单值变化，如 description: (v) => `将通知 ${count(v)} 人`
   * （显示在 <p> 中，只放行内内容）
   */
  description?: ReactNode | ((values: T) => ReactNode)
  options?: Option[]
  /**
   * select / combobox 类型：「未选择」选项的文字（如 '-'）。设置后可以把已选的值清空（值变为空字符串），
   * 用于可不填的项目；不设置时选择后无法清空
   */
  emptyLabel?: string
  /** combobox 类型：远程搜索选项（设置后忽略 options） */
  remote?: RemoteOptions
  disabled?: boolean
  /**
   * 必填标识（标签前的红色 *）。默认按 zod schema 推断：空值校验不通过即为必填；
   * 自定义控件（render）不推断，需要时显式设置。只影响显示，校验仍以 schema 为准。
   */
  required?: boolean
  /**
   * amount 类型：币种代码（显示在输入框右侧），可根据当前表单值决定，
   * 如 currency: (v) => v.currency。小数位校验用 core 的 refineAmountScale
   */
  currency?: string | ((values: T) => string | undefined)
  /**
   * input / textarea 类型：离开输入框时整理输入值并显示出来，如平假名转片假名、全角英数转半角。
   * 只是输入辅助，提交时的校验与转换仍写在 zod schema 中（如 .overwrite）
   */
  normalize?: (value: string) => string
  /**
   * textarea 类型：最少显示的行数。输入框按内容自动变高，内容少时也不矮于这个行数。
   * 提示文字（placeholder）有多行时，至少为它的行数（否则空白时按提示文字变高、输入后又缩回去）
   */
  rows?: number
  /**
   * 分组标题：相邻、section 相同的字段归为一组，组前显示标题（长表单在独立页面中按
   * 「基本信息」「联系方式」等分组时使用）。不设置时不分组
   */
  section?: string
  /** 栅格占位：占几列（不超过表单的 columns，如 2 列布局下 span=2 占满一行）。明细行（list）总是占满一行 */
  span?: 1 | 2 | 3 | 4
  /** 根据当前表单值决定是否显示 */
  hidden?: (values: T) => boolean
  /**
   * 确认画面（ModalForm 的 confirm）中的显示。默认按类型显示（选项名称、是/否、金额等）；
   * render 自定义控件的值不是文字时提供
   */
  preview?: (value: unknown, values: T) => ReactNode
  /**
   * list 类型（明细行）：每行的项目。值为对象数组，校验写在 zod（z.array(z.object(...))）中，
   * 错误显示在对应的单元格下；后台 fieldErrors 的 `lines[0].unitPrice` 也显示到该单元格
   */
  itemFields?: ListItemField[]
  /**
   * list 类型（表格布局）：附属行的分组，按此顺序显示在行下方。项目用 ListItemField.group 指定分组
   */
  itemGroups?: ListItemGroup[]
  /** list 类型：「添加」时新行的初始值 */
  newItem?: () => FieldValues
  /**
   * list 类型的布局：table（默认）一行一条，项目多时用 itemGroups 把次要项目放到行下方的附属行；
   * card 每行一张卡片。手机上都显示为卡片
   */
  listLayout?: 'table' | 'card'
  /** list 类型（表格布局）：最大高度（如 '60vh'），超出时在表格内部滚动、表头固定 */
  listMaxHeight?: string
  /** list 类型：最少 / 最多行数（只控制能否删除 / 添加，校验仍写在 zod 中） */
  minItems?: number
  maxItems?: number
  /** list 类型：添加按钮的文字，默认「添加」 */
  addText?: string
  /**
   * list 类型：是否显示「添加」按钮，默认 true。行由画面预先列出（如一个月的每一天）、只能复制已有的行时设为 false
   */
  addable?: boolean
  /**
   * list 类型：复制按钮的动作。insert（默认）在下面插入一行副本；next 把本行的值复制到下一行（覆盖，
   * copyExclude 的项目保留下一行原来的值），用于行由画面预先列出的表（如一天一行时复制到下一天）。最后一行不能复制
   */
  copyMode?: 'insert' | 'next'
  /** list 类型：copyMode 为 next 时不复制的项目（如日期） */
  copyExclude?: string[]
  /** list 类型：是否显示删除按钮，默认 true。行由画面预先列出、不能删除时设为 false */
  removable?: boolean
  /** list 类型（表格）：是否显示行号列「#」，默认 true。行本身已有可识别的列（如日期）、需要节省宽度时设为 false */
  rowNumbers?: boolean
  /**
   * list 类型：「AI 读取」——从粘贴的文字或文件（图片、PDF、Excel）中由 AI 读取多行（如作业报告书的每一天、
   * 名片列表）。后台未启用 AI 或没有权限时不显示。只填入表单，保存前由用户确认
   */
  aiRows?: ListAiRows
  /** 完全自定义控件，field 为 RHF 的 ControllerRenderProps */
  render?: (field: {
    value: unknown
    onChange: (...event: unknown[]) => void
    onBlur: () => void
    name: string
    disabled?: boolean
  }) => ReactNode
}
