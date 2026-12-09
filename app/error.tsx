'use client'

/** Shown when an admin page crashes: reports it to Sentry and offers a retry. */
import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error) }, [error])
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-bold text-slate-900">This page didn&apos;t load</h1>
      <p className="mt-2 text-sm text-slate-600">The error was reported. Try again; if it keeps happening, tell the developer the reference below.</p>
      <button onClick={() => reset()} className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Try again</button>
      {error.digest ? <p className="mt-4 text-xs text-slate-400">Error reference: {error.digest}</p> : null}
    </div>
  )
}
