import { test } from "node:test";
import assert from "node:assert/strict";
import { changesAttached, foldersIn, withAttachments } from "../desktop/src/attachments.ts";

const file = { path: "src/a.ts", dir: false }, inside = { path: "docs", dir: true }, outside = { path: "/home/u/web seite", dir: true };

test("Anhänge: Dateien und Ordner stehen getrennt im Auftrag", () => {
  assert.equal(withAttachments("Hallo", []), "Hallo");
  assert.equal(withAttachments("Schau", [file]), "Schau\n\nAngehängte Dateien (Pfade im Projekt):\n- src/a.ts");
  const text = withAttachments("", [file, inside, outside], "/p");
  assert.match(text, /^Sieh dir diese Dateien und Ordner an\./);
  assert.match(text, /- \/p\/src\/a\.ts\n/);
  assert.match(text, /Angehängte Ordner \(Pfade im Projekt\):\n- docs \(fehlt er in deiner Arbeitskopie, lies ihn unter \/p\/docs\)\n/, "in der Kopie arbeiten, nicht im Original");
  assert.match(withAttachments("x", [inside]), /\n- docs$/);
  assert.match(text, /nichts darin ändern\):\n- \/home\/u\/web seite$/, "ein Ordner ausserhalb behält seinen Pfad");
});

test("Anhänge: Ordner ausserhalb lassen sich aus der Nachricht wieder lesen", () => {
  assert.deepEqual(foldersIn(withAttachments("x", [file, inside, outside])), ["/home/u/web seite"]);
  assert.deepEqual(foldersIn("Kein Anhang\n- /home/u"), []);
});

test("Anhänge: Änderungen in einem angehängten Ordner werden erkannt", () => {
  const f = ["/home/u/web"];
  assert.equal(changesAttached("Edit", { file_path: "/home/u/web/a.ts" }, f), true);
  assert.equal(changesAttached("Write", { file_path: "/home/u/projekt/../web/a.ts" }, f), true);
  assert.equal(changesAttached("Write", { file_path: "/home/u/web2/a.ts" }, f), false);
  assert.equal(changesAttached("Write", { file_path: "src/a.ts" }, f), false);
  assert.equal(changesAttached("Read", { file_path: "/home/u/web/a.ts" }, f), false);
  assert.equal(changesAttached("Edit", { file_path: "C:\\web\\a.ts" }, ["C:\\web"]), true);
});
