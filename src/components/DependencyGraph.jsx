/**
 * AICamp Minitask空间 - 任务依赖图组件
 * 
 * 功能：
 * - 以树形结构展示任务的前置和后置依赖关系
 * - 不同状态用不同颜色标识
 * - 支持点击节点查看任务详情
 */

import React from 'react'

/**
 * 状态颜色映射
 */
const STATUS_COLORS = {
  pending: '#94a3b8',
  in_progress: '#f59e0b',
  review: '#8b5cf6',
  completed: '#10b981',
  returned: '#f97316',
  expired: '#ef4444'
}

/**
 * 状态标签中文映射
 */
const STATUS_LABELS = {
  pending: '未开始', in_progress: '进行中', review: '待审核',
  completed: '已完成', returned: '已退回', expired: '已逾期'
}

/**
 * DependencyNode 单个依赖树节点
 */
function DependencyNode({ task, depth = 0, isLast = false, onClick }) {
  if (!task) return null

  const color = STATUS_COLORS[task.status] || STATUS_COLORS.pending

  return (
    <div className="flex items-start gap-1">
      {/* 连接线 */}
      {depth > 0 && (
        <div className="flex flex-col items-center flex-shrink-0 pt-2" style={{ width: `${depth * 24}px` }}>
          <div className="w-px h-4 bg-gray-300" />
          <div className={`w-3 h-px bg-gray-300 ${isLast ? '' : 'rounded-r'}`} />
        </div>
      )}

      {/* 节点内容 */}
      <div
        onClick={() => onClick?.(task.id)}
        className={`flex items-center gap-2 px-3 py-2 rounded-xl cursor-pointer hover:bg-white/80 transition-colors duration-200 border ${
          depth === 0 ? 'bg-indigo-50 border-indigo-200 ring-2 ring-indigo-100' : 'bg-white border-gray-200'
        }`}
        style={{ minWidth: '180px' }}
      >
        {/* 状态圆点 */}
        <span
          className="w-3 h-3 rounded-full flex-shrink-0"
          style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}40` }}
        />

        {/* 任务信息 */}
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-700 truncate">{task.title}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className="text-[10px] font-medium"
              style={{ color }}
            >
              {STATUS_LABELS[task.status] || task.status}
            </span>
            {task.publisher_name && (
              <span className="text-[10px] text-gray-400">· {task.publisher_name}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * DependencyGraph 依赖图主组件
 * 
 * @param {Object} data - 依赖图数据（包含current, prerequisites, dependents）
 * @param {function} onTaskClick - 点击节点回调
 */
export default function DependencyGraph({ data, onTaskClick }) {
  if (!data || !data.current) {
    return (
      <div className="text-center py-8 text-gray-400">
        <p>暂无依赖数据</p>
      </div>
    )
  }

  /**
   * 递归渲染依赖树
   * 
   * @param {Array} deps - 依赖列表
   * @param {number} baseDepth - 基础深度
   */
  const renderTree = (deps, baseDepth = 0) => {
    if (!deps || deps.length === 0) {
      return (
        <p className="text-sm text-gray-400 pl-12 py-2">无</p>
      )
    }

    return (
      <div className="ml-4">
        {deps.map((dep, idx) => (
          <div key={dep.dependent_id || dep.prerequisite_id}>
            <DependencyNode
              task={dep}
              depth={baseDepth + (dep.depth || 0)}
              isLast={idx === deps.length - 1}
              onClick={onTaskClick}
            />
            {/* 递归渲染子级 */}
            {dep.children && dep.children.length > 0 && renderTree(dep.children, baseDepth + 1)}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-6 p-4">
      {/* 当前任务（中心） */}
      <div className="mb-6">
        <p className="text-sm font-semibold text-indigo-600 mb-2">当前任务</p>
        <DependencyNode task={data.current} onClick={onTaskClick} />
      </div>

      {/* 前置任务（上游） */}
      <div>
        <p className="text-sm font-semibold text-orange-500 mb-2 flex items-center gap-1">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
          </svg>
          前置依赖 ({data.prerequisites?.length || 0})
        </p>
        {renderTree(data.prerequisites)}
      </div>

      {/* 后置任务（下游） */}
      <div>
        <p className="text-sm font-semibold text-green-500 mb-2 flex items-center gap-1">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
          被以下任务依赖 ({data.dependents?.length || 0})
        </p>
        {renderTree(data.dependents)}
      </div>

      {/* 图例说明 */}
      <div className="pt-4 border-t border-gray-100">
        <p className="text-xs text-gray-400 font-medium mb-2">图例</p>
        <div className="flex flex-wrap gap-3">
          {Object.entries(STATUS_LABELS).map(([key, label]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[key] }} />
              <span className="text-[11px] text-gray-500">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
