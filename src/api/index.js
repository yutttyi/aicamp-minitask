/**
 * AICamp Minitask空间 - API 请求封装
 * 
 * 功能说明：
 * 1. 统一处理请求头（JWT token注入）
 * 2. 统一错误处理
 * 3. 响应拦截（401自动跳转登录）
 */

import axios from 'axios'

// 创建axios实例，配置基础URL
const api = axios.create({
  baseURL: '/api',
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json'
  }
})

/**
 * 请求拦截器
 * 每次请求自动在header中添加JWT token
 */
api.interceptors.request.use(
  (config) => {
    // 从localStorage获取token
    const token = localStorage.getItem('aicamp_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

/**
 * 响应拦截器
 * 处理通用错误：
 * - 401: token过期或无效，清除登录状态并跳转登录页
 * - 403: 权限不足提示
 */
api.interceptors.response.use(
  (response) => {
    return response.data // 直接返回data部分，简化调用
  },
  (error) => {
    if (error.response) {
      const { status, data } = error.response
      
      switch (status) {
        case 401:
          // Token无效，清除登录状态并跳转
          console.warn('认证失败，请重新登录')
          localStorage.removeItem('aicamp_token')
          localStorage.removeItem('aicamp_user')
          window.location.href = '/login'
          break
        case 403:
          console.error('权限不足:', data.error)
          break
        default:
          console.error('API错误:', data.error || error.message)
      }
      
      return Promise.reject(data)
    }
    
    return Promise.reject({ error: '网络连接失败' })
  }
)

// ==================== 认证相关API ====================

/** 用户登录 */
export const login = (credentials) => api.post('/auth/login', credentials)

/** 获取当前用户信息 */
export const getCurrentUser = () => api.get('/auth/me')

// ==================== 管理员API ====================

/** 获取统计数据 */
export const getAdminStats = () => api.get('/admin/stats')

/** 获取导师列表 */
export const getMentors = () => api.get('/admin/mentors')

/** 创建导师 */
export const createMentor = (data) => api.post('/admin/mentors', data)

/** 获取学员列表 */
export const getStudents = () => api.get('/admin/students')

/** 创建学员 */
export const createStudent = (data) => api.post('/admin/students', data)

/** 更换学员导师 */
export const changeStudentMentor = (studentId, mentorId) =>
  api.put(`/admin/students/${studentId}/mentor`, { mentor_id: mentorId })

/** 删除用户 */
export const deleteUser = (userId) => api.delete(`/users/${userId}`)

// ==================== 任务API ====================

/** 获取任务列表 */
export const getTasks = (params = {}) => {
  const query = new URLSearchParams(params).toString()
  return api.get(`/tasks${query ? `?${query}` : ''}`)
}

/** 获取单个任务详情 */
export const getTask = (taskId) => api.get(`/tasks/${taskId}`)

/** 创建任务 */
export const createTask = (data) => api.post('/tasks', data)

/** 更新任务 */
export const updateTask = (taskId, data) => api.put(`/tasks/${taskId}`, data)

/** 删除任务 */
export const deleteTask = (taskId) => api.delete(`/tasks/${taskId}`)

/** 提交完成任务 */
export const submitTaskComplete = (taskId) =>
  api.post(`/tasks/${taskId}/complete`)

/** 审批通过任务 */
export const approveTask = (taskId) =>
  api.post(`/tasks/${taskId}/approve`)

/** 退回任务 */
export const rejectTask = (taskId, reason) =>
  api.post(`/tasks/${taskId}/reject`, { reason })

/** 获取任务依赖图 */
export const getTaskDependencies = (taskId) =>
  api.get(`/tasks/${taskId}/dependencies`)

/** 批量操作任务 */
export const batchUpdateTasks = (taskIds, action, data) =>
  api.post('/tasks/batch-update', { task_ids: taskIds, action, data })

// ==================== 任务广场API ====================

/** 获取任务广场 */
export const getMarketplaceTasks = (status = 'available') =>
  api.get(`/marketplace?status=${status}`)

/** 领取任务 */
export const claimTask = (taskId) =>
  api.post(`/marketplace/${taskId}/claim`)

// ==================== 标签API ====================

/** 获取所有标签 */
export const getTags = (category) =>
  category ? api.get(`/tags?category=${category}`) : api.get('/tags')

/** 创建标签 */
export const createTag = (data) => api.post('/tags', data)

/** 更新标签 */
export const updateTag = (tagId, data) => api.put(`/tags/${tagId}`, data)

/** 删除标签 */
export const deleteTag = (tagId) => api.delete(`/tags/${tagId}`)

// ==================== 导师API ====================

/** 获取导师的学员列表 */
export const getMentorStudents = () => api.get('/mentor/students')

// ==================== 学员API ====================

/** 获取学员仪表盘数据 */
export const getStudentDashboard = () => api.get('/student/dashboard')

export default api
