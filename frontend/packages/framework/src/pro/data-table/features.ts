import {
  columnVisibilityFeature,
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  metaHelper,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  type CellData,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table'

export interface DataTableColumnMeta {
  /** 列标题文本，用于“列设置”菜单 */
  title?: string
  /** 列宽，如 40、'120px' */
  width?: number | string
  /**
   * 手机上（卡片模式）的显示方式：
   * - 'title'：作为卡片标题（默认取第一个数据列）
   * - 'actions'：放在卡片底部的操作区（id 为 'actions' 的列默认如此）
   * - 'hidden'：手机上不显示
   * 不设置时显示为「列名：值」
   */
  mobile?: 'title' | 'actions' | 'hidden'
  /**
   * 列的显示权限：拥有其中**任一**权限时才显示该列（表格和手机卡片都适用）。
   * 典型用法：操作列写入其中各按钮需要的权限，只读用户看不到空的操作列。
   */
  permission?: string | string[]
  /** 对齐方式：金额、数量等数字列用 'right' */
  align?: 'left' | 'center' | 'right'
}

/**
 * DataTable 启用的 TanStack Table v9 特性（模块级常量，保持引用稳定）。
 * 需要筛选、固定列等能力时在这里注册对应 feature。
 */
export const dataTableFeatures = tableFeatures({
  columnVisibilityFeature,
  rowSortingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  columnMeta: metaHelper<DataTableColumnMeta>(),
})

export type DataTableFeatures = typeof dataTableFeatures

/** DataTable 的列定义类型 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DataTableColumnDef<TData extends RowData, TValue extends CellData = any> = ColumnDef<
  DataTableFeatures,
  TData,
  TValue
>

/** 带类型推导的列定义工具：helper.columns([helper.accessor('name', {...})]) */
export const createDataTableColumnHelper = <TData extends RowData>() =>
  createColumnHelper<DataTableFeatures, TData>()
