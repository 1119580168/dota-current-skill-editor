// The DOM is a view of the local server's readback. It never edits game state
// optimistically, runs scripts, or infers authority from installed tool files.
const bridge = window.currentSkills;
const $ = (id) => document.getElementById(id);
const PAGE_SIZE = 5;
const categories = new Set([
  "default",
  "complex",
  "innate",
  "hidden",
  "talent",
  "item",
  "generic",
  "all",
]);
const model = {
  ownedRunning: false,
  editorConnected: false,
  editorReady: false,
  editable: false,
  installed: false,
  gameRunning: false,
  hero: null,
  skills: [],
  pending: null,
  panel: {
    supported: false,
    kind: "desktop",
    requested: false,
    ready: false,
    reason: "",
  },
  panelAction: "",
  runtimeEpoch: "",
  revision: -1,
  catalog: null,
  query: "",
  category: "default",
  page: 1,
  selection: null,
  busy: false,
  catalogBusy: false,
  message: "",
  messageScope: "",
  tone: "neutral",
};
const names = new Map();
let visualState = null, colorBusy = false, colorTimer, colorDraft = { r: 90, g: 190, b: 255 }, colorQueued = false, colorEditing = false;
let valuesState = null, valuesBusy = false, selectedValueSkill = "", selectedValueLevel = 0, valueSignature = "";

async function skillValuesAction(op, ability, field, level, value) {
  if (valuesBusy || !canEdit() || !valuesState?.supported) return;
  const payload = { action: "values", op };
  if (op === "set" || op === "reset") Object.assign(payload, { ability, field, level });
  if (op === "set") payload.value = value;
  if (op === "select") Object.assign(payload, { ability, page: level });
  const feedback = $("skill-value-feedback");
  const serial = runtimeSerial;
  valuesBusy = true;
  feedback.textContent = "等待游戏确认…";
  renderSkillValues();
  try {
    const reply = await invoke(payload);
    if (serial === runtimeSerial) feedback.textContent = reply?.error || (reply?.ok ? "技能数值已同步。" : "结果未确认，请刷新。");
  } catch (error) {
    if (serial === runtimeSerial) feedback.textContent = error.message;
  } finally {
    if (serial === runtimeSerial) { valuesBusy = false; renderSkillValues(); }
  }
}

function skillValueField(skill, field, level, disabled) {
  const current = array(field.levelValues)[level - 1];
  const row = node("div", "skill-value-row");
  if (!current) return row;
  const statuses = { experimental: " · 结算待验证", display: " · 仅提示用", metadata: " · 仅查看", kv_only: " · 仅记录本轮数值", unavailable: " · 无法从引擎读取" };
  row.append(node("p", "editor-help", `${field.label} · 原值 ${current.base}${statuses[field.status] || ""}`));
  if (field.readonly) return row;
  const layout = node("div", "skill-value-controls");
  const slider = node("input"), entry = node("input");
  slider.type = "range";
  entry.type = "number";
  entry.min = field.min;
  slider.min = field.sliderMin ?? field.min;
  slider.max = field.sliderMax;
  entry.max = field.max;
  slider.step = field.step;
  entry.step = "any";
  slider.value = current.value;
  entry.value = current.value;
  slider.disabled = entry.disabled = disabled;
  slider.setAttribute("aria-label", field.label + "滑条");
  entry.setAttribute("aria-label", field.label + "输入框");
  slider.addEventListener("input", () => { entry.value = slider.value; });
  entry.addEventListener("input", () => { if (entry.value !== "") slider.value = entry.value; });
  const submit = () => {
    if (entry.value === "" || !entry.checkValidity()) {
      $("skill-value-feedback").textContent = `请输入 ${field.min} 到 ${field.max} 之间的数值。`;
      return;
    }
    skillValuesAction("set", skill.name, field.name, level, entry.valueAsNumber);
  };
  entry.addEventListener("keydown", (event) => { if (event.key === "Enter") submit(); });
  const apply = node("button", "editor-button", "应用"), reset = node("button", "editor-button", "还原");
  apply.type = reset.type = "button";
  apply.disabled = disabled;
  reset.disabled = disabled || !current.changed;
  apply.addEventListener("click", submit);
  reset.addEventListener("click", () => skillValuesAction("reset", skill.name, field.name, level));
  layout.append(slider, entry, apply, reset);
  row.append(layout);
  return row;
}

function renderSkillValues() {
  const panel = $("skill-values");
  panel.hidden = !valuesState?.supported;
  if (panel.hidden) { valueSignature = ""; return; }
  const skills = valuesState.byAbility || {};
  const ids = Object.keys(skills).sort();
  if (valuesState.selected && Object.hasOwn(skills, valuesState.selected) && valuesState.selected !== selectedValueSkill) {
    selectedValueSkill = valuesState.selected;
    selectedValueLevel = 0;
  }
  if (!Object.hasOwn(skills, selectedValueSkill)) {
    selectedValueSkill = ids[0] || "";
    selectedValueLevel = 0;
  }
  const skill = skills[selectedValueSkill];
  if (skill && (!selectedValueLevel || selectedValueLevel > skill.levels)) selectedValueLevel = skill.level || 1;
  const locked = valuesBusy || !canEdit();
  const page = valuesState.page || 1, pages = valuesState.pages || 1;
  $("skill-value-pages").hidden = pages <= 1;
  $("skill-value-page").textContent = `${page} / ${pages}`;
  $("skill-value-previous").disabled = locked || page <= 1;
  $("skill-value-next").disabled = locked || page >= pages;
  const signature = JSON.stringify([ids, skill, selectedValueLevel, page, pages, valuesState.enabled, locked]);
  if (signature === valueSignature) return;
  valueSignature = signature;
  const toggle = $("skill-values-toggle");
  toggle.textContent = valuesState.enabled ? "关闭并恢复数值" : "启用数值插件";
  toggle.disabled = locked || (!skill && !valuesState.enabled);
  const selector = $("skill-value-skill"), level = $("skill-value-level");
  selector.replaceChildren(...ids.map((id) => new Option(displayName(model.skills.find((item) => item.name === id) || {name: id}), id)));
  selector.value = selectedValueSkill;
  level.replaceChildren(...Array.from({ length: skill?.levels || 0 }, (_, index) => new Option(String(index + 1), String(index + 1))));
  level.value = String(selectedValueLevel);
  selector.disabled = level.disabled = !skill || locked;
  $("skill-value-fields").replaceChildren(...(skill ? array(skill.fields).map((field) =>
    skillValueField(skill, field, selectedValueLevel, locked || !valuesState.enabled)) : []));
  if (!skill) $("skill-value-feedback").textContent = "当前技能的 KV 中没有可展示的数值字段。";
}
const colorHex = (rgb) => "#" + [rgb.r, rgb.g, rgb.b].map((v) => v.toString(16).padStart(2, "0")).join("");
function renderColor() {
  const supported = canEdit() && visualState?.protocol === 1 && visualState.supported;
  for (const id of ["color-tint", "color-preview", "color-stop", "color-reset", "color-picker", "color-hex", "color-target", "color-r", "color-g", "color-b"])
    $(id).disabled = !supported || (colorBusy && !["color-r", "color-g", "color-b", "color-picker", "color-hex"].includes(id));
  $("color-stop").disabled = !supported || colorBusy || !visualState?.preview;
  $("color-status").textContent = visualState?.supported ? `${visualState.tinted || 0} 个模型 · ${visualState.loading ? "光效预载中" : "光效" + (visualState.preview ? "开启" : "关闭")}` : "仅官方试玩";
  $("color-preview").disabled = !supported || colorBusy || visualState?.loading;
  $("color-stop").disabled = !supported || colorBusy || (!visualState?.preview && !visualState?.loading);
  const skills = visualState?.skillColor;
  $("color-skill-toggle").disabled = !supported || colorBusy || !(skills?.available || skills?.enabled);
  $("color-skill-toggle").textContent = skills?.enabled ? "关闭技能调色" : "开启技能调色";
  $("color-skill-status").textContent = !visualState?.supported ? "仅官方英雄试玩"
    : !skills?.pack ? "请下载创意工坊地图 OMG: Myriad Forge，再重新准备"
    : !skills.available ? "当前英雄没有支持调色的技能"
    : skills.enabled && skills.warmup !== "ready" ? "正在预载技能粒子…" : skills.names || "施放技能查看颜色";
  if (!colorEditing && visualState?.palette && !colorBusy) setColorDraft(visualState.palette, false);
}
function setColorDraft(rgb, send = true) {
  if ([rgb.r, rgb.g, rgb.b].some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return;
  colorDraft = { ...rgb };
  $("color-picker").value = colorHex(rgb);
  $("color-hex").value = colorHex(rgb);
  for (const key of ["r", "g", "b"]) { $("color-" + key).value = rgb[key]; $("color-" + key + "-value").value = rgb[key]; }
  if (send && visualState?.supported) {
    colorEditing = true; colorQueued = true;
    clearTimeout(colorTimer);
    colorTimer = setTimeout(() => colorOperation("color"), 80);
  }
}
async function colorOperation(op) {
  if (colorBusy) { if (op === "color") colorQueued = true; return; }
  if (!canEdit() || !visualState?.supported) return;
  colorQueued = false; colorBusy = true;
  const serial = runtimeSerial;
  const payload = { action: "visual", op };
  if (["tint", "color", "preview"].includes(op)) Object.assign(payload, colorDraft);
  if (op === "tint") payload.target = $("color-target").value;
  renderColor();
  try {
    const result = await invoke(payload);
    if (serial === runtimeSerial) $("color-feedback").textContent = result?.error || (result?.ok ? "颜色已由游戏确认。" : "没有收到调色确认。");
  } catch (error) { if (serial === runtimeSerial) $("color-feedback").textContent = error.message; }
  finally {
    colorBusy = false;
    if (serial === runtimeSerial && colorQueued) colorTimer = setTimeout(() => colorOperation("color"), 80);
    else { colorEditing = false; renderColor(); }
  }
}
const retiredEpochs = new Set();
let composing = false,
  searchTimer,
  catalogSerial = 0,
  runtimeSerial = 0,
  requestTimer;
let unstate, uneditor;
const bool = (value) =>
  value === true || value === 1 || value === "1" || value === "true";
const text = (value, limit = 400) =>
  typeof value === "string" ? value.slice(0, limit) : "";
const integer = (value, fallback = 0) =>
  Number.isInteger(Number(value)) ? Number(value) : fallback;
const array = (value) =>
  Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.keys(value)
          .filter((key) => /^\d+$/.test(key))
          .sort((a, b) => Number(a) - Number(b))
          .map((key) => value[key])
      : [];
const abilityID = (value) =>
  typeof value === "string" && /^[a-z][a-z0-9_]{0,127}$/.test(value);
const canRead = () => model.ownedRunning && model.editorConnected;
const canEdit = () =>
  canRead() &&
  model.editorReady &&
  model.editable &&
  !!model.hero &&
  !model.busy &&
  !model.pending;
const nativeHeroName = (name) =>
  text(name)
    .replace(/^npc_dota_hero_/, "")
    .replace(/_/g, " ")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
const displayName = (item) =>
  text(item.localizedName || names.get(item.name) || item.name, 160);

function validPanelState(value) {
  return (
    value &&
    typeof value === "object" &&
    typeof value.supported === "boolean" &&
    ["demo", "addon", "desktop"].includes(value.kind) &&
    typeof value.requested === "boolean" &&
    typeof value.ready === "boolean" &&
    typeof value.reason === "string"
  );
}

function panelState(value) {
  if (!validPanelState(value))
    return {
      supported: false,
      kind: "desktop",
      requested: false,
      ready: false,
      reason: "服务器尚未提供游戏内面板状态；请使用桌面编辑。",
    };
  const supported = value.supported && value.kind !== "desktop";
  return {
    supported,
    kind: value.kind,
    requested: supported && value.requested,
    ready: supported && value.ready,
    reason: text(value.reason, 600),
  };
}

function renderPanel() {
  const panel = model.panel;
  const active = panel.requested || panel.ready;
  const connected = canRead();
  const editing = canEdit();
  $("editor-panel-open").disabled = !editing || !panel.supported || active;
  $("editor-panel-close").disabled = !editing || !panel.supported || !active;
  $("editor-panel-open").setAttribute(
    "aria-busy",
    String(model.panelAction === "open"),
  );
  $("editor-panel-close").setAttribute(
    "aria-busy",
    String(model.panelAction === "close"),
  );
  const status = !connected
    ? "等待本机连接"
    : model.panelAction
      ? model.panelAction === "open"
        ? "正在请求打开…"
        : "正在请求关闭…"
      : !panel.supported
        ? "仅桌面编辑"
        : panel.ready
          ? "游戏内面板已就绪"
          : panel.requested
            ? "已请求 · 等待游戏内界面确认"
            : "可以打开游戏内面板";
  $("editor-panel-status").textContent = status;
  $("editor-panel-status").dataset.status = !connected
    ? "waiting"
    : model.panelAction || (panel.requested && !panel.ready)
      ? "loading"
      : panel.supported && panel.ready
        ? "ready"
        : "desktop";
  $("editor-panel-reason").textContent = !connected
    ? "连接本机英雄后读取支持范围。官方试玩或支持的本地游廊可切换游戏内面板；普通比赛仅使用桌面。"
    : panel.reason ||
      (panel.supported
        ? "游戏内面板可用于当前本地地图，桌面编辑始终可用。"
        : "当前地图只使用桌面编辑。普通比赛不加载游戏内面板。");
}

function message(value, tone = "neutral", scope = "") {
  model.message = text(value, 800);
  model.messageScope = scope;
  model.tone = tone;
  renderControls();
}
function panelMessage(value, tone = "neutral") {
  message(value, tone, "panel");
}
function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}
function skillCopy(skill) {
  const copy = node("div", "editor-skill-copy");
  copy.append(
    node("strong", "", displayName(skill)),
    node("code", "", skill.name),
  );
  const details = [
    bool(skill.hidden) ? "隐藏" : "",
    bool(skill.active) ? "" : "未激活",
  ].filter(Boolean);
  if (details.length) copy.append(node("small", "", details.join(" · ")));
  return copy;
}
function owned(skill) {
  return bool(skill.owned) && !bool(skill.readonly);
}
function levelButton(label, title, action, skill, level) {
  const button = node("button", "editor-button editor-level-button", label);
  button.type = "button";
  button.title = title;
  button.setAttribute("aria-label", `${displayName(skill)}：${title}`);
  button.dataset.editorMutation = action;
  button.dataset.ability = skill.name;
  button.disabled =
    !canEdit() || level < 0 || level > Math.min(100, integer(skill.maxLevel));
  button.addEventListener("click", () => mutate(action, skill.name, level));
  return button;
}
let nativeRemoval = null;
function renderSkills() {
  const added = model.skills.filter(owned),
    native = model.skills.filter((skill) => !owned(skill));
  $("editor-owned-count").textContent = `${added.length} 项`;
  $("editor-native-count").textContent = String(native.length);
  const addedRows = added.map((skill) => {
    const row = node("div", "editor-skill-row");
    row.dataset.ownedSkill = skill.name;
    const controls = node("div", "editor-level-controls");
    controls.append(
      levelButton("−", "降低一级", "level", skill, integer(skill.level) - 1),
      node("span", "editor-level-value", String(skill.level)),
      levelButton("+", "提升一级", "level", skill, integer(skill.level) + 1),
    );
    const remove = node("button", "editor-button editor-remove", "删除");
    remove.type = "button";
    remove.dataset.editorMutation = "remove";
    remove.dataset.ability = skill.name;
    remove.disabled = !canEdit();
    remove.setAttribute("aria-label", `删除工具新增技能 ${displayName(skill)}`);
    remove.addEventListener("click", () => mutate("remove", skill.name));
    controls.append(remove);
    row.append(skillCopy(skill), controls);
    return row;
  });
  $("editor-owned-list").replaceChildren(
    ...(addedRows.length
      ? addedRows
      : [node("p", "editor-empty", "尚未添加技能。从右侧目录选择一个开始。")]),
  );
  $("editor-native-list").replaceChildren(
    ...native.map((skill) => {
      const row = node("div", "editor-skill-row");
      row.dataset.nativeSkill = skill.name;
      const controls = node("div", "editor-level-controls");
      controls.append(node("span", "editor-native-level", `等级 ${skill.level} / ${skill.maxLevel}`));
      const instance = Number(skill.removeInstance);
      if (Number.isInteger(instance) && instance > 0) {
        const confirming = nativeRemoval === instance;
        const remove = node("button", "editor-button editor-remove", confirming ? "确认移除" : "移除");
        remove.type = "button";
        remove.dataset.editorMutation = "remove_native";
        remove.dataset.ability = skill.name;
        remove.disabled = !canEdit();
        remove.setAttribute("aria-label", (confirming ? "确认移除 " : "移除原生技能 ") + displayName(skill));
        remove.addEventListener("click", () => {
          if (!canEdit()) return;
          if (nativeRemoval !== instance) {
            nativeRemoval = instance;
            message("再次点击确认移除。重新进入试玩可恢复。", "pending");
            renderSkills();
            return;
          }
          nativeRemoval = null;
          mutate("remove_native", skill.name, instance);
        });
        controls.append(remove);
      }
      row.append(skillCopy(skill), controls);
      return row;
    }),
  );
}
function renderCatalog() {
  const catalog = model.catalog;
  $("editor-catalog-total").textContent = catalog ? `${catalog.total} 项` : "—";
  $("editor-page").textContent = catalog
    ? `${model.page} / ${Math.max(1, catalog.totalPages)}`
    : "—";
  const rows = array(catalog?.items).map((item) => {
    const button = node("button", "editor-catalog-item");
    button.type = "button";
    button.dataset.catalogAbility = item.name;
    button.setAttribute(
      "aria-pressed",
      String(model.selection?.name === item.name),
    );
    const copy = node("span", "editor-catalog-copy");
    copy.append(
      node("strong", "", displayName(item)),
      node(
        "span",
        "",
        `${item.name}${item.sourceHero ? " · " + nativeHeroName(item.sourceHero) : ""}`,
      ),
    );
    button.append(
      copy,
      node(
        "span",
        "editor-catalog-meta",
        bool(item.requiresRisk) ? "需确认" : `最高 ${item.maxLevel}`,
      ),
    );
    button.addEventListener("click", () => {
      model.selection = item;
      $("editor-risk").checked = false;
      renderCatalog();
      renderSelection();
      renderControls();
    });
    return button;
  });
  $("editor-catalog-list").replaceChildren(
    ...(rows.length
      ? rows
      : [
          node(
            "p",
            "editor-empty",
            model.catalogBusy
              ? "正在读取本版本目录…"
              : catalog
                ? "没有匹配的技能。试试英文或内部名。"
                : "等待游戏返回技能目录。",
          ),
        ]),
  );
  $("editor-catalog-list").setAttribute("aria-busy", String(model.catalogBusy));
  renderControls();
}
function renderSelection() {
  const item = model.selection;
  $("editor-selection").hidden = !item;
  if (!item) return;
  $("editor-selected-name").textContent = displayName(item);
  $("editor-selected-id").textContent = item.name;
  const sources = array(item.sourceHeroes).map(nativeHeroName).filter(Boolean);
  $("editor-selected-source").textContent =
    `来源英雄：${sources.length ? sources.join(" / ") : item.sourceHero ? nativeHeroName(item.sourceHero) : "未确定"} · 最高等级 ${item.maxLevel}${bool(item.maxLevelEstimated) ? "（目录值，实际引擎确认）" : ""}`;
  $("editor-selected-note").textContent =
    text(item.dependencyNote, 700) ||
    (bool(item.requiresRisk)
      ? "此技能的额外依赖与效果需要在本机确认。"
      : "使用原生技能资源；添加结果由游戏确认。");
  $("editor-risk-row").hidden = !bool(item.requiresRisk);
  renderControls();
}
function renderControls() {
  renderSkillValues();
  const readable = canRead(),
    editing = canEdit();
  const status = !model.ownedRunning
    ? "未连接游戏"
    : !model.editorConnected
      ? "等待本机连接"
      : !model.editorReady
        ? "等待英雄就绪"
        : model.editable
          ? "本机编辑已就绪"
          : "当前只读";
  $("editor-connection").textContent = status;
  $("editor-connection").dataset.status = model.editorReady
    ? model.editable
      ? "ready"
      : "readonly"
    : "waiting";
  $("editor-refresh").disabled = !readable || model.busy;
  $("editor-live").hidden = !model.hero;
  $("editor-waiting").hidden = !!model.hero;
  $("editor-waiting").textContent =
    model.gameRunning && !model.ownedRunning
      ? "当前游戏由其他入口启动。请退出后通过本工具重新启动，才能建立本机编辑连接。"
      : model.ownedRunning
        ? "等待本机服务器与英雄就绪；文件已准备不代表已经连接。"
        : "准备工具后，由本工具启动本机游戏。选择英雄并等待连接，即可在此编辑技能。";
  $("editor-access").textContent = !readable
    ? "连接已中断 · 保留上次读回"
    : !model.editable
      ? "等待本机房主与作弊环境"
      : model.skills.some((skill) => skill.removeInstance)
        ? "原生技能可移除 · 工具新增可升级和删除"
        : "工具新增可升级和删除";
  $("editor-query").disabled = !readable;
  $("editor-category").disabled = !readable;
  $("editor-search-clear").hidden = !$("editor-query").value;
  $("editor-prev").disabled = !readable || model.catalogBusy || model.page <= 1;
  $("editor-next").disabled =
    !readable ||
    model.catalogBusy ||
    !model.catalog ||
    model.page >= model.catalog.totalPages;
  const hasSkill =
    model.selection &&
    model.skills.some((skill) => skill.name === model.selection.name);
  const risk = bool(model.selection?.requiresRisk);
  $("editor-add").disabled =
    !editing ||
    !model.selection ||
    hasSkill ||
    (risk && !$("editor-risk").checked);
  $("editor-add").textContent = hasSkill
    ? "此英雄已有该技能"
    : model.pending
      ? "等待资源预载…"
      : "添加技能";
  $("editor-add-help").textContent = hasSkill
    ? "保留英雄已有技能，不能覆盖。"
    : !editing
      ? "本机连接、房主权限与作弊环境就绪后可编辑。"
      : risk && !$("editor-risk").checked
        ? "阅读依赖说明并确认后，才可尝试添加。"
        : "默认添加等级 1；等级上限以引擎确认结果为准。";
  $("editor-feedback").textContent = model.pending
    ? `正在预载 ${model.pending.ability} 的原生资源，等待游戏确认…`
    : model.message ||
      (!readable
        ? "连接中断。重新读取前，以上为最后一次游戏读回。"
        : model.editable
          ? "游戏已返回当前英雄与技能。"
          : "当前状态可查看，编辑需要本机房主与 sv_cheats。");
  $("editor-feedback").dataset.tone = model.pending ? "pending" : model.tone;
  document.querySelectorAll("[data-editor-mutation]").forEach((button) => {
    const skill = model.skills.find(
      (row) => row.name === button.dataset.ability,
    );
    if (button.dataset.editorMutation === "remove_native") {
      button.disabled = !editing || !skill || !(Number(skill.removeInstance) > 0);
      return;
    }
    const direction = button.textContent === "−" ? -1 : 1;
    button.disabled =
      !editing ||
      !skill ||
      !owned(skill) ||
      (button.dataset.editorMutation === "level" &&
        (integer(skill.level) + direction < 0 ||
          integer(skill.level) + direction >
            Math.min(100, integer(skill.maxLevel))));
  });
  renderPanel();
  renderColor();
}
function applyState(input) {
  const state = input?.state || input;
  if (!state || typeof state !== "object") return;
  const previousRead = canRead();
  for (const key of [
    "ownedRunning",
    "editorConnected",
    "editorReady",
    "editable",
    "installed",
    "gameRunning",
  ]) {
    if (Object.hasOwn(state, key)) model[key] = bool(state[key]);
  }
  if (previousRead && !canRead()) {
    model.pending = null;
    model.panel = panelState(null);
    model.panelAction = "";
    model.busy = false;
    model.revision = -1;
    model.catalogBusy = false;
    catalogSerial++;
    clearTimeout(requestTimer);
    message("游戏连接已中断。保留上次读回，编辑已暂停。");
  }
  if (input?.editor) applyEditor(input.editor);
  renderControls();
  if (!previousRead && canRead()) {
    // A fresh local-server module may restart its revision counter.
    model.revision = -1;
    message("已连接本机服务器，正在读取英雄与技能目录。", "neutral");
    refresh().then(requestCatalog);
  }
}
function applyEditor(input) {
  const response = input?.editor || input;
  if (!response || typeof response !== "object") return false;
  const hasEpoch = Object.hasOwn(response, "runtimeEpoch");
  const epoch =
    typeof response.runtimeEpoch === "string" &&
    /^[\x20-\x7e]{1,96}$/.test(response.runtimeEpoch)
      ? response.runtimeEpoch
      : "";
  // Once the VM protocol is present, a legacy or retired VM reply cannot
  // replace its state, even if that reply carries a larger revision.
  if (
    (hasEpoch && !epoch) ||
    (model.runtimeEpoch && !epoch) ||
    retiredEpochs.has(epoch)
  )
    return false;
  const newRuntime = epoch && epoch !== model.runtimeEpoch;
  if (newRuntime) {
    const validSnapshot =
      typeof response.ok === "boolean" &&
      Number.isInteger(response.revision) &&
      response.revision >= 0 &&
      response.hero &&
      typeof response.hero === "object" &&
      !Array.isArray(response.hero) &&
      response.skills &&
      typeof response.skills === "object";
    if (!validSnapshot) return false;
    if (model.runtimeEpoch) retiredEpochs.add(model.runtimeEpoch);
    model.runtimeEpoch = epoch;
    visualState = null; colorQueued = false; colorEditing = false; clearTimeout(colorTimer);
    valuesState = null; valuesBusy = false; selectedValueSkill = ""; selectedValueLevel = 0; valueSignature = "";
    runtimeSerial++;
    catalogSerial++;
    clearTimeout(requestTimer);
    model.revision = -1;
    model.hero = null;
    model.skills = [];
    nativeRemoval = null;
    model.selection = null;
    model.pending = null;
    model.panel = panelState(null);
    model.panelAction = "";
    model.busy = false;
    model.catalogBusy = false;
    model.catalog = null;
    model.message = "本机地图已重新载入，正在读取当前技能。";
    model.messageScope = "";
    model.tone = "neutral";
    $("editor-risk").checked = false;
  }
  const revision = integer(response.revision, -1);
  if (revision >= 0 && revision < model.revision) return false;
  if (revision >= 0) model.revision = revision;
  visualState = response.visual?.protocol === 1 ? response.visual : null;
  valuesState = response.values?.protocol === 1 ? response.values : null;
  const previousPanel = model.panel;
  model.panel = panelState(response.panel);
  const previousPending = model.pending;
  if (
    response.hero &&
    typeof response.hero === "object" &&
    text(response.hero.unitName || response.hero.name)
  ) {
    const changed =
      model.hero?.unitName !== response.hero.unitName ||
      model.hero?.playerID !== response.hero.playerID ||
      model.hero?.map !== response.hero.map;
    model.hero = response.hero;
    $("editor-hero").textContent = nativeHeroName(
      response.hero.name || response.hero.unitName,
    );
    $("editor-context-detail").textContent = [
      text(response.hero.unitName),
      text(response.hero.map),
      response.hero.facetID !== undefined
        ? `命石 ${integer(response.hero.facetID)}`
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (changed) {
      model.selection = null;
      $("editor-risk").checked = false;
    }
  } else if (Object.hasOwn(response, "hero")) {
    model.hero = null;
    model.selection = null;
    $("editor-risk").checked = false;
  }
  if (
    response.skills &&
    (Array.isArray(response.skills) || typeof response.skills === "object")
  ) {
    model.skills = array(response.skills).filter(
      (skill) => skill && abilityID(skill.name),
    );
  }
  model.pending =
    response.pending && abilityID(response.pending.ability)
      ? response.pending
      : null;
  if (previousPending && !model.pending && bool(response.ok))
    message("游戏已完成预载并返回当前技能。", "success");
  else if (
    bool(response.ok) &&
    model.hero &&
    model.message === "已连接本机服务器，正在读取英雄与技能目录。"
  )
    message("游戏已返回当前英雄与技能。", "neutral");
  const catalog = response.catalog;
  if (
    catalog &&
    text(catalog.query) === model.query &&
    text(catalog.category) === model.category &&
    integer(catalog.page, 1) === model.page &&
    integer(catalog.pageSize) === PAGE_SIZE
  ) {
    model.catalog = {
      ...catalog,
      total: integer(catalog.total),
      totalPages: Math.max(1, integer(catalog.totalPages, 1)),
      items: array(catalog.items).filter(
        (item) => item && abilityID(item.name),
      ),
    };
    for (const item of model.catalog.items)
      if (text(item.localizedName))
        names.set(item.name, text(item.localizedName, 160));
    if (model.selection)
      model.selection =
        model.catalog.items.find(
          (item) => item.name === model.selection.name,
        ) || null;
    model.catalogBusy = false;
  }
  if (!bool(response.ok) && text(response.error))
    message(response.error, "error");
  else if (
    bool(response.ok) &&
    validPanelState(response.panel) &&
    model.messageScope === "panel" &&
    model.tone !== "error"
  ) {
    // Follow later native UI acknowledgements without replacing newer skill
    // results or errors. Epoch and revision guards above apply to this too.
    if (model.panel.ready && !previousPanel.ready)
      panelMessage("游戏内面板已由游戏确认，桌面编辑继续可用。", "success");
    else if (
      !model.panel.requested &&
      !model.panel.ready &&
      (previousPanel.requested || previousPanel.ready)
    )
      panelMessage("游戏内面板已关闭，继续使用桌面编辑。", "success");
  }
  renderSkills();
  renderCatalog();
  renderSelection();
  renderControls();
  if (newRuntime && !model.catalog && canRead()) requestCatalog();
  return true;
}
async function invoke(payload) {
  if (!bridge?.invoke) throw Error("本地编辑桥不可用，请从桌面工具打开。");
  const result = await bridge.invoke("edit", payload);
  if (result?.state) applyState(result.state);
  const accepted = result?.editor ? applyEditor(result.editor) : false;
  if (result?.ok === false && !result?.editor)
    throw Error(
      text(result.error || result.message) || "本机服务器未确认请求。",
    );
  return accepted ? result.editor : null;
}
async function refresh() {
  if (!canRead() || model.busy) return;
  try {
    await invoke({ action: "snapshot" });
  } catch (error) {
    message(error.message, "error");
  }
}
async function requestCatalog() {
  clearTimeout(searchTimer);
  if (!canRead() || composing) return;
  const query = $("editor-query").value.trim();
  if (
    new TextEncoder().encode(query).length > 160 ||
    /[\x00-\x1f\x7f]/.test(query)
  ) {
    message("搜索内容需在 160 字节以内，且不能含控制字符。", "error");
    return;
  }
  model.query = query;
  model.category = $("editor-category").value;
  if (!categories.has(model.category)) return;
  const serial = ++catalogSerial;
  model.catalogBusy = true;
  model.catalog = null;
  model.selection = null;
  $("editor-risk").checked = false;
  renderCatalog();
  renderSelection();
  try {
    await invoke({
      action: "catalog",
      query: model.query,
      category: model.category,
      page: model.page,
      pageSize: PAGE_SIZE,
    });
  } catch (error) {
    if (serial === catalogSerial) message(error.message, "error");
  } finally {
    if (serial === catalogSerial) {
      model.catalogBusy = false;
      renderCatalog();
    }
  }
}
async function mutate(action, ability, level) {
  if (!canEdit() || !abilityID(ability)) return;
  const skill = model.skills.find((item) => item.name === ability);
  if (action === "remove_native") {
    if (!skill || Number(skill.removeInstance) !== level) return;
  } else if (action !== "add" && (!skill || !owned(skill))) return;
  if (
    action === "add" &&
    (skill ||
      model.selection?.name !== ability ||
      (bool(model.selection.requiresRisk) && !$("editor-risk").checked))
  )
    return;
  const payload = { action, ability };
  const serial = runtimeSerial;
  if (action === "level") payload.level = level;
  if (action === "remove_native") payload.instance = level;
  if (action === "add") {
    payload.level = integer(model.selection.maxLevel) === 0 ? 0 : 1;
    payload.allowRisk =
      bool(model.selection.requiresRisk) && $("editor-risk").checked;
  }
  model.busy = true;
  message("请求已发送，等待游戏读回…", "pending");
  const timer = setTimeout(
    () =>
      message(
        "尚未收到最终读回。请等待预载完成，或重新读取英雄；界面没有推测技能变更。",
        "pending",
      ),
    12000,
  );
  requestTimer = timer;
  try {
    const response = await invoke(payload);
    if (serial !== runtimeSerial) return;
    if (!response) message("请求尚未得到游戏状态，未确认技能变更。", "error");
    else if (!bool(response.ok))
      message(response.error || "游戏拒绝此操作，以上保留实际读回。", "error");
    else if (!response.pending)
      message(action === "remove_native" ? (response.error || "原生技能已移除。") : "游戏已确认操作并返回当前技能。", "success");
  } catch (error) {
    if (serial === runtimeSerial) message(error.message, "error");
  } finally {
    clearTimeout(timer);
    if (serial === runtimeSerial) {
      model.busy = false;
      renderControls();
    }
  }
}
async function changePanel(mode) {
  if (!canEdit() || !model.panel.supported || !["open", "close"].includes(mode))
    return;
  const active = model.panel.requested || model.panel.ready;
  if ((mode === "open" && active) || (mode === "close" && !active)) return;
  const serial = runtimeSerial;
  model.busy = true;
  model.panelAction = mode;
  panelMessage("正在请求游戏内面板切换，等待服务器确认。", "pending");
  try {
    const response = await invoke({ action: "panel", mode });
    if (serial !== runtimeSerial) return;
    if (!response)
      panelMessage("尚未收到面板状态；桌面编辑继续可用。", "error");
    else if (!bool(response.ok))
      panelMessage(
        response.error || "游戏拒绝面板切换，桌面编辑继续可用。",
        "error",
      );
    else if (!validPanelState(response.panel))
      panelMessage("服务器尚未返回有效面板状态，未确认切换。", "error");
    else if (mode === "open")
      panelMessage(
        model.panel.ready
          ? "游戏内面板已由游戏确认，桌面编辑继续可用。"
          : "打开请求已确认，等待游戏内界面实际就绪。",
        model.panel.ready ? "success" : "pending",
      );
    else
      panelMessage(
        model.panel.requested || model.panel.ready
          ? "尚未确认游戏内面板关闭，请重新读取状态。"
          : "游戏内面板已关闭，继续使用桌面编辑。",
        model.panel.requested || model.panel.ready ? "pending" : "success",
      );
  } catch (error) {
    if (serial === runtimeSerial) panelMessage(error.message, "error");
  } finally {
    if (serial === runtimeSerial) {
      model.busy = false;
      model.panelAction = "";
      renderControls();
    }
  }
}
$("editor-panel-open").addEventListener("click", () => changePanel("open"));
$("editor-panel-close").addEventListener("click", () => changePanel("close"));
$("editor-refresh").addEventListener("click", refresh);
$("editor-query").addEventListener("compositionstart", () => {
  composing = true;
  clearTimeout(searchTimer);
});
$("editor-query").addEventListener("compositionend", () => {
  composing = false;
  model.page = 1;
  searchTimer = setTimeout(requestCatalog, 180);
});
$("editor-query").addEventListener("input", () => {
  renderControls();
  if (composing) return;
  model.page = 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(requestCatalog, 250);
});
$("editor-query").addEventListener("keydown", (event) => {
  if (event.isComposing || composing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    model.page = 1;
    requestCatalog();
  }
  if (event.key === "Escape") {
    event.preventDefault();
    $("editor-query").value = "";
    model.page = 1;
    requestCatalog();
  }
});
$("editor-search-clear").addEventListener("click", () => {
  $("editor-query").value = "";
  $("editor-query").focus();
  model.page = 1;
  requestCatalog();
});
$("editor-category").addEventListener("change", () => {
  model.page = 1;
  requestCatalog();
});
$("editor-prev").addEventListener("click", () => {
  if (model.page > 1) {
    model.page--;
    requestCatalog();
  }
});
$("editor-next").addEventListener("click", () => {
  if (model.catalog && model.page < model.catalog.totalPages) {
    model.page++;
    requestCatalog();
  }
});
$("editor-risk").addEventListener("change", renderControls);
for (const op of ["tint", "preview", "stop", "reset"]) $("color-" + op).addEventListener("click", () => colorOperation(op));
$("color-skill-toggle").addEventListener("click", () => colorOperation(visualState?.skillColor?.enabled ? "skills_off" : "skills_on"));
$("skill-values-toggle").addEventListener("click", () => skillValuesAction(valuesState?.enabled ? "off" : "on"));
$("skill-value-skill").addEventListener("change", (event) => {
  if (valuesState?.selected && event.target.value !== selectedValueSkill) {
    skillValuesAction("select", event.target.value, undefined, 1);
    return;
  }
  selectedValueSkill = event.target.value;
  selectedValueLevel = 0;
  renderSkillValues();
});
$("skill-value-level").addEventListener("change", (event) => {
  selectedValueLevel = Number(event.target.value);
  renderSkillValues();
});
$("skill-value-previous").addEventListener("click", () => skillValuesAction("select", selectedValueSkill, undefined, valuesState.page - 1));
$("skill-value-next").addEventListener("click", () => skillValuesAction("select", selectedValueSkill, undefined, valuesState.page + 1));
for (const key of ["r", "g", "b"]) $("color-" + key).addEventListener("input", () => setColorDraft({ ...colorDraft, [key]: Number($("color-" + key).value) }));
for (const id of ["color-picker", "color-hex"]) $(id).addEventListener("input", () => {
  const value = $(id).value;
  if (/^#[a-fA-F0-9]{6}$/.test(value)) setColorDraft({ r: parseInt(value.slice(1, 3), 16), g: parseInt(value.slice(3, 5), 16), b: parseInt(value.slice(5, 7), 16) });
});
$("editor-add").addEventListener("click", () => {
  if (model.selection) mutate("add", model.selection.name);
});
if (bridge?.onState && bridge?.onEditor && bridge?.invoke) {
  unstate = bridge.onState(applyState);
  uneditor = bridge.onEditor(applyEditor);
  bridge
    .invoke("inspect")
    .then(applyState)
    .catch((error) => message(error.message, "error"));
} else message("本地编辑桥不可用，请从桌面工具打开。", "error");
renderControls();
window.addEventListener("beforeunload", () => {
  clearTimeout(colorTimer);
  clearTimeout(searchTimer);
  clearTimeout(requestTimer);
  unstate?.();
  uneditor?.();
});
