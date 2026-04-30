/**
 * AICamp Minitask空间 - 任务广场
 * 
 * v2 更新：
 * - 导师和学员都可以领取任务
 * - 任务卡片可点击查看详情弹窗
 * - 底部提示文案更新
 */

import React, { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { getMarketplaceTasks, claimTask, getTask } from '../api'
import TagBadge from '@/components/TagBadge'
import Modal from '@/components/Modal'

/** 筛选选项 */
const FILTER_OPTIONS = [
  { key: 'available', label: '可领取' },
  { key: 'claimed', label: '已领取' },
  { key: 'all', label: '全部' }
]

const Marketplace = React.memo(function Marketplace() {
  const { user, logout } = useAuth()

  const [tasks, setTasks] = useState([])
  const [activeFilter, setActiveFilter] = useState('available')
  const [loading, setLoading] = useState(true)
  const [claimingId, setClaimingId] = useState(null)
  
  // 详情弹窗状态
  const [selectedTask, setSelectedTask] = useState(null) // 当前查看的任务
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    loadMarketplaceTasks()
  }, [activeFilter])

  async function loadMarketplaceTasks() {
    try {
      setLoading(true)
      const data = await getMarketplaceTasks(activeFilter)
      setTasks(data || [])
    } catch (err) {
      console.error('加载任务广场失败:', err)
    } finally {
      setLoading(false)
    }
  }

  /** 查看任务详情 */
  async function handleViewDetail(taskId) {
    try {
      setDetailLoading(true)
      setSelectedTask(null) // 先清空
      const taskData = await getTask(taskId)
      
      // 增强数据：安全解析JSON字段（防止非标准格式导致解析失败）
      if (taskData) {
        taskData.tags = safeJSONParse(taskData.tags)
        taskData.attachments = safeJSONParse(taskData.attachments)
        taskData.deliverables = safeJSONParse(taskData.deliverables)
        taskData.assignee_ids = safeJSONParse(taskData.assignee_ids)
      }
      setSelectedTask(taskData)
    } catch (err) {
      console.error('获取任务详情失败:', err)
      alert('获取任务详情失败')
    } finally {
      setDetailLoading(false)
    }
  }

  /** 安全JSON解析（处理数组/对象/字符串/空值） */
  function safeJSONParse(val, fallback = []) {
    if (!val) return fallback
    if (Array.isArray(val)) return val
    if (typeof val === 'object') return val
    try { return JSON.parse(val) }
    catch { return fallback }
  }

  /** 领取任务 */
  async function handleClaim(taskId) {
    if (!confirm('确定要领取这个任务吗？领取后将出现在你的待处理任务列表中。')) return

    try {
      setClaimingId(taskId)
      await claimTask(taskId)
      await loadMarketplaceTasks()
      alert('任务领取成功！请在"我的任务"页面查看。')
    } catch (err) {
      alert(err.error || '领取失败')
    } finally {
      setClaimingId(null)
    }
  }

  // 判断当前用户能否领取（不能领自己的）
  function canClaim(task) {
    return task.publisher_id !== user.id && !task.claimed_by
  }

  return (
    <div className="min-h-screen">
      {/* 顶部导航栏 */}
      <header className="glass-card sticky top-0 z-40 px-6 py-3 flex items-center justify-between border-b border-white/50">
        <div className="flex items-center gap-3">
          <a href={`/${user.role}`} className="text-gray-400 hover:text-indigo-600 transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </a>
          <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">
            任务广场
          </h1>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-600">{user.nickname}</span>
          <button onClick={logout} className="btn btn-secondary text-xs py-1.5 px-3">退出</button>
        </div>
      </header>

      <main className="p-6 max-w-6xl mx-auto space-y-6">
        
        {/* 页面说明 - v2更新：导师和学员都可领取 */}
        <div className="glass-card rounded-2xl p-6 bg-gradient-to-r from-indigo-50 to-purple-50">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-400 to-purple-500 flex items-center justify-center flex-shrink-0">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
              </svg>
            </div>
            
            <div>
              <h2 className="font-bold text-lg text-indigo-800 mb-1">发现更多学习机会</h2>
              <p className="text-sm text-indigo-600/80 leading-relaxed">
                这里是公共任务池。{user.role === 'mentor' ? '导师和学员' : '所有学员'}都可以在这里领取感兴趣的任务。
                找到你感兴趣的任务，点击「领取」即可开始！每个任务只能被一人领取。
              </p>
              
              {/* 统计 */}
              <div className="flex items-center gap-4 mt-3">
                <div className="flex items-center gap-1 text-xs text-gray-500">
                  <span className="w-2 h-2 bg-green-400 rounded-full"></span> 可领取
                </div>
                <div className="flex items-center gap-1 text-xs text-gray-500">
                  <span className="w-2 h-2 bg-orange-400 rounded-full"></span> 已领取
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 筛选栏 */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {FILTER_OPTIONS.map(filter => (
              <button
                key={filter.key}
                onClick={() => setActiveFilter(filter.key)}
                className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                  activeFilter === filter.key
                    ? 'bg-indigo-500 text-white shadow-md shadow-indigo-200'
                    : 'bg-white/60 text-gray-600 hover:bg-white'
                }`}
              >
                {filter.label}
                {activeFilter === filter.key && (
                  <span className="ml-1.5 text-xs opacity-75">({tasks.length})</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 任务列表 */}
        {loading ? (
          <LoadingSpinner />
        ) : tasks.length === 0 ? (
          <EmptyState message={
            activeFilter === 'available' 
              ? '暂无可领取的任务，请稍后再来看看吧~'
              : activeFilter === 'claimed'
                ? '还没有人领取过任务哦'
                : '任务广场空空如也，等导师发布新任务吧'
          } />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {tasks.map(task => (
              <MarketplaceCard
                key={task.id}
                task={task}
                onClaim={handleClaim}
                onViewDetail={handleViewDetail}
                isClaiming={claimingId === task.id}
                canClaim={canClaim(task)}
                isOwnTask={task.publisher_id === user.id}
              />
            ))}
          </div>
        )}

        {/* 底部提示 - v2更新 */}
        <p className="text-center text-sm text-gray-400 py-4">
          导师和学员都可以领取任务 · 领取后任务会出现在你的待处理列表中
        </p>
      </main>

      {/* 任务详情弹窗 */}
      <Modal isOpen={!!selectedTask && !detailLoading} onClose={() => setSelectedTask(null)} title="任务详情">
        {selectedTask && (
          <div className="space-y-4">
            {/* 标题和基本信息 */}
            <div>
              <h2 className="text-lg font-bold text-gray-800 mb-1">{selectedTask.title}</h2>
              <p className="text-sm text-gray-500">
                发布者：{selectedTask.publisher_name} · 
                {new Date(selectedTask.created_at).toLocaleDateString('zh-CN')}
              </p>
            </div>

            {/* 任务目标（如果有） */}
            {selectedTask.goal && (
              <div className="bg-blue-50 rounded-xl p-3">
                <p className="text-xs font-semibold text-blue-700 mb-1">🎯 任务目标</p>
                <p className="text-sm text-blue-800 whitespace-pre-wrap">{selectedTask.goal}</p>
              </div>
            )}

            {/* 任务背景（如果有） */}
            {selectedTask.background && (
              <div className="bg-purple-50 rounded-xl p-3">
                <p className="text-xs font-semibold text-purple-700 mb-1">📖 任务背景</p>
                <p className="text-sm text-purple-800 whitespace-pre-wrap">{selectedTask.background}</p>
              </div>
            )}

            {/* 任务要求（如果有） */}
            {selectedTask.requirements && (
              <div className="bg-amber-50 rounded-xl p-3">
                <p className="text-xs font-semibold text-amber-700 mb-1">📋 任务要求</p>
                <p className="text-sm text-amber-800 whitespace-pre-wrap">{selectedTask.requirements}</p>
              </div>
            )}

            {/* 交付物清单（如果有） */}
            {selectedTask.deliverables?.length > 0 && (
              <div className="bg-green-50 rounded-xl p-3">
                <p className="text-xs font-semibold text-green-700 mb-1">✅ 交付物清单</p>
                <ul className="list-disc list-inside text-sm text-green-800 space-y-1">
                  {selectedTask.deliverables.map((item, i) => (
                    <li key={i}>{typeof item === 'string' ? item : item.name || item}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 截止时间 */}
            {selectedTask.deadline && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-gray-500">截止时间：</span>
                <span className="font-medium text-gray-800">
                  {new Date(selectedTask.deadline).toLocaleString('zh-CN')}
                </span>
              </div>
            )}

            {/* 附件（如果有） */}
            {selectedTask.attachments?.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-2">📎 附件</p>
                <div className="space-y-2">
                  {selectedTask.attachments.map((file, i) => (
                    <a
                      key={i}
                      href={`/uploads/${typeof file === 'object' ? file.path : file}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-800 hover:underline"
                    >
                      <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414 6.586M4 10h16m-8-8v16" />
                      </svg>
                      {typeof file === 'object' ? file.originalName || file.name : file}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* 标签 */}
            {(Array.isArray(selectedTask.tags) && selectedTask.tags.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {selectedTask.tags.map((tag, idx) =>
                  typeof tag === 'object'
                    ? <TagBadge key={idx} name={tag.name} color={tag.color} small />
                    : <TagBadge key={idx} name={tag} small />
                )}
              </div>
            )}

            {/* 操作按钮 */}
            {canClaim(selectedTask) && (
              <button onClick={() => handleClaim(selectedTask.id)} className="btn btn-primary w-full py-3">
                领取此任务
              </button>
            )}
            {!canClaim(selectedTask) && selectedTask.claimed_by && (
              <div className="text-center text-orange-500 text-sm py-2">
                此任务已被 {selectedTask.claimed_by_name || '他人'} 领取
              </div>
            )}
            {selectedTask.publisher_id === user.id && (
              <div className="text-center text-gray-400 text-sm py-2">这是你发布的任务</div>
            )}
          </div>
        )}
      </Modal>

      {/* 详情加载中 */}
      <Modal isOpen={detailLoading} onClose={() => {}} title="">
        <div className="flex items-center justify-center py-8">
          <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
        </div>
      </Modal>
    </div>
  )
})

export default Marketplace

/**
 * MarketplaceCard 任务广场专用卡片组件
 */
function MarketplaceCard({ task, onClaim, onViewDetail, isClaiming, canClaim, isOwnTask }) {
  const isClaimed = !!task.claimed_by
  
  return (
    <div className={`glass-card rounded-2xl p-5 transition-colors duration-200 duration-200 hover:shadow-lg hover:-translate-y-0.5 ${
      isClaimed ? 'opacity-75 ring-1 ring-orange-100' : ''
    }`}>
      {/* 头部：标题可点击查看详情 */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <h3 
          className="font-semibold text-gray-800 text-base line-clamp-2 flex-1 cursor-pointer hover:text-indigo-600 transition-colors" 
          title={task.title}
          onClick={() => onViewDetail(task.id)}
        >
          {task.title}
        </h3>

        {isClaimed && (
          <span className="status-badge status-in_progress flex-shrink-0">已被领取</span>
        )}
      </div>

      {/* 发布信息 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 mb-3">
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          {task.publisher_name}
        </span>

        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {new Date(task.created_at).toLocaleDateString()}
        </span>

        {task.deadline && (
          <span className={`font-medium ${task.countdown?.status === 'danger' ? 'countdown-danger' : ''}`}>
            截止: {new Date(task.deadline).toLocaleString('zh-CN')}
          </span>
        )}
      </div>

      {/* 标签展示 */}
      {(Array.isArray(task.tags) && task.tags.length > 0) && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {task.tags.map((tag, idx) =>
            typeof tag === 'object' 
              ? <TagBadge key={idx} name={tag.name} color={tag.color} small />
              : <TagBadge key={idx} name={tag} small />
          )}
        </div>
      )}

      {/* 分隔线 + 操作区 */}
      <div className="border-t border-gray-100/60 pt-3">
        {/* 已领取信息 */}
        {isClaimed && (
          <div className="mb-3 p-2 bg-orange-50 rounded-lg">
            <div className="flex items-center gap-2 text-sm">
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-pink-400 to-orange-400 flex items-center justify-center text-white text-[10px] font-bold">
                {(task.claimed_by_name || '?').charAt(0)}
              </div>
              <div>
                <span className="font-medium text-gray-700">{task.claimed_by_name}</span>
                <span className="text-xs text-gray-400 ml-1">已领取</span>
              </div>
            </div>
          </div>
        )}

        {/* 按钮行：查看详情 + 领取 */}
        <div className="flex gap-2">
          <button
            onClick={() => onViewDetail(task.id)}
            className="btn btn-secondary flex-1 text-xs py-2"
          >
            查看详情
          </button>
          
          {!isClaimed ? (
            <button
              onClick={() => onClaim(task.id)}
              disabled={!canClaim || isClaiming}
              className={`btn flex-1 text-xs py-2 ${!canClaim ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : isClaiming ? 'bg-gray-200 text-gray-400 cursor-wait' : 'btn-primary'}`}
            >
              {isClaiming ? '...' : canClaim ? '领取' : isOwnTask ? '自己发布' : '不可领'}
            </button>
          ) : (
            <button className="btn flex-1 bg-gray-100 text-gray-400 cursor-default text-xs py-2" disabled>
              已被领
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
    </div>
  )
}

function EmptyState({ message }) {
  return (
    <div className="glass-card rounded-2xl p-12 text-center">
      <svg className="w-20 h-20 mx-auto mb-4 text-gray-200" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2M7 7h10" />
      </svg>
      <p className="text-gray-400">{message}</p>
    </div>
  )
}
