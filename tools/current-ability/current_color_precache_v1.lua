-- Entity script invoked by the engine's asynchronous unit precache.
-- The engine supplies a real context here; a nil-context call is not a cache.
function Precache(context)
    if context == nil then error("Current color preview requires an engine precache context") end
    PrecacheResource("particle", "particles/chronicle/current_color_preview.vpcf", context)
    for _, name in ipairs({ "fury", "ward", "ward_burst", "bladeform", "omni_hit", "omni_trail", "storm" }) do
        PrecacheResource("particle", "particles/chronicle/skill_color/" .. name .. ".vpcf", context)
    end
    local pack = LoadKeyValues("scripts/npc/current_skill_particles_v1.txt")
    pack = pack and (pack.CurrentSkillParticles or pack)
    if not pack or tonumber(pack.Juggernaut) ~= 1 then return end
    local directory = "particles/omg/native_skill_vfx/juggernaut/"
    for _, name in ipairs({ "juggernaut_blade_fury", "juggernaut_healing_ward", "juggernaut_healing_ward_eruption" }) do
        PrecacheResource("particle", directory .. name .. ".vpcf", context)
    end
    if tonumber(pack.Extended) == 1 then
        for _, name in ipairs({ "juggernaut_omni_slash_trail", "juggernaut_omni_slash_jugg", "jugg_agility_boost" }) do
            PrecacheResource("particle", directory .. name .. ".vpcf", context)
        end
        PrecacheResource("particle", "particles/omg/storm_spirit/ball_lightning_adaptive/ball_lightning_adaptive.vpcf", context)
    end
end
