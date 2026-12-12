'use client'

import { Copy, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

export interface ClipboardLike {
  writeText?: (text: string) => Promise<void>
}

export interface FallbackCopyTarget {
  focus?: () => void
  select: () => void
}

export interface CopyTextOptions {
  clipboard?: ClipboardLike | null
  fallbackElement?: FallbackCopyTarget | null
  execCopy?: () => boolean
}

export async function copyTextWithFallback(
  text: string,
  options?: CopyTextOptions
): Promise<boolean> {
  const clipboard =
    options?.clipboard !== undefined
      ? options.clipboard
      : typeof navigator !== 'undefined'
        ? navigator.clipboard
        : null

  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Fall through to textarea + document.execCommand('copy') fallback
    }
  }

  try {
    if (options?.fallbackElement) {
      options.fallbackElement.focus?.()
      options.fallbackElement.select()
    }
    const execCopy =
      options?.execCopy ??
      (() =>
        typeof document !== 'undefined' && typeof document.execCommand === 'function'
          ? document.execCommand('copy')
          : false)
    return Boolean(execCopy())
  } catch {
    return false
  }
}

export interface ReportModalProps {
  open: boolean
  markdown: string
  onClose: () => void
  onToast: (message: string) => void
}

export function ReportModal({ open, markdown, onClose, onToast }: ReportModalProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) {
    return null
  }

  const handleCopy = async () => {
    const copied = await copyTextWithFallback(markdown, {
      fallbackElement: textareaRef.current,
    })
    onToast(copied ? 'Markdown 报告已复制' : '复制失败，请手动全选复制')
  }

  return (
    <div
      id="report-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-xl space-y-4 max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 id="report-modal-title" className="text-base font-bold text-slate-900">
            PDCA 工作总结报告（Markdown）
          </h3>
          <button
            id="close-report-btn"
            type="button"
            onClick={onClose}
            aria-label="关闭报告弹窗"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <textarea
          id="report-content"
          ref={textareaRef}
          readOnly
          value={markdown}
          className="flex-1 min-h-[280px] w-full p-3 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            id="copy-report-btn"
            type="button"
            onClick={() => {
              void handleCopy()
            }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-xl transition flex items-center gap-1.5"
          >
            <Copy className="w-4 h-4" />
            <span>复制 Markdown</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default ReportModal
