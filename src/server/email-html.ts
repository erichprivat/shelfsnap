const INK = "#0a0c0b";
const INK_2 = "#48544f";
const LINING = "#dfe7e3";
const FONT = "'Instrument Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const linked = (s: string) => escape(s).replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" style="color:${INK};font-weight:600">${url}</a>`);

/** Plain text as paragraphs: a blank line starts a new one, and addresses become links. */
const paragraphs = (text: string, style: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;${style}">${p.split("\n").map(linked).join("<br>")}</p>`)
    .join("");

/** An email in Readmoth's look: one drawer, a heading, the text and at most one button. No images, so nothing is blocked. */
export function mailHtml({ title, text, button, small }: { title: string; text: string; button?: { href: string; label: string }; small?: string }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;background:#ffffff;color:${INK};font-family:${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;text-align:left">
<tr><td style="padding:0 0 16px;font-size:20px;font-weight:800;letter-spacing:-0.03em">readmoth</td></tr>
<tr><td style="background:${LINING};padding:28px 24px 12px">
<h1 style="margin:0 0 14px;font-size:26px;line-height:1.1;font-weight:800;letter-spacing:-0.025em">${escape(title)}</h1>
${paragraphs(text, "font-size:16px;line-height:1.5")}
${button ? `<p style="margin:4px 0 20px"><a href="${escape(button.href)}" style="display:inline-block;background:${INK};color:#ffffff;padding:14px 24px;font-size:17px;font-weight:600;text-decoration:none">${escape(button.label)}</a></p>` : ""}
${small ? paragraphs(small, `font-size:14px;line-height:1.5;color:${INK_2}`) : ""}
</td></tr></table>
</td></tr></table>
</body></html>`;
}
