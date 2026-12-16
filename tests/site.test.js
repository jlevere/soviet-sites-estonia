import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DEFAULT_ERA, indexText, matches, searchText } from "../site/filters.js";
import { coverPhoto, prepareGallery } from "../site/record.js";
import { sourceNotes } from "../site/source-notes.js";
import sites from "../site/data/sites.json" with { type: "json" };
import register from "../site/data/register.json" with { type: "json" };

for (const site of sites) {
  prepareGallery(site);
  site.search = indexText(site);
}

test("the map starts with the Soviet survey sites and searches Estonian names without accents", () => {
  const filters = { era: DEFAULT_ERA, term: "", maxKm: null, minBuildings: 0 };
  assert.equal(DEFAULT_ERA, "soviet");
  assert.equal(sites.filter((s) => matches(s, filters)).length, 270);
  assert.equal(sites.filter((s) => s.lat !== null && s.lon !== null).length, 348);
  assert.equal(searchText("Ojaküla"), "ojakula");
  const results = sites.filter((s) => matches(s, { ...filters, term: "ojakula" }));
  assert.ok(results.some((s) => s.id === "koond-139"));
});

test("register entries only link to confirmed sites", () => {
  const ids = new Set(sites.map((s) => s.id));
  assert.equal(ids.size, sites.length);
  assert.equal(ids.size, 349);
  assert.equal(register.length, 870);
  const linked = register.filter((r) => r.site_id);
  assert.equal(linked.length, 95);
  assert.equal(new Set(linked.map((r) => r.site_id)).size, 93);
  for (const row of linked) assert.ok(ids.has(row.site_id), row.code);
  assert.equal(register.find((r) => r.code === "9005").site_id, "koond-002");
  assert.equal(register.find((r) => r.code === "5075").site_id, "");
});

test("each gallery preserves the original source and resolves to a tracked image", () => {
  const files = new Set(readdirSync("data/photos", { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.parentPath + "/" + entry.name));
  assert.equal(files.size, 6977);
  const used = new Set();
  for (const site of sites) {
    const photos = new Map(site.photos.map((p) => [p.id, p]));
    assert.equal(photos.size, site.photos.length, site.id);
    for (const report of Object.values(site.reports)) {
      assert.ok(report.credit);
      for (const { id, file, page } of report.photos) {
        const photo = photos.get(id);
        assert.ok(photo, id);
        assert.ok(page > 0);
        assert.equal(photo.source_url, report.source_url);
        if (file.startsWith("about/")) {
          assert.ok(existsSync("site/" + file), file);
          assert.equal(photo.asset_url, file);
        } else {
          const url = new URL(photo.asset_url);
          assert.equal(url.origin, "https://raw.githubusercontent.com");
          assert.match(url.pathname, /^\/jlevere\/soviet-sites-estonia\/[a-f0-9]{40}\//);
          assert.equal(url.pathname.split("/").slice(4).join("/"), file);
          assert.ok(files.has(file), file);
          used.add(file);
        }
      }
    }
  }
  assert.equal(used.size, files.size);
  const kupu = sites.find((s) => s.id === "koond-034");
  assert.equal(kupu.photos.length, 2);
  assert.match(coverPhoto(kupu).asset_url, /^about\/kupu-/);
});

test("article references have their local documents, photographs and previews", () => {
  const html = readFileSync("site/index.html", "utf8");
  for (const [, file] of html.matchAll(/(?:href|src)="((?:sources|about)\/[^"#?]+)/g)) {
    assert.ok(existsSync("site/" + file), file);
  }
  for (const [key, [title, summary]] of Object.entries(sourceNotes)) {
    assert.ok(title && summary, key);
    assert.ok(existsSync("site/sources/previews/" + key + ".jpg"), key);
  }
});
