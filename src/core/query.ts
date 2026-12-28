/**
 * 数据查询与表结构契约（纯 TypeScript 领域类型）。
 *
 * 与 Rust 后端 `QueryIn` / `table_schema` 保持字段一致，
 * 供 `core`、`data`、`shell` 与 `ui` 各层共享，避免 `core` 反向依赖 `shell`。
 */

/** 单行查询记录：列名 → 标量值（对应 SQLite 的 null / 整数 / 实数 / 文本）。 */
export type Row = Record<string, string | number | boolean | null>

/** 单列元信息：名称与类型（"text" | "int" | "time" | "bool"）。 */
export type TableColumn = { name: string; kind: string }

/** 单张可查询表的白名单元信息（以 Rust 后端定义为唯一事实来源）。 */
export type TableSchemaEntry = {
  columns: TableColumn[]
  defaultColumns: string[]
  defaultOrder: string
  /** 允许使用的命名过滤条件（如 task 表的 all / open / done）。 */
  filters: string[]
}

export type TableSchema = Record<string, TableSchemaEntry>

/**
 * 声明式行查询参数（字段名使用 camelCase，由 Rust 侧 `QueryIn` 反序列化）。
 * 表名、列名与过滤名称均由 Rust 白名单校验。
 */
export type RowQuery = {
  table: string
  columns?: string[]
  filter?: string
  orderBy?: string | null
  descending?: boolean
  limit?: number
  /** 时间窗口过滤（微秒时间戳，左闭右开区间）；三个字段需同时提供或同时省略。 */
  rangeColumn?: string
  rangeFromUs?: number
  rangeToUs?: number
  /** 等值过滤条件（如 `{ source: "oc-usage" }`），用于精确筛选采集表记录。 */
  where?: Record<string, string>
}
