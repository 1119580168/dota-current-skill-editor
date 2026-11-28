const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { TARGETS } = require("../src/current-skill-editor/service.cjs");

const root = path.resolve(__dirname, "..");
const base = path.join(root, "resources/current-skill-editor/6944");
const manifest = JSON.parse(fs.readFileSync(path.join(base, "manifest.json"), "utf8"));
assert.equal(manifest.schema, 1);
assert.equal(manifest.clientBuild, 6944);
assert.ok(Number.isSafeInteger(manifest.compilerBuild) && manifest.compilerBuild > 0);
assert.deepEqual(manifest.files.map(({ target }) => target).sort(), [...TARGETS].sort());

const sources = new Set();
for (const entry of manifest.files) {
  assert.equal(typeof entry.source, "string");
  const file = path.resolve(base, entry.source);
  const relative = path.relative(base, file);
  assert.ok(relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
  assert.ok(!sources.has(relative) && fs.lstatSync(file).isFile());
  sources.add(relative);
  assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  const bytes = fs.readFileSync(file);
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), entry.sha256, entry.source);
  if (entry.source.endsWith(".lua")) {
    assert.deepEqual(bytes, fs.readFileSync(path.join(root, "tools/current-ability", entry.source)), entry.source);
  }
}
console.log(`${manifest.files.length} original editor resources match their SHA-256 manifest.`);
