/**
 * AICamp Minitask空间 - 管理员仪表盘
 * 分区域优化：统计卡片、快捷操作、导师管理、学员管理、全局任务
 * 
 * v2更新：
 * - 管理员可按状态筛选查看所有任务
 * - 管理员可以审批/退回任务
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/api'
import TaskCard from '@/components/TaskCard'
import TaskForm from '@/components/TaskForm'
import Modal, { ConfirmModal } from '@/components/Modal'

/** @constant 任务状态筛选选项（管理员用） */
const STATUS_FILTER_TABS = [
    { key: 'all', label: '全部', statusFilter: null },
    { key: 'pending', label: '待处理', statusFilter: ['pending'] },
    { key: 'in_progress', label: '进行中', statusFilter: ['in_progress'] },
    { key: 'review', label: '待审核', statusFilter: ['review'] },
    { key: 'completed', label: '已完成', statusFilter: ['completed'] },
    { key: 'returned', label: '已退回', statusFilter: ['returned'] },
]

/** @constant 状态badge映射 */
const STATUS_BADGE_MAP = {
    pending: 'status-pending',
    in_progress: 'status-in_progress',
    review: 'status-review',
    completed: 'status-completed',
    returned: 'status-returned'
}

/** @constant 状态中文标签 */
const STATUS_LABEL_MAP = {
    pending: '待处理',
    in_progress: '进行中',
    review: '待审核',
    completed: '已完成',
    returned: '已退回'
}

const AdminDashboard = React.memo(function AdminDashboard() {
    const { logout } = useAuth()
    const [user, setUser] = useState(null)
    const [stats, setStats] = useState(null)
    const [mentors, setMentors] = useState([])
    const [students, setStudents] = useState([])
    const [tags, setTags] = useState([])
    const [tasks, setTasks] = useState([])
    const [loading, setLoading] = useState(true)
    
    // ===== 任务状态筛选（管理员） =====
    const [activeStatusTab, setActiveStatusTab] = useState('all')
    
    // ===== 任务详情弹窗状态（查看提交材料+审批） =====
    const [selectedTaskForDetail, setSelectedTaskForDetail] = useState(null)
    const [taskDetailLoading, setTaskDetailLoading] = useState(false)

    /* ==================== Modal 状态 ==================== */
    const [showTaskModal, setShowTaskModal] = useState(false)
    const [showImportModal, setShowImportModal] = useState(false)
    const [showTagModal, setShowTagModal] = useState(false)
    const [editTask, setEditTask] = useState(null)
    const [confirmDelete, setConfirmDelete] = useState(null)
    const [confirmUserDelete, setConfirmUserDelete] = useState(null) // 用户删除确认
    const [importType, setImportType] = useState('mentor') // 'mentor' | 'student'

    /* ==================== 导入状态 ==================== */
    const [importText, setImportText] = useState('')
    const [importing, setImporting] = useState(false)
    const [importResult, setImportResult] = useState(null)
    const [importFile, setImportFile] = useState(null) // 上传的文件对象
    const fileInputRef = useRef(null)

    /** 处理文件选择 - 读取为base64，准备发送给后端解析 */
    const handleFileSelect = (e) => {
        const file = e.target.files[0]
        if (!file) return

        // 检查文件类型
        const ext = file.name.split('.').pop().toLowerCase()
        if (!['csv', 'txt', 'xls', 'xlsx'].includes(ext)) {
            showToast('请上传 CSV/TXT/XLS/XLSX 格式的文件', 'error')
            return
        }

        // 检查文件大小（最大10MB）
        if (file.size > 10 * 1024 * 1024) {
            showToast('文件大小超过10MB限制', 'error')
            return
        }

        // 先保存文件基本信息（名称、大小），避免后续异步操作丢失
        const fileInfo = { name: file.name, size: file.size }
        setImportFile(fileInfo)

        // 读取文件为 base64
        const reader = new FileReader()
        reader.onload = async (event) => {
            const base64Data = event.target.result.split(',')[1] // 去掉 data:xxx;base64,
            
            // 将base64数据合并到文件信息中
            setImportFile({ ...fileInfo, base64Data })
            
            showToast(`✓ 文件"${file.name}"已加载 (${(fileInfo.size/1024).toFixed(1)}KB)，点击"开始导入"完成导入`, 'success')
        }
        reader.onerror = () => {
            showToast('文件读取失败，请重试', 'error')
            setImportFile(null)
        }
        reader.readAsDataURL(file)
    }

    /** 设置导入内容（统一入口） */
    const setImportContent = (content) => {
        setImportText(content || '')
    }

    /** 清除文件和内容 */
    const clearImport = () => {
        setImportText('')
        setImportFile(null)
        setImportResult(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
    }

    /* ==================== 标签状态 ==================== */
    const [newTagName, setNewTagName] = useState('')
    const [newTagColor, setNewTagColor] = useState('#6366f1')

    /* ==================== Toast 通知（替代 alert） ==================== */
    const [toast, setToast] = useState(null) // { message, type: 'success'|'error' }
    const showToast = useCallback((message, type = 'error') => {
        setToast({ message, type })
        setTimeout(() => setToast(null), 3000)
    }, [])

    /* ==================== 数据加载 ==================== */
    const fetchData = useCallback(async () => {
        try {
            const [u, s, m, st, t, tg] = await Promise.all([
                api.get('/auth/me'),
                api.get('/admin/stats'),
                api.get('/admin/mentors'),
                api.get('/admin/students'),
                api.get('/tasks'),
                api.get('/tags'),
            ])
            setUser(u)
            setStats(s)
            setMentors(m || [])
            setStudents(st || [])
            setTasks(t || [])
            setTags(tg || [])
        } catch (e) {
            console.error('加载数据失败:', e)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchData() }, [fetchData])

    /* ==================== 任务操作 =================--- */
    const handleSaveTask = async (taskData) => {
        try {
            const formData = new FormData()
            Object.keys(taskData).forEach(key => {
                if (key === 'attachments' && taskData[key]) {
                    // 只追加包含真实 File 对象的附件（新上传的）
                    taskData[key].forEach(att => {
                        if (att instanceof File || att instanceof Blob) {
                            formData.append('attachments', att)
                        } else if (att?.file && att.file instanceof File) {
                            // 处理 { originalName, path, file: File } 结构
                            formData.append('attachments', att.file, att.originalName || att.path)
                        }
                    })
                } else if (taskData[key] !== undefined && taskData[key] !== null) {
                    formData.append(key, typeof taskData[key] === 'object' ? JSON.stringify(taskData[key]) : taskData[key])
                }
            })

            if (editTask) {
                await api.put(`/tasks/${editTask.id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })
            } else {
                await api.post('/tasks', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
            }
            setShowTaskModal(false); setEditTask(null); fetchData()
        } catch (e) {
            const errMsg = typeof e === 'string' ? e : (e?.error || e?.message || JSON.stringify(e) || '未知错误')
            alert('操作失败：' + errMsg)
            showToast('操作失败: ' + errMsg)
        }
    }

    const handleDeleteTask = async () => {
        try {
            await api.delete(`/tasks/${confirmDelete.id}`)
            setConfirmDelete(null); fetchData()
        } catch (e) {
            const errMsg = typeof e === 'string' ? e : (e?.error || e?.message || JSON.stringify(e) || '未知错误')
            showToast('删除失败: ' + errMsg)
        }
    }

    /* ==================== 批量导入 ==================== */
    const handleBatchImport = async () => {
        // 优先使用文件上传导入（如果有选中的文件）
        if (importFile && importFile.base64Data) {
            await handleFileImport()
            return
        }
        
        // 回退到文本粘贴模式
        if (!importText.trim()) return
        
        setImporting(true); setImportResult(null)
        try {
            const res = await api.post(`/admin/${importType}s/batch-import`, { csv: importText })
            setImportResult({ success: true, data: res })
            fetchData()
            alert('导入成功！')
        } catch (e) {
            const errMsg = e?.error || e?.message || '未知错误'
            alert('导入失败：' + errMsg)
            setImportResult({ success: false, error: errMsg })
        } finally { setImporting(false) }
    }

    /** 文件上传导入 - 发送base64给后端处理 */
    const handleFileImport = async () => {
        if (!importFile || !importFile.base64Data) return
        setImporting(true); setImportResult(null)
        
        try {
            const res = await api.post('/api/admin/batch-import-file', {
                fileData: importFile.base64Data,
                fileName: importFile.name,
                importType: importType
            })
            setImportResult({ success: true, data: res })
            fetchData()
            
            // 导入成功后清除文件状态
            setImportFile(null)
            if (fileInputRef.current) fileInputRef.current.value = ''
            alert('导入成功！')
        } catch (e) {
            const errMsg = e?.error || e?.message || '未知错误'
            alert('导入失败：' + errMsg)
            setImportResult({ success: false, error: errMsg })
        } finally { setImporting(false) }
    }

    /* ==================== 标签操作 ==================== */
    const handleCreateTag = async () => {
        if (!newTagName.trim()) return
        try {
            await api.post('/tags', { name: newTagName.trim(), color: newTagColor, category: 'tech' })
            setNewTagName(''); setShowTagModal(false); fetchData()
        } catch (e) {
            const errMsg = typeof e === 'string' ? e : (e?.error || e?.message || JSON.stringify(e) || '未知错误')
            showToast('创建标签失败: ' + errMsg)
        }
    }

    /* ==================== 用户操作 ==================== */
    // 注意：后端没有toggle status接口，停用/启用功能暂不可用（需后端支持）
    const handleToggleUserStatus = async (targetUser, type) => {
        alert('该功能需要后端支持，当前版本暂不可用')
    }

    const handleDeleteUser = async (targetUser, type) => {
        setConfirmUserDelete({ user: targetUser, type })
    }

    const handleConfirmDeleteUser = async () => {
        if (!confirmUserDelete) return
        // confirmUserDelete 结构: { user: targetUser, type: 'mentor'|'student' }
        const { user: targetUser } = confirmUserDelete
        try {
            await api.delete(`/users/${targetUser.id}`); fetchData()
            setConfirmUserDelete(null)
        } catch (e) { showToast('删除失败: ' + (e.error || e.message)) }
    }

    /* ==================== 稳定回调（memo优化关键） ==================== */
    const handleEditTask = useCallback((t) => { setEditTask(t); setShowTaskModal(true) }, [])
    const handleConfirmDelete = useCallback((t) => setConfirmDelete(t), [])

    /* ==================== useMemo 缓存计算结果 ==================== */
    const statCards = useMemo(() => [
        { label: '导师总数', value: stats?.totalMentors || 0, color: 'from-violet-500 to-purple-600', icon: '👨‍🏫', bg: 'bg-violet-50' },
        { label: '学员总数', value: stats?.totalStudents || 0, color: 'from-blue-500 to-cyan-500', icon: '🎓', bg: 'bg-blue-50' },
        { label: '进行中任务', value: stats?.inProgressTasks || 0, color: 'from-amber-500 to-orange-500', icon: '📋', bg: 'bg-amber-50' },
        { label: '已完成任务', value: stats?.completedTasks || 0, color: 'from-emerald-500 to-green-500', icon: '✅', bg: 'bg-emerald-50' },
    ], [stats])

    const filteredTags = useMemo(() =>
        tags.filter(t => !t.creator_id || t.creator_id === user?.id),
        [tags, user]
    )

    /** 管理员：按状态筛选任务 */
    const filteredTasks = useMemo(() => {
        const tab = STATUS_FILTER_TABS.find(t => t.key === activeStatusTab)
        if (!tab || !tab.statusFilter) return tasks
        return tasks.filter(t => tab.statusFilter.includes(t.status))
    }, [tasks, activeStatusTab])

    /* ==================== 任务详情 + 审批（管理员） ==================== */

    /** 安全JSON解析 */
    function safeJSONParse(val, fallback = []) {
        if (!val) return fallback
        if (Array.isArray(val)) return val
        if (typeof val === 'object') return val
        try { return JSON.parse(val) }
        catch { return fallback }
    }

    /** 打开任务详情弹窗 */
    const handleViewDetail = useCallback(async function(taskId) {
        try {
            setTaskDetailLoading(true)
            setSelectedTaskForDetail(null)
            
            const taskData = await api.get(`/tasks/${taskId}`)
            if (taskData) {
                taskData.tags = safeJSONParse(taskData.tags)
                taskData.attachments = safeJSONParse(taskData.attachments)
                taskData.deliverables = safeJSONParse(taskData.deliverables)
                taskData.assignee_ids = safeJSONParse(taskData.assignee_ids)
                taskData.publisher_name = taskData.publisher_name || ''
                taskData.claimed_by_name = taskData.claimed_by_name || ''
                // submission 保持原始字符串，渲染时解析
            }
            setSelectedTaskForDetail(taskData)
        } catch (err) {
            console.error('获取任务详情失败:', err)
            showToast('获取任务详情失败')
        } finally {
            setTaskDetailLoading(false)
        }
    }, [])

    /** 管理员审批通过 */
    const handleApprove = useCallback(async function(taskId) {
        try {
            await api.post(`/tasks/${taskId}/approve`)
            showToast('已通过审核', 'success')
            setSelectedTaskForDetail(null)
            fetchData()
        } catch (e) {
            showToast(typeof e === 'string' ? e : e?.error || '审核失败')
        }
    }, [fetchData])

    /** 管理员打开退回弹窗 */
    const [showRejectModal, setShowRejectModal] = useState(false)
    const [currentRejectTaskId, setCurrentRejectTaskId] = useState(null)
    const [rejectReason, setRejectReason] = useState('')
    
    const openRejectModal = useCallback(function(taskId) {
        setCurrentRejectTaskId(taskId)
        setShowRejectModal(true)
        setRejectReason('')
    }, [])

    /** 管理员确认退回 */
    const handleReject = useCallback(async function() {
        if (!currentRejectTaskId || !rejectReason.trim()) return
        try {
            await api.post(`/tasks/${currentRejectTaskId}/reject`, { reason: rejectReason.trim() })
            showToast('已退回', 'success')
            closeRejectModal()
            setSelectedTaskForDetail(null)
            fetchData()
        } catch (e) {
            showToast(typeof e === 'string' ? e : e?.error || '退回失败')
        }
    }, [currentRejectTaskId, rejectReason, fetchData])

    function closeRejectModal() {
        setShowRejectModal(false)
        setCurrentRejectTaskId(null)
        setRejectReason('')
    }

    /* ==================== 渲染 ==================== */
    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-gray-500 text-lg">加载中...</p>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gray-50">
            {/* 顶部导航栏 */}
            <header className="bg-white/80 bg-white/95 border-b border-gray-200 sticky top-0 z-40 shadow-sm">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center text-white font-bold text-sm">A</div>
                        <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">AICamp Minitask</h1>
                        <span className="px-2.5 py-0.5 bg-red-100 text-red-700 text-xs font-semibold rounded-full border border-red-200">管理员</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <a href="/admin" className="text-base font-semibold px-5 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-200">管理面板</a>
                        <button onClick={() => logout()} className="text-sm text-gray-600 hover:text-red-600 px-3 py-2 rounded-lg hover:bg-red-50 transition-colors">退出登录</button>
                    </div>
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

                {/* ═══════ 区域1：数据概览 ═══════ */}
                <section aria-label="数据概览">
                    <h2 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                        <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
                        数据概览
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {statCards.map((card, i) => (
                            <div key={i} className={`${card.bg} rounded-xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow`}>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-gray-500 font-medium">{card.label}</span>
                                    <span className="text-xl">{card.icon}</span>
                                </div>
                                <p className={`text-3xl font-bold bg-gradient-to-r ${card.color} bg-clip-text text-transparent`}>{card.value}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* ═══════ 区域2：快捷操作 ═══════ */}
                <section aria-label="快捷操作">
                    <h2 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                        <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                        快捷操作
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <button onClick={() => { setEditTask(null); setShowTaskModal(true) }} className="group flex flex-col items-center gap-2 p-5 bg-white rounded-xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50 transition-colors duration-200">
                            <div className="w-12 h-12 rounded-full bg-indigo-100 group-hover:bg-indigo-200 flex items-center justify-center transition-colors">
                                <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                            </div>
                            <span className="text-sm font-semibold text-indigo-700">发布任务</span>
                        </button>
                        <button onClick={() => { setImportType('mentor'); setImportText(''); setImportResult(null); setShowImportModal(true) }} className="group flex flex-col items-center gap-2 p-5 bg-white rounded-xl border-2 border-dashed border-violet-200 hover:border-violet-400 hover:bg-violet-50 transition-colors duration-200">
                            <div className="w-12 h-12 rounded-full bg-violet-100 group-hover:bg-violet-200 flex items-center justify-center transition-colors">
                                <svg className="w-6 h-6 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                            </div>
                            <span className="text-sm font-semibold text-violet-700">导入导师</span>
                        </button>
                        <button onClick={() => { setImportType('student'); setImportText(''); setImportResult(null); setShowImportModal(true) }} className="group flex flex-col items-center gap-2 p-5 bg-white rounded-xl border-2 border-dashed border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-colors duration-200">
                            <div className="w-12 h-12 rounded-full bg-blue-100 group-hover:bg-blue-200 flex items-center justify-center transition-colors">
                                <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z"/></svg>
                            </div>
                            <span className="text-sm font-semibold text-blue-700">导入学员</span>
                        </button>
                        <button onClick={() => setShowTagModal(true)} className="group flex flex-col items-center gap-2 p-5 bg-white rounded-xl border-2 border-dashed border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50 transition-colors duration-200">
                            <div className="w-12 h-12 rounded-full bg-emerald-100 group-hover:bg-emerald-200 flex items-center justify-center transition-colors">
                                <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"/></svg>
                            </div>
                            <span className="text-sm font-semibold text-emerald-700">新建标签</span>
                        </button>
                    </div>
                </section>

                {/* ═══════ 区域3：导师管理 ═══════ */}
                <section aria-label="导师管理" className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-violet-50 to-purple-50 flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <span className="text-xl">👨‍🏫</span> 导师管理
                            <span className="ml-2 text-sm font-normal text-gray-500">共 {mentors.length} 人</span>
                        </h2>
                    </div>
                    <div className="overflow-x-auto">
                        {mentors.length === 0 ? (
                            <div className="py-16 text-center text-gray-400">
                                <p className="text-4xl mb-3">👨‍🏫</p>
                                <p>暂无导师，请使用上方「导入导师」功能批量添加</p>
                            </div>
                        ) : (
                            <table className="w-full">
                                <thead><tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                    <th className="px-6 py-3">用户名 / 昵称</th>
                                    <th className="px-6 py-3">任务数</th>
                                    <th className="px-6 py-3">状态</th>
                                    <th className="px-6 py-3 text-right">操作</th>
                                </tr></thead>
                                <tbody className="divide-y divide-gray-50">
                                    {mentors.map(m => (
                                        <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="font-medium text-gray-900">{m.nickname || m.username}</div>
                                                <div className="text-xs text-gray-400">@{m.username}</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-600">{m.task_count || 0}</td>
                                            <td className="px-6 py-4">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${m.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                                    {m.is_active ? '● 正常' : '○ 停用'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right space-x-2">
                                                <button onClick={() => handleToggleUserStatus(m, 'mentor')} className={`px-3 py-1 text-xs rounded-lg ${m.is_active ? 'text-amber-600 bg-amber-50 hover:bg-amber-100' : 'text-green-600 bg-green-50 hover:bg-green-100'}`}>
                                                    {m.is_active ? '停用' : '启用'}
                                                </button>
                                                <button onClick={() => handleDeleteUser(m, 'mentor')} className="px-3 py-1 text-xs text-red-600 bg-red-50 hover:bg-red-100 rounded-lg">删除</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </section>

                {/* ═══════ 区域4：学员管理 ═══════ */}
                <section aria-label="学员管理" className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-cyan-50 flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <span className="text-xl">🎓</span> 学员管理
                            <span className="ml-2 text-sm font-normal text-gray-500">共 {students.length} 人</span>
                        </h2>
                    </div>
                    <div className="overflow-x-auto">
                        {students.length === 0 ? (
                            <div className="py-16 text-center text-gray-400">
                                <p className="text-4xl mb-3">🎓</p>
                                <p>暂无学员，请使用上方「导入学员」功能批量添加</p>
                            </div>
                        ) : (
                            <table className="w-full">
                                <thead><tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                    <th className="px-6 py-3">用户名 / 昵称</th>
                                    <th className="px-6 py-3">导师</th>
                                    <th className="px-6 py-3">完成数</th>
                                    <th className="px-6 py-3">状态</th>
                                    <th className="px-6 py-3 text-right">操作</th>
                                </tr></thead>
                                <tbody className="divide-y divide-gray-50">
                                    {students.map(s => (
                                        <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="font-medium text-gray-900">{s.nickname || s.username}</div>
                                                <div className="text-xs text-gray-400">@{s.username}</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-600">{s.mentor_name || '-'}</td>
                                            <td className="px-6 py-4 text-sm text-gray-600">{s.completed_count || 0}</td>
                                            <td className="px-6 py-4">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                                    {s.is_active ? '● 正常' : '○ 停用'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right space-x-2">
                                                <button onClick={() => handleToggleUserStatus(s, 'student')} className={`px-3 py-1 text-xs rounded-lg ${s.is_active ? 'text-amber-600 bg-amber-50 hover:bg-amber-100' : 'text-green-600 bg-green-50 hover:bg-green-100'}`}>
                                                    {s.is_active ? '停用' : '启用'}
                                                </button>
                                                <button onClick={() => handleDeleteUser(s, 'student')} className="px-3 py-1 text-xs text-red-600 bg-red-50 hover:bg-red-100 rounded-lg">删除</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </section>

                {/* ═══════ 区域5：全部任务（带状态筛选） ═══════ */}
                <section aria-label="全部任务">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                            全部任务
                            <span className="ml-2 text-sm font-normal text-gray-500">共 {tasks.length} 个</span>
                        </h2>
                        <button onClick={() => { setEditTask(null); setShowTaskModal(true) }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 shadow-sm shadow-indigo-200 transition-colors duration-200">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                            新建任务
                        </button>
                    </div>

                    {/* 状态筛选选项卡 */}
                    <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
                        {STATUS_FILTER_TABS.map(tab => (
                            <button key={tab.key} onClick={() => setActiveStatusTab(tab.key)}
                                className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${
                                    activeStatusTab === tab.key
                                        ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-200'
                                        : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                                }`}>
                                {tab.label}
                                <span className="ml-1.5 text-xs opacity-75">
                                    ({activeStatusTab === tab.key ? filteredTasks.length :
                                      tab.statusFilter ? tasks.filter(t => tab.statusFilter.includes(t.status)).length : tasks.length})
                                </span>
                            </button>
                        ))}
                    </div>

                    {filteredTasks.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center text-gray-400 shadow-sm">
                            <p className="text-4xl mb-3">{tasks.length === 0 ? '📋' : '🔍'}</p>
                            <p>{tasks.length === 0 ? '暂无任务，点击上方按钮发布第一个任务' : '当前筛选条件下没有任务'}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredTasks.map(task => (
                                <TaskCard key={task.id} task={task}
                                    onEdit={handleEditTask}
                                    onDelete={handleConfirmDelete}
                                    onViewDetail={(t) => handleViewDetail(t.id)}
                                    onApprove={() => handleApprove(task.id)}
                                    onReject={() => openRejectModal(task.id)}
                                    currentUser={user}
                                />
                            ))}
                        </div>
                    )}
                </section>
            </main>

            {/* ====== 任务弹窗 ====== */}
            <Modal isOpen={showTaskModal} onClose={() => { setShowTaskModal(false); setEditTask(null) }} title={editTask ? '编辑任务' : '发布新任务'}>
                <TaskForm initialData={editTask} mentors={mentors} students={students}
                    tags={filteredTags}
                    onSubmit={handleSaveTask} onCancel={() => { setShowTaskModal(false); setEditTask(null) }}
                    currentUser={user} />
            </Modal>

            {/* ====== 批量导入弹窗 ====== */}
            <Modal isOpen={showImportModal} onClose={() => { setShowImportModal(false); clearImport() }}
                title={`批量导入${importType === 'mentor' ? '导师' : '学员'}`} size="xl">
                <div className="space-y-4">
                    {/* 下载模板按钮 */}
                    <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 flex items-center justify-between">
                        <div>
                            <p className="font-semibold text-indigo-800">📥 下载导入模板</p>
                            <p className="text-xs text-indigo-600 mt-1">下载标准格式的CSV模板，填写后可直接上传或粘贴到下方</p>
                        </div>
                        <button
                            onClick={() => {
                                const isMentor = importType === 'mentor'
                                const template = isMentor 
                                    ? `用户名,密码,昵称\nmentor001,password001,张导师\nmentor002,password002,李导师\nmentor003,password003,王导师`
                                    : `用户名,密码,昵称,导师用户名(可选)\nstudent001,password001,张三,\nstudent002,password002,李四,mentor001\nstudent003,password003,王五,mentor002`
                                const blob = new Blob(['\ufeff' + template], { type: 'text/csv;charset=utf-8' })
                                const url = URL.createObjectURL(blob)
                                const a = document.createElement('a')
                                a.href = url
                                a.download = `${isMentor ? '导师导入模板' : '学员导入模板'}.csv`
                                a.click()
                                URL.revokeObjectURL(url)
                                showToast(`✓ ${isMentor ? '导师' : '学员'}导入模板已下载`, 'success')
                            }}
                            className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
                        >
                            📥 下载 {importType === 'mentor' ? '导师' : '学员'} 模板.csv
                        </button>
                    </div>

                    {/* 文件上传区域 - 支持Excel/CSV/TXT（后端处理编码） */}
                    <div 
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all duration-200 ${
                            importFile?.base64Data
                                ? 'border-green-300 bg-green-50/50'
                                : importFile
                                    ? 'border-yellow-300 bg-yellow-50/30'
                                    : 'border-gray-300 bg-gray-50/50 hover:border-indigo-400'
                        }`}
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv,.txt,.xls,.xlsx"
                            onChange={handleFileSelect}
                            className="hidden"
                        />
                        
                        {importFile ? (
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                        importFile.base64Data ? 'bg-green-100' : 'bg-yellow-100'
                                    }`}>
                                        {importFile.base64Data ? (
                                            <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        ) : (
                                            <svg className="w-5 h-5 text-yellow-600 animate-spin" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="3" class="opacity-25"/><path d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" class="opacity-75"/></svg>
                                        )}
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-gray-800">{importFile.name}</p>
                                        <p className="text-xs text-gray-500">{((importFile.size || 0) / 1024).toFixed(1)} KB · {importFile.base64Data ? '✓ 已就绪，点击导入' : '读取中...'}</p>
                                    </div>
                                </div>
                                <button type="button" onClick={(e) => { e.stopPropagation(); setImportFile(null); setImportText(''); if (fileInputRef.current) fileInputRef.current.value = '' }}
                                    className="text-red-500 hover:text-red-700 p-1.5 hover:bg-red-50 rounded-full">
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                </button>
                            </div>
                        ) : (
                            <div className="text-center py-4">
                                <svg className="w-10 h-10 mx-auto text-gray-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                                <p className="text-sm font-medium text-gray-600">📁 点击上传文件</p>
                                <p className="text-xs text-gray-400 mt-1">支持 Excel(.xlsx/.xls) / CSV / TXT · 后端自动识别编码</p>
                            </div>
                        )}
                    </div>

                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800">
                        <p className="font-semibold mb-1">📋 格式说明：</p>
                        <p>每行一条记录：<code className="bg-amber-100 px-1.5 py-0.5 rounded">用户名,密码,昵称{importType === 'student' ? ',导师用户名(可选)' : ''}</code></p>
                        <p className="mt-1 text-amber-600">💡 推荐：上传Excel或CSV文件（自动处理中文编码）</p>
                        <p className="mt-1 text-amber-600">示例：</p>
                        <pre className="mt-1 text-xs bg-amber-100/50 p-2 rounded overflow-auto">{importType === 'mentor' 
                            ? `mentor001,password001,张导师\nmentor002,password002,李导师`
                            : `student001,password001,张三,\nstudent002,password002,李四,mentor001`
                        }</pre>
                    </div>
                    
                    <textarea value={importText} onChange={e => setImportContent(e.target.value)}
                        placeholder={`在此粘贴${importType === 'mentor' ? '导师' : '学员'}列表...&#10;或使用上方文件上传功能`}
                        rows={10}
                        className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 font-mono text-sm resize-none" />
                    {importResult && (
                        <div className={`rounded-lg p-4 text-sm ${importResult.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                            {importResult.success
                                ? (typeof importResult.data === 'object' ? importResult.data.message || '导入完成' : importResult.data)
                                : importResult.error
                            }
                        </div>
                    )}
                    <div className="flex justify-end gap-3 pt-2">
                        <button onClick={() => setShowImportModal(false)} className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">取消</button>
                        <button onClick={handleBatchImport} disabled={importing || (!importText.trim() && !importFile?.base64Data)}
                            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2">
                            {importing && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                            开始导入
                        </button>
                    </div>
                </div>
            </Modal>

            {/* ====== 新建标签弹窗 ====== */}
            <Modal isOpen={showTagModal} onClose={() => setShowTagModal(false)} title="新建标签">
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">标签名称</label>
                        <input type="text" value={newTagName} onChange={e => setNewTagName(e.target.value)} placeholder="输入标签名称"
                            className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                            onKeyDown={e => e.key === 'Enter' && handleCreateTag()} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">颜色</label>
                        <input type="color" value={newTagColor} onChange={e => setNewTagColor(e.target.value)}
                            className="w-full h-10 rounded-lg cursor-pointer" />
                    </div>
                    <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200">
                        💡 需刷新页面后新标签才会在发布任务的下拉列表中出现
                    </p>
                    <div className="flex justify-end gap-3 pt-2">
                        <button onClick={() => setShowTagModal(false)} className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">取消</button>
                        <button onClick={handleCreateTag} disabled={!newTagName.trim()}
                            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors">创建</button>
                    </div>
                </div>
            </Modal>

            {/* ====== 删除确认弹窗 ====== */}
            <ConfirmModal isOpen={!!confirmDelete} title="确认删除任务？"
                message={`确定要删除任务 "${confirmDelete?.title}" 吗？此操作不可恢复。`}
                confirmText="确认删除" cancelText="取消" variant="danger"
                onConfirm={handleDeleteTask} onCancel={() => setConfirmDelete(null)} />

            {/* ====== 用户删除确认弹窗 ====== */}
            <ConfirmModal isOpen={!!confirmUserDelete} title="确认删除用户？"
                message={`确定要删除${confirmUserDelete?.type === 'mentor' ? '导师' : '学员'} "${confirmUserDelete?.user?.nickname || confirmUserDelete?.user?.username}" 吗？此操作不可恢复。`}
                confirmText="确认删除" cancelText="取消" variant="danger"
                onConfirm={handleConfirmDeleteUser} onCancel={() => setConfirmUserDelete(null)} />

            {/* ====== 退回任务弹窗 ====== */}
            <Modal isOpen={showRejectModal} onClose={closeRejectModal} title="退回任务">
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">退回原因 <span className="text-red-400">*</span></label>
                        <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                            placeholder="说明需要修改的地方..." rows={4}
                            className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none text-sm"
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

            {/* ====== 任务详情弹窗（查看提交材料+审批） ====== */}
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

                        {/* ===== 提交者材料展示（管理员可查看） ====== */}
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

                                    {sub.text && (
                                        <div className="bg-emerald-50 rounded-xl p-4 mb-3">
                                            <p className="text-sm text-gray-800 whitespace-pre-wrap">{sub.text}</p>
                                        </div>
                                    )}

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
                                </div>
                            );
                        })()}

                        {/* 审批操作按钮（review状态时显示，管理员可以审批任何任务） */}
                        {selectedTaskForDetail.status === 'review' && (
                            <div className="mt-4 pt-4 border-t border-gray-200">
                                <p className="text-sm font-semibold text-gray-800 mb-3">审批操作</p>
                                <div className="flex gap-3">
                                    <button onClick={() => handleApprove(selectedTaskForDetail.id)}
                                        className="flex-1 py-2.5 bg-emerald-500 text-white font-semibold rounded-xl hover:bg-emerald-600 shadow-sm transition-colors">
                                        ✓ 通过
                                    </button>
                                    <button onClick={() => openRejectModal(selectedTaskForDetail.id)}
                                        className="flex-1 py-2.5 bg-amber-500 text-white font-semibold rounded-xl hover:bg-amber-600 shadow-sm transition-colors">
                                        ↩ 退回
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* 详情加载中 */}
            <Modal isOpen={taskDetailLoading} onClose={() => {}} title="">
                <div className="flex items-center justify-center py-8">
                    <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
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
})

export default AdminDashboard
