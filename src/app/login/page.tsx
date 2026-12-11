import { redirect } from 'next/navigation'
import { LoginForm } from '@/components/auth/LoginForm'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function LoginPage() {
  const user = await getSessionUser()
  if (user) {
    redirect('/')
  }

  return (
    <main className="flex-1 min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <LoginForm />
    </main>
  )
}
