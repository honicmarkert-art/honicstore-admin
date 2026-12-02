import { DOCUMENT_TABS, SectionTabs } from '@/components/section-tabs'

export const dynamic = 'force-dynamic'

export default function AgreementsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={DOCUMENT_TABS} label="Documents" />
      {children}
    </>
  )
}