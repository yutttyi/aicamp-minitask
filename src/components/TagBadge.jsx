/**
 * AICamp Minitask空间 - 标签胶囊组件
 * 
 * 用于在任务卡片上显示任务标签
 * 支持不同颜色和分类的展示
 */

import React from 'react'

/**
 * TagBadge 单个标签组件
 * 
 * @param {string} name - 标签名称
 * @param {string} color - 标签颜色（十六进制）
 * @param {boolean} small - 是否小尺寸
 */
export default function TagBadge({ name, color = '#6366f1', small = false }) {
  if (!name) return null

  return (
    <span
      className={`tag-capsule ${small ? 'text-[10px] px-1.5 py-0.5' : ''}`}
      style={{
        backgroundColor: `${color}18`,
        color: color,
        border: `1px solid ${color}30`
      }}
    >
      {name}
    </span>
  )
}

/**
 * TagGroup 标签分组组件
 * 
 * 按分类（技术方向/任务类型/难度/辅助标签）分组显示标签
 */
export function TagGroup({ tags, allTags, compact = false }) {
  if (!tags || tags.length === 0) return null

  // 构建ID到标签对象的映射
  const tagMap = {}
  if (allTags) {
    allTags.forEach(t => { tagMap[t.id] = t })
  }

  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? '' : 'mt-3'}`}>
      {tags.map(tagId => {
        // 支持传入对象或ID
        const tagObj = typeof tagId === 'object' ? tagId : (tagMap[tagId] || { name: tagId, color: '#94a3b8' })
        return <TagBadge key={tagObj.id || tagId} name={tagObj.name} color={tagObj.color} small={compact} />
      })}
    </div>
  )
}
