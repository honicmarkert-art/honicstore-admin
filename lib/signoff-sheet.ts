/** Printable project completion sign-off sheet (moved unchanged from the old invoice list). */
export function printSignOffSheet(names: string[]) {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  const rows = names
    .map(
      (name, i) =>
        `<tr>
          <td class="sn">${111 + i}</td>
          <td class="name">${escape(name)}</td>
          <td></td>
          <td></td>
          <td></td>
          <td></td>
        </tr>`
    )
    .join("")
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Project completion sign-off</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
  h1 { margin: 0; font-size: 16px; text-align: center; }
  p.sub { margin: 2px 0 10px; text-align: center; font-size: 11px; color: #334155; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #0f172a; padding: 6px 8px; font-size: 11px; }
  th { background: #0f172a; color: #fff; text-transform: uppercase; letter-spacing: 0.04em; }
  td { height: 28px; }
  td.sn { width: 36px; text-align: center; }
  td.name { width: 28%; }
</style>
</head>
<body>
<h1>HONIC COMPANY LIMITED</h1>
<p class="sub"><strong>BATCH 4</strong></p>
<p class="sub">Project Dashboard — Unhidden customers &nbsp;|&nbsp; ${new Date().toLocaleDateString("en-GB")} &nbsp;|&nbsp; Numbers start at 111</p>
<p class="sub"><strong>PROJECT COMPLETE / SEEN / CNFM / SIGNATURE</strong></p>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Customer name</th>
      <th>Project complete</th>
      <th>Seen</th>
      <th>CNFM</th>
      <th>Signature</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
</table>
</body>
</html>`
  const w = window.open("", "_blank")
  if (!w) return
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.focus()
  w.print()
}
