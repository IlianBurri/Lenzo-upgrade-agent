import assert from "node:assert/strict";
import { test } from "node:test";
import { hostOf, parseSearchLinks, resultText, siteHue, siteName } from "../desktop/src/rare/webSources.ts";

test("Websuche: Quellen aus dem Ergebnis von Claude Code", () => {
  const out = 'Web search results for query: "three.js 0.171"\n\nLinks: [{"title":"Release r171 · mrdoob/three.js","url":"https://github.com/mrdoob/three.js/releases/tag/r171"},{"title":"Migration Guide","url":"https://github.com/mrdoob/three.js/wiki/Migration-Guide"},{"title":"doppelt","url":"https://github.com/mrdoob/three.js/wiki/Migration-Guide"}]\n\nSummary …';
  const s = parseSearchLinks(out);
  assert.deepEqual(s.map((x) => x.title), ["Release r171 · mrdoob/three.js", "Migration Guide"]);
  assert.equal(parseSearchLinks('kaputt Links: [{"title":"A \\"B\\"","url":"https://a.example/x"}').at(0)?.title, 'A "B"', "einzelne Paare, auch ohne ganze Liste");
  assert.deepEqual(parseSearchLinks('Links: [{"title":"x","url":"javascript:alert(1)"}]'), [], "nur http(s)");
  assert.equal(resultText([{ type: "text", text: "a" }, { type: "text", text: "b" }]), "a\nb");
  assert.equal(hostOf("https://www.example.org/a"), "example.org");
  assert.equal(siteName("https://developer.mozilla.org/x"), "mozilla");
  assert.equal(siteHue("https://a.example"), siteHue("https://b.a.example/other"), "gleiche Seite, gleiche Farbe");
});
