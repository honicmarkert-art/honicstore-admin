"use client"

/** Your account (staff and owners): change your own admin password. */
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Btn, Card, Field, Notice, PageHeader, input, send } from '@/components/kit'
import { useRole } from '@/components/role'
import { roleLabel } from '@/lib/roles'

export default function AccountPage() {
  const role = useRole()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const mismatch = !!again && next !== again
  const weak = !!next && (next.length < 10 || !/[A-Za-z]/.test(next) || !/\d/.test(next))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mismatch || weak) return
    setBusy(true); setMsg(null)
    try {
      await send('/api/account/password', 'POST', { current, next })
      setCurrent(''); setNext(''); setAgain('')
      setMsg({ tone: 'ok', text: 'Password changed. Use the new one next time you sign in.' })
    } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not change the password' }) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title="Your account" text={`You are signed in as ${roleLabel(role).toLowerCase()}.`} />
      <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Change password</span>} className="max-w-xl">
        <form onSubmit={save} className="space-y-4">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <Field label="Current password">
            <input className={input} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
          <Field label="New password" hint={<span className={weak ? 'text-red-600' : ''}>At least 10 characters, with letters and numbers.</span>}>
            <input className={input} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={10} maxLength={72} aria-invalid={weak} />
          </Field>
          <Field label="New password again" hint={mismatch ? <span className="text-red-600">The two new passwords are not the same.</span> : undefined}>
            <input className={input} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required aria-invalid={mismatch} />
          </Field>
          <p className="text-xs text-slate-500">This is also the password for this email on the Honic Market shop. Two-step verification stays as it is.</p>
          <Btn type="submit" variant="primary" busy={busy} disabled={!current || !next || !again || mismatch || weak}>Change password</Btn>
        </form>
      </Card>
    </>
  )
}
