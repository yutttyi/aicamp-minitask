import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import './index.css'

// 懒加载页面组件（按需加载，大幅减少初始加载体积）
const App = lazy(() => import('./App'))
const Login = lazy(() => import('./pages/Login'))

/**
 * 应用入口（移除StrictMode避免开发模式下双倍渲染）
 */
ReactDOM.createRoot(document.getElementById('root')).render(
  <Suspense fallback={
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-10 h-10 border-3 border-indigo-300 border-t-indigo-600 rounded-full animate-spin"></div>
    </div>
  }>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </Suspense>,
)
