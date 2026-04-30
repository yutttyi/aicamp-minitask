/**
 * AICamp Minitask空间 - 学员仪表盘
 * 优化日历视图 + 更明显的导航按钮
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import dayjs from 'dayjs'
import api from '@/api'
import TaskCard from '@/components/TaskCard'
import Modal from '@/components/Modal'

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

const StudentDashboard = React.memo(function StudentDashboard() {
    const { logout } = useAuth()
    const [user, setUser] = useState(null)
    const [tasks, setTasks] = useState([])
    const [loading, setLoading] = useState(true)
    const [viewMode, setViewMode] = useState('list') // 'list' | 'calendar'
    const [currentMonth, setCurrentMonth] = useState(dayjs())

    // ===== 任务详情 + 提交材料状态 =====
    const [selectedTaskForDetail, setSelectedTaskForDetail] = useState(null)
    const [taskDetailLoading, setTaskDetailLoading] = useState(false)
    const [submissionText, setSubmissionText] = useState('')
    const [submittingTaskId, setSubmittingTaskId] = useState(null)
    const [submissionFiles, setSubmissionFiles] = useState([])

    /* ==================== 数据加载 ==================== */
    const fetchData = useCallback(async () => {
        try {
            const [u, tRes] = await Promise.all([
                api.get('/auth/me'),
                api.get('/tasks'),
            ])
            setUser(u)
            setTasks(tRes || [])
        } catch (e) {
            console.error('加载数据失败:', e)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchData() }, [fetchData])

    const myTasks = useMemo(() =>
        // 匹配后端返回的字段：assignee_ids 是字符串数组（如 "['id1','id2']"）
        tasks.filter(t => {
            const assigneeIds = Array.isArray(t.assignee_ids) ? t.assignee_ids : 
                              (typeof t.assignee_ids === 'string' ? JSON.parse(t.assignee_ids || '[]') : []);
            const isAssignee = assigneeIds.includes(user?.id);
            // 也支持 claim 领取的任务（claimed_by 是当前用户）
            const isClaimed = t.claimed_by === user?.id;
            return isAssignee || isClaimed;
        }),
        [tasks, user]
    )

    /* ==================== 日历计算（缓存） ==================== */
    const daysInMonth = useMemo(() => {
        const startOfMonth = currentMonth.startOf('month')
        const endOfMonth = currentMonth.endOf('month')
        const days = []
        const today = dayjs().format('YYYY-MM-DD')

        // 前置空白
        for (let i = 0; i < startOfMonth.day(); i++) days.push(null)

        // 当月天数
        for (let d = 1; d <= endOfMonth.date(); d++) {
            const dateStr = currentMonth.date(d).format('YYYY-MM-DD')
            const dayTasks = myTasks.filter(t => t.due_date === dateStr)
            days.push({ date: d, dateStr, tasks: dayTasks, isToday: dateStr === today })
        }
        return days
    }, [currentMonth, myTasks])

    /* ==================== 稳定回调 + 统计卡片缓存 ==================== */
    const handleStatusUpdate = useCallback(async (taskId, newStatus) => {
        try { await api.put(`/tasks/${taskId}`, { status: newStatus }); fetchData() }
        catch (e) { console.error(e) }
    }, [])

    /* ==================== 任务详情 + 提交材料 ==================== */

    /** 打开任务详情弹窗 */
    const handleViewDetail = useCallback(async function(taskId) {
        try {
            setTaskDetailLoading(true)
            setSelectedTaskForDetail(null)
            setSubmissionText('')
            setSubmissionFiles([])

            const taskData = await api.get(`/tasks/${taskId}`)
            
            if (taskData) {
                taskData.tags = safeJSONParse(taskData.tags)
                taskData.attachments = safeJSONParse(taskData.attachments)
                taskData.deliverables = safeJSONParse(taskData.deliverables)
                taskData.assignee_ids = safeJSONParse(taskData.assignee_ids)
                taskData.publisher_name = taskData.publisher_name || ''
                taskData.claimed_by_name = taskData.claimed_by_name || ''
            }
            setSelectedTaskForDetail(taskData)
        } catch (err) {
            console.error('获取任务详情失败:', err)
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

    /** 提交完成（带材料） */
    const handleSubmitComplete = useCallback(async function() {
        if (!selectedTaskForDetail) return
        try {
            setSubmittingTaskId(selectedTaskForDetail.id)
            
            const submitData = new FormData()
            if (submissionText.trim()) {
                submitData.append('submission_text', submissionText.trim())
            }
            submissionFiles.forEach(file => {
                if (file instanceof File) submitData.append('submission_files', file)
            })
            
            await api.post(`/tasks/${selectedTaskForDetail.id}/complete`, submitData,
                { headers: { 'Content-Type': 'multipart/form-data' } })
            
            setSelectedTaskForDetail(null)
            fetchData()
        } catch (e) {
            console.error('提交失败:', e)
        } finally {
            setSubmittingTaskId(null)
        }
    }, [selectedTaskForDetail, submissionText, submissionFiles, fetchData])

    /** 文件选择变化 */
    function handleFileChange(e) {
        const files = Array.from(e.target.files || [])
        setSubmissionFiles(prev => [...prev, ...files])
        e.target.value = ''
    }

    /** 移除文件 */
    function removeFile(idx) {
        setSubmissionFiles(prev => prev.filter((_, i) => i !== idx))
    }

    const statCards = useMemo(() => [
        { icon: '📋', label: '总任务', value: myTasks.length, color: 'from-blue-600 to-cyan-500' },
        { icon: '⏳', label: '进行中', value: myTasks.filter(t => t.status === 'in_progress').length, color: 'from-amber-500 to-orange-500' },
        { icon: '✅', label: '已完成', value: myTasks.filter(t => t.status === 'completed').length, color: 'from-emerald-500 to-green-500' },
        { icon: '🕐', label: '待处理', value: myTasks.filter(t => t.status === 'pending').length, color: 'from-gray-400 to-gray-500' },
    ], [myTasks])

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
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
                        <div className="w-9 h-9 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center text-white font-bold text-sm">S</div>
                        <h1 className="text-xl font-bold bg-gradient-to-r from-blue-600 to-cyan-500 bg-clip-text text-transparent">AICamp Minitask</h1>
                        <span className="px-2.5 py-0.5 bg-blue-100 text-blue-700 text-xs font-semibold rounded-full border border-blue-200">学员</span>
                    </div>
                    <nav className="flex items-center gap-2">
                        <a href="/student" className="text-base font-bold px-7 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors duration-200 shadow-lg shadow-blue-200 hover:shadow-xl hover:-translate-y-0.5 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
                            我的工作台
                        </a>
                        <a href="/marketplace" className="text-base font-semibold px-6 py-2.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors duration-200 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
                            任务广场
                        </a>
                        <button onClick={() => logout()} className="text-sm text-gray-600 hover:text-red-600 px-4 py-2.5 rounded-xl hover:bg-red-50 transition-colors font-medium">退出</button>
                    </nav>
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

                {/* 欢迎区域 */}
                <section className="bg-white rounded-2xl p-8 border border-gray-200 shadow-sm bg-gradient-to-r from-blue-50 to-cyan-50">
                    <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-400 to-cyan-400 flex items-center justify-center text-white text-2xl font-bold shadow-lg shadow-blue-200">
                            {(user?.nickname || user?.username || '?')[0].toUpperCase()}
                        </div>
                        <div>
                            <h2 className="text-2xl font-bold text-gray-900">欢迎回来，{user?.nickname || user?.username} 👋</h2>
                            <p className="text-gray-500 mt-1">你有 {myTasks.filter(t => t.status !== 'completed').length} 个任务待完成</p>
                        </div>
                    </div>
                </section>

                {/* 统计卡片 */}
                <section className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    {statCards.map((card, i) => (
                        <div key={i} className={`bg-white rounded-xl p-5 border border-gray-100 shadow-sm`}>
                            <div className="flex items-center gap-3">
                                <span className="text-2xl">{card.icon}</span>
                                <div>
                                    <p className="text-sm text-gray-500">{card.label}</p>
                                    <p className={`text-2xl font-bold bg-gradient-to-r ${card.color} bg-clip-text text-transparent`}>{card.value}</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </section>

                {/* 视图切换 + 日历/列表 */}
                <section aria-label="任务列表">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <svg className="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                            我的任务
                        </h2>
                        {/* 视图切换 */}
                        <div className="flex bg-gray-100 rounded-lg p-1">
                            <button onClick={() => setViewMode('list')}
                                className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors duration-200 ${viewMode === 'list' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                                列表
                            </button>
                            <button onClick={() => setViewMode('calendar')}
                                className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors duration-200 ${viewMode === 'calendar' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                                日历
                            </button>
                        </div>
                    </div>

                    {myTasks.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center text-gray-400 shadow-sm">
                            <p className="text-5xl mb-4">📭</p>
                            <p className="text-lg">暂无指派给你的任务</p>
                            <p className="text-sm mt-1">导师分配任务后会显示在这里</p>
                        </div>
                    ) : viewMode === 'list' ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {myTasks.map(task => (
                                <TaskCard key={task.id} task={task}
                                    onViewDetail={(t) => handleViewDetail(t.id)}
                                    onComplete={(id) => { handleViewDetail(id) }}
                                />
                            ))}
                        </div>
                    ) : (
                        /* ═══════ 优化后的日历视图 ═══════ */
                        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                            {/* 日历头部 - 月份导航 */}
                            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-blue-50 to-cyan-50 border-b border-gray-100">
                                <button onClick={() => setCurrentMonth(currentMonth.subtract(1, 'month'))}
                                    className="p-2 hover:bg-white rounded-lg transition-colors text-gray-600 hover:text-blue-600">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
                                </button>
                                <h3 className="text-lg font-bold text-gray-800">
                                    {currentMonth.format('YYYY年MM月')}
                                </h3>
                                <button onClick={() => setCurrentMonth(currentMonth.add(1, 'month'))}
                                    className="p-2 hover:bg-white rounded-lg transition-colors text-gray-600 hover:text-blue-600">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7"/></svg>
                                </button>
                            </div>
                            {/* 星期头 */}
                            <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-100">
                                {['日', '一', '二', '三', '四', '五', '六'].map((d, i) => (
                                    <div key={i} className={`py-2.5 text-center text-xs font-semibold ${i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-gray-400'}`}>{d}</div>
                                ))}
                            </div>
                            {/* 日期格子 */}
                            <div className="grid grid-cols-7">
                                {daysInMonth.map((day, idx) => {
                                    if (!day) return <div key={idx} className="min-h-[90px] p-1 border-b border-r border-gray-50 bg-gray-50/30" />
                                    return (
                                        <div key={idx}
                                            className={`min-h-[90px] p-1.5 border-b border-r border-gray-100 cursor-pointer hover:bg-blue-50/50 transition-colors ${day.isToday ? 'bg-blue-50/70 ring-2 ring-inset ring-blue-300' : ''}`}>
                                            <div className={`text-xs font-medium mb-1 ${day.isToday ? 'text-blue-600 w-6 h-6 rounded-full bg-blue-500 text-white flex items-center justify-center mx-auto' : 'text-gray-700'}`}>
                                                {day.date}
                                            </div>
                                            <div className="space-y-0.5 overflow-hidden max-h-[52px]">
                                                {day.tasks.map(task => {
                                                    const statusColors = {
                                                        pending: 'bg-gray-300',
                                                        in_progress: 'bg-amber-400',
                                                        completed: 'bg-emerald-400',
                                                    }
                                                    return (
                                                        <div key={task.id} title={task.title}
                                                            className={`${statusColors[task.status] || 'bg-gray-300'} text-white text-[10px] px-1.5 py-0.5 rounded truncate font-medium`}>
                                                            {task.title}
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </section>
            </main>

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

                        {/* ===== 提交材料区域（允许提交的状态） ===== */}
                        {['pending', 'in_progress', 'returned'].includes(selectedTaskForDetail.status) && (
                            <div className="border-t border-gray-100 pt-5 mt-2">
                                <h3 className="font-bold text-sm text-gray-800 mb-3">📤 提交任务材料</h3>
                                
                                <div className="space-y-3">
                                    <textarea
                                        value={submissionText}
                                        onChange={e => setSubmissionText(e.target.value)}
                                        placeholder="请描述你的完成情况、遇到的问题、心得体会等..."
                                        rows={4}
                                        className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none text-sm"
                                    />
                                    
                                    <div>
                                        <input type="file" multiple
                                            id="student-submit-files"
                                            onChange={handleFileChange}
                                            className="hidden" />
                                        <label
                                            htmlFor="student-submit-files"
                                            className="flex items-center justify-center gap-2 w-full py-3 px-4 border-2 border-dashed border-blue-300 rounded-xl text-blue-600 font-semibold cursor-pointer hover:bg-blue-50 hover:border-blue-400 transition-colors">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
                                            上传附件
                                        </label>
                                        
                                        {submissionFiles.length > 0 && (
                                            <div className="mt-2 space-y-1">
                                                {submissionFiles.map((file, idx) => (
                                                    <div key={idx} className="flex items-center justify-between bg-gray-50 px-3 py-2 rounded-lg text-sm">
                                                        <span className="text-gray-700 truncate flex-1">{file.name} ({(file.size / 1024).toFixed(1)}KB)</span>
                                                        <button onClick={() => removeFile(idx)} className="ml-2 text-red-400 hover:text-red-600 flex-shrink-0">✕</button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <button onClick={handleSubmitComplete}
                                        disabled={submittingTaskId !== null}
                                        className={`w-full py-3 rounded-xl font-semibold text-sm transition-colors ${
                                            submittingTaskId !== null
                                                ? 'bg-gray-200 text-gray-400 cursor-wait'
                                                : 'bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-md hover:from-emerald-600 hover:to-green-700'
                                        }`}>
                                        {submittingTaskId !== null ? '提交中...' : '✅ 提交完成'}
                                    </button>

                                    <p className="text-xs text-gray-400 text-center">提交后将进入待审核状态，等待导师审核</p>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* 详情加载中 */}
            <Modal isOpen={taskDetailLoading} onClose={() => {}} title="">
                <div className="flex items-center justify-center py-8">
                    <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                </div>
            </Modal>
        </div>
    )
})

export default StudentDashboard
