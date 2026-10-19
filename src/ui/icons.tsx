/**
 * 少量内联图标（不引图标库）。
 *
 * 为什么内联而不装 `lucide-react`：
 *   我们总共只要一两个图形，装一个库换来的是"多一个依赖 + 多一份打包体积 + 多一套主题假设"。
 *   代价是这几条路径要自己维护——但它们是**照抄**的，不是自己画的。
 *
 * 出处：Lucide（https://lucide.dev）的 `panel-left` / `panel-left-open` / `panel-left-close`，
 * 版本 v1.59.0，许可 ISC。路径原样保留，只去掉外层的 `<svg>` 属性（由组件控制尺寸与描边）。
 * ISC 要求保留版权声明，所以这条注释就是声明。
 */

type IconProps = {
  /** 边长（px，跟随 `currentColor`） */
  size?: number
}

/**
 * 「左边栏」图标：一个矩形 + 一条竖分隔线，箭头表示这一列会往哪边开/合。
 * `open` 为真时箭头朝左（点它＝收起），否则朝右（点它＝展开）。
 */
export function PanelLeftIcon({ open, size = 16 }: IconProps & { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
      {open ? <path d="m16 15-3-3 3-3" /> : <path d="m14 9 3 3-3 3" />}
    </svg>
  )
}
