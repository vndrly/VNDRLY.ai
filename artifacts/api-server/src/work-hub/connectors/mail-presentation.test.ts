import { expect, it } from "vitest";
import { textOnly } from "./mail";
it("retains readable labels and safe HTML anchor destinations", () => {
  expect(textOnly('<p>Hello &amp; welcome</p><a href="https://example.test/a?x=1&amp;y=2">Contract</a>')).toBe('Hello & welcome\nContract (https://example.test/a?x=1&y=2)');
});
it("decodes numeric and named URL entities before protocol checks", () => {
  expect(textOnly('<a href="https&#58;//example.test/a">Read</a>')).toBe('Read (https://example.test/a)');
  expect(textOnly('<a href="java&#115;cript:alert(1)">Bad</a>')).toBe('Bad');
});
it("removes active content and remote resources, retaining body text", () => {
  expect(textOnly('<style>secret</style><script>bad()</script><img src="https://tracker.test/p"><p>Body</p>')).toBe('Body\n');
});
it("retains mailto links and rejects credential-bearing or local destinations", () => {
  expect(textOnly('<a href="mailto:help@example.test">Help</a>')).toBe('Help (mailto:help@example.test)');
  expect(textOnly('<a href="file:///secret">Local</a><a href="https://user:pass@example.test">Login</a>')).toBe('LocalLogin');
});
