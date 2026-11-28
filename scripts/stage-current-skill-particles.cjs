const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { noLinks } = require("../src/backend/files.cjs");
const { ROOTS, PATHS } = require("../src/current-skill-editor/skill-particles.cjs");

async function main() {
  const [project, output] = process.argv.slice(2);
  if (!project || !output || !path.isAbsolute(project) || !path.isAbsolute(output)) {
    throw Error("Pass the absolute map development checkout and a new local skill-particles folder.");
  }
  await noLinks(project);
  await noLinks(output);
  // The development checkout uses app-managed junctions for these two roots. Resolve read-only
  // inputs once, while keeping staging and installation on checked paths.
  const content = await fs.realpath(path.join(project, "content"));
  const game = await fs.realpath(path.join(project, "game"));
  const resources = new Map();
  async function visit(name) {
    if (resources.has(name)) return;
    if (!PATHS.includes(name)) throw Error(`Unlisted skill particle dependency ${name}`);
    const source = path.join(content, name + ".vpcf");
    const compiled = path.join(game, name + ".vpcf_c");
    await noLinks(source);
    await noLinks(compiled);
    const [authoring, bytes, sourceStat, compiledStat] = await Promise.all([
      fs.readFile(source, "utf8"), fs.readFile(compiled), fs.stat(source), fs.stat(compiled),
    ]);
    if (compiledStat.mtimeMs < sourceStat.mtimeMs || bytes.length < 16 || bytes.readUInt16LE(4) !== 12) {
      throw Error(`Compile the current map source before staging ${name}`);
    }
    resources.set(name, bytes);
    for (const match of authoring.matchAll(/resource:"(particles\/omg\/[^"\r\n]+\.vpcf)"/g)) {
      await visit(match[1].slice(0, -".vpcf".length));
    }
  }
  for (const name of ROOTS) await visit(name);
  if (resources.size !== PATHS.length) throw Error("The skill particle closure changed");
  await fs.mkdir(output);
  const hashes = {};
  for (const [name, bytes] of resources) {
    const file = path.posix.basename(name) + ".vpcf_c";
    await fs.writeFile(path.join(output, file), bytes, { flag: "wx" });
    hashes[file] = crypto.createHash("sha256").update(bytes).digest("hex");
  }
  await fs.writeFile(path.join(output, "manifest.json"), JSON.stringify(hashes, null, 2) + "\n", { flag: "wx" });
  console.log(`Staged ${resources.size} local skill particles.`);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
