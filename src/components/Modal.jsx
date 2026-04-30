/**
 * AICamp Minitask空间 - 通用模态框组件
 * 
 * 功能：
 * - 统一的弹窗样式（毛玻璃效果）
 * - 点击遮罩层关闭
 * - ESC键关闭
 * - 支持自定义标题、内容、底部按钮
 */

import React, { useEffect, useRef } from 'react'

/**
 * Modal 模态框组件
 * 
 * @param {boolean} isOpen - 控制显示/隐藏
 * @param {function} onClose - 关闭回调
 * @param {string} title - 标题
 * @param {ReactNode} children - 内容
 * @param {string} size - 尺寸 (sm/md/lg/xl)
 * @param {boolean} showCloseButton - 是否显示关闭按钮
 */
export default function Modal({ isOpen, onClose, title, children, size = 'md', showCloseButton = true }) {
  const modalRef = useRef(null)
  const overlayRef = useRef(null)

  // ESC键关闭
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && isOpen) onClose()
    }
    document.addEventListener('keydown', handleEsc)
    return () => document.removeEventListener('keydown', handleEsc)
  }, [isOpen, onClose])

  // 打开时禁止背景滚动
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [isOpen])

  if (!isOpen) return null

  // 尺寸映射
  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-[90vw] max-h-[90vh]'
  }

  /** 点击遮罩背景关闭弹窗 */
  function handleOverlayClick(e) {
    if (e.target === overlayRef.current) {
      onClose()
    }
  }

  return (
    <div ref={overlayRef} className="modal-overlay" onClick={handleOverlayClick}>
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className={`glass-card-strong rounded-3xl w-full ${sizeClasses[size]} max-h-[85vh] flex flex-col animate-slide-up`}
      >
        {/* 头部 */}
        {(title || showCloseButton) && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            {title && <h2 className="text-lg font-bold text-gray-800">{title}</h2>}
            {showCloseButton && (
              <button
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        )}

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {children}
        </div>
      </div>
    </div>
  )
}

/**
 * ConfirmModal 确认对话框
 * 
 * 用于删除等需要用户二次确认的操作
 */
export function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmText = '确认', cancelText = '取消', variant = 'danger' }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title || '确认操作'} size="sm">
      <p className="text-gray-600 mb-6">{message || '确定要执行此操作吗？'}</p>
      <div className="flex gap-3 justify-end">
        <button onClick={onClose} className="btn btn-secondary">
          {cancelText}
        </button>
        <button
          onClick={() => { onConfirm(); onClose(); }}
          className={`btn ${variant === 'danger' ? 'btn-danger' : variant === 'success' ? 'btn-success' : 'btn-primary'}`}
        >
          {confirmText}
        </button>
      </div>
    </Modal>
  )
}
