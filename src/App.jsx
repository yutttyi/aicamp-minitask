/**
 * AICamp Minitask空间 - 主应用组件
 * 
 * 路由结构：
 * /login              - 登录页
 * /admin/*            - 管理员页面
 * /mentor             - 导师页面
 * /student            - 学员页面
 * /marketplace        - 任务广场（所有角色可访问）
 */

import React, { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'

// 懒加载所有页面组件（按需加载，大幅减少初始渲染压力）
const Login = lazy(() => import('./pages/Login'))
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const MentorDashboard = lazy(() => import('./pages/mentor/Dashboard'))
const StudentDashboard = lazy(() => import('./pages/student/Dashboard'))
const Marketplace = lazy(() => import('./pages/Marketplace'))

// 统一的加载指示器
function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <div className="w-10 h-10 border-3 border-indigo-300 border-t-indigo-600 rounded-full animate-spin mx-auto mb-3"></div>
        <p className="text-sm text-gray-400">加载中...</p>
      </div>
    </div>
  )
}

/** 角色对应的首页路径 */
const ROLE_PATHS = {
  admin: '/admin',
  mentor: '/mentor',
  student: '/student'
}

/**
 * 路由守卫组件
 * 未登录时跳转到登录页，角色不匹配时重定向到对应首页
 */
function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, user, loading } = useAuth()

  // 加载中显示loading状态
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500">加载中...</p>
        </div>
      </div>
    )
  }

  // 未登录跳转到登录页
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // 角色检查：如果指定了允许的角色，则验证当前用户角色
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_PATHS[user.role] || '/login'} replace />
  }

  // 通过所有验证，渲染子组件
  return children
}

function App() {
  const { user, isAuthenticated } = useAuth()

  return (
    <div className="min-h-screen">
      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* 登录页 */}
        <Route path="/login" element={
          isAuthenticated ? <Navigate to={ROLE_PATHS[user.role]} replace /> : <Suspense fallback={<PageLoader />}><Login /></Suspense>
        } />

        {/* 管理员路由 */}
        <Route path="/admin" element={
          <ProtectedRoute allowedRoles={['admin']}>
            <Suspense fallback={<PageLoader />}><AdminDashboard /></Suspense>
          </ProtectedRoute>
        } />

        {/* 导师路由 */}
        <Route path="/mentor" element={
          <ProtectedRoute allowedRoles={['mentor']}>
            <Suspense fallback={<PageLoader />}><MentorDashboard /></Suspense>
          </ProtectedRoute>
        } />

        {/* 学员路由 */}
        <Route path="/student" element={
          <ProtectedRoute allowedRoles={['student']}>
            <Suspense fallback={<PageLoader />}><StudentDashboard /></Suspense>
          </ProtectedRoute>
        } />

        {/* 任务广场 - 所有已登录用户可访问 */}
        <Route path="/marketplace" element={
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}><Marketplace /></Suspense>
          </ProtectedRoute>
        } />

        {/* 根路径重定向 */}
        <Route path="/" element={
          isAuthenticated ? <Navigate to={ROLE_PATHS[user.role]} replace /> : <Navigate to="/login" replace />
        } />

        {/* 404 处理 */}
        <Route path="*" element={
          <div className="min-h-screen flex items-center justify-center">
            <div className="text-center glass-card rounded-3xl p-12">
              <h1 className="text-6xl font-bold text-indigo-600 mb-4">404</h1>
              <p className="text-gray-500 mb-6">页面不存在</p>
              <a href="/" className="btn btn-primary">返回首页</a>
            </div>
          </div>
        } />
      </Routes>
      </Suspense>
    </div>
  )
}

export default App
