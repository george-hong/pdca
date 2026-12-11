import { redirect } from 'next/navigation'
import { WorkspaceApp } from '@/components/WorkspaceApp'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const user = await getSessionUser()
  if (!user) {
    redirect('/login')
  }

  return <WorkspaceApp username={user.username} />
}
