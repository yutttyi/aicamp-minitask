/**
 * AICamp Minitask空间 - 认证上下文
 * 
 * 功能说明：
 * 1. 管理用户登录状态（token和用户信息）
 * 2. 提供登录/登出方法
 * 3. 根据角色提供路由守卫功能
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { login as loginAPI, getCurrentUser } from '../api'

// 创建认证上下文
const AuthContext = createContext(null)

/**
 * AuthProvider 组件
 * 
 * 包裹在应用最外层，为所有子组件提供认证状态
 * 
 * 状态说明：
 * - user: 当前登录用户信息（null表示未登录）
 * - loading: 初始化加载状态（从localStorage恢复登录状态时）
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  /**
   * 初始化：尝试从localStorage恢复登录状态
   * 页面刷新后自动检查token有效性并恢复会话
   */
  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('aicamp_token')
      const savedUser = localStorage.getItem('aicamp_user')

      if (token && savedUser) {
        try {
          // 验证token是否仍然有效
          const userData = await getCurrentUser()
          setUser(userData)
        } catch (error) {
          // Token无效，清除本地存储
          console.warn('Token已过期，需要重新登录')
          localStorage.removeItem('aicamp_token')
          localStorage.removeItem('aicamp_user')
          setUser(null)
        }
      }
      setLoading(false)
    }

    initAuth()
  }, [])

  /**
   * 用户登录
   * 
   * @param {string} username - 用户名
   * @param {string} password - 密码
   * @returns {Promise} 登录结果
   */
  const loginAction = useCallback(async (username, password) => {
    const response = await loginAPI({ username, password })
    
    // 存储token和用户信息到localStorage
    localStorage.setItem('aicamp_token', response.token)
    localStorage.setItem('aicamp_user', JSON.stringify(response.user))
    
    setUser(response.user)
    return response.user
  }, [])

  /**
   * 用户登出
   * 清除所有认证状态
   */
  const logout = useCallback(() => {
    localStorage.removeItem('aicamp_token')
    localStorage.removeItem('aicamp_user')
    setUser(null)
  }, [])

  /**
   * 检查用户是否有指定权限
   * 
   * @param {string|string[]} roles - 允许的角色或角色数组
   * @returns {boolean} 是否有权限
   */
  const hasRole = useCallback((roles) => {
    if (!user) return false
    if (Array.isArray(roles)) {
      return roles.includes(user.role)
    }
    return user.role === roles
  }, [user])

  const value = useMemo(() => ({
    user,
    loading,
    login: loginAction,
    logout,
    hasRole,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'admin',
    isMentor: user?.role === 'mentor',
    isStudent: user?.role === 'student'
  }), [user, loading, loginAction, logout, hasRole])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

/**
 * useAuth Hook
 * 
 * 在任何组件中使用此Hook访问认证状态
 * 
 * 使用示例：
 * const { user, logout, isAdmin } = useAuth()
 */
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth必须在AuthProvider内部使用')
  }
  return context
}

export default AuthContext
