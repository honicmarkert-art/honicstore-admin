import { SETTINGS_TABS, SectionTabs } from '@/components/section-tabs'

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <><SectionTabs tabs={SETTINGS_TABS} label="Security and system" />{children}</>
}
