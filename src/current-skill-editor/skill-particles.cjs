const path = require("node:path");
const { exists, inside } = require("../backend/files.cjs");
const { readArchive } = require("./vpk.cjs");

const WORKSHOP_ID = "3670933539";
const DIRECTORY = "particles/omg/native_skill_vfx/juggernaut";
const STORM = "particles/omg/storm_spirit/ball_lightning_adaptive";
const LEGACY_ROOTS = ["juggernaut_blade_fury", "juggernaut_healing_ward", "juggernaut_healing_ward_eruption"];
const NAMES = [
  ...LEGACY_ROOTS,
  ...["a", "a_glow", "c", "glow"].map((name) => `juggernaut_blade_fury_${name}`),
  ...["a", "b", "base", "c", "d"].map((name) => `juggernaut_healing_ward_${name}`),
  ...["dirt", "dust", "ripple", "ripple_b", "ripple_dust", "rocks"].map((name) => `juggernaut_healing_ward_eruption_${name}`),
  ...["", "_a", "_b", "_c"].map((name) => `juggernaut_healingward_flame${name}`),
];
const LEGACY = NAMES.map((name) => `${DIRECTORY}/${name}`);
const JUGGERNAUT_EXTRA = [
  ...["", "_embers", "_fire", "_stretch"].map((name) => `jugg_agility_boost${name}`),
  "juggernaut_lv_null", "juggernaut_omni_slash_blood", "juggernaut_omni_slash_jugg",
  ...["", "_blur", "_glow", "_glow_b"].map((name) => `juggernaut_omni_slash_trail${name}`),
];
const STORM_EXTRA = [
  "", "arc", "arc_core", "arc_glow", "end", "end_flash", "end_ring", "glow", "light", "light_end",
  "sphere", "sphere_arcs", "sphere_core", "sphere_sparks", "sphere_trail", "trail_base", "trail_base_elec",
  "trail_base_light", "trail_cloud", "trail_ground", "trail_ground_crack", "trail_ground_dark", "trail_ground_glow",
  "trail_ground_scorch", "trail_ground_scorch_end", "trail_ground_wide", "trail_large", "trail_petal", "trail_swirl",
];
const PATHS = [...LEGACY, ...JUGGERNAUT_EXTRA.map((name) => `${DIRECTORY}/${name}`),
  ...STORM_EXTRA.map((name) => `${STORM}/ball_lightning_adaptive${name ? "_" + name : ""}`)];
const ROOTS = [...LEGACY_ROOTS, "jugg_agility_boost", "juggernaut_omni_slash_trail", "juggernaut_omni_slash_jugg"]
  .map((name) => `${DIRECTORY}/${name}`).concat(`${STORM}/ball_lightning_adaptive`);
const target = (name) => `game/dota/${name}.vpcf_c`;
const TARGETS = PATHS.map(target);
const LEGACY_TARGETS = LEGACY.map(target);
const MARKER = "game/dota/scripts/npc/current_skill_particles_v1.txt";
async function readWorkshop(root) {
  const vpk = `${WORKSHOP_ID}.vpk`;
  const steamapps = path.resolve(root, "../..");
  const archives = [inside(root, `game/dota_addons/vpks/${WORKSHOP_ID}/${vpk}`)];
  if (path.basename(steamapps).toLowerCase() === "steamapps" &&
      path.basename(path.dirname(root)).toLowerCase() === "common") {
    archives.unshift(inside(steamapps, `workshop/content/570/${WORKSHOP_ID}/${vpk}`));
  }
  const wanted = new Set(PATHS.map(name => name + ".vpcf_c"));
  for (const archive of archives) {
    try {
      if (!(await exists(archive))) continue;
      const particles = await readArchive(archive, wanted, {
        fileLimit: 2 * 1024 ** 2,
        totalLimit: 64 * 1024 ** 2,
      });
      if ([...particles.values()].every(bytes => bytes.length >= 16 && bytes.readUInt16LE(4) === 12)) {
        return [...particles].map(([name, bytes]) => ({ target: `game/dota/${name}`, bytes }));
      }
    } catch {
      // A missing or incomplete Workshop download must not block other tools.
    }
  }
  return [];
}

module.exports = { ROOTS, PATHS, TARGETS, LEGACY_TARGETS, MARKER, WORKSHOP_ID, readWorkshop };
