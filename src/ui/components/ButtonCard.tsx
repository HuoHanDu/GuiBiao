import type { ButtonProps } from '../../core/component'
import { BUTTON_ACTION_LABELS } from '../../core/component'
import type { CardRenderProps } from './types'

/**
 * 按钮（规格 §5.3）：跳转、触发一个动作。
 *
 * 它做的事就是**发一个意图**（`run-button-action`）——具体怎么执行由外壳决定。
 * 动作本身是**定义里的数据**（`props.action`），所以：
 *   · 用户能在编辑器里改它（选一个动作）；
 *   · 将来 AI 也能生成按钮，但它只能"申请"这些预设动作，**拿不到执行任意代码的能力**。
 *
 * 规格里"写数据需确认"这条：这里没有"直接写"的动作——`new-task` 打开的是录入框，
 * 用户填完才写；真正危险的动作要走确认框（参照删除待办那条）。
 */
export function ButtonCard({ definition, onIntent }: CardRenderProps) {
  const props = definition.props as ButtonProps
  const action = props.action ?? { kind: 'new-task' }
  const actionText = BUTTON_ACTION_LABELS[action.kind] ?? action.kind

  return (
    <article className="card card--center">
      <button
        className="card__action"
        type="button"
        title={actionText}
        onClick={() => onIntent?.({ kind: 'run-button-action', action })}
      >
        {props.label || definition.title || '按钮'}
      </button>
      <p className="card__source">动作：{actionText}</p>
    </article>
  )
}
