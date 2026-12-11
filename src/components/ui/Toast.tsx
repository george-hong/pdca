'use client'

export interface ToastProps {
  message: string | null
}

export function Toast({ message }: ToastProps) {
  if (!message) {
    return null
  }

  return (
    <div
      id="toast"
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm shadow-lg transition"
    >
      {message}
    </div>
  )
}

export default Toast
