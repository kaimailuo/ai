import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// React 应用入口：挂载到 index.html 中的 #root 节点。
createRoot(document.getElementById('root')!).render(
  // StrictMode 仅在开发环境生效，用于提前暴露潜在副作用问题。
  <StrictMode>
    <App />
  </StrictMode>,
)
