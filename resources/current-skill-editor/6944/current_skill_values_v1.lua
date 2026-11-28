local KEY = "__current_skill_values_v1"
if _G[KEY] then return _G[KEY] end

local V = { protocol = 1 }
local MODIFIER = "modifier_current_skill_values"
local presentation = {
    juggernaut_blade_fury = {
        { name = "blade_fury_damage", label = "每秒法术伤害", step = 1, sliderMax = 400, max = 2000 },
        { name = "blade_fury_radius", label = "伤害半径", step = 1, sliderMax = 600, max = 1600 },
    },
    juggernaut_healing_ward = {
        { name = "healing_ward_heal_amount", label = "每秒生命恢复（%）", step = 0.1, sliderMax = 10, max = 50 },
        { name = "healing_ward_aura_radius", label = "治疗范围", step = 1, sliderMax = 800, max = 1600 },
    },
    storm_spirit_ball_lightning = {
        { name = "ball_lightning_move_speed", label = "飞行速度", min = 100, step = 1, sliderMax = 4000, max = 8000 },
        { name = "ball_lightning_aoe", label = "伤害半径", step = 1, sliderMax = 600, max = 1600 },
    },
    faceless_void_time_walk = {
        { name = "range", label = "漫游距离", step = 1, sliderMax = 1200, max = 4000 },
        { name = "backtrack_duration", label = "伤害回溯时间（秒）", step = 0.1, sliderMax = 5, max = 15 },
    },
    faceless_void_time_dilation = {
        { name = "radius", label = "影响半径", step = 1, sliderMax = 1000, max = 2400 },
        { name = "duration", label = "持续时间（秒）", step = 0.1, sliderMax = 15, max = 45 },
        { name = "damage_per_stack", label = "每层伤害", step = 1, sliderMax = 80, max = 500 },
    },
    faceless_void_time_lock = {
        { name = "chance_pct", label = "触发概率（%）", step = 1, sliderMax = 50, max = 100 },
        { name = "bonus_damage", label = "额外法术伤害", step = 1, sliderMax = 250, max = 2000 },
    },
    faceless_void_chronosphere = {
        { name = "radius", label = "结界半径", step = 1, sliderMax = 900, max = 2400 },
        { name = "duration", label = "持续时间（秒）", step = 0.05, sliderMax = 10, max = 30 },
    },
    lina_dragon_slave = {
        { name = "dragon_slave_damage", label = "法术伤害", step = 1, sliderMax = 550, max = 2000 },
        { name = "dragon_slave_distance", label = "飞行距离", step = 1, sliderMax = 1600, max = 4000 },
    },
    abaddon_borrowed_time = {
        { name = "duration", label = "持续时间（秒）", step = 0.1, sliderMax = 12, max = 30 },
        { name = "hp_threshold", label = "自动触发的生命值阈值", step = 1, sliderMax = 1000, max = 4000 },
    },
}

local PAGE_SIZE, LIMIT = 10, 3.402823466e38
local definitions, cached = {}, {}
local view = {}
local owner, modifier, overrides, timer, linked, readingBase
local function call(entity, method, ...)
    if not entity then return false end
    local ok, fn = pcall(function() return entity[method] end)
    if not ok or type(fn) ~= "function" then return false end
    return pcall(fn, entity, ...)
end

local function usable(entity)
    local ok, empty = call(entity, "IsNull")
    return ok and empty == false
end

local function findAbility(hero, name)
    local ok, ability = call(hero, "FindAbilityByName", name)
    return ok and usable(ability) and ability or nil
end

local function supported(ctx)
    return ctx and type(ctx.map) == "string" and ctx.map:match("^hero_demo_")
        and GameRules and type(GameRules.herodemo) == "table" and usable(ctx.hero)
end

local function sameContext(ctx)
    return owner and supported(ctx) and ctx.hero == owner.hero and ctx.map == owner.map and ctx.host == owner.host
end

local function realNumber(value)
    return type(value) == "number" and value == value and value > -math.huge and value < math.huge
end

local metadata = {
    AbilityCooldown = "冷却时间（秒）", AbilityManaCost = "魔法消耗", AbilityHealthCost = "生命消耗",
    AbilityCastRange = "施法距离", AbilityCastPoint = "施法前摇（秒）", AbilityChannelTime = "持续施法时间（秒）",
    AbilityDamage = "基础伤害", AbilityDuration = "基础持续时间（秒）", AbilityCharges = "技能充能",
    AbilityChargeRestoreTime = "充能恢复时间（秒）",
}
local metadataAdapter = {
    AbilityCooldown = true, AbilityManaCost = true, AbilityHealthCost = true, AbilityCastRange = true,
    AbilityCastPoint = true,
}
local specialMetadata = {
    var_type = true, linkedspecialbonus = true, linkedspecialbonusoperation = true,
    linkedspecialbonusfield = true, requiredscepter = true,
    requiresscepter = true, hasscepter = true, requiredshard = true, requiresshard = true,
    hasshard = true, affected_by_aoe_increase = true, calculatespelldamagetooltip = true,
}

local function numbers(raw)
    if type(raw) == "table" then raw = raw.value end
    if type(raw) == "number" then raw = tostring(raw) end
    if type(raw) ~= "string" then return nil end
    local list = {}
    for token in raw:gmatch("%S+") do
        local value = tonumber(token)
        if not realNumber(value) or #list >= 128 then return nil end
        list[#list + 1] = value
    end
    if #list > 0 then return list end
end

local function fieldSettings(name, list, overlay)
    local low, high, decimals = 0, 1, 0
    for _, value in ipairs(list) do
        low, high = math.min(low, value), math.max(high, math.abs(value))
        for precision = 0, 6 do
            local scale = 10 ^ precision
            if math.abs(value * scale - math.floor(value * scale + 0.5)) < 0.00001 then
                decimals = math.max(decimals, precision)
                break
            end
            if precision == 6 then decimals = 6 end
        end
    end
    local span = math.min(LIMIT, math.ceil(high * 2))
    local step = overlay and overlay.step or 10 ^ -decimals
    local sliderMin = overlay and (overlay.min or 0) or (low < 0 and -span or 0)
    return { name = name, label = overlay and overlay.label or metadata[name] or name, numbers = list,
        min = -LIMIT, max = LIMIT, step = step, sliderMin = sliderMin, sliderMax = overlay and overlay.sliderMax or span,
        status = (overlay and name == "blade_fury_damage") and "verified"
            or (name:lower():find("tooltip", 1, true) and "display")
            or (metadata[name] and not metadataAdapter[name] and "kv_only") or "experimental" }
end

function V.Configure(source)
    if definitions ~= source then definitions, cached = source, {} end
end

local function schema(name)
    if cached[name] then return cached[name] end
    local result = { ordered = {}, byName = {} }
    local definition = definitions[name]
    if type(definition) ~= "table" then return result end
    cached[name] = result
    local discovered = {}
    local function discover(field, raw, replace)
        if type(field) ~= "string" or #field > 64 or not field:match("^[a-zA-Z][a-zA-Z0-9_]*$")
            or specialMetadata[field:lower()] then return end
        local list = numbers(raw)
        if list and (replace or not discovered[field]) then discovered[field] = list end
    end
    for field, entry in pairs(type(definition.AbilityValues) == "table" and definition.AbilityValues or {}) do
        discover(field, entry, true)
    end
    for _, row in pairs(type(definition.AbilitySpecial) == "table" and definition.AbilitySpecial or {}) do
        if type(row) == "table" then
            for field, entry in pairs(row) do discover(field, entry, false) end
        end
    end
    for field in pairs(metadata) do discover(field, definition[field], false) end
    local function append(field, overlay)
        if discovered[field] and not result.byName[field] then
            local row = fieldSettings(field, discovered[field], overlay)
            result.byName[field] = row
            result.ordered[#result.ordered + 1] = row
        end
    end
    for _, overlay in ipairs(presentation[name] or {}) do append(overlay.name, overlay) end
    local keys = {}
    for field in pairs(discovered) do keys[#keys + 1] = field end
    table.sort(keys)
    for _, field in ipairs(keys) do append(field) end
    return result
end

local function abilityLevels(ability)
    local ok, levels = call(ability, "GetMaxLevel")
    if ok and realNumber(levels) and levels >= 1 and levels <= 16 and levels == math.floor(levels) then return levels end
end

local function readView(ctx)
    if view.hero ~= (ctx and ctx.hero) then view = { hero = ctx and ctx.hero, page = 1 } end
end

local function baseValue(ability, field, level)
    readingBase = true
    local ok, value = call(ability, "GetLevelSpecialValueNoOverride", field, level - 1)
    if not ok then ok, value = call(ability, "GetLevelSpecialValueFor", field, level - 1) end
    readingBase = false
    if ok and realNumber(value) then return value end
end

local function castPoint(entry)
    local points = entry.fields.AbilityCastPoint
    local ok, rank = call(entry.ability, "GetLevel")
    local value = ok and points and points[rank] or nil
    if entry.castPoint == value then return end
    if call(entry.ability, "SetOverrideCastPoint", value or -1) then entry.castPoint = value end
end

local function releaseCastPoint(entry)
    if entry.castPoint ~= nil and usable(entry.ability) then call(entry.ability, "SetOverrideCastPoint", -1) end
end

local function clear()
    for _, entry in pairs(overrides or {}) do releaseCastPoint(entry) end
    owner, overrides, timer = nil, nil, nil
    if usable(modifier) then call(modifier, "Destroy") end
    modifier = nil
end

local function reconcile(ctx)
    if owner and (not sameContext(ctx) or not usable(modifier)) then clear() end
    if overrides then
        for name, entry in pairs(overrides) do
            if findAbility(ctx.hero, name) ~= entry.ability then
                releaseCastPoint(entry)
                overrides[name] = nil
            else
                castPoint(entry)
            end
        end
    end
end

function V.GetOverride(hero, event)
    if readingBase or not owner or hero ~= owner.hero or not event then return nil end
    local ok, name = call(event.ability, "GetAbilityName")
    local entry = ok and overrides[name]
    if not entry or entry.ability ~= event.ability then return nil end
    local fields = entry.fields[event.ability_special_value]
    local level = tonumber(event.ability_special_level)
    if fields and level then return fields[level + 1] end
end

function V.GetMetadataAdjustment(hero, event, field, flat)
    if not event then return 0 end
    local ok, rank = call(event.ability, "GetLevel")
    if not ok or not realNumber(rank) or rank < 1 then return 0 end
    local value = V.GetOverride(hero, { ability = event.ability, ability_special_value = field, ability_special_level = rank - 1 })
    if value == nil then return 0 end
    local _, name = call(event.ability, "GetAbilityName")
    local original = schema(name).byName[field].numbers
    local base = original[math.min(rank, #original)]
    if flat then return value - base end
    if base == 0 then return 0 end
    return (1 - value / base) * 100
end

function V.Snapshot(ctx, slots)
    reconcile(ctx)
    readView(ctx)
    local result = { protocol = V.protocol, supported = supported(ctx) and true or false,
        enabled = owner ~= nil, byAbility = {}, selected = "", page = 1, pages = 1 }
    if not result.supported then return result end
    local first, firstSlot
    for index, skill in pairs(slots or {}) do
        if #schema(skill.name).ordered > 0 and skill.maxLevel > 0 and skill.maxLevel <= 16 then
            result.byAbility[skill.name] = { name = skill.name, level = skill.level, levels = skill.maxLevel }
            if not firstSlot or index < firstSlot then first, firstSlot = skill.name, index end
        end
    end
    if not result.byAbility[view.ability] then view.ability, view.page = first, 1 end
    if not view.ability then return result end
    local name, row = view.ability, result.byAbility[view.ability]
    local fields = schema(name).ordered
    local ability, stored = findAbility(ctx.hero, name), overrides and overrides[name]
    result.selected, result.pages = name, math.max(1, math.ceil(#fields / PAGE_SIZE))
    result.page = math.min(view.page, result.pages)
    row.fields = {}
    local firstField = (result.page - 1) * PAGE_SIZE + 1
    for index = firstField, math.min(#fields, firstField + PAGE_SIZE - 1) do
        local field = fields[index]
        local values, edited = {}, stored and stored.fields[field.name]
        local status = field.status
        for level = 1, row.levels do
            local base = not metadata[field.name] and baseValue(ability, field.name, level) or nil
            if base == nil then base = field.numbers[math.min(level, #field.numbers)] end
            if metadataAdapter[field.name] and field.name ~= "AbilityCastRange"
                and field.name ~= "AbilityCastPoint" and field.name ~= "AbilityManaCost"
                and base == 0 then status = "kv_only" end
            local override = edited and edited[level]
            values[level] = { base = base, value = override == nil and base or override, changed = override ~= nil }
        end
        row.fields[#row.fields + 1] = { name = field.name, label = field.label, min = field.min, step = field.step,
            sliderMin = field.sliderMin, sliderMax = field.sliderMax, max = field.max, levelValues = values,
            status = status }
    end
    return result
end

local function enable(ctx, getContext, schedule)
    if not linked then
        if type(LinkLuaModifier) ~= "function"
            or not pcall(LinkLuaModifier, MODIFIER, MODIFIER .. ".lua", LUA_MODIFIER_MOTION_NONE or 0) then
            return false, "无法加载技能数值 Modifier。"
        end
        linked = true
    end
    local ok, effect = call(ctx.hero, "AddNewModifier", ctx.hero, nil, MODIFIER, {})
    if not ok or not usable(effect) then return false, "无法启用技能数值插件。" end
    local token = {}
    owner, modifier, overrides, timer = ctx, effect, {}, token
    if not schedule(ctx, "CurrentSkillEditor:SkillValues", function()
        if timer ~= token then return nil end
        reconcile(getContext())
        if timer == token then return 0.2 end
    end, 0.2) then
        clear()
        return false, "无法启用技能数值清理计时器。"
    end
    return true, "技能数值插件已启用。"
end

function V.Apply(ctx, args, getContext, schedule)
    reconcile(ctx)
    readView(ctx)
    if not supported(ctx) then return false, "技能数值仅在官方英雄试玩开放。" end
    if type(args) ~= "table" then return false, "缺少技能数值参数。" end
    local op = args.op
    local allowed = { action = true, requestId = true, PlayerID = true, op = true }
    if op == "reset" or op == "set" then allowed.ability, allowed.field, allowed.level = true, true, true end
    if op == "set" then allowed.value = true end
    if op == "select" then allowed.ability, allowed.page = true, true end
    for key in pairs(args) do if not allowed[key] then return false, "技能数值参数无效。" end end
    if (op == "select" or op == "set" or op == "reset")
        and (type(args.ability) ~= "string" or not args.ability:match("^[a-z][a-z0-9_]*$") or #args.ability > 128) then
        return false, "技能名称无效。"
    end
    if op == "select" then
        local ability = findAbility(ctx.hero, args.ability)
        local page = tonumber(args.page)
        local fields = schema(args.ability).ordered
        if not abilityLevels(ability) or #fields == 0 or not realNumber(page) or page ~= math.floor(page)
            or page < 1 or page > math.ceil(#fields / PAGE_SIZE) then return false, "当前技能或数值页不可用。" end
        view.ability, view.page = args.ability, page
        return true
    end
    if op == "off" then clear() return true, "技能数值已恢复。" end
    if op == "on" then
        if owner then return true, "技能数值插件已启用。" end
        return enable(ctx, getContext, schedule)
    end
    if op ~= "set" and op ~= "reset" then return false, "未知的技能数值操作。" end
    if not owner then return false, "请先启用技能数值插件。" end
    local field = schema(args.ability).byName[args.field]
    local ability = findAbility(ctx.hero, args.ability)
    local levels = abilityLevels(ability)
    local level = tonumber(args.level)
    if not field or not levels or not realNumber(level)
        or level < 1 or level > levels or level > 16 or level ~= math.floor(level) then
        return false, "当前技能、字段或等级不可调。"
    end
    local value
    if op == "set" then
        value = tonumber(args.value)
        if not realNumber(value) or value < (field.min or 0) or value > field.max then
            return false, "输入值超出该字段允许的范围。"
        end
    end
    local entry = overrides[args.ability]
    if not entry or entry.ability ~= ability then entry = { ability = ability, fields = {} } end
    overrides[args.ability] = entry
    local perLevel = entry.fields[field.name] or {}
    entry.fields[field.name] = perLevel
    perLevel[level] = value
    if field.name == "AbilityCastPoint" then castPoint(entry) end
    return true, op == "set" and "已保存当前试玩的数值。重新施放查看效果。" or "已还原该等级的原值。"
end

_G[KEY] = V
return V
