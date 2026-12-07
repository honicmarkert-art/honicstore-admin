"use client"

/** QR poster for the DIY components counter: customers scan it to order on their phone (/store on the website). Print it A4. */
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { Btn, PageHeader } from '@/components/kit'
import { CounterTabs } from '@/components/counter-tabs'

// the printed poster must always point at the live shop (a local test address would be useless on paper)
const ENV_SITE = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
const SITE = /^https:\/\//.test(ENV_SITE) && !/localhost|127\.0\.0\.1|vercel\.app/.test(ENV_SITE) ? ENV_SITE : 'https://honiccompanystore.com'
const URL_ = `${SITE}/store`

const STEPS = [
  { sw: 'Skani msimbo huu', en: 'Scan this code' },
  { sw: 'Chagua vifaa, au piga picha orodha yako', en: 'Pick your components, or snap your parts list' },
  { sw: 'Tuma kaunta', en: 'Send to the counter' },
  { sw: 'Lipa kwa simu au keshi', en: 'Pay by phone or at the counter' },
]

export default function QrPosterPage() {
  const [svg, setSvg] = useState('')
  useEffect(() => { QRCode.toString(URL_, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0f172a', light: '#ffffff' } }).then(setSvg).catch(() => setSvg('')) }, [])

  return (
    <>
      <style>{`
        #poster, #poster * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          body * { visibility: hidden !important; }
          #poster, #poster * { visibility: visible !important; }
          #poster { position: fixed; inset: 0; margin: 0; max-width: none; min-height: 100vh; border: 0; border-radius: 0; box-shadow: none; }
          #poster footer { margin-top: auto; }
          @page { size: A4 portrait; margin: 0; }
        }`}</style>
      <PageHeader title="QR poster" text="Print it and put it at the entrance and on the shelves. Customers scan it, pick their items, and their order shows on the counter page.">
        <Btn variant="primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Btn>
      </PageHeader>
      <CounterTabs />

      <div id="poster" className="mx-auto flex max-w-[600px] flex-col overflow-hidden rounded-3xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-200">
        {/* Company bar: name on the left */}
        <header className="flex items-center justify-between gap-4 bg-slate-950 px-7 py-5 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-lg shadow-orange-500/20"><img src="/brand/honic-mark.png" alt="" width={159} height={132} className="h-full w-full shrink-0 object-contain" /></span>
            <div className="text-left leading-tight">
              <p className="text-xl font-black tracking-tight">Honic Company Limited</p>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">Honic Market</p>
            </div>
          </div>
          <span className="hidden rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white/90 ring-1 ring-white/20 sm:inline">DIY · Vifaa</span>
        </header>

        {/* Headline */}
        <div className="relative bg-gradient-to-br from-orange-500 via-orange-500 to-rose-500 px-7 pb-24 pt-7 text-white">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-white/80">Duka la Honic · In-store ordering</p>
          <h1 className="mt-2 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl print:text-6xl">Vifaa vya DIY,<br />agiza kwa simu.</h1>
          <p className="mt-2 text-lg font-semibold text-white/90 print:text-2xl">DIY components: order with your phone.</p>
        </div>

        {/* QR card, overlapping the headline */}
        <div className="relative z-10 -mt-16 flex justify-center px-7">
          <div className="rounded-3xl bg-white p-4 shadow-xl ring-1 ring-slate-200">
            <div className="h-[230px] w-[230px] sm:h-[260px] sm:w-[260px] print:h-[330px] print:w-[330px] [&>svg]:h-full [&>svg]:w-full" aria-label={`QR code for ${URL_}`}
              dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-3 text-center text-xs font-bold uppercase tracking-[0.2em] text-orange-600">Skani hapa · Scan here</p>
          </div>
        </div>

        {/* Steps */}
        <ol className="grid grid-cols-1 gap-3 px-7 pt-7 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={i} className="flex items-start gap-3 rounded-2xl bg-slate-50 p-3.5 text-left ring-1 ring-slate-200">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-950 text-sm font-black text-white">{i + 1}</span>
              <span className="leading-snug">
                <span className="block text-base font-bold print:text-lg">{s.sw}</span>
                <span className="block text-sm text-slate-500">{s.en}</span>
              </span>
            </li>
          ))}
        </ol>

        {/* Footer */}
        <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-7 py-4 text-sm">
          <span className="font-semibold text-slate-700">Honic Company Limited</span>
          <span className="text-slate-500">No camera? Open <b className="text-slate-900">{URL_.replace(/^https?:\/\//, '')}</b></span>
        </footer>
      </div>
    </>
  )
}
