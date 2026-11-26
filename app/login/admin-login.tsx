"use client"

/**
 * Admin sign-in: password -> two-step verification (set up an authenticator app the first time,
 * then a 6-digit code every time). All checks happen on the server; this page only collects input.
 */
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { KeyRound, Loader2, Lock, ShieldCheck, Smartphone } from 'lucide-react'

type Step = 'loading' | 'password' | 'enroll' | 'verify'

const input = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-100'
const REASONS: Record<string, string> = {
  idle: 'You were signed out after 30 minutes without activity.',
  expired: 'Your session ended. Please sign in again.',
  denied: 'This account cannot use the admin area.',
  network: 'Admin access is not allowed from this network.',
}

export function AdminLogin() {
  const router = useRouter()
  const sp = useSearchParams()
  // only paths inside this app (blocks //host and /\host, which browsers treat as other sites)
  const next = (() => { const n = sp.get('next') || '/'; return /^\/(?![/\\])[A-Za-z0-9/_\-?=&%.]*$/.test(n) && !n.startsWith('/login') ? n : '/' })()
  const [step, setStep] = useState<Step>('loading')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [factorId, setFactorId] = useState('')
  const [qr, setQr] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(sp.get('reason') ? REASONS[sp.get('reason')!] || null : null)

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || 'Something went wrong')
    return d
  }

  const startEnroll = async () => {
    const d = await post('/api/auth/mfa', { action: 'enroll' })
    setFactorId(d.factorId); setQr(d.qr); setSecret(d.secret); setStep('enroll')
  }

  // already part-way signed in? continue where we left off
  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' }).then(async (r) => {
      const d = await r.json().catch(() => ({}))
      if (cancelled) return
      if (d.status === 'ok') router.replace(next)
      else if (d.status === 'mfa_verify' && d.factorId) { setFactorId(d.factorId); setStep('verify') }
      else if (d.status === 'mfa_enroll') startEnroll().catch(() => setStep('password'))
      else setStep('password')
    }).catch(() => setStep('password'))
    return () => { cancelled = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, on open

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true)
    try {
      const d = await post('/api/auth/login', { email, password })
      setPassword('')
      if (d.next === 'done') return router.replace(next)
      if (d.next === 'verify') { setFactorId(d.factorId); setStep('verify') }
      else await startEnroll()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not sign in') } finally { setBusy(false) }
  }

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true)
    try {
      await post('/api/auth/mfa', { action: 'verify', factorId, code: code.replace(/\s/g, '') })
      router.replace(next)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not verify'); setCode('') } finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(249,115,22,0.18),transparent)]" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-xl font-black text-white shadow-lg">H</span>
          <span className="leading-tight"><span className="block text-lg font-black text-white">Honic</span><span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-orange-300">Admin</span></span>
        </div>
        <div className="rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
          {step === 'loading' && <div className="flex justify-center py-10"><Loader2 className="h-7 w-7 animate-spin text-slate-400" /></div>}

          {step === 'password' && (
            <form onSubmit={submitPassword} className="space-y-4">
              <div><h1 className="flex items-center gap-2 text-xl font-black text-slate-900"><Lock className="h-5 w-5 text-orange-500" /> Admin sign in</h1><p className="mt-1 text-sm text-slate-500">For Honic staff only. Every sign-in is recorded.</p></div>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Email</span><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></label>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Password</span><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} /></label>
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue</button>
            </form>
          )}

          {step === 'enroll' && (
            <form onSubmit={submitCode} className="space-y-4">
              <div><h1 className="flex items-center gap-2 text-xl font-black text-slate-900"><Smartphone className="h-5 w-5 text-orange-500" /> Set up two-step sign-in</h1><p className="mt-1 text-sm text-slate-500">Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy). You do this once.</p></div>
              {qr && <div className="flex justify-center rounded-2xl bg-slate-50 p-4">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={qr} alt="QR code for your authenticator app" width={190} height={190} className="h-[190px] w-[190px]" /></div>}
              {secret && <p className="text-center text-xs text-slate-500">Can&apos;t scan? Enter this key: <span className="select-all break-all font-mono font-semibold text-slate-800">{secret}</span></p>}
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">6-digit code from the app</span><input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className={`${input} text-center text-xl font-bold tracking-[0.4em]`} /></label>
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button disabled={busy || code.length !== 6} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Turn on and sign in</button>
            </form>
          )}

          {step === 'verify' && (
            <form onSubmit={submitCode} className="space-y-4">
              <div><h1 className="flex items-center gap-2 text-xl font-black text-slate-900"><KeyRound className="h-5 w-5 text-orange-500" /> Enter your code</h1><p className="mt-1 text-sm text-slate-500">Open your authenticator app and type the 6-digit code for Honic Admin.</p></div>
              <input inputMode="numeric" autoComplete="one-time-code" autoFocus pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="6-digit code" className={`${input} text-center text-2xl font-bold tracking-[0.5em]`} />
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button disabled={busy || code.length !== 6} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in</button>
              <button type="button" onClick={async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); setStep('password'); setCode('') }} className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-700">Use another account</button>
            </form>
          )}
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-400"><ShieldCheck className="h-3.5 w-3.5" /> Protected: two-step sign-in, recorded access, automatic sign-out.</p>
      </div>
    </div>
  )
}
