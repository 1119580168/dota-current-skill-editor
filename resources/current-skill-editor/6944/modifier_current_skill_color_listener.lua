modifier_current_skill_color_listener = class({})

function modifier_current_skill_color_listener:IsHidden() return true end
function modifier_current_skill_color_listener:IsPurgable() return false end
function modifier_current_skill_color_listener:RemoveOnDeath() return false end
function modifier_current_skill_color_listener:DeclareFunctions()
    return { MODIFIER_EVENT_ON_MODIFIER_ADDED, MODIFIER_EVENT_ON_ATTACK_LANDED }
end

function modifier_current_skill_color_listener:OnModifierAdded(event)
    if not IsServer() or event.unit ~= self:GetParent() then return end
    local editor = _G.__current_skill_editor_v1
    if editor and editor.OnSkillColorOmniStart then editor.OnSkillColorOmniStart(event) end
end

function modifier_current_skill_color_listener:OnAttackLanded(event)
    if not IsServer() or event.attacker ~= self:GetParent() then return end
    local editor = _G.__current_skill_editor_v1
    if editor and editor.OnSkillColorAttack then editor.OnSkillColorAttack(event) end
end
