/**
 * AICamp Minitask空间 - 登录页面
 * 
 * 功能说明：
 * 1. 用户名密码登录
 * 2. 登录成功后根据角色跳转到对应页面
 * 3. 简约高级的UI设计，蓝紫色主题
 */

import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

// 角色到路径的映射
const ROLE_PATHS = {
  admin: '/admin',
  mentor: '/mentor',
  student: '/student'
}

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  
  // 表单状态
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  /**
   * 处理表单提交
   */
  const handleSubmit = async (e) => {
    e.preventDefault()
    
    // 基础验证
    if (!username.trim()) {
      setError('请输入用户名')
      return
    }
    if (!password) {
      setError('请输入密码')
      return
    }

    setLoading(true)
    setError('')

    try {
      // 调用登录API
      const user = await login(username.trim(), password)
      
      // 根据用户角色跳转到对应的首页
      navigate(ROLE_PATHS[user.role], { replace: true })
    } catch (err) {
      setError(err.error || '登录失败，请重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      {/* 登录卡片 */}
      <div className="w-full max-w-md animate-fade-in">
        {/* Logo和标题区域 */}
        <div className="text-center mb-8">
          {/* 装饰性图标 */}
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-200 mb-6">
            <svg className="w-10 h-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
          
          <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">
            AICamp Minitask
          </h1>
          <p className="text-gray-500 mt-2">任务协作空间</p>
        </div>

        {/* 登录表单卡片 - 毛玻璃效果 */}
        <div className="glass-card rounded-3xl p-8 shadow-xl">
          <form onSubmit={handleSubmit}>
            {/* 错误提示 */}
            {error && (
              <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-600 text-sm animate-slide-down">
                {error}
              </div>
            )}

            {/* 用户名输入框 */}
            <div className="mb-5">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                账号
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="请输入账号"
                  className="form-input pl-12"
                  disabled={loading}
                  autoFocus
                />
              </div>
            </div>

            {/* 密码输入框 */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                密码
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  className="form-input pl-12"
                  disabled={loading}
                  onKeyDown={(e) => e.key === 'Enter' && handleSubmit(e)}
                />
              </div>
            </div>

            {/* 登录按钮 */}
            <button
              type="submit"
              className="btn btn-primary w-full py-3.5 text-base"
              disabled={loading}
            >
              {loading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  登录中...
                </>
              ) : (
                '登 录'
              )}
            </button>
          </form>

          {/* 提示信息 */}
          <div className="mt-6 pt-6 border-t border-gray-200/60 text-center text-xs text-gray-400">
            <p>管理员默认账号: cccyt2026</p>
            <p className="mt-1">登录后系统将自动识别您的角色</p>
          </div>
        </div>

        {/* 底部装饰文字 */}
        <p className="text-center mt-6 text-sm text-gray-400">
          Powered by AICamp · AI驱动的高效协作
        </p>
      </div>
    </div>
  )
}
