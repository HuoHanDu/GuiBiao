/**
 * **面板实例 vs 卡片定义**（D-175）。
 *
 * 原来"卡片定义的 id"直接当"面板 id"用，于是一张卡只能在工作台出现一次。
 * 作者要"同一张卡放多份"，那就必须把两件事拆开：
 *
 * ```
 * 卡片定义（component 表）  card-beijing-clock        一份内容
 * 面板实例（布局 JSON）     card-beijing-clock~a1b2   可以有很多份，各占一个格子
 * ```
 *
 * 兼容策略：**老布局里的面板 id 就是定义 id**，没有 `definitionId` 参数时按老规矩解释。
 * 这样升级到这一版不会把已有工作台弄坏。
 */

export type PanelInstanceParams = {
  /** 指向哪份卡片定义。老面板没有这个字段，那就"面板 id 就是定义 id" */
  definitionId?: string
}

/** 从一个面板的 id 与 params 解析出它展示的**定义 id**。 */
export function definitionIdOfPanel(panelId: string, params: unknown): string {
  if (typeof params === 'object' && params !== null) {
    const value = (params as Record<string, unknown>).definitionId
    if (typeof value === 'string' && value.trim() !== '') return value
  }
  // 老布局：面板 id 就是定义 id
  return panelId
}

/**
 * 给某份定义生成一个**新的面板 id**。
 *
 * 用 `~` 分隔：定义 id 里不会出现这个字符（它来自 `类型-随机串`），
 * 所以 `~` 之前的部分就是定义 id，方便调试时一眼看出这格是什么卡。
 */
export function newPanelId(definitionId: string): string {
  const suffix = Math.random().toString(36).slice(2, 6)
  return `${definitionId}~${suffix}`
}

/** 判断这个面板 id 是不是"某份定义的一个实例"。 */
export function panelBelongsTo(panelId: string, definitionId: string): boolean {
  return panelId === definitionId || panelId.startsWith(`${definitionId}~`)
}
