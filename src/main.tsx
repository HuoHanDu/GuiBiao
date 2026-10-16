import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// dockview 自带样式必须排在前面，我们的令牌与适配层才能压过它（导入顺序 = 层叠顺序）
import 'dockview-react/dist/styles/dockview.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/dockview-theme.css'
import { App } from './ui/App'

// 入口文件：只做一件事——把 React 挂到 index.html 的 #root 上。
const container = document.getElementById('root')
if (!container) throw new Error('找不到 #root 挂载点')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
