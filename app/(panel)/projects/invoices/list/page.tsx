import { redirect } from 'next/navigation'

/** Old list address: every document is now on the one Documents page. */
export default function OldListPage() {
  redirect('/documents?kind=invoice&scope=project')
}
