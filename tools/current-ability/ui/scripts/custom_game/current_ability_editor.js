/* Original current-client Panorama controller (build 6944). Only authoritative server snapshots change skills. */
var CurrentAbilityEditor = (function () {
  "use strict";
  var root = $.GetContextPanel();
  var REQUEST = "current_skill_ui_request";
  var RESPONSE = "current_skill_ui_state";
  var model = {
    skills: [],
    catalog: null,
    query: "",
    category: "default",
    page: 1,
    pageSize: 5,
    selected: null,
    pending: null,
    mutation: null,
    revision: -1,
    allowRisk: false,
    requests: {},
    latestCatalog: null,
    searchToken: 0,
    sequence: 0
  };
  var categories = {
    default: true,
    complex: true,
    all: true,
    hidden: true,
    innate: true,
    talent: true,
    item: true,
    generic: true
  };
  var visual = null, colorDraft = { r: 90, g: 190, b: 255 }, colorToken = 0, colorUpdating = false;
  var values = null, valueSkill = null, valueLevel = 0, valueBusy = false, valueSignature = "";
  function valueButton(parent, title, activate, chosen) {
    var button = $.CreatePanel("Button", parent, "");
    button.AddClass("QuietButton");
    button.SetHasClass("Chosen", !!chosen);
    $.CreatePanel("Label", button, "").text = title;
    button.SetPanelEvent("onactivate", activate);
    return button;
  }
  function valueAction(op, ability, field, level, value) {
    if (valueBusy || busy() || !values || !boolean(values.supported)) return;
    var args = { op: op };
    if (op === "set" || op === "reset") {
      args.ability = ability;
      args.field = field;
      args.level = level;
    }
    if (op === "set") args.value = value;
    if (op === "select") { args.ability = ability; args.page = level; }
    valueBusy = true;
    text("ValuesMessage", "等待游戏确认…");
    var id = request("values", args);
    renderValues();
    $.Schedule(12, function () {
      if (!model.requests[id]) return;
      delete model.requests[id];
      valueBusy = false;
      text("ValuesMessage", "请求未确认，请刷新。");
      renderValues();
    });
  }
  function valueField(parent, skill, field, level, disabled) {
    var current = array(field.levelValues)[level - 1];
    if (!current) return;
    var row = $.CreatePanel("Panel", parent, ""), title = $.CreatePanel("Label", row, "");
    row.AddClass("ValueField");
    title.AddClass("SearchHelp");
    var statuses = { experimental: " · 结算待验证", display: " · 仅提示用", metadata: " · 仅查看", kv_only: " · 仅记录本轮数值", unavailable: " · 无法从引擎读取" };
    title.text = field.label + " · 原值 " + current.base + (statuses[field.status] || "");
    if (boolean(field.readonly)) return;
    var controls = $.CreatePanel("Panel", row, "");
    controls.AddClass("ValueInputs");
    var slider = $.CreatePanel("Slider", controls, "", { direction: "horizontal", min: 0, max: 1 });
    slider.AddClass("HorizontalSlider");
    var entry = $.CreatePanel("TextEntry", controls, "", { maxchars: 32 });
    entry.AddClass("ValueNumber");
    entry.text = String(current.value);
    var low = Number(field.sliderMin === undefined ? field.min : field.sliderMin), span = Number(field.sliderMax) - low, step = Number(field.step);
    var position = Math.max(0, Math.min(1, (Number(current.value) - low) / span));
    if (typeof slider.SetValueNoEvents === "function") slider.SetValueNoEvents(position);
    else slider.value = position;
    slider.enabled = entry.enabled = !disabled;
    slider.SetPanelEvent("onvaluechanged", function () {
      if (disabled) return;
      entry.text = String(Number((low + Math.round(Number(slider.value) * span / step) * step).toFixed(6)));
    });
    function submit() {
      var input = String(entry.text || "").trim();
      var number = Number(input);
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(input) ||
          !isFinite(number) || number < Number(field.min) || number > Number(field.max)) {
        text("ValuesMessage", "请输入有效数值。");
        return;
      }
      valueAction("set", skill.name, field.name, level, number);
    }
    entry.SetPanelEvent("ontextentrysubmit", submit);
    valueButton(controls, "应用", submit).enabled = !disabled;
    valueButton(controls, "还原", function () { valueAction("reset", skill.name, field.name, level); }).enabled = !disabled && boolean(current.changed);
  }
  function renderValues() {
    var drawer = panel("ValuesDrawer"), tools = panel("ValuesTools");
    if (!drawer || !tools) return;
    var available = values && boolean(values.supported);
    drawer.visible = !!available;
    if (!available) { panel("EditorDock").SetHasClass("ShowValues", false); valueSignature = ""; return; }
    var skills = values.byAbility || {}, names = Object.keys(skills).sort(), enabled = boolean(values.enabled);
    if (values.selected && skills[values.selected] && values.selected !== valueSkill) {
      valueSkill = values.selected; valueLevel = 0;
    }
    if (!skills[valueSkill]) { valueSkill = names[0] || null; valueLevel = 0; }
    var skill = valueSkill && skills[valueSkill];
    if (skill && (!valueLevel || valueLevel > Number(skill.levels))) valueLevel = Number(skill.level) || 1;
    var disabled = valueBusy || busy();
    panel("ValuesToggle").enabled = !disabled && (enabled || names.length > 0);
    text("ValuesToggleLabel", enabled ? "关闭并恢复数值" : "启用数值插件");
    var page = Number(values.page) || 1, pages = Number(values.pages) || 1;
    panel("ValuePages").visible = pages > 1;
    panel("ValuePrevious").enabled = !disabled && page > 1;
    panel("ValueNext").enabled = !disabled && page < pages;
    text("ValuePageText", page + " / " + pages);
    var signature = JSON.stringify([names, skill, valueLevel, page, pages, enabled, disabled]);
    if (signature === valueSignature) return;
    valueSignature = signature;
    var options = panel("ValueSkillRows"), levels = panel("ValueLevelRows"), fields = panel("ValueFields");
    options.RemoveAndDeleteChildren();
    levels.RemoveAndDeleteChildren();
    fields.RemoveAndDeleteChildren();
    names.forEach(function (name) {
      valueButton(options, localized("#DOTA_Tooltip_ability_" + name, name), function () {
        if (values.selected && name !== valueSkill) { valueAction("select", name, null, 1); return; }
        valueSkill = name; valueLevel = 0; renderValues();
      }, valueSkill === name);
    });
    if (!skill) { text("ValuesMessage", "当前技能的 KV 中没有可展示的数值字段。"); return; }
    for (var index = 1; index <= Number(skill.levels); index++) {
      (function (level) {
        valueButton(levels, "等级 " + level, function () { valueLevel = level; renderValues(); }, valueLevel === level);
      })(index);
    }
    array(skill.fields).forEach(function (field) { valueField(fields, skill, field, valueLevel, !enabled || disabled); });
  }
  function rgbHex(rgb) {
    return "#" + [rgb.r, rgb.g, rgb.b].map(function (v) { var s = v.toString(16); return s.length < 2 ? "0" + s : s; }).join("");
  }
  function showColor(rgb) {
    colorUpdating = true;
    colorDraft = { r: rgb.r, g: rgb.g, b: rgb.b };
    ["r", "g", "b"].forEach(function (key) { var id = key.toUpperCase(), slider = panel("Color" + id); if (typeof slider.SetValueNoEvents === "function") slider.SetValueNoEvents(rgb[key] / 255); else slider.value = rgb[key] / 255; text("Color" + id + "Value", String(rgb[key])); });
    panel("ColorSwatch").style.backgroundColor = rgbHex(rgb);
    panel("ColorHex").text = rgbHex(rgb);
    colorUpdating = false;
  }
  function renderColor() {
    var enabled = !!visual && visual.protocol === 1 && visual.supported && !busy();
    ["ColorTint", "ColorPreview", "ColorReset", "ColorHex", "ColorTarget", "ColorR", "ColorG", "ColorB"].forEach(function (id) { panel(id).enabled = enabled; });
    panel("ColorStop").enabled = enabled && (visual.preview || visual.loading);
    panel("ColorPreview").enabled = enabled && !visual.loading;
    text("ColorStatus", visual && visual.supported ? (visual.tinted || 0) + " 个模型 · " + (visual.loading ? "光效预载中" : "光效" + (visual.preview ? "开启" : "关闭")) : "仅官方英雄试玩可调色。");
    var skills = visual && visual.skillColor;
    panel("SkillColorToggle").enabled = enabled && !!skills && (boolean(skills.available) || boolean(skills.enabled));
    text("SkillColorToggleText", skills && boolean(skills.enabled) ? "关闭技能调色" : "开启技能调色");
    var skillStatus = "请进入官方英雄试玩";
    if (skills && boolean(skills.pack)) {
      if (!boolean(skills.available)) skillStatus = "当前英雄没有支持调色的技能";
      else if (boolean(skills.enabled) && skills.warmup !== "ready") skillStatus = "正在预载技能粒子…";
      else skillStatus = skills.names || "施放技能查看颜色";
    } else if (skills && visual.supported) skillStatus = "请下载创意工坊地图 OMG: Myriad Forge，再重新准备";
    text("SkillColorStatus", skillStatus);
  }
  function colorOperation(op) {
    if (!visual || !visual.supported || busy()) return;
    var args = { op: op };
    if (["tint", "color", "preview"].indexOf(op) >= 0) { args.r = colorDraft.r; args.g = colorDraft.g; args.b = colorDraft.b; }
    if (op === "tint") { var target = panel("ColorTarget").GetSelected(); args.target = target ? target.id : "all"; }
    request("visual", args);
  }
  function colorChanged() {
    if (colorUpdating || !visual || !visual.supported) return;
    var rgb = { r: Math.round(panel("ColorR").value * 255), g: Math.round(panel("ColorG").value * 255), b: Math.round(panel("ColorB").value * 255) };
    showColor(rgb);
    var token = ++colorToken;
    $.Schedule(0.08, function () { if (token === colorToken) colorOperation("color"); });
  }

  function panel(id) {
    return root.FindChildTraverse(id);
  }
  function text(id, value) {
    var node = panel(id);
    if (node) node.text = String(value || "");
  }
  function boolean(value) {
    return value === true || value === 1 || value === "1" || value === "true";
  }
  function normalized(item) {
    var copy = {},
      key;
    for (key in item)
      if (Object.prototype.hasOwnProperty.call(item, key))
        copy[key] = item[key];
    copy.owned = boolean(item.owned);
    copy.readonly =
      item.readonly === undefined ? !copy.owned : boolean(item.readonly);
    copy.hidden = boolean(item.hidden);
    copy.active = boolean(item.active);
    copy.requiresRisk = boolean(item.requiresRisk);
    return copy;
  }
  function array(value) {
    if (!value) return [];
    if (Object.prototype.toString.call(value) === "[object Array]")
      return value;
    var keys = Object.keys(value).filter(function (key) {
      return /^\d+$/.test(key);
    });
    keys.sort(function (a, b) {
      return Number(a) - Number(b);
    });
    return keys.map(function (key) {
      return value[key];
    });
  }
  function localized(token, fallback) {
    var value;
    try {
      value = $.Localize(token);
    } catch (error) {
      value = "";
    }
    return value && value !== token && value !== token.replace(/^#/, "")
      ? value
      : fallback;
  }
  function abilityName(item) {
    return localized(
      item.localizationToken || "#DOTA_Tooltip_ability_" + item.name,
      item.localizedName || item.name
    );
  }
  function heroName(name) {
    return name
      ? localized("#" + name, name.replace(/^npc_dota_hero_/, ""))
      : "来源未确认";
  }
  function busy() {
    return !!model.mutation || !!model.pending;
  }
  function status(message, kind) {
    text("OperationStatus", message);
    panel("StatusBlock").SetHasClass("Error", kind === "error");
    panel("StatusBlock").SetHasClass("Pending", kind === "pending");
  }
  var nativeRemoval = null;
  function skillMutation(action) {
    return ["add", "level", "remove", "remove_native"].indexOf(action) >= 0;
  }
  function request(action, values) {
    var id = "ui-" + ++model.sequence,
      payload = { requestId: id, action: action };
    var key;
    for (key in values)
      if (Object.prototype.hasOwnProperty.call(values, key))
        payload[key] = values[key];
    model.requests[id] = payload;
    if (action === "catalog") model.latestCatalog = id;
    if (skillMutation(action)) {
      if (busy()) {
        delete model.requests[id];
        return;
      }
      model.mutation = id;
      status("等待服务器确认…", "pending");
      renderSkills();
      updateEnabled();
      $.Schedule(12, function () {
        if (model.mutation === id) {
          model.mutation = null;
          status("服务器响应超时，操作结果未确认。请刷新状态。", "error");
          updateEnabled();
        }
      });
    }
    GameEvents.SendCustomGameEventToServer(REQUEST, payload);
    return id;
  }
  function catalogRequest() {
    request("catalog", {
      query: model.query,
      category: model.category,
      page: model.page,
      pageSize: model.pageSize
    });
  }
  function skillRow(parent, item, readonly) {
    var row = $.CreatePanel("Panel", parent, ""),
      icon,
      copy,
      title,
      meta;
    row.AddClass("AbilityRow");
    icon = $.CreatePanel("DOTAAbilityImage", row, "");
    icon.AddClass("AbilityIcon");
    icon.abilityname = item.name;
    icon.hittest = false;
    copy = $.CreatePanel("Panel", row, "");
    copy.AddClass("AbilityCopy");
    copy.hittest = false;
    title = $.CreatePanel("Label", copy, "");
    title.AddClass("AbilityName");
    title.text = abilityName(item);
    meta = $.CreatePanel("Label", copy, "");
    meta.AddClass("AbilityMeta");
    meta.text = readonly
      ? "等级 " + item.level + (item.hidden ? " · 隐藏" : "")
      : "等级 " +
        item.level +
        " / " +
        item.maxLevel +
        (item.hidden ? " · 隐藏" : "");
    if (!readonly) {
      actionButton(row, "−", item, Number(item.level) - 1, false);
      actionButton(row, "+", item, Number(item.level) + 1, false);
      actionButton(row, "×", item, null, true);
    }
    if (readonly && Number(item.removeInstance) > 0) {
      var instance = Number(item.removeInstance);
      var remove = valueButton(row, nativeRemoval === instance ? "确认移除" : "移除", function () {
        if (busy()) return;
        if (nativeRemoval !== instance) {
          nativeRemoval = instance;
          status("再次点击确认移除。重新进入试玩可恢复。", "pending");
          renderSkills();
          return;
        }
        nativeRemoval = null;
        request("remove_native", { ability: item.name, instance: instance });
      });
      remove.enabled = !busy();
    }
    if (values && values.byAbility && values.byAbility[item.name]) {
      valueButton(row, "数值", function () {
        panel("EditorDock").SetHasClass("ShowValues", true);
        if (values.selected && item.name !== valueSkill) { valueAction("select", item.name, null, 1); return; }
        valueSkill = item.name; valueLevel = 0;
        renderValues();
      });
    }
  }
  function actionButton(parent, title, item, level, remove) {
    var button = $.CreatePanel("Button", parent, ""),
      label;
    button.AddClass("SkillAction");
    if (remove) button.AddClass("RemoveAction");
    button.enabled =
      !busy() &&
      item.owned === true &&
      !item.readonly &&
      (remove || (level >= 0 && level <= Number(item.maxLevel)));
    button.SetPanelEvent("onactivate", function () {
      if (busy() || !item.owned || item.readonly) return;
      request(
        remove ? "remove" : "level",
        remove ? { ability: item.name } : { ability: item.name, level: level }
      );
    });
    label = $.CreatePanel("Label", button, "");
    label.text = title;
    label.hittest = false;
  }
  function renderSkills() {
    var owned = panel("OwnedSkills"),
      native = panel("NativeSkills"),
      ownCount = 0,
      nativeCount = 0;
    owned.RemoveAndDeleteChildren();
    native.RemoveAndDeleteChildren();
    model.skills.forEach(function (item) {
      if (item.owned === true && !item.readonly) {
        skillRow(owned, item, false);
        ownCount++;
      } else {
        skillRow(native, item, true);
        nativeCount++;
      }
    });
    text("OwnedCount", ownCount + " 个");
    text("NativeSummary", "原技能与天赋 · " + nativeCount + " 项");
    panel("OwnedEmpty").visible = ownCount === 0;
  }
  function renderCatalog() {
    var list = panel("CatalogSkills"),
      catalog = model.catalog;
    list.RemoveAndDeleteChildren();
    if (!catalog) {
      panel("CatalogEmpty").visible = true;
      updateEnabled();
      return;
    }
    array(catalog.items).forEach(function (item) {
      var row = $.CreatePanel("Button", list, ""),
        icon,
        copy,
        title,
        meta;
      row.AddClass("AbilityRow");
      row.AddClass("CatalogRow");
      row.SetHasClass(
        "Selected",
        !!model.selected && model.selected.name === item.name
      );
      icon = $.CreatePanel("DOTAAbilityImage", row, "");
      icon.AddClass("AbilityIcon");
      icon.abilityname = item.name;
      icon.hittest = false;
      copy = $.CreatePanel("Panel", row, "");
      copy.AddClass("AbilityCopy");
      copy.hittest = false;
      title = $.CreatePanel("Label", copy, "");
      title.AddClass("AbilityName");
      title.text = abilityName(item);
      meta = $.CreatePanel("Label", copy, "");
      meta.AddClass("AbilityMeta");
      meta.text =
        heroName(item.sourceHero) +
        (item.requiresRisk ? " · 高级项目" : " · 效果待验证");
      row.SetPanelEvent("onactivate", function () {
        model.selected = item;
        model.allowRisk = false;
        panel("AllowRisk").checked = false;
        renderCatalog();
        renderSelected();
      });
    });
    panel("CatalogEmpty").visible = Number(catalog.total) === 0;
    text("CatalogEmpty", "没有匹配技能，请调整搜索或分类。");
    text("CatalogCount", catalog.total + " 项");
    text(
      "PageLabel",
      catalog.page +
        " / " +
        Math.max(1, Math.ceil(catalog.total / catalog.pageSize))
    );
    updateEnabled();
  }
  function renderSelected() {
    var item = model.selected;
    text("SelectedName", item ? abilityName(item) : "选择一个技能");
    text("SelectedInternal", item ? item.name : "");
    text(
      "DependencyNote",
      item
        ? item.dependencyNote || "技能效果与声音、粒子需实际试玩验证。"
        : "添加不等于完整效果兼容；复杂技能请逐项验证。"
    );
    panel("SelectedSkill").SetHasClass(
      "HasRisk",
      !!item && !!item.requiresRisk
    );
    updateEnabled();
  }
  function updateEnabled() {
    var selected = model.selected,
      duplicate = false,
      catalog = model.catalog;
    model.skills.forEach(function (skill) {
      if (selected && skill.name === selected.name) duplicate = true;
    });
    panel("AddSkill").enabled =
      !!selected &&
      !busy() &&
      !duplicate &&
      (!selected.requiresRisk || model.allowRisk);
    panel("PreviousPage").enabled = !!catalog && model.page > 1;
    panel("NextPage").enabled =
      !!catalog && model.page * model.pageSize < Number(catalog.total);
    renderColor();
    renderValues();
  }
  function confirmation(payload, sent) {
    if (!sent || !skillMutation(sent.action)) return;
    if (sent.action === "remove_native") {
      status(payload.error || "原生技能已移除。", "success");
      return;
    }
    var found = null;
    model.skills.forEach(function (item) {
      if (item.name === sent.ability && item.owned === true) found = item;
    });
    if (sent.action === "add" && found)
      status(
        "已添加：" + abilityName(found) + " · 等级 " + found.level,
        "success"
      );
    else if (
      sent.action === "level" &&
      found &&
      Number(found.level) === sent.level
    )
      status(
        "等级已确认：" + abilityName(found) + " · " + found.level,
        "success"
      );
    else if (sent.action === "remove" && !found)
      status(
        "已删除：" +
          localized("#DOTA_Tooltip_ability_" + sent.ability, sent.ability),
        "success"
      );
    else status("服务器未确认预期技能状态。请刷新后检查。", "error");
  }
  function receive(payload) {
    if (!payload || typeof payload !== "object") return;
    var sent = model.requests[payload.requestId],
      catalog = payload.catalog;
    if (
      typeof payload.revision === "number" &&
      payload.revision < model.revision
    )
      return;
    if (typeof payload.revision === "number") model.revision = payload.revision;
    visual = payload.visual && payload.visual.protocol === 1 ? payload.visual : null;
    values = payload.values && Number(payload.values.protocol) === 1 ? payload.values : null;
    if (sent && sent.action === "values") {
      valueBusy = false;
      text("ValuesMessage", payload.error || "技能数值已同步。");
    }
    if ((sent && sent.action === "visual") || payload.requestId === "visual-ready") text("ColorMessage", payload.error || (payload.ok ? "调色状态已由游戏确认。" : "调色操作未确认。"));
    if (visual && visual.palette && (!sent || sent.action !== "visual" || sent.op !== "color")) showColor(visual.palette);
    model.skills = array(payload.skills).map(normalized);
    model.pending =
      payload.pending && payload.pending.ability ? payload.pending : null;
    if (payload.hero)
      text("CurrentHero", heroName(payload.hero.unitName || payload.hero.name));
    if (
      catalog &&
      Number(catalog.pageSize) === model.pageSize &&
      catalog.query === model.query &&
      catalog.category === model.category &&
      (!sent ||
        sent.action !== "catalog" ||
        model.latestCatalog === payload.requestId) &&
      (catalog.page === model.page ||
        (sent &&
          sent.action === "catalog" &&
          model.latestCatalog === payload.requestId))
    ) {
      model.catalog = catalog;
      model.catalog.items = array(catalog.items).map(normalized);
      model.page = Number(catalog.page) || 1;
    }
    if (model.mutation === payload.requestId && !model.pending)
      model.mutation = null;
    if (!boolean(payload.ok))
      status(payload.error || "服务器拒绝了操作。", "error");
    else if (model.pending)
      status(
        "正在预载来源英雄资源：" +
          localized(
            "#DOTA_Tooltip_ability_" + model.pending.ability,
            model.pending.ability
          ) +
          "。完成后由服务器确认添加。",
        "pending"
      );
    else if (model.mutation) status("等待服务器确认…", "pending");
    else if (sent && skillMutation(sent.action))
      confirmation(payload, sent);
    else if (payload.error) status(payload.error, "success");
    else status("状态已同步。技能效果仍须实际试玩。", "success");
    if (sent && !model.pending) delete model.requests[payload.requestId];
    renderSkills();
    renderCatalog();
    renderSelected();
  }
  function searchNow() {
    model.searchToken++;
    model.query = String(panel("SkillSearch").text || "").slice(0, 96);
    model.page = 1;
    model.selected = null;
    model.allowRisk = false;
    model.catalog = null;
    panel("AllowRisk").checked = false;
    renderCatalog();
    renderSelected();
    catalogRequest();
  }
  function searchChanged() {
    var token = ++model.searchToken;
    $.Schedule(0.25, function () {
      if (token === model.searchToken) searchNow();
    });
  }
  function categoryChanged() {
    var selected = panel("SkillCategory").GetSelected(),
      category = selected && selected.id;
    if (!categories[category]) return;
    model.category = category;
    searchNow();
  }
  function pageChange(delta) {
    if (!model.catalog) return;
    var pages = Math.max(1, Math.ceil(model.catalog.total / model.pageSize));
    model.page = Math.max(1, Math.min(pages, model.page + delta));
    catalogRequest();
  }
  function add() {
    var item = model.selected;
    if (!item || busy() || (item.requiresRisk && !model.allowRisk)) return;
    request("add", { ability: item.name, allowRisk: model.allowRisk });
  }
  function init() {
    GameEvents.Subscribe(RESPONSE, receive);
    panel("SkillCategory").SetSelected("default");
    panel("ColorTarget").SetSelected("all");
    updateEnabled();
    $.Schedule(0, function () {
      request("snapshot", {});
      catalogRequest();
    });
  }
  return {
    Init: init,
    Refresh: function () {
      request("snapshot", {});
      catalogRequest();
    },
    Toggle: function () {
      var node = panel("EditorDock");
      node.ToggleClass("Collapsed");
      text("ToggleGlyph", node.BHasClass("Collapsed") ? "+" : "−");
    },
    ToggleNative: function () {
      panel("EditorDock").ToggleClass("ShowNative");
    },
    ToggleColors: function () { panel("EditorDock").ToggleClass("ShowColors"); },
    ToggleValuesDrawer: function () { panel("EditorDock").ToggleClass("ShowValues"); renderValues(); },
    ToggleValues: function () { valueAction(values && boolean(values.enabled) ? "off" : "on"); },
    ValuePage: function (delta) {
      if (!values || !valueSkill) return;
      var page = Number(values.page) + delta;
      if (page >= 1 && page <= Number(values.pages)) valueAction("select", valueSkill, null, page);
    },
    ColorOperation: colorOperation,
    ToggleSkillColor: function () {
      var skills = visual && visual.skillColor;
      if (skills) colorOperation(boolean(skills.enabled) ? "skills_off" : "skills_on");
    },
    ColorChanged: colorChanged,
    ColorHexChanged: function () {
      var hex = String(panel("ColorHex").text || "");
      if (!/^#[a-fA-F0-9]{6}$/.test(hex)) { status("颜色格式应为 #RRGGBB。", "error"); return; }
      showColor({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
      colorOperation("color");
    },
    Close: function () {
      request("panel", { mode: "close" });
    },
    SearchChanged: searchChanged,
    SearchNow: searchNow,
    CategoryChanged: categoryChanged,
    Page: pageChange,
    Add: add,
    RiskChanged: function () {
      model.allowRisk = panel("AllowRisk").checked === true;
      updateEnabled();
    }
  };
})();
CurrentAbilityEditor.Init();
