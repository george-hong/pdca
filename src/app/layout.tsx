import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '个人 PDCA 甘特图工作台',
  description: '时间轴计划（Plan）· 实际执行（Do）· 偏差复盘（Check & Act）',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  )
}
