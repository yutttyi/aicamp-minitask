/**
 * AICamp Minitask空间 - 导师仪表盘
 *
 * 职责：
 * - 展示导师的工作台（欢迎信息、快捷操作）
 * - 左侧：分配的学员列表（支持按学员筛选任务）
 * - 右侧：任务管理（进行中/待审核/已完成/即将逾期 四个选项卡）
 * - 任务弹窗（发布新任务 / 编辑已有任务）
 * - 标签管理弹窗（创建自定义标签、删除标签）
 * - 退回弹窗（退回已提交的任务并填写原因）
 * - 删除确认弹窗（任务删除、标签删除二次确认）
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/api'
import TaskCard from '@/components/TaskCard'
import TaskForm from '@/components/TaskForm'
import Modal, { ConfirmModal } from '@/components/Modal'

/** @constant 任务选项卡配置 */
const TASK_TABS = [
  { key: 'in_progress', label: '进行中', status: ['pending', 'in_progress', 'returned'] },
  { key: 'review', label: '待审核', status: ['review'] },
  { key: 'completed', label: '已完成', status: ['completed'] },
  { key: 'nearDeadline', label: '即将逾期', status: [] }
]

/** @constant 看板切换选项 */
const BOARD_MODES = [
  { key: 'published', label: '我发布的' },
  { key: 'claimed', label: '我领取的' }
]

/** @constant 即将逾期阈值（小时） */
const NEAR_DEADLINE_HOURS = 48

/** @constant 状态badge映射（用于详情弹窗） */
const STATUS_BADGE_MAP = {
    pending: 'status-pending',
    in_progress: 'status-in_progress',
    review: 'status-review',
    completed: 'status-completed',
    returned: 'status-returned'
}

/** @constant 状态中文标签（用于详情弹窗） */
const STATUS_LABEL_MAP = {
    pending: '待处理',
    in_progress: '进行中',
    review: '待审核',
    completed: '已完成',
    returned: '已退回'
}

const MentorDashboard = React.memo(function MentorDashboard() {
    const { logout } = useAuth()
    const [user, setUser] = useState(null)

    // ===== 页面状态 =====
    const [activeTab, setActiveTab] = useState('in_progress')
    const [boardMode, setBoardMode] = useState('published') // 'published' | 'claimed'
    const [students, setStudents] = useState([])
    const [selectedStudentId, setSelectedStudentId] = useState(null)
    const [tasks, setTasks] = useState([])
    const [allTags, setAllTags] = useState([])
    const [loading, setLoading] = useState(true)

    // ===== 模态框状态 =====
    const [showTaskForm, setShowTaskForm] = useState(false)
    const [editTask, setEditTask] = useState(null)
    const [showTagManagerModal, setShowTagManagerModal] = useState(false)
    const [showRejectModal, setShowRejectModal] = useState(false)
    const [currentRejectTask, setCurrentRejectTask] = useState(null)
    const [rejectReason, setRejectReason] = useState('')
    const [confirmDelete, setConfirmDelete] = useState(null)

    // ===== 删除确认状态（使用对象避免变量名冲突）=====
    const [tagToDelete, setTagToDelete] = useState(null) // { id, name }

    // ===== 批量操作 =====
    const [selectedTaskIds, setSelectedTaskIds] = useState([])

    // ===== 标签管理表单状态 =====
    const [newTagName, setNewTagName] = useState('')
    const [newTagColor, setNewTagColor] = useState('#6366f1')
    const [newTagCategory, setNewTagCategory] = useState('tech')

    // ===== Toast 通知（替代 alert） =====
    const [toast, setToast] = useState(null) // { message, type: 'success'|'error' }

    // ===== 任务详情弹窗 + 提交材料状态 =====
    const [selectedTaskForDetail, setSelectedTaskForDetail] = useState(null) // 当前查看详情的任务
    const [taskDetailLoading, setTaskDetailLoading] = useState(false)
    const [submissionText, setSubmissionText] = useState('') // 提交的材料文本
    const [submittingTaskId, setSubmittingTaskId] = useState(null) // 正在提交的任务ID
    const [submissionFiles, setSubmissionFiles] = useState([]) // 提交的附件

    /** 显示 Toast 通知，3秒后自动消失 */
    const showToast = useCallback((message, type = 'error') => {
        setToast({ message, type })
        setTimeout(() => setToast(null), 3000)
    }, [])

    useEffect(() => {
        loadMentorData()
    }, [activeTab, selectedStudentId, boardMode])

    /**
     * 加载导师数据（用户信息、学员列表、任务列表、标签列表）
     */
    async function loadMentorData() {
        try {
            setLoading(true)
            const [uRes, sRes, tRes, tgRes] = await Promise.all([
                api.get('/auth/me'),
                api.get('/mentor/students'),
                api.get('/tasks'),
                api.get('/tags'),
            ])
            setUser(uRes)
            setStudents(sRes || [])

            let filteredTasks = Array.isArray(tRes) ? tRes : []

            // 根据看板模式筛选
            if (boardMode === 'published') {
                // 「我发布的」：只显示当前导师发布的任务
                filteredTasks = filteredTasks.filter(t => t.publisher_id === uRes?.id)
            } else if (boardMode === 'claimed') {
                // 「我领取的」：只显示导师领取的任务（非自己发布）
                filteredTasks = filteredTasks.filter(t => t.claimed_by === uRes?.id && t.publisher_id !== uRes?.id)
            }

            // 如果选中了特定学员（仅在「我发布的」模式下有效）
            if (boardMode === 'published' && selectedStudentId) {
                filteredTasks = filteredTasks.filter(t => {
                    const assigneeIds = Array.isArray(t.assignee_ids) ? t.assignee_ids :
                        (typeof t.assignee_ids === 'string' ? JSON.parse(t.assignee_ids || '[]') : []);
                    return assigneeIds.includes(selectedStudentId);
                })
            }
            
            // 按选项卡过滤
            filteredTasks = filterTasksByTab(filteredTasks, activeTab)
            setTasks(filteredTasks)
            setAllTags(tgRes || [])
        } catch (err) {
            console.error('加载导师数据失败:', err)
        } finally {
            setLoading(false)
        }
    }

    /**
     * 根据选项卡过滤任务
     * @param {Array} taskList - 原始任务列表
     * @param {string} tab - 选项卡 key
     * @returns {Array} 过滤后的任务列表
     */
    function filterTasksByTab(taskList, tab) {
        switch (tab) {
            case 'in_progress':
                return taskList.filter(t => ['pending', 'in_progress', 'returned'].includes(t.status))
            case 'review':
                return taskList.filter(t => t.status === 'review')
            case 'completed':
                return taskList.filter(t => t.status === 'completed')
            case 'nearDeadline': {
                const now = new Date()
                return taskList.filter(t => {
                    if (!t.deadline || t.status === 'completed') return false
                    const hoursLeft = (new Date(t.deadline) - now) / (1000 * 60 * 60)
                    return hoursLeft > 0 && hoursLeft <= NEAR_DEADLINE_HOURS
                })
            }
            default:
                return taskList
        }
    }

    /** 刷新数据 */
    const refresh = useCallback(() => { loadMentorData() }, [])

    /**
     * 当前用户可见的标签（系统预设 + 自己创建的）
     */
    const myTags = useMemo(
        () => allTags.filter(t => !t.creator_id || t.creator_id === user?.id),
        [allTags, user]
    )

    /* ==================== 任务操作 ==================== */

    /** 保存/发布任务 */
    const handleSaveTask = useCallback(async function(taskData) {
        try {
            const formData = buildFormData(taskData)
            if (editTask) {
                await api.put(`/tasks/${editTask.id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })
            } else {
                await api.post('/tasks', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
            }
            closeTaskForm()
            refresh()
        } catch (e) {
            const errMsg = typeof e === 'string' ? e : (e?.error || e?.message || JSON.stringify(e) || '未知错误')
            alert('操作失败：' + errMsg)
            showToast('操作失败: ' + errMsg)
        }
    }, [editTask, refresh])

    /** 审核通过任务 */
    const handleApprove = useCallback(async function(taskId) {
        try {
            await api.post(`/tasks/${taskId}/approve`)
            refresh()
        } catch (e) { showToast(typeof e === 'string' ? e : (e?.error || e?.message || '审核通过失败')) }
    }, [refresh])

    /** 打开退回弹窗 */
    const openRejectModal = useCallback(function(taskId) {
        setCurrentRejectTask(taskId)
        setShowRejectModal(true)
        setRejectReason('')
    }, [])

    /** 确认退回任务 */
    const handleReject = useCallback(async function() {
        if (!currentRejectTask || !rejectReason.trim()) return
        try {
            await api.put(`/tasks/${currentRejectTask}`, {
                status: 'returned',
                reject_reason: rejectReason.trim()
            })
            closeRejectModal()
            refresh()
        } catch (e) { showToast('退回失败') }
    }, [currentRejectTask, rejectReason, refresh])

    /** 确认删除任务 */
    const handleDeleteTask = useCallback(async function() {
        if (!confirmDelete) return
        try {
            await api.delete(`/tasks/${confirmDelete.id}`)
            setConfirmDelete(null)
            refresh()
        } catch (e) { showToast('删除失败') }
    }, [confirmDelete, refresh])

    /* ==================== 任务详情 + 提交材料 ==================== */

    /** 打开任务详情弹窗 */
    const handleViewDetail = useCallback(async function(taskId) {
        try {
            setTaskDetailLoading(true)
            setSelectedTaskForDetail(null)
            setSubmissionText('')
            setSubmissionFiles([])
            
            const taskData = await api.get(`/tasks/${taskId}`)
            
            // 增强数据：安全解析JSON字段
            if (taskData) {
                taskData.tags = safeJSONParse(taskData.tags)
                taskData.attachments = safeJSONParse(taskData.attachments)
                taskData.deliverables = safeJSONParse(taskData.deliverables)
                taskData.assignee_ids = safeJSONParse(taskData.assignee_ids)
                taskData.submission = taskData.submission || null  // 提交材料（保持原始JSON字符串，弹窗内按需解析）
                taskData.publisher_name = taskData.publisher_name || findUserName(taskData.publisher_id)
                taskData.claimed_by_name = taskData.claimed_by_name || (taskData.claimed_by ? findUserName(taskData.claimed_by) : '')
            }
            setSelectedTaskForDetail(taskData)
        } catch (err) {
            console.error('获取任务详情失败:', err)
            showToast('获取任务详情失败')
        } finally {
            setTaskDetailLoading(false)
        }
    }, [])

    /** 安全JSON解析 */
    function safeJSONParse(val, fallback = []) {
        if (!val) return fallback
        if (Array.isArray(val)) return val
        if (typeof val === 'object') return val
        try { return JSON.parse(val) }
        catch { return fallback }
    }

    /** 根据ID查找用户名 */
    function findUserName(userId) {
        const student = students.find(s => s.id === userId)
        if (student) return student.nickname || student.username
        return user?.id === userId ? (user?.nickname || user?.username) : ''
    }

    /** 提交任务完成（带材料） */
    const handleSubmitComplete = useCallback(async function() {
        if (!selectedTaskForDetail) return
        try {
            setSubmittingTaskId(selectedTaskForDetail.id)
            
            // 构建提交数据
            const submitData = new FormData()
            if (submissionText.trim()) {
                submitData.append('submission_text', submissionText.trim())
            }
            submissionFiles.forEach(file => {
                if (file instanceof File) {
                    submitData.append('submission_files', file)
                }
            })
            
            await api.post(`/tasks/${selectedTaskForDetail.id}/complete`, submitData, 
                { headers: { 'Content-Type': 'multipart/form-data' } })
            
            showToast('提交成功！等待审核', 'success')
            setSelectedTaskForDetail(null)
            refresh()
        } catch (e) {
            showToast(typeof e === 'string' ? e : (e?.error || e?.message || '提交失败'))
        } finally {
            setSubmittingTaskId(null)
        }
    }, [selectedTaskForDetail, submissionText, submissionFiles, refresh])

    /** 处理文件选择变化 */
    function handleSubmissionFileChange(e) {
        const files = Array.from(e.target.files || [])
        setSubmissionFiles(prev => [...prev, ...files])
        e.target.value = '' // 重置以便重复选择同一文件
    }

    /** 移除某个待提交文件 */
    function removeSubmissionFile(idx) {
        setSubmissionFiles(prev => prev.filter((_, i) => i !== idx))
    }

    /* ==================== 批量选择 ==================== */

    const toggleTaskSelection = useCallback(function(taskId) {
        setSelectedTaskIds(prev =>
            prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
        )
    }, [])

    // TaskCard 稳定回调引用
    const handleEditTaskCard = useCallback(function(t) {
        setEditTask(t)
        setShowTaskForm(true)
    }, [])
    const handleDeleteTaskCard = useCallback(function(t) { setConfirmDelete(t) }, [])
    const handleApproveTask = useCallback(function(taskId) { handleApprove(taskId) }, [handleApprove])
    const handleRejectTask = useCallback(function(taskId) { openRejectModal(taskId) }, [openRejectModal])
    const handleSelectChange = useCallback(function(taskId) { toggleTaskSelection(taskId) }, [toggleTaskSelection])

    /* ==================== 标签操作 ==================== */

    /** 创建新标签 */
    const handleCreateTag = useCallback(async function(e) {
        e.preventDefault()
        if (!newTagName.trim()) return
        try {
            await api.post('/tags', {
                name: newTagName.trim(),
                color: newTagColor,
                category: newTagCategory,
                creator_id: user?.id,
            })
            resetTagForm()
            const tgRes = await api.get('/tags')
            setAllTags(tgRes || [])
        } catch (err) {
            const errMsg = typeof err === 'string' ? err : (err?.error || err?.message || JSON.stringify(err) || '未知错误')
            showToast('创建标签失败: ' + errMsg)
        }
    }, [newTagName, newTagColor, newTagCategory, user])

    /** 打开标签删除确认 */
    const requestDeleteTag = useCallback(function(tagId, tagName) {
        setTagToDelete({ id: tagId, name: tagName })
    }, [])

    /** 确认执行标签删除 */
    const confirmDeleteTag = useCallback(async function() {
        if (!tagToDelete) return
        try {
            await api.delete(`/tags/${tagToDelete.id}`)
            const tgRes = await api.get('/tags')
            setAllTags(tgRes || [])
            setTagToDelete(null)
        } catch (e) { showToast('删除失败') }
    }, [tagToDelete])

    /* ==================== 辅助函数 ==================== */

    /** 关闭任务编辑弹窗 */
    function closeTaskForm() {
        setShowTaskForm(false)
        setEditTask(null)
    }

    /** 关闭退回弹窗 */
    function closeRejectModal() {
        setShowRejectModal(false)
        setCurrentRejectTask(null)
        setRejectReason('')
    }

    /** 重置标签表单 */
    function resetTagForm() {
        setNewTagName('')
        setNewTagColor('#6366f1')
        setNewTagCategory('tech')
    }

    /** 将任务数据构建为 FormData（用于附件上传） */
    function buildFormData(data) {
        const fd = new FormData()
        Object.keys(data).forEach(key => {
            if (key === 'attachments' && Array.isArray(data[key])) {
                // 只追加包含真实 File 对象的附件（新上传的）
                data[key].forEach(att => {
                    if (att instanceof File || att instanceof Blob) {
                        fd.append('attachments', att)
                    } else if (att?.file && att.file instanceof File) {
                        // 处理 { originalName, path, file: File } 结构
                        fd.append('attachments', att.file, att.originalName || att.path)
                    }
                    // 已有的旧附件（只有路径信息）不追加，后端会保留现有数据
                })
            } else if (data[key] !== undefined && data[key] !== null) {
                fd.append(key, typeof data[key] === 'object' ? JSON.stringify(data[key]) : data[key])
            }
        })
        return fd
    }

    /* ==================== 渲染 ==================== */

    if (loading && tasks.length === 0) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-gray-500 text-lg">加载中...</p>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gray-50">
            {/* ====== 顶部导航栏 ====== */}
            <header className="bg-white/95 border-b border-gray-200 sticky top-0 z-40 shadow-sm">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-gradient-to-br from-violet-500 to-purple-600 rounded-lg flex items-center justify-center text-white font-bold text-sm">M</div>
                        <h1 className="text-xl font-bold bg-gradient-to-r from-violet-600 to-purple-600 bg-clip-text text-transparent">AICamp Minitask</h1>
                        <span className="px-2.5 py-0.5 bg-purple-100 text-purple-700 text-xs font-semibold rounded-full border border-purple-200">导师</span>
                    </div>

                    <nav className="hidden md:flex items-center gap-2">
                        <a href="/mentor"
                            className="text-base font-bold px-7 py-3 bg-gradient-to-r from-purple-600 to-violet-600 text-white rounded-xl hover:from-purple-700 hover:to-violet-700 transition-colors duration-200 shadow-lg shadow-purple-200 flex items-center gap-2 hover:-translate-y-0.5">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
                            我的工作台
                        </a>
                        <a href="/marketplace"
                            className="text-base font-semibold px-6 py-2.5 text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded-xl transition-colors duration-200 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
                            任务广场
                        </a>
                        <button onClick={() => setShowTagManagerModal(true)}
                            className="text-base font-semibold px-6 py-2.5 text-gray-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-colors duration-200 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"/></svg>
                            标签管理
                        </button>
                        <button onClick={() => logout()}
                            className="text-sm font-medium px-4 py-2.5 text-red-500 hover:bg-red-50 rounded-xl transition-colors">退出</button>
                    </nav>
                </div>
            </header>

            {/* ====== 主内容区 ====== */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

                {/* 欢迎区域 */}
                <section className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-400 to-fuchsia-400 flex items-center justify-center text-white text-xl font-bold shadow-lg shadow-purple-200">
                                {(user?.nickname || user?.username || '?')[0].toUpperCase()}
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-gray-900">
                                    欢迎回来，{user?.nickname || user?.username}
                                </h2>
                                <p className="text-gray-500 mt-0.5">管理你的学员和任务</p>
                            </div>
                        </div>
                        <button onClick={() => { setEditTask(null); setShowTaskForm(true) }}
                            className="inline-flex items-center gap-2 px-6 py-3 bg-purple-600 text-white font-semibold rounded-xl hover:bg-purple-700 shadow-lg shadow-purple-200 transition-colors duration-200">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                            发布新任务
                        </button>
                    </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">

                    {/* ====== 左侧：学员列表 ====== */}
                    <aside className="lg:col-span-1">
                        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden sticky top-24">
                            <div className="px-5 py-4 bg-gradient-to-b from-purple-50 to-transparent border-b border-gray-100">
                                <h3 className="font-bold text-gray-800 flex items-center gap-2">
                                    <svg className="w-5 h-5 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                                    我的学员
                                    <span className="ml-auto text-xs font-normal text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{students.length}</span>
                                </h3>
                            </div>

                            <button onClick={() => setSelectedStudentId(null)}
                                className={`w-full text-left px-5 py-3 font-medium transition-colors duration-200 border-b border-gray-50 ${
                                    selectedStudentId === null
                                        ? 'bg-purple-50 text-purple-700 border-l-4 border-l-purple-500'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}>
                                全部学员
                            </button>

                            <div className="max-h-[calc(100vh-380px)] overflow-y-auto">
                                {students.length === 0 ? (
                                    <p className="text-sm text-gray-400 text-center py-8">暂无分配的学员</p>
                                ) : students.map(student => renderStudentItem(student))}
                            </div>
                        </div>
                    </aside>

                    {/* ====== 右侧：任务管理区域 ====== */}
                    <section className="lg:col-span-3 min-w-0 space-y-6">

                        {/* 看板模式切换 + 任务选项卡 */}
                        <div className="space-y-3">
                            {/* 看板切换 */}
                            <div className="flex gap-2">
                                {BOARD_MODES.map(mode => (
                                    <button key={mode.key} onClick={() => { setBoardMode(mode.key); setActiveTab('in_progress') }}
                                        className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors duration-200 ${
                                            boardMode === mode.key
                                                ? 'bg-purple-100 text-purple-700 border border-purple-300'
                                                : 'bg-white text-gray-500 hover:bg-gray-50 border border-gray-200'
                                        }`}>
                                        {mode.label}
                                    </button>
                                ))}
                            </div>

                            {/* 任务选项卡（仅在「我发布的」模式下显示审核相关tab） */}
                            <div className="flex gap-2 overflow-x-auto pb-1">
                                {(boardMode === 'claimed' 
                                    ? TASK_TABS.filter(t => ['in_progress', 'completed'].includes(t.key))
                                    : TASK_TABS
                                ).map(tab => (
                                    <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                                        className={`px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${
                                            activeTab === tab.key
                                                ? 'bg-gradient-to-r from-purple-500 to-violet-500 text-white shadow-md shadow-purple-200'
                                                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                                        }`}>
                                        {tab.label}
                                        <span className="ml-1.5 text-xs opacity-75">
                                            ({activeTab === tab.key ? tasks.length : ''})
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* 任务列表 */}
                        {renderTaskList()}
                    </section>
                </div>
            </main>

            {/* ====== 任务编辑弹窗 ====== */}
            <Modal isOpen={showTaskForm} onClose={closeTaskForm}
                title={editTask ? '编辑任务' : '发布新任务'} size="lg">
                <TaskForm initialData={editTask} mentors={[user]} students={students}
                    tags={myTags} onSubmit={handleSaveTask}
                    onCancel={closeTaskForm} currentUser={user} />
            </Modal>

            {/* ====== 标签管理弹窗 ====== */}
            <Modal isOpen={showTagManagerModal} onClose={() => setShowTagManagerModal(false)} title="标签管理" size="xl">
                {renderTagManager()}
            </Modal>

            {/* ====== 退回弹窗 ====== */}
            <Modal isOpen={showRejectModal} onClose={closeRejectModal} title="退回任务">
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">退回原因 <span className="text-red-400">*</span></label>
                        <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                            placeholder="说明需要修改的地方..." rows={4}
                            className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-purple-500 resize-none text-sm"
                            autoFocus />
                    </div>
                    <div className="flex gap-3 justify-end pt-2">
                        <button onClick={closeRejectModal}
                            className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">取消</button>
                        <button onClick={handleReject} disabled={!rejectReason.trim()}
                            className="px-5 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-50 transition-colors">确认退回</button>
                    </div>
                </div>
            </Modal>

            {/* ====== 删除任务确认弹窗 ====== */}
            <ConfirmModal isOpen={!!confirmDelete} title="确认删除任务？"
                message={`确定要删除任务 "${confirmDelete?.title}" 吗？此操作不可恢复。`}
                confirmText="确认删除" cancelText="取消" variant="danger"
                onConfirm={handleDeleteTask} onCancel={() => setConfirmDelete(null)} />

            {/* ====== 删除标签确认弹窗 ====== */}
            <ConfirmModal isOpen={!!tagToDelete} title="确认删除标签？"
                message={`确定要删除标签「${tagToDelete?.name}」吗？此操作不可恢复。`}
                confirmText="确认删除" cancelText="取消" variant="danger"
                onConfirm={confirmDeleteTag} onCancel={() => setTagToDelete(null)} />

            {/* ====== 任务详情弹窗（查看+提交材料） ====== */}
            <Modal isOpen={!!selectedTaskForDetail && !taskDetailLoading}
                onClose={() => setSelectedTaskForDetail(null)}
                title="任务详情"
                size="xl">
                {selectedTaskForDetail && (
                    <div className="space-y-5">
                        {/* 标题和状态 */}
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-bold text-gray-800">{selectedTaskForDetail.title}</h2>
                                <p className="text-sm text-gray-500 mt-1">
                                    发布者：{selectedTaskForDetail.publisher_name || '-'}
                                    {selectedTaskForDetail.claimed_by_name && ` · 领取者：${selectedTaskForDetail.claimed_by_name}`}
                                    {' · '}{new Date(selectedTaskForDetail.created_at).toLocaleDateString('zh-CN')}
                                </p>
                            </div>
                            <span className={`status-badge ${STATUS_BADGE_MAP[selectedTaskForDetail.status] || 'status-pending'}`}>
                                {STATUS_LABEL_MAP[selectedTaskForDetail.status] || selectedTaskForDetail.status}
                            </span>
                        </div>

                        {/* 任务目标 */}
                        {selectedTaskForDetail.goal && (
                            <div className="bg-blue-50 rounded-xl p-4">
                                <p className="text-xs font-semibold text-blue-700 mb-1">🎯 任务目标</p>
                                <p className="text-sm text-blue-900 whitespace-pre-wrap">{selectedTaskForDetail.goal}</p>
                            </div>
                        )}

                        {/* 任务背景 */}
                        {selectedTaskForDetail.background && (
                            <div className="bg-purple-50 rounded-xl p-4">
                                <p className="text-xs font-semibold text-purple-700 mb-1">📖 任务背景</p>
                                <p className="text-sm text-purple-900 whitespace-pre-wrap">{selectedTaskForDetail.background}</p>
                            </div>
                        )}

                        {/* 任务要求 */}
                        {selectedTaskForDetail.requirements && (
                            <div className="bg-amber-50 rounded-xl p-4">
                                <p className="text-xs font-semibold text-amber-700 mb-1">📋 任务要求</p>
                                <p className="text-sm text-amber-900 whitespace-pre-wrap">{selectedTaskForDetail.requirements}</p>
                            </div>
                        )}

                        {/* 交付物清单 */}
                        {selectedTaskForDetail.deliverables?.length > 0 && (
                            <div className="bg-green-50 rounded-xl p-4">
                                <p className="text-xs font-semibold text-green-700 mb-2">✅ 交付物清单</p>
                                <ul className="list-disc list-inside text-sm text-green-900 space-y-1">
                                    {selectedTaskForDetail.deliverables.map((item, i) => (
                                        <li key={i}>{typeof item === 'string' ? item : item.name || item}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* 截止时间 */}
                        {selectedTaskForDetail.deadline && (
                            <div className="flex items-center gap-2 text-sm">
                                <span className="text-gray-500">截止时间：</span>
                                <span className="font-medium text-gray-800">
                                    {new Date(selectedTaskForDetail.deadline).toLocaleString('zh-CN')}
                                </span>
                            </div>
                        )}

                        {/* 附件 */}
                        {selectedTaskForDetail.attachments?.length > 0 && (
                            <div>
                                <p className="text-xs font-semibold text-gray-500 mb-2">📎 附件</p>
                                <div className="space-y-2">
                                    {selectedTaskForDetail.attachments.map((file, i) => (
                                        <a key={i}
                                            href={`/uploads/${typeof file === 'object' ? (file.path || file.url) : file}`}
                                            target="_blank" rel="noopener noreferrer"
                                            className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-800 hover:underline">
                                            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414 6.586M4 10h16m-8-8v16"/></svg>
                                            {typeof file === 'object' ? (file.originalName || file.name || file.path) : file}
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 标签 */}
                        {(Array.isArray(selectedTaskForDetail.tags) && selectedTaskForDetail.tags.length > 0) && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {selectedTaskForDetail.tags.map((tag, idx) =>
                                    typeof tag === 'object'
                                        ? <span key={idx} className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">{tag.name}</span>
                                        : <span key={idx} className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">{tag}</span>
                                )}
                            </div>
                        )}

                        {/* ===== 提交者材料展示（发布人可查看） ====== */}
                        {(() => {
                            const subRaw = selectedTaskForDetail.submission;
                            if (!subRaw) return null;
                            let sub = null;
                            try { sub = typeof subRaw === 'string' ? JSON.parse(subRaw) : subRaw; } catch (e) { return null; }
                            if (!sub || (typeof sub.text !== 'string' && (!sub.files || sub.files.length === 0))) return null;

                            return (
                                <div className="border-t border-gray-100 pt-4 mt-2">
                                    <h3 className="font-bold text-sm text-gray-800 mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                        提交者：{sub.submitted_by_name || '-'}
                                        <span className="text-xs font-normal text-gray-400">({new Date(sub.submitted_at).toLocaleString('zh-CN')})</span>
                                    </h3>

                                    {/* 文字说明 */}
                                    {sub.text && (
                                        <div className="bg-emerald-50 rounded-xl p-4 mb-3">
                                            <p className="text-sm text-gray-800 whitespace-pre-wrap">{sub.text}</p>
                                        </div>
                                    )}

                                    {/* 提交的文件 */}
                                    {Array.isArray(sub.files) && sub.files.length > 0 && (
                                        <div className="space-y-2">
                                            {sub.files.map((file, idx) => (
                                                <a key={idx}
                                                    href={`/uploads/${typeof file === 'object' ? (file.path || file.originalName) : file}`}
                                                    target="_blank" rel="noopener noreferrer"
                                                    className="flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-blue-50 rounded-xl transition-colors group">
                                                    <svg className="w-5 h-5 text-gray-400 group-hover:text-blue-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414 6.586M4 10h16m-8-8v16"/></svg>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-medium text-gray-700 truncate group-hover:text-blue-700">
                                                            {typeof file === 'object' ? (file.originalName || file.name || file.path) : file}
                                                        </p>
                                                        {typeof file === 'object' && file.size && (
                                                            <p className="text-xs text-gray-400">{(file.size / 1024).toFixed(1)} KB</p>
                                                        )}
                                                    </div>
                                                </a>
                                            ))}
                                        </div>
                                    )}

                                    {/* 审批操作按钮（仅发布人在review状态时显示） */}
                                    {selectedTaskForDetail.status === 'review' && selectedTaskForDetail.publisher_id === user?.id && (
                                        <div className="mt-4 pt-4 border-t border-gray-200">
                                            <p className="text-sm font-semibold text-gray-800 mb-3">审批操作</p>
                                            <div className="flex gap-3">
                                                <button onClick={() => {
                                                    api.post(`/tasks/${selectedTaskForDetail.id}/approve`).then(() => {
                                                        showToast('已通过审核', 'success');
                                                        setSelectedTaskForDetail(null);
                                                        refresh();
                                                    }).catch(e => showToast(typeof e === 'string' ? e : e?.error || '审核失败'));
                                                }}
                                                    className="flex-1 py-2.5 bg-emerald-500 text-white font-semibold rounded-xl hover:bg-emerald-600 shadow-sm transition-colors">
                                                    ✓ 通过
                                                </button>
                                                <button onClick={() => {
                                                    setCurrentRejectTask(selectedTaskForDetail.id);
                                                    setShowRejectModal(true);
                                                }}
                                                    className="flex-1 py-2.5 bg-amber-500 text-white font-semibold rounded-xl hover:bg-amber-600 shadow-sm transition-colors">
                                                    ↩ 退回
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* ===== 提交材料区域（领取的任务且状态允许提交时显示） ===== */}
                        {boardMode === 'claimed' && ['pending', 'in_progress', 'returned'].includes(selectedTaskForDetail.status) && (
                            <div className="border-t border-gray-100 pt-5 mt-2">
                                <h3 className="font-bold text-sm text-gray-800 mb-3">📤 提交任务材料</h3>
                                
                                {/* 文本说明 */}
                                <div className="space-y-3">
                                    <textarea
                                        value={submissionText}
                                        onChange={e => setSubmissionText(e.target.value)}
                                        placeholder="请描述你的完成情况、遇到的问题、心得体会等..."
                                        rows={4}
                                        className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-purple-500 resize-none text-sm"
                                    />
                                    
                                    {/* 文件上传 */}
                                    <div>
                                        <input type="file" multiple
                                            id="mentor-submit-files"
                                            onChange={handleSubmissionFileChange}
                                            className="hidden" />
                                        <label
                                            htmlFor="mentor-submit-files"
                                            className="flex items-center justify-center gap-2 w-full py-3 px-4 border-2 border-dashed border-purple-300 rounded-xl text-purple-600 font-semibold cursor-pointer hover:bg-purple-50 hover:border-purple-400 transition-colors">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
                                            上传附件
                                        </label>
                                        
                                        {/* 已选文件列表 */}
                                        {submissionFiles.length > 0 && (
                                            <div className="mt-2 space-y-1">
                                                {submissionFiles.map((file, idx) => (
                                                    <div key={idx} className="flex items-center justify-between bg-gray-50 px-3 py-2 rounded-lg text-sm">
                                                        <span className="text-gray-700 truncate flex-1">{file.name} ({(file.size / 1024).toFixed(1)}KB)</span>
                                                        <button onClick={() => removeSubmissionFile(idx)}
                                                            className="ml-2 text-red-400 hover:text-red-600 flex-shrink-0">✕</button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* 提交按钮 */}
                                    <button onClick={handleSubmitComplete}
                                        disabled={submittingTaskId !== null}
                                        className={`w-full py-3 rounded-xl font-semibold text-sm transition-colors ${
                                            submittingTaskId !== null
                                                ? 'bg-gray-200 text-gray-400 cursor-wait'
                                                : 'bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-md hover:from-emerald-600 hover:to-green-700'
                                        }`}>
                                        {submittingTaskId !== null ? '提交中...' : '✅ 提交完成'}
                                    </button>

                                    <p className="text-xs text-gray-400 text-center">提交后将进入待审核状态，等待发布者审核</p>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* 详情加载中 */}
            <Modal isOpen={taskDetailLoading} onClose={() => {}} title="">
                <div className="flex items-center justify-center py-8">
                    <div className="w-8 h-8 border-2 border-purple-200 border-t-purple-600 rounded-full animate-spin"></div>
                </div>
            </Modal>

            {/* ====== Toast 通知 ====== */}
            {toast && (
                <div className={`fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-xl shadow-lg animate-slide-up flex items-center gap-2 ${
                    toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
                }`}>
                    <span>{toast.type === 'success' ? '✓' : '✗'}</span>
                    <span className="text-sm font-medium">{toast.message}</span>
                </div>
            )}
        </div>
    )

    /* ==================== 子渲染函数 ==================== */

    /** 渲染单个学员列表项 */
    function renderStudentItem(student) {
        const isActive = selectedStudentId === student.id
        return (
            <button key={student.id}
                onClick={() => setSelectedStudentId(student.id)}
                className={`w-full text-left px-5 py-3 transition-colors duration-200 border-b border-gray-50 group ${
                    isActive
                        ? 'bg-purple-50 text-purple-700 border-l-4 border-l-purple-400'
                        : 'hover:bg-gray-50 text-gray-600'
                }`}>
                <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-semibold flex-shrink-0 ${
                        isActive
                            ? 'bg-gradient-to-br from-purple-500 to-fuchsia-500'
                            : 'bg-gradient-to-br from-gray-300 to-gray-400 group-hover:from-purple-400 group-hover:to-fuchsia-400 transition-colors'
                    }`}>
                        {(student.nickname || student.username || '?')[0]}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">{student.nickname || student.username}</p>
                    </div>
                </div>
            </button>
        )
    }

    /** 渲染任务列表（含加载态、空状态、多选工具栏） */
    function renderTaskList() {
        if (loading) {
            return (
                <div className="flex items-center justify-center py-12">
                    <div className="w-10 h-10 border-3 border-purple-200 border-t-purple-600 rounded-full animate-spin"></div>
                </div>
            )
        }

        if (tasks.length === 0) {
            const emptyIcon = { review: '\u{1F440}', completed: '\u{1F389}' }
            const emptyText = { review: '暂无待审核任务', completed: '暂无已完成任务' }
            return (
                <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center text-gray-400 shadow-sm">
                    <p className="text-5xl mb-4">{emptyIcon[activeTab] || '\u{1F4CB}'}</p>
                    <p className="text-lg">{emptyText[activeTab] || '暂无任务'}</p>
                </div>
            )
        }

        return (
            <div className="space-y-3">
                {selectedTaskIds.length > 0 && (
                    <div className="bg-purple-50 border border-purple-200 rounded-xl px-4 py-3 flex items-center justify-between">
                        <span className="text-sm text-purple-700 font-medium">已选 {selectedTaskIds.length} 项</span>
                        <div className="flex gap-2">
                            <button onClick={() => setSelectedTaskIds([])}
                                className="text-sm text-purple-600 hover:text-purple-800 px-3 py-1 bg-white rounded-lg">取消全选</button>
                        </div>
                    </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {tasks.map(task => (
                        <TaskCard key={task.id} task={task}
                            // 「我发布的」模式：显示编辑/删除/审核/多选
                            onEdit={boardMode === 'published' ? handleEditTaskCard : undefined}
                            onDelete={boardMode === 'published' ? handleDeleteTaskCard : undefined}
                            showSelection={boardMode === 'published'}
                            selected={selectedTaskIds.includes(task.id)}
                            onSelectChange={() => handleSelectChange(task.id)}
                            onApprove={() => handleApproveTask(task.id)}
                            onReject={() => handleRejectTask(task.id)}
                            // 所有模式都支持查看详情
                            onViewDetail={(t) => handleViewDetail(t.id)}
                            // 「我领取的」模式：支持提交完成
                            onComplete={boardMode === 'claimed' ? (id) => handleViewDetail(id) : undefined}
                        />
                    ))}
                </div>
            </div>
        )
    }

    /** 渲染标签管理面板 */
    function renderTagManager() {
        const CATEGORIES = [
            { key: 'tech', label: '技术方向' },
            { key: 'type', label: '任务类型' },
            { key: 'difficulty', label: '难度' },
            { key: 'auxiliary', label: '辅助标签' },
        ]

        return (
            <div className="space-y-6">
                {/* 新建标签表单 */}
                <div className="p-5 bg-purple-50 rounded-xl border border-purple-100">
                    <h4 className="text-sm font-bold text-gray-800 mb-3">创建自定义标签</h4>
                    <form onSubmit={handleCreateTag}>
                        <div className="flex gap-3 flex-wrap items-end">
                            <div className="flex-1 min-w-[150px]">
                                <label className="block text-xs font-medium text-gray-600 mb-1">标签名称</label>
                                <input type="text" value={newTagName} onChange={e => setNewTagName(e.target.value)}
                                    placeholder="输入标签名称"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 text-sm" required />
                            </div>
                            <div className="w-28">
                                <label className="block text-xs font-medium text-gray-600 mb-1">分类</label>
                                <select value={newTagCategory} onChange={e => setNewTagCategory(e.target.value)}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 text-sm">
                                    {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">颜色</label>
                                <input type="color" value={newTagColor} onChange={e => setNewTagColor(e.target.value)}
                                    className="w-11 h-10 rounded-lg cursor-pointer border border-gray-200" />
                            </div>
                            <button type="submit"
                                className="px-5 py-2 bg-purple-600 text-white text-sm font-medium rounded-lg hover:bg-purple-700 transition-colors">
                                添加标签
                            </button>
                        </div>
                    </form>
                    <p className="mt-3 text-xs text-amber-600 bg-amber-50/80 px-3 py-2 rounded-lg border border-amber-200/80">
                        自定义标签只有你自己能看到和使用；需刷新页面后新标签才会在发布任务的下拉列表中出现
                    </p>
                </div>

                {/* 标签列表（按分类分组） */}
                {CATEGORIES.map(cat => {
                    const categoryTags = allTags.filter(t => t.category === cat.key)
                    if (categoryTags.length === 0) return null

                    return (
                        <div key={cat.key}>
                            <h4 className="text-sm font-semibold text-gray-600 mb-2">{cat.label}</h4>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {categoryTags.map(tag => renderTagItem(tag))}
                            </div>
                        </div>
                    )
                })}
            </div>
        )
    }

    /** 渲染单个标签项 */
    function renderTagItem(tag) {
        const isOwner = tag.creator_id === user?.id && !tag.is_preset
        return (
            <div key={tag.id}
                className={`flex items-center justify-between px-4 py-2.5 rounded-xl ${
                    tag.creator_id && tag.creator_id !== user?.id ? 'opacity-40' : 'bg-gray-50'
                }`}>
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: tag.color }}></span>
                    <span className="text-sm text-gray-700 truncate">{tag.name}</span>
                    {tag.is_preset && <span className="text-[10px] text-gray-300 flex-shrink-0">预设</span>}
                    {isOwner && <span className="text-[10px] text-purple-400 flex-shrink-0">我的</span>}
                </div>
                {!tag.is_preset && isOwner && (
                    <button onClick={() => requestDeleteTag(tag.id, tag.name)}
                        className="text-red-400 hover:text-red-600 p-1 flex-shrink-0" title="删除此标签">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                )}
            </div>
        )
    }
})

export default MentorDashboard
