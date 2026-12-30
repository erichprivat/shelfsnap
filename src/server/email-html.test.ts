import { expect, it } from "vitest";
import { mailHtml } from "./email-html";

it("escapes what readers typed and links addresses", () => {
  const html = mailHtml({ title: "Tom & <b>Jerry</b>", text: "With <script>x</script>\n\nMark it returned: https://readmoth.test/library?show=lent&a=1" });
  expect(html).not.toMatch(/<script>|<b>/);
  expect(html).toContain("Tom &amp; &lt;b&gt;Jerry");
  expect(html).toContain('href="https://readmoth.test/library?show=lent&amp;a=1"');
});

it("has a button only when asked", () => {
  expect(mailHtml({ title: "Hi", text: "Text" })).not.toContain("<a ");
  expect(mailHtml({ title: "Hi", text: "Text", button: { href: "https://readmoth.test/?a=1&b=2", label: "Sign in" } })).toContain('href="https://readmoth.test/?a=1&amp;b=2"');
});
