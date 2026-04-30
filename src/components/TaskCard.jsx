/**
 * AICamp Minitask空间 - 任务卡片组件
 * 
 * 功能：
 * - 展示任务详细信息（标题、状态、倒计时、标签等）
 * - 支持多种操作按钮（通过/退回/提交/领取等）
 * - 根据不同角色显示不同的操作项
 */

import React from 'react'
import dayjs from 'dayjs'
import TagBadge from './TagBadge'
import { useAuth } from '../contexts/AuthContext'

/**
 * 状态中文映射
 */
const STATUS_MAP = {
  pending: { label: '待处理', class: 'status-pending' },
  in_progress: { label: '进行中', class: 'status-in_progress' },
  review: { label: '待审核', class: 'status-review' },
  completed: { label: '已完成', class: 'status-completed' },
  returned: { label: '已退回', class: 'status-returned' },
  expired: { label: '已逾期', class: 'status-expired' }
}

/**
 * 倒计时颜色类映射
 */
const COUNTDOWN_CLASS_MAP = {
  normal: 'countdown-normal',
  warning: 'countdown-warning',
  danger: 'countdown-danger',
  expired: 'countdown-expired',
  none: 'text-gray-400'
}

/**
 * TaskCard 任务卡片组件
 * 
 * @param {Object} task - 任务数据对象
 * @param {function} onApprove - 审核通过回调
 * @param {function} onReject - 退回回调
 * @param {function} onComplete - 提交完成回调
 * @param {function} onClaim - 领取任务回调
 * @param {function} onViewDetail - 查看详情回调
 * @param {function} onShowDependency - 显示依赖图回调
 * @param {boolean} showSelection - 是否显示复选框（批量操作用）
 * @param {boolean} selected - 是否被选中
 * @param {function} onSelectChange - 选择变化回调
 */
const TaskCard = React.memo(function ({
  task,
  onApprove,
  onReject,
  onComplete,
  onClaim,
  onViewDetail,
  onShowDependency,
  showSelection = false,
  selected = false,
  onSelectChange
}) {
  const { user } = useAuth()
  const statusInfo = STATUS_MAP[task.status] || STATUS_MAP.pending

  // 获取倒计时信息
  const countdown = task.countdown || { text: '-', status: 'none' }
  const countdownClass = COUNTDOWN_CLASS_MAP[countdown.status] || 'countdown-normal'

  // 解析标签
  const tags = task.tags || (typeof task.tags === 'string' ? JSON.parse(task.tags) : [])

  return (
    <div className={`glass-card rounded-2xl p-4 transition-colors duration-200 duration-200 hover:shadow-lg hover:scale-[1.01] ${selected ? 'ring-2 ring-indigo-400' : ''}`}>
      {/* 顶部：选择框 + 状态标签 */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {/* 批量操作复选框 */}
          {showSelection && (
            <input
              type="checkbox"
              checked={selected}
              onChange={(e) => onSelectChange?.(task.id, e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
          )}
          
          {/* 任务标题（可截断） */}
          <h3 
            className="font-semibold text-gray-800 text-sm cursor-pointer hover:text-indigo-600 truncate flex-1"
            onClick={() => onViewDetail?.(task)}
            title={task.title}
          >
            {task.title}
          </h3>
        </div>

        {/* 状态标签 + 依赖图按钮 */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`status-badge ${statusInfo.class}`}>{statusInfo.label}</span>
          {(user.role === 'admin' || user.role === 'mentor') && (
            <button
              onClick={() => onShowDependency?.(task.id)}
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-indigo-600 transition-colors"
              title="查看依赖图"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* 任务描述（如果有） */}
      {task.description && (
        <p className="text-xs text-gray-500 mb-2 line-clamp-2">{task.description}</p>
      )}

      {/* 发布信息和执行者 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 mb-3">
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          {task.publisher_name}
        </span>

        {/* 领取者 / 提交者信息（发布人视角） */}
        {task.claimed_by_name && (
          <span className="flex items-center gap-1">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            <span className={task.status === 'review' || task.status === 'completed' ? "text-emerald-600 font-medium" : ""}>
              {task.status === 'review' ? `提交者：${task.claimed_by_name}` : 
               task.status === 'completed' ? `完成者：${task.claimed_by_name}` :
               `领取者：${task.claimed_by_name}`}
            </span>
          </span>
        )}
        
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {dayjs(task.created_at).format('MM-DD HH:mm')}
        </span>

        {/* 倒计时 */}
        <span className={`font-medium flex items-center gap-1 ${countdownClass}`}>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {countdown.text}
        </span>
      </div>

      {/* 标签展示 */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {tags.map((tag, idx) => (
            typeof tag === 'object' 
              ? <TagBadge key={idx} name={tag.name} color={tag.color} small />
              : <TagBadge key={idx} name={tag} small />
          ))}
        </div>
      )}

      {/* 退回原因提示 */}
      {task.status === 'returned' && task.reject_reason && (
        <div className="mb-3 p-2 bg-orange-50 border border-orange-200 rounded-lg">
          <p className="text-xs text-orange-600 font-medium">退回原因：{task.reject_reason}</p>
        </div>
      )}

      {/* 前置任务信息（学员端显示） */}
      {task.prerequisites && task.prerequisites.length > 0 && (
        <div className="mb-3 p-2 bg-gray-50 rounded-lg">
          <p className="text-xs text-gray-500 font-medium mb-1">前置任务：</p>
          {task.prerequisites.map(pre => (
            <div key={pre.id} className="flex items-center gap-1 text-xs mt-0.5">
              <span className={`w-1.5 h-1.5 rounded-full ${pre.status === 'completed' ? 'bg-green-500' : 'bg-orange-400'}`} />
              <span className={`${pre.status === 'completed' ? 'text-green-600 line-through' : 'text-gray-700'}`}>
                {pre.title}
              </span>
              <span className={`text-[10px] px-1.5 py-px rounded ${pre.status === 'completed' ? 'bg-green-100 text-green-600' : 'bg-orange-100 text-orange-600'}`}>
                {pre.status === 'completed' ? '已完成' : '未完成'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 操作按钮区 */}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100/60">
        {/* 导师端：审核按钮 */}
        {user.role !== 'student' && task.status === 'review' && (
          <>
            <button onClick={() => onApprove?.(task.id)} className="btn btn-success text-xs py-1.5 px-3">
              通过
            </button>
            <button onClick={() => onReject?.(task.id)} className="btn btn-warning text-xs py-1.5 px-3">
              退回
            </button>
          </>
        )}

        {/* 学员端：提交完成按钮 */}
        {user.role === 'student' && ['pending', 'in_progress', 'returned'].includes(task.status) && (
          <button
            onClick={() => onComplete?.(task.id)}
            disabled={task.hasIncompletePrerequisites}
            className={`btn text-xs py-1.5 px-3 ${
              task.hasIncompletePrerequisites
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'btn-primary'
            }`}
            title={
              task.hasIncompletePrerequisites
                ? `请先完成前置任务：${task.incompletePrereqNames}`
                : '提交完成'
            }
          >
            {task.hasIncompletePrerequisites ? '无法提交' : '提交完成'}
          </button>
        )}

        {/* 任务广场：领取按钮 */}
        {onClaim && !task.claimed_by && (
          <button onClick={() => onClaim?.(task.id)} className="btn btn-primary text-xs py-1.5 px-3">
            领取任务
          </button>
        )}

        {/* 已领取标识 */}
        {task.claimed_by && onClaim && (
          <span className="text-xs text-gray-500 bg-gray-100 px-3 py-1.5 rounded-lg">
            已被{task.claimed_by_name}领取
          </span>
        )}
      </div>
    </div>
  )
})

export default TaskCard
