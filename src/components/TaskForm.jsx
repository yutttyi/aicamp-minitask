/**
 * AICamp Minitask空间 - 任务创建/编辑表单 (v2)
 * 
 * v2 更新：
 * - 字段扩展：任务名称、任务目标、任务背景、任务要求、交付物清单、备注(描述)
 * - "公开到任务广场"按钮移至第一行，更加醒目
 * - 指派对象和前置任务支持批量选择，带全选/反选按钮
 * - 支持附件上传
 */

import React, { useState, useEffect, useRef } from 'react'
import api from '@/api'

/** 标签分类配置 */
const TAG_CATEGORIES = [
  { key: 'tech', label: '技术方向', required: true },
  { key: 'type', label: '任务类型', required: true },
  { key: 'difficulty', label: '难度', required: true },
  { key: 'auxiliary', label: '辅助标签', required: false }
]

const TaskForm = React.memo(function TaskForm({ onSubmit, initialData = null, availableStudents = [], availableMentors = [], isAdmin = false, students, mentors, tags: externalTags, currentUser }) {
  // 兼容父组件传入的 students/mentors 参数名
  const resolvedStudents = (availableStudents && availableStudents.length > 0) ? availableStudents : (students || [])
  const resolvedMentors = (availableMentors && availableMentors.length > 0) ? availableMentors : (mentors || [])
  const [expanded, setExpanded] = useState(!initialData)
  const [loading, setLoading] = useState(false)
  const fileInputRef = useRef(null)

  // 表单字段状态 - v2扩展
  const [title, setTitle] = useState(initialData?.title || '')
  const [goal, setGoal] = useState(initialData?.goal || '')
  const [background, setBackground] = useState(initialData?.background || '')
  const [requirements, setRequirements] = useState(initialData?.requirements || '')
  const [deliverables, setDeliverables] = useState(
    Array.isArray(initialData?.deliverables) ? initialData.deliverables : []
  )
  const [description, setDescription] = useState(initialData?.description || '') // 备注

  // 指派和截止时间
  const [selectedAssignees, setSelectedAssignees] = useState(initialData?.assignee_ids || [])
  const [deadline, setDeadline] = useState(
    initialData?.deadline ? new Date(initialData.deadline).toISOString().slice(0, 16) : ''
  )

  // 标签和前置任务
  const [selectedTags, setSelectedTags] = useState(Array.isArray(initialData?.tags) ? initialData.tags : [])
  const [selectedPrerequisites, setSelectedPrerequisites] = useState([])
  
  // v2核心变更：公开到任务广场 - 默认值和位置调整
  const [isPublic, setIsPublic] = useState(initialData?.is_public === 1 || false)

  // v2新增：附件
  const [attachments, setAttachments] = useState(
    Array.isArray(initialData?.attachments) ? initialData.attachments : []
  )

  // 附件上传状态
  const [uploadStatus, setUploadStatus] = useState(null) // { message, type: 'success'|'error'|'info' }

  // 下拉数据
  const [allTags, setAllTags] = useState([]) 
  const [prerequisiteOptions, setPrerequisiteOptions] = useState([])
  const [tagsLoading, setTagsLoading] = useState(false)

  useEffect(() => {
    loadTags()
    // 同时也加载任务列表
    loadTasks()
  }, [])

  /** 加载标签数据 - 传入userId以获取私有+公开标签 */
  async function loadTags() {
    setTagsLoading(true)
    try {
      // 如果有当前用户，传入userId获取私有标签；否则只获取公开标签
      const userId = currentUser?.id || null
      const url = userId ? `/tags?userId=${userId}` : '/tags'
      const tagsRes = await api.get(url)
      if (Array.isArray(tagsRes) && tagsRes.length > 0) {
        setAllTags(tagsRes)
      } else if (externalTags && Array.isArray(externalTags) && externalTags.length > 0) {
        setAllTags(externalTags)
      } else {
        console.warn('TaskForm: 未找到任何标签数据')
      }
    } catch (err) {
      console.error('TaskForm: 加载标签失败:', err)
      if (externalTags && Array.isArray(externalTags) && externalTags.length > 0) {
        setAllTags(externalTags)
      }
    } finally {
      setTagsLoading(false)
    }
  }

  /** 当外部标签变化时同步更新 */
  useEffect(() => {
    if (externalTags && Array.isArray(externalTags) && externalTags.length > 0) {
      // 外部标签变化时直接覆盖，保持与父组件同步
      setAllTags(externalTags)
      console.log(`TaskForm: 外部标签同步更新 ${externalTags.length} 个`)
    }
  }, [externalTags])

  async function loadTasks() {
    try {
      const tasksRes = await api.get('/tasks')
      const taskList = Array.isArray(tasksRes) ? tasksRes : []
      setPrerequisiteOptions(taskList.filter(t => 
        t.status !== 'completed' && t.id !== initialData?.id
      ))
    } catch (err) {
      console.error('加载任务列表失败:', err)
    }
  }

  /** 处理表单提交 */
  const handleSubmit = (e) => {
    e.preventDefault()
    
    if (!title.trim()) return

    setLoading(true)

    const data = {
      title: title.trim(),
      goal,
      background,
      requirements,
      deliverables,
      description,
      assignee_ids: selectedAssignees,
      deadline: deadline || null,
      tags: selectedTags,
      prerequisites: selectedPrerequisites,
      is_public: isPublic,
      attachments
    }

    onSubmit(data).finally(() => setLoading(false))

    if (!initialData) {
      resetForm()
    }
  }

  /** 重置表单 */
  const resetForm = () => {
    setTitle('')
    setGoal('')
    setBackground('')
    setRequirements('')
    setDeliverables([])
    setDescription('')
    setSelectedAssignees([])
    setDeadline('')
    setSelectedTags([])
    setSelectedPrerequisites([])
    setIsPublic(false)
    setAttachments([])
    setExpanded(false)
  }

  /** 切换标签选中状态 */
  const toggleTag = (tagId) => {
    setSelectedTags(prev =>
      prev.includes(tagId) ? prev.filter(id => id !== tagId) : [...prev, tagId]
    )
  }

  /** 切换前置任务选中状态 */
  const togglePrerequisite = (taskId) => {
    setSelectedPrerequisites(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    )
  }

  /** 全选指派对象 */
  function selectAllAssignees() {
    const allIds = (isAdmin ? resolvedMentors : resolvedStudents).map(s => s.id)
    setSelectedAssignees(allIds)
  }

  /** 清空指派对象 */
  function clearAssignees() {
    setSelectedAssignees([])
  }

  /** 全选前置任务 */
  function selectAllPrereqs() {
    setSelectedPrerequisites(prerequisiteOptions.map(t => t.id))
  }

  /** 清空前置任务 */
  function clearPrereqs() {
    setSelectedPrerequisites([])
  }

  /** 处理文件上传 */
  function handleFileUpload(e) {
    const files = e.target.files
    if (!files.length) return
    
    const newAttachments = []
    let hasError = false
    
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      
      // 文件大小检查（最大10MB）
      if (file.size > 10 * 1024 * 1024) {
        setUploadStatus({ 
          message: `❌ "${file.name}" 超过10MB限制，已跳过`, 
          type: 'error' 
        })
        setTimeout(() => setUploadStatus(null), 3000)
        hasError = true
        continue
      }
      
      // 生成唯一文件名：时间戳_原始名
      const ext = file.name.split('.').pop()
      const safeName = `${Date.now()}_${Math.random().toString(36).slice(2,8)}.${ext}`
      
      newAttachments.push({
        originalName: file.name,
        path: safeName,
        size: file.size,
        type: file.type,
        // 实际上传由前端处理，这里先记录信息
        file: file
      })
    }
    
    if (newAttachments.length > 0) {
      setAttachments(prev => [...prev, ...newAttachments])
      
      // 显示上传成功提示
      const successMsg = newAttachments.length === 1 
        ? `✅ "${newAttachments[0].originalName}" 添加成功 (${(newAttachments[0].size / 1024).toFixed(1)}KB)`
        : `✅ 成功添加 ${newAttachments.length} 个附件`
      
      setUploadStatus({ message: successMsg, type: 'success' })
      setTimeout(() => setUploadStatus(null), 3000)
    }
    
    // 清空input以便再次选择同一文件
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  /** 移除附件 */
  function removeAttachment(index) {
    setAttachments(prev => prev.filter((_, i) => i !== index))
  }

  /** 添加交付物项 */
  function addDeliverableItem() {
    setDeliverables(prev => [...prev, ''])
  }

  /** 更新交付物项 */
  function updateDeliverable(index, value) {
    setDeliverables(prev => prev.map((item, i) => i === index ? value : item))
  }

  /** 删除交付物项 */
  function removeDeliverableItem(index) {
    setDeliverables(prev => prev.filter((_, i) => i !== index))
  }

  return (
    <div className="glass-card rounded-2xl overflow-hidden mb-4">
      {/* 折叠头部 */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-white/50 transition-colors"
      >
        <span className="font-semibold text-gray-800 flex items-center gap-2">
          <svg className={`w-5 h-5 text-indigo-500 transition-transform ${expanded ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          {initialData ? '编辑任务' : '发布新任务'}
        </span>
        
        {/* 已选信息预览 */}
        {!expanded && (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            {title && <span>{title.substring(0, 20)}...</span>}
            {selectedAssignees.length > 0 && <span>· {selectedAssignees.length}人</span>}
            {selectedTags.length > 0 && <span>· {selectedTags.length}个标签</span>}
            {isPublic && <span className="text-orange-500 font-medium">· 公开到任务广场</span>}
            {attachments.length > 0 && <span>· {attachments.length}个附件</span>}
          </div>
        )}
      </button>

      {/* 表单内容 */}
      {expanded && (
        <form onSubmit={handleSubmit} className="px-5 pb-5 space-y-5 animate-slide-down border-t border-gray-100/60">
          
          {/* ========== 第一行：公开到任务广场（最醒目）========== */}
          <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-yellow-50 rounded-xl p-4 border-2 border-dashed border-orange-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                id="isPublic"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-5 h-5 mt-0.5 rounded border-orange-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
              />
              <div className="flex-1">
                <span className="font-bold text-base text-orange-700 flex items-center gap-2">
                  🌐 公开到任务广场
                  <span className="text-[10px] font-normal bg-orange-200 text-orange-700 px-1.5 py-0.5 rounded-full">推荐</span>
                </span>
                <p className="text-sm text-orange-600/80 mt-1 leading-relaxed">
                  勾选后，所有导师和学员都可以在「任务广场」看到并主动领取此任务。
                  每个任务只能被一人领取。适合公开征集或共享型学习任务。
                </p>
              </div>
            </label>
          </div>

          {/* ========== 任务名称（必填）========== */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5">
              任务名称 <span className="text-red-400">*</span>
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="请输入简短的任务名称..."
              className="form-input"
              required
            />
          </div>

          {/* ========== 详细信息区域（目标/背景/要求）========== */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* 任务目标 */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                任务目标
              </label>
              <textarea
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="这个任务要达成什么目标？完成后学员能掌握什么？"
                rows={2}
                className="form-input resize-none"
              />
            </div>

            {/* 任务背景 */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                任务背景
              </label>
              <textarea
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                placeholder="为什么要做这个任务？背景上下文是什么？"
                rows={2}
                className="form-input resize-none"
              />
            </div>

            {/* 任务要求 */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                任务要求
              </label>
              <textarea
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="具体的完成标准和验收条件是什么？"
                rows={2}
                className="form-input resize-none"
              />
            </div>

            {/* 备注/补充说明 */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1.5">备注</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="其他补充信息或参考链接等（可选）"
                rows={2}
                className="form-input resize-none"
              />
            </div>
          </div>

          {/* ========== 交付物清单（动态增删）========== */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-bold text-green-700 flex items-center gap-1.5">
                ✅ 交付物清单
              </label>
              <button
                type="button"
                onClick={addDeliverableItem}
                className="text-xs text-green-600 hover:text-green-700 font-medium flex items-center gap-1 px-2 py-1 rounded-lg border border-green-200 hover:bg-green-50 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0 0h6m-6 0H6" /></svg>
                添加一项
              </button>
            </div>

            {deliverables.length === 0 ? (
              <p className="text-xs text-gray-400 py-2 italic">暂无交付物要求（可选添加）</p>
            ) : (
              <div className="space-y-2">
                {deliverables.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-5 h-5 flex-shrink-0 flex items-center justify-center text-xs font-medium text-green-500 bg-green-100 rounded">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={item}
                      onChange={(e) => updateDeliverable(idx, e.target.value)}
                      placeholder={`第${idx + 1}项交付物...`}
                      className="form-input flex-1 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeDeliverableItem(idx)}
                      className="text-red-400 hover:text-red-600 p-1"
                      title="删除此项"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ========== 指派对象 + 截止时间（带全选功能）========== */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* 指派给 - v2: 带全选/清空按钮 */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-bold text-gray-700">
                  指派给
                  <span className="font-normal text-gray-400 ml-1">（可多选）</span>
                </label>
                <div className="flex gap-1">
                  <button type="button" onClick={selectAllAssignees} className="text-[10px] text-indigo-500 hover:underline px-1.5 py-0.5 rounded bg-indigo-50">
                    全选
                  </button>
                  <button type="button" onClick={clearAssignees} className="text-[10px] text-gray-400 hover:underline px-1.5 py-0.5 rounded bg-gray-100">
                    清空
                  </button>
                </div>
              </div>
              
              {(isAdmin ? resolvedMentors : resolvedStudents).length > 0 ? (
                <>
                  <div className="border border-gray-200 rounded-lg max-h-32 overflow-y-auto">
                    {(isAdmin ? resolvedMentors : resolvedStudents).map(s => (
                      <label key={s.id} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0">
                        <input
                          type="checkbox"
                          checked={selectedAssignees.includes(s.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedAssignees(prev => [...prev, s.id])
                            } else {
                              setSelectedAssignees(prev => prev.filter(id => id !== s.id))
                            }
                          }}
                          className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-sm text-gray-700">{s.nickname}{isAdmin ? ` (${s.role === 'mentor' ? '导师' : '学员'})` : ''}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1">已选 {selectedAssignees.length} 人</p>
                </>
              ) : (
                <p className="text-sm text-gray-400 py-2">无可选择的{isAdmin ? '导师/学员' : '学员'}</p>
              )}
            </div>

            {/* 截止时间 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                截止时间
                <span className="font-normal text-gray-400 ml-1">（非必选）</span>
              </label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="form-input"
              />
            </div>
          </div>

          {/* ========== 标签选择（重要！按类别分组）========== */}
          <div className="bg-gradient-to-br from-violet-50/50 to-purple-50/30 rounded-xl p-4 border border-violet-200/50">
            <label className="block text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse"></span>
              🏷️ 任务标签
              <span className="text-xs font-normal text-gray-400">（请为每个分类至少选择1个）</span>
            </label>
            
            {allTags.length === 0 ? (
              <div className="text-center py-6 bg-white/50 rounded-lg border border-dashed border-gray-300">
                <p className="text-sm text-gray-500 mb-2">📭 暂无可用标签</p>
                <p className="text-xs text-gray-400">请联系管理员在「管理面板 → 新建标签」中添加</p>
              </div>
            ) : (
              <div className="space-y-4">
                {TAG_CATEGORIES.map(cat => {
                  const categoryTags = allTags.filter(t => t.category === cat.key)
                  if (categoryTags.length === 0) return null
                  
                  const selectedInCategory = categoryTags.filter(t => selectedTags.includes(t.id)).length
                  
                  return (
                    <div key={cat.key} className="bg-white/60 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-bold text-gray-600 uppercase tracking-wide flex items-center gap-1.5">
                          {cat.label}
                          {cat.required && (
                            <span className={`px-1.5 py-0.5 text-[10px] rounded-full font-medium ${
                              selectedInCategory > 0 
                                ? 'bg-green-100 text-green-700' 
                                : 'bg-red-100 text-red-600 animate-pulse'
                            }`}>
                              {selectedInCategory > 0 ? `✓ 已选${selectedInCategory}个` : '必选'}
                            </span>
                          )}
                        </p>
                        {categoryTags.length > 3 && (
                          <button
                            type="button"
                            onClick={() => {
                              const allIds = categoryTags.map(t => t.id)
                              const allSelected = allIds.every(id => selectedTags.includes(id))
                              if (allSelected) {
                                setSelectedTags(prev => prev.filter(id => !allIds.includes(id)))
                              } else {
                                setSelectedTags(prev => [...new Set([...prev, ...allIds])])
                              }
                            }}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                          >
                            {categoryTags.every(t => selectedTags.includes(t.id)) ? '取消全选' : '全选此类'}
                          </button>
                        )}
                      </div>
                      
                      <div className="flex flex-wrap gap-1.5">
                        {categoryTags.map(tag => {
                          const isSelected = selectedTags.includes(tag.id)
                          return (
                            <button
                              type="button"
                              key={tag.id}
                              onClick={() => toggleTag(tag.id)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 transform hover:scale-105 active:scale-95 ${
                                isSelected 
                                  ? 'shadow-md ring-2 ring-offset-1' 
                                  : 'opacity-70 hover:opacity-100 hover:shadow-sm'
                              }`}
                              style={{
                                backgroundColor: isSelected ? tag.color : '#f8fafc',
                                color: isSelected ? '#ffffff' : tag.color,
                                borderColor: tag.color,
                                '--tw-ring-color': tag.color,
                              }}
                            >
                              <span className="flex items-center gap-1">
                                {isSelected && <span>✓</span>}
                                {tag.name}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
                
                {/* 选中的标签汇总 */}
                {selectedTags.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-violet-200/50">
                    <p className="text-xs font-medium text-gray-600 mb-2">✨ 已选择的标签 ({selectedTags.length}个)：</p>
                    <div className="flex flex-wrap gap-1">
                      {selectedTags.map(tagId => {
                        const tag = allTags.find(t => t.id === tagId)
                        if (!tag) return null
                        return (
                          <span 
                            key={tagId} 
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-white shadow-sm"
                            style={{ backgroundColor: tag.color }}
                          >
                            {tag.name}
                            <button
                              type="button"
                              onClick={() => toggleTag(tagId)}
                              className="hover:bg-white/20 rounded-full w-3.5 h-3.5 flex items-center justify-center text-[10px]"
                            >
                              ×
                            </button>
                          </span>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ========== 前置任务（带全选功能）========== */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-bold text-gray-700">
                前置任务
                <span className="font-normal text-gray-400 ml-1">（非必选，表示完成此任务前需要先完成的任务）</span>
              </label>
              
              {prerequisiteOptions.length > 0 && (
                <div className="flex gap-1">
                  <button type="button" onClick={selectAllPrereqs} className="text-[10px] text-indigo-500 hover:underline px-1.5 py-0.5 rounded bg-indigo-50">
                    全选
                  </button>
                  <button type="button" onClick={clearPrereqs} className="text-[10px] text-gray-400 hover:underline px-1.5 py-0.5 rounded bg-gray-100">
                    清空
                  </button>
                </div>
              )}
            </div>

            {prerequisiteOptions.length > 0 ? (
              <div className="border border-gray-200 rounded-lg max-h-28 overflow-y-auto">
                {prerequisiteOptions.map(t => (
                  <label key={t.id} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0">
                    <input
                      type="checkbox"
                      checked={selectedPrerequisites.includes(t.id)}
                      onChange={() => togglePrerequisite(t.id)}
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm text-gray-700 truncate">{t.title}</span>
                    <span className={`text-[10px] px-1.5 py-px rounded ${
                      t.status === 'completed' ? 'bg-green-100 text-green-600' :
                      t.status === 'expired' ? 'bg-red-100 text-red-600' :
                      'bg-gray-100 text-gray-500'
                    }`}>
                      {{pending:'待处理', in_progress:'进行中', review:'待审核'}[t.status] || t.status}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 py-2">暂无可选的前置任务</p>
            )}

            {selectedPrerequisites.length > 0 && (
              <p className="text-[11px] text-gray-400 mt-1">已选 {selectedPrerequisites.length} 个前置任务 · 系统会自动检测循环依赖</p>
            )}
          </div>

          {/* ========== 附件上传（v2新增）========== */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2 flex items-center gap-1.5">
              📎 附件上传
            </label>
            
            {/* 上传状态提示 */}
            {uploadStatus && (
              <div className={`mb-3 px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2 animate-slide-down ${
                uploadStatus.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' :
                uploadStatus.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
                'bg-blue-50 text-blue-700 border border-blue-200'
              }`}>
                {uploadStatus.message}
              </div>
            )}
            
            <div className="border-2 border-dashed border-gray-300 rounded-xl p-4 hover:border-indigo-300 transition-colors">
              {/* 已上传的附件列表 */}
              {attachments.length > 0 && (
                <div className="mb-3 space-y-2">
                  {attachments.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <svg className="w-4 h-4 text-blue-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414 6.586M4 10h16m-8-8v16" /></svg>
                        <span className="text-sm text-gray-700 truncate">{file.originalName}</span>
                        <span className="text-[10px] text-gray-400 flex-shrink-0">{(file.size / 1024).toFixed(1)}KB</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeAttachment(idx)}
                        className="text-red-400 hover:text-red-600 flex-shrink-0"
                        title="删除"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* 上传按钮 */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer text-center py-3 border-t border-gray-200 hover:bg-gray-50 transition-colors"
              >
                <svg className="w-8 h-8 mx-auto text-gray-400 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 16v-8m0 0l-4 4m8 0V8m0 0l4 4M3 21v-2a4 4 0 014-4h14a4 4 0 014 4v2" />
                </svg>
                <p className="text-sm text-gray-500">点击或拖拽上传附件</p>
                <p className="text-[10px] text-gray-400">支持任意格式，单个文件最大10MB</p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileUpload}
                accept="*/*"
                className="hidden"
              />
            </div>
          </div>

          {/* ========== 操作按钮 ========== */}
          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={loading || !title.trim()} className="btn btn-primary flex-1 text-base py-3">
              {loading ? '提交中...' : (initialData ? '保存修改' : '🚀 发布任务')}
            </button>
            {!initialData && (
              <button type="button" onClick={resetForm} className="btn btn-secondary">
                清空
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
})

export default TaskForm

/** 批量操作栏（保持不变） */
export function BatchOperationBar({ selectedIds, onBatchAction }) {
  if (selectedIds.length === 0) return null

  return (
    <div className="glass-card rounded-xl px-4 py-3 mb-4 flex items-center justify-between animate-slide-up">
      <span className="text-sm text-gray-600">
        已选择 <strong className="text-indigo-600">{selectedIds.length}</strong> 个任务
      </span>
      <div className="flex gap-2">
        <button onClick={() => onBatchAction('extend_deadline')} className="btn btn-secondary text-xs py-1.5 px-3">
          批量延期
        </button>
        <button onClick={() => onBatchAction('reassign')} className="btn btn-secondary text-xs py-1.5 px-3">
          批量重分配
        </button>
      </div>
    </div>
  )
}
