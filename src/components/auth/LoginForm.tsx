'use client'

import { AlertCircle, GanttChart, Loader2, Lock, ShieldAlert, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

type LoginErrorKind = 'unauthorized' | 'rate_limited' | 'general'

interface LoginErrorState {
  kind: LoginErrorKind
  message: string
}

function extractApiError(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const errVal = (payload as Record<string, unknown>).error
    if (typeof errVal === 'string' && errVal.trim().length > 0) {
      return errVal
    }
  }
  return fallback
}

export function LoginForm() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorState, setErrorState] = useState<LoginErrorState | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedUser = username.trim()
    if (!trimmedUser || !password) {
      setErrorState({
        kind: 'general',
        message: '请输入账号和密码',
      })
      return
    }

    setSubmitting(true)
    setErrorState(null)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: trimmedUser,
          password,
        }),
      })

      let payload: unknown = null
      try {
        payload = (await response.json()) as unknown
      } catch {
        payload = null
      }

      if (response.ok) {
        router.replace('/')
        router.refresh()
        return
      }

      if (response.status === 429) {
        setErrorState({
          kind: 'rate_limited',
          message: extractApiError(payload, '登录尝试过多，请 15 分钟后再试'),
        })
        return
      }

      if (response.status === 401) {
        setErrorState({
          kind: 'unauthorized',
          message: extractApiError(payload, '账号或密码错误'),
        })
        return
      }

      setErrorState({
        kind: 'general',
        message: extractApiError(payload, `登录失败（HTTP ${response.status}）`),
      })
    } catch {
      setErrorState({
        kind: 'general',
        message: '网络请求异常，请检查服务连接后重试',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
      <div className="flex flex-col items-center text-center space-y-2.5">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
          <GanttChart className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">个人 PDCA 甘特图工作台</h1>
          <p className="text-xs text-slate-500">
            时间轴计划（Plan）· 实际执行（Do）· 偏差复盘（Check &amp; Act）
          </p>
        </div>
      </div>

      {errorState && (
        <div
          role="alert"
          className={
            errorState.kind === 'rate_limited'
              ? 'rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 flex items-start gap-2.5'
              : 'rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800 flex items-start gap-2.5'
          }
        >
          {errorState.kind === 'rate_limited' ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <div className="font-semibold">
              {errorState.kind === 'rate_limited'
                ? '安全限流锁定（429）'
                : errorState.kind === 'unauthorized'
                  ? '身份验证未通过（401）'
                  : '登录异常'}
            </div>
            <div>{errorState.message}</div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="login-username"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            登录账号
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入配置文件中的账号"
              disabled={submitting}
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50/60 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            登录密码
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入登录密码"
              disabled={submitting}
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50/60 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold rounded-xl shadow-sm transition flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>正在验证身份...</span>
            </>
          ) : (
            <span>登录工作台</span>
          )}
        </button>
      </form>

      <p className="text-[11px] text-center text-slate-400">
        账号由服务端配置文件集中托管 · 数据按登录账号隔离存储
      </p>
    </div>
  )
}

export default LoginForm
