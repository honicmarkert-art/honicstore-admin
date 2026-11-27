import { redirect } from 'next/navigation'

/** Old address: categories and usage now live on each project (Projects list and project page). */
export default function OldProjectsPage() {
  redirect('/projects/list')
}
