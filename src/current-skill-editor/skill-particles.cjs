const BUNDLED = ["fury", "ward", "ward_burst", "bladeform", "omni_hit", "omni_trail", "storm"]
  .map((name) => `particles/chronicle/skill_color/${name}.vpcf`);

// Paths for optional user-provided OMG15 assets.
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
module.exports = { BUNDLED, ROOTS, PATHS, TARGETS, LEGACY_TARGETS, MARKER };
