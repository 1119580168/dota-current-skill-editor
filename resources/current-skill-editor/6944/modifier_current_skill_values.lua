modifier_current_skill_values = class({})

function modifier_current_skill_values:IsHidden() return true end
function modifier_current_skill_values:IsPurgable() return false end
function modifier_current_skill_values:RemoveOnDeath() return false end

function modifier_current_skill_values:DeclareFunctions()
    local properties = { MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL, MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL_VALUE }
    for _, name in ipairs({
        "MODIFIER_PROPERTY_COOLDOWN_PERCENTAGE_STACKING", "MODIFIER_PROPERTY_HEALTHCOST_PERCENTAGE_STACKING",
        "MODIFIER_PROPERTY_CAST_RANGE_BONUS_STACKING",
    }) do
        if _G[name] ~= nil then properties[#properties + 1] = _G[name] end
    end
    return properties
end

local function lookup(self, event)
    local values = _G.__current_skill_values_v1
    if values and IsServer() then return values.GetOverride(self:GetParent(), event) end
end

local function adjustment(self, event, field, flat)
    local values = _G.__current_skill_values_v1
    if values and IsServer() then return values.GetMetadataAdjustment(self:GetParent(), event, field, flat) end
    return 0
end

function modifier_current_skill_values:GetModifierOverrideAbilitySpecial(event)
    return lookup(self, event) ~= nil and 1 or 0
end

function modifier_current_skill_values:GetModifierOverrideAbilitySpecialValue(event)
    return lookup(self, event) or 0
end

function modifier_current_skill_values:GetModifierPercentageCooldownStacking(event)
    return adjustment(self, event, "AbilityCooldown")
end

function modifier_current_skill_values:GetModifierPercentageHealthcostStacking(event)
    return adjustment(self, event, "AbilityHealthCost")
end

function modifier_current_skill_values:GetModifierCastRangeBonusStacking(event)
    return adjustment(self, event, "AbilityCastRange", true)
end
