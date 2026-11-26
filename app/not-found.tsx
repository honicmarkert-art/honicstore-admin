import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="text-center">
        <p className="text-sm font-semibold text-orange-600">404</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight">Page not found</h1>
        <Link href="/" className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">Back to the dashboard</Link>
      </div>
    </main>
  )
}
