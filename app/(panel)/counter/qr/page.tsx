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

export default function QrPosterPage() {
  const [svg, setSvg] = useState('')
  useEffect(() => { QRCode.toString(URL_, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f172a', light: '#ffffff' } }).then(setSvg).catch(() => setSvg('')) }, [])

  return (
    <>
      <style>{`@media print {
        body * { visibility: hidden !important; }
        #poster, #poster * { visibility: visible !important; }
        #poster { position: fixed; inset: 0; margin: 0; border: 0; box-shadow: none; }
        @page { size: A4 portrait; margin: 12mm; }
      }`}</style>
      <PageHeader title="QR poster" text="Print it and put it at the entrance and on the shelves. Customers scan it, pick their items, and their order shows on the counter page.">
        <Btn variant="primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Btn>
      </PageHeader>
      <CounterTabs />
      <div id="poster" className="mx-auto flex max-w-[560px] flex-col items-center rounded-3xl border border-slate-200 bg-white px-8 py-10 text-center text-slate-900 shadow-sm">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-orange-600">Honic Company Store</p>
        <h1 className="mt-3 text-4xl font-black leading-tight tracking-tight">Vifaa vya DIY: agiza kwa simu</h1>
        <p className="mt-1 text-2xl font-bold text-slate-600">DIY components: order with your phone</p>
        <div className="mt-6 w-full max-w-[320px] rounded-2xl border-4 border-slate-900 p-3" aria-label={`QR code for ${URL_}`}
          dangerouslySetInnerHTML={{ __html: svg }} />
        <ol className="mt-6 space-y-2 text-left text-lg">
          <li><b>1.</b> Scan · Skani msimbo huu</li>
          <li><b>2.</b> Pick your components, or snap your parts list · Chagua vifaa, au piga picha orodha yako</li>
          <li><b>3.</b> Send to the counter · Tuma kaunta</li>
          <li><b>4.</b> Pay by phone or at the counter · Lipa kwa simu au kaunta</li>
        </ol>
        <p className="mt-6 text-sm text-slate-500">No camera? Open <b className="text-slate-800">{URL_.replace(/^https?:\/\//, '')}</b></p>
      </div>
    </>
  )
}
