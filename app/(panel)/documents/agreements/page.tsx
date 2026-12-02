import { redirect } from "next/navigation"

/** Common mistaken URL — agreements are listed under Documents with kind=agreement. */
export default function DocumentsAgreementsRedirect() {
  redirect("/documents?kind=agreement")
}