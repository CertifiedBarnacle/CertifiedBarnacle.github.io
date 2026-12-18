/* 极乐迪斯科文案库：所有游戏文案均来自 data/，脚本不生成或补写台词。 */
(function () {
  "use strict";
  var C = window.DE_CORE;
  if (!C) {
    document.getElementById("main").innerHTML = "数据文件加载失败，请确认 data/core.js 与本文件位于同一站点目录。";
    return;
  }
  var main = document.getElementById("main");
  var sidebar = document.getElementById("sidebar");
  var APP_BASE = window.DE_APP_BASE || "";
  var STATIC_ROUTE = window.DE_STATIC_ROUTE || "";
  if (main.classList.contains("static-ssr")) {
    main.classList.remove("static-ssr");
    sidebar.classList.remove("static-ssr");
    document.documentElement.classList.remove("js-ssr");
  }
  var searchInput = document.getElementById("searchInput");
  var statusText = document.getElementById("statusText");
  var statusCount = document.getElementById("statusCount");
  var actorById = new Map(C.actors.map(function (a) { return [String(a.id), a]; }));
  var actorByArticy = new Map(C.actors.map(function (a) { return [a.articy, a]; }));
  var convById = new Map(C.conversations.map(function (c) { return [String(c.id), c]; }));
  var thoughtByKey = new Map(C.thoughts.map(function (x) { return [x.key, x]; }));
  var itemByKey = new Map(C.items.map(function (x) { return [x.key, x]; }));
  var favRegistry = {};
  var searchSignature = "";
  var searchResults = [];
  var searchLoading = false;
  var searchPromise = null;
  var UI_SCALES = { small: 1, standard: 1.08, larger: 1.18, large: 1.3 };
  var FONT_SCALES = { small: 1, standard: 1.15, larger: 1.3, large: 1.45 };
  var prefs = readStore("disco-prefs", {});
  prefs = Object.assign({ en: true, hant: true, ja: true, lang: "zh", ids: false, ui: "standard", font: "standard" }, prefs || {});
  if (prefs.lang !== "en") prefs.lang = "zh";
  if (typeof prefs.hant !== "boolean") prefs.hant = true;
  if (typeof prefs.ja !== "boolean") prefs.ja = true;
  if (typeof prefs.en !== "boolean") prefs.en = true;
  // 「显示条目 ID」改为默认不勾选：旧偏好中由旧默认值写入的 ids:true 不视为用户选择
  if (!prefs.idsChosen) prefs.ids = false;
  // 语言直达链接：?lang=en / ?lang=zh 供搜索引擎与分享链接使用，访问后同步写入本机偏好
  var urlLangParam = "";
  try { urlLangParam = new URLSearchParams(location.search).get("lang") || ""; } catch (e) {}
  if (urlLangParam === "en" || urlLangParam === "zh") {
    if (prefs.lang !== urlLangParam) { prefs.lang = urlLangParam; writeStore("disco-prefs", prefs); }
  } else { urlLangParam = ""; }
  var favorites = readStore("disco-favorites", {});
  var historyRows = readStore("disco-history", []);

  function readStore(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function writeStore(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (s) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[s];
    });
  }
  function isEn() { return prefs.lang === "en"; }
  function tr(zh, en) { return isEn() ? en : zh; }
  function locale() { return isEn() ? "en-US" : "zh-CN"; }
  function display(pair) {
    if (!pair) return "";
    if (isEn()) return pair.en || pair.zh || pair.hant || pair.ja || "";
    return pair.zh || pair.en || pair.hant || pair.ja || "";
  }
  function english(pair) { return pair && pair.en || ""; }
  function altEntries(pair) {
    pair = pair || {};
    // 仅跳过实际渲染为主文本的那一栏；主语言缺失时，其他语言仍作为对照完整显示。
    var primary = isEn() ? (pair.en || "") : (pair.zh || "");
    var raw = [];
    if (!isEn()) {
      if (prefs.hant && pair.hant) raw.push({lang: "hant", text: pair.hant});
      if (prefs.ja && pair.ja) raw.push({lang: "ja", text: pair.ja});
      if (prefs.en && pair.en) raw.push({lang: "en", text: pair.en});
    } else {
      if (prefs.en && pair.zh) raw.push({lang: "zh", text: pair.zh});
      if (prefs.hant && pair.hant) raw.push({lang: "hant", text: pair.hant});
      if (prefs.ja && pair.ja) raw.push({lang: "ja", text: pair.ja});
    }
    var seen = {};
    if (primary) seen[primary] = true;
    return raw.filter(function (e) {
      if (!e.text || seen[e.text]) return false;
      seen[e.text] = true;
      return true;
    });
  }
  function altText(pair, sep) {
    return altEntries(pair).map(function (e) { return e.text; }).join(sep || " · ");
  }
  function sideLabel(pair) {
    var p = display(pair), a = altText(pair);
    return p + (a ? " · " + a : "");
  }
  function altNamesHtml(pair) {
    var t = altText(pair);
    return t ? '<div class="english-name alt-names">' + esc(t) + '</div>' : '';
  }
  function textBlock(lang, text, primary, cls) {
    return '<div class="game-text ' + lang + ' ' + (primary ? 'primary' : 'alt') + (cls ? ' ' + cls : '') + '">' + esc(text || '') + '</div>';
  }
  function pairHtml(pair, cls) {
    pair = pair || {};
    var html = "";
    if (!isEn()) {
      html += textBlock("zh", pair.zh, true, cls);
      altEntries(pair).forEach(function (e) { html += textBlock(e.lang, e.text, false, cls); });
    } else {
      html += textBlock("en", pair.en, true, cls);
      altEntries(pair).forEach(function (e) { html += textBlock(e.lang, e.text, false, cls); });
    }
    return html;
  }
  function pairSearchHtml(x, q) {
    var pair = {zh: x.zh || "", en: x.en || "", hant: x.hant || "", ja: x.ja || ""};
    function block(lang, text, primary) {
      return '<div class="game-text ' + lang + ' ' + (primary ? 'primary' : 'alt') + '">' + highlight(text, q) + '</div>';
    }
    var html = "";
    if (!isEn()) {
      html += block("zh", pair.zh, true);
      altEntries(pair).forEach(function (e) { html += block(e.lang, e.text, false); });
    } else {
      html += block("en", pair.en, true);
      altEntries(pair).forEach(function (e) { html += block(e.lang, e.text, false); });
    }
    return html;
  }
  function countLabel(c) {
    if (c.groupType === "hidden") return tr("内部占位", "Internal placeholder");
    if (c.entryCount) return tr(c.entryCount + " 条", c.entryCount + " lines");
    if (c.groupType === "easteregg") return tr("1 条说明", "1 note");
    if (c.groupType === "orb") return tr("检视说明", "Examine note");
    return tr("0 条", "0 lines");
  }
  function routeLink(route, label, cls) { return '<a class="' + (cls || "") + '" href="#' + esc(route) + '">' + esc(label) + '</a>'; }
  function image(path, cls, alt) {
    if (!path) return "";
    return '<img class="' + cls + '" src="' + esc(APP_BASE + path) + '" alt="' + esc(alt || "") + '" onerror="this.style.display=\'none\'">';
  }
  function status(text, count) {
    statusText.textContent = text || tr("就绪", "Ready");
    statusCount.textContent = count == null ? "" : tr("条目：", "Entries: ") + Number(count).toLocaleString(locale());
  }
  function langStatusText() {
    if (!isEn()) {
      var comps = [];
      if (prefs.hant) comps.push("繁体中文");
      if (prefs.ja) comps.push("日文");
      if (prefs.en) comps.push("英文");
      return "当前为中文语言，" + (comps.length ? "已勾选" + comps.join("、") + "对照" : "未勾选对照语言");
    }
    var compsEn = [];
    if (prefs.en) compsEn.push("Simplified Chinese");
    if (prefs.hant) compsEn.push("Traditional Chinese");
    if (prefs.ja) compsEn.push("Japanese");
    return "Current language: English; " + (compsEn.length ? "comparisons checked: " + compsEn.join(", ") : "no comparisons checked");
  }
  function updateLangStatus() {
    var el = document.getElementById("langStatus");
    if (el) el.textContent = langStatusText();
  }
  function setLabel(el, text) {
    if (!el) return;
    var lbl = el.querySelector(".lbl");
    if (lbl) lbl.textContent = text;
  }
  function syncCanonical() {
    var link = document.querySelector('link[rel="canonical"]');
    if (!link) return;
    var base = link.getAttribute("data-zh");
    if (!base) { base = (link.getAttribute("href") || "").replace(/[?&]lang=[^&]*/g, ""); if (base) link.setAttribute("data-zh", base); }
    if (!base) return;
    link.setAttribute("href", (urlLangParam === "en" && isEn()) ? base + (base.indexOf("?") >= 0 ? "&" : "?") + "lang=en" : base);
  }
  function applyChromeLang() {
    var en = isEn();
    var root = document.documentElement;
    root.lang = en ? "en" : "zh-CN";
    root.setAttribute("data-lang", prefs.lang);
    syncCanonical();
    var title = tr("瑞瓦肖城档案馆 · 极乐迪斯科文案库", "Revachol Archive · Disco Elysium Text Library");
    document.title = title;
    var winTitle = document.getElementById("windowTitle");
    if (winTitle) winTitle.textContent = title;
    setLabel(document.getElementById("backBtn"), tr("上一步", "Back"));
    setLabel(document.getElementById("forwardBtn"), tr("前进", "Forward"));
    var navLabels = {home: tr("主页", "Home"), index: tr("索引", "Index"), favorites: tr("收藏夹", "Favorites"), history: tr("历史", "History"), support: tr("支持", "Support"), options: tr("选项", "Options")};
    Array.prototype.forEach.call(document.querySelectorAll(".toolbar a[data-route]"), function (a) {
      var r = a.getAttribute("data-route");
      if (navLabels[r]) setLabel(a, navLabels[r]);
    });
    var themeLabel = document.querySelector(".theme-picker .theme-label");
    if (themeLabel) themeLabel.textContent = tr("主题", "Theme");
    var themeSel = document.getElementById("themeSelect");
    if (themeSel) {
      var names = [
        ["default", tr("Luna 蓝", "Luna Blue")],
        ["olive", tr("Luna 橄榄绿", "Luna Olive")],
        ["silver", tr("Luna 银色", "Luna Silver")],
        ["classic", tr("Windows 经典", "Windows Classic")],
        ["embedded", "XP Embedded"]
      ];
      names.forEach(function (n) {
        var opt = themeSel.querySelector('option[value="' + n[0] + '"]');
        if (opt) opt.textContent = n[1];
      });
    }
    var sl = document.querySelector(".banner .sl");
    if (sl) sl.textContent = tr("搜索", "Search");
    if (searchInput) searchInput.placeholder = tr("输入中文、英文、角色、物品或思维…", "Search Chinese, English, characters, items, thoughts…");
    var go = document.getElementById("searchGo");
    if (go) go.title = tr("搜索", "Search");
    var opts = document.querySelector(".banner .opts");
    if (opts) opts.textContent = tr("设置搜索选项", "Search options");
    var b1 = document.querySelector(".brand .b1");
    if (b1) b1.textContent = tr("瑞瓦肖城档案馆", "Revachol Archive");
    var b2 = document.querySelector(".brand .b2");
    if (b2) b2.textContent = tr("极乐迪斯科 · 全量文案库 · The Final Cut", "Disco Elysium · Complete Text Archive · The Final Cut");
    updateLangStatus();
  }
  function applyPrefs() {
    if (!UI_SCALES[prefs.ui]) prefs.ui = "standard";
    if (!FONT_SCALES[prefs.font]) prefs.font = "standard";
    if (prefs.lang !== "en") prefs.lang = "zh";
    if (typeof prefs.hant !== "boolean") prefs.hant = true;
    if (typeof prefs.ja !== "boolean") prefs.ja = true;
    if (typeof prefs.en !== "boolean") prefs.en = true;
    var root = document.documentElement;
    var uiScale = UI_SCALES[prefs.ui];
    root.setAttribute("data-ui-size", prefs.ui);
    root.setAttribute("data-font-size", prefs.font);
    root.style.setProperty("--ui-scale", uiScale);
    /* window 使用 zoom 调整界面；字体按比例抵消 zoom，确保两项设置互不干扰。 */
    root.style.setProperty("--font-ratio", FONT_SCALES[prefs.font] / uiScale);
    document.body.classList.toggle("lang-en", isEn());
    document.body.classList.toggle("lang-zh", !isEn());
    document.body.classList.toggle("hide-en", !isEn() && !prefs.en);
    document.body.classList.toggle("hide-hant", !prefs.hant);
    document.body.classList.toggle("hide-ja", !prefs.ja);
    document.body.classList.toggle("hide-id", !prefs.ids);
    applyChromeLang();
  }
  function applyTheme(t) {
    if (t === "default") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    document.getElementById("themeSelect").value = t;
    try { localStorage.setItem("disco-theme", t); } catch (e) {}
  }
  function currentRoute() {
    var raw = location.hash.replace(/^#/, "") || STATIC_ROUTE || "home";
    var parts = raw.split("?");
    var path = parts[0];
    var query = new URLSearchParams(parts[1] || "");
    return {raw:raw, path:path, parts:path.split("/"), name:path.split("/")[0], query:query};
  }
  function go(route) { if (location.hash === "#" + route) render(); else location.hash = route; }
  function hashWith(route, key, value) {
    var r = route.split("?"); var q = new URLSearchParams(r[1] || ""); q.set(key, value);
    return r[0] + "?" + q.toString();
  }
  function pageOf(r) { return Math.max(1, parseInt(r.query.get("p") || "1", 10) || 1); }
  function pager(total, per, page, route) {
    var pages = Math.max(1, Math.ceil(total / per)); page = Math.min(page, pages);
    if (pages <= 1) return "";
    var html = '<div class="pager">';
    html += page > 1 ? '<a href="#' + esc(hashWith(route,"p",page-1)) + '">' + tr("上一页", "Prev") + '</a>' : '<a class="disabled">' + tr("上一页", "Prev") + '</a>';
    var candidates = new Set([1,2,pages-1,pages,page-2,page-1,page,page+1,page+2]);
    var list = Array.from(candidates).filter(function(x){return x>=1&&x<=pages;}).sort(function(a,b){return a-b;});
    var last = 0;
    list.forEach(function(p){ if(last && p-last>1) html += '<a class="disabled">…</a>'; html += '<a class="'+(p===page?'cur':'')+'" href="#'+esc(hashWith(route,'p',p))+'">'+p+'</a>'; last=p; });
    html += page < pages ? '<a href="#' + esc(hashWith(route,"p",page+1)) + '">' + tr("下一页", "Next") + '</a>' : '<a class="disabled">' + tr("下一页", "Next") + '</a>';
    return html + '</div>';
  }
  function slicePage(items, per, page) { var pages=Math.max(1,Math.ceil(items.length/per)); page=Math.min(page,pages); return {rows:items.slice((page-1)*per,page*per),page:page}; }
  function crumb(items) { return '<div class="breadcrumb">'+items.map(function(x){return x.route?routeLink(x.route,x.label):esc(x.label);}).join(" &gt; ")+'</div>'; }
  function heading(title, subtitle) { return '<h1 class="page-title">'+esc(title)+'</h1>'+(subtitle?'<div class="page-subtitle">'+esc(subtitle)+'</div>':'')+'<hr class="rule">'; }
  function favButton(key, snapshot) {
    favRegistry[key] = snapshot;
    return '<span class="fav" data-fav="'+esc(key)+'" title="' + tr("收藏或取消收藏", "Add or remove favorite") + '">'+(favorites[key]?tr("★ 已收藏", "★ Saved"):tr("☆ 收藏", "☆ Save"))+'</span>';
  }
  function saveHistory(route, title) {
    if (["history","favorites","options"].indexOf(route.name)>=0) return;
    historyRows = historyRows.filter(function(x){return x.route!==route.raw;});
    historyRows.unshift({route:route.raw,title:title||document.title,time:Date.now()});
    historyRows = historyRows.slice(0,100); writeStore("disco-history",historyRows);
  }
  function renderSidebar(active) {
    sidebar.classList.add('nav-mode');
    var topLocs=C.locations.slice().sort(function(a,b){return a.gameOrder-b.gameOrder;}).filter(function(l){return l.entryCount&&l.name.zh!=='未分类对话';}).slice(0,3);
    var topActors=C.actors.filter(function(a){return a.category==='character';}).sort(function(a,b){return a.gameOrder-b.gameOrder;}).slice(0,3);
    function sideLink(route,label,cls){
      var selected=currentRoute().path===route.split('?')[0];
      return routeLink(route,label,(cls||'')+(selected?' active':''));
    }
    function category(route,icon,title,count,links,activeNames,portrait){
      var selected=activeNames.indexOf(active)>=0;
      return '<section class="cat'+(selected?' active':'')+'"><a class="catname" href="#'+esc(route)+'"><span class="cat-icon'+(portrait?' portrait':'')+'"><img src="'+esc(APP_BASE+icon)+'" alt=""></span><span class="cat-label">'+esc(title)+'</span></a><div class="links">'+links+'</div></section>';
    }
    var html='<div class="col-title">'+esc(tr("选择一个类别","Choose a category"))+'</div>',links='';
    topLocs.forEach(function(l){links+=sideLink('location/'+encodeURIComponent(l.name.en),display(l.name));});
    links+=sideLink('locations',tr("（共 "+C.locations.length+" 组）…","(all "+C.locations.length+" groups)…"),'more')+sideLink('conversations',tr("全部会话","All conversations"))+sideLink('orbs',tr("场景交互点（"+C.orbs.length+" 组）","Examine points ("+C.orbs.length+" groups)"));
    html+=category('locations','assets/items/map_of_martinaise.png',tr("对话 · 按地点","Dialogue · By location"),C.locations.length,links,['locations','location','conversations','conv','orbs','orb']);
    links=sideLink('tasks',tr("任务说明与子任务","Task notes & subtasks"))+sideLink('areas',tr("地点名称（"+C.stats.areas+"）","Area names ("+C.stats.areas+")"));
    html+=category('tasks','assets/items/lieutenants_notebook.png',tr("任务 · Tasks","Tasks"),C.stats.tasks,links,['tasks']);
    links='';topActors.forEach(function(a){links+=sideLink('actor/'+a.id,display(a.name));});
    links+=sideLink('actors',tr("（共 "+C.stats.characters+" 人）…","(all "+C.stats.characters+" characters)…"),'more')+sideLink('interactables',tr("可对话物体（"+C.stats.interactables+"）","Interactables ("+C.stats.interactables+")"))+sideLink('other-actors',tr("其他（"+C.stats.otherActors+"）","Other ("+C.stats.otherActors+")"));
    html+=category('actors','assets/portraits/portrait_you.png',tr("角色 · Characters","Characters"),C.stats.characters,links,['actors','actor','interactables','other-actors','empty-actors'],true);
    links=sideLink('skills',tr(C.skills.length+" 个技能",C.skills.length+" skills"))+sideLink('attributes',tr(C.attributes.length+" 个属性",C.attributes.length+" attributes"));
    html+=category('skills','assets/portraits/portrait_logic.png',tr("技能 · Skills","Skills"),C.skills.length+C.attributes.length,links,['skills','attributes'],true);
    links=sideLink('thoughts',tr("全部思维与加成","All thoughts & bonuses"));
    html+=category('thoughts','assets/thoughts/remote_viewer_icon.png',tr("思维阁 · Thought Cabinet","Thought Cabinet"),C.stats.thoughts,links,['thoughts','thought']);
    links=sideLink('items',tr("物品名称与描述","Item names & descriptions"));
    html+=category('items','assets/items/neck_tie.png',tr("物品 · Items","Items"),C.stats.items,links,['items','item']);
    links=sideLink('newspapers',tr("结局报刊（17）","Ending newspapers (17)"))+sideLink('archetypes',tr("人物原型（4）","Archetypes (4)"))+sideLink('eastereggs',tr("彩蛋文本（"+C.stats.easterEggs+"）","Easter eggs ("+C.stats.easterEggs+")"))+sideLink('code-groups',tr("内部代码对话（"+C.codeGroups.length+" 组）","Internal code groups ("+C.codeGroups.length+")"),'more')+sideLink('orphans',tr("语言包独立词条（"+C.orphans.length+"）","Standalone terms ("+C.orphans.length+")"),'more');
    html+=category('other','assets/items/book_codex_urik.png',tr("其他叙事 · Archive","Archive"),null,links,['other','newspapers','archetypes','orphans','code-groups','codegroup','eastereggs']);
    sidebar.innerHTML=html;
  }
  function record(title, subtitle, route, img, count) {
    return '<a class="record" data-route="'+esc(route)+'" href="#'+esc(route)+'">'+(img||'')+'<div class="record-main"><div class="record-title">'+esc(title)+'</div><div class="record-sub">'+esc(subtitle||'')+'</div></div>'+(count!=null?'<span class="record-count">'+esc(count)+'</span>':'')+'</a>';
  }
  function home() {
    var s=C.stats;
    var MIRROR_TIP=/(^|\.)workbuddy\.host$/.test(location.hostname)?'':tr(
      '<br>本站托管于 GitHub Pages，国内网络下检索可能较慢；如遇加载缓慢，可改用镜像站：<a href="https://revachol-archive-64975.app.workbuddy.host/?sharecode=Q4N34A3JBQ" target="_blank" rel="noopener">https://revachol-archive-64975.app.workbuddy.host/?sharecode=Q4N34A3JBQ</a>。',
      '<br>This site is hosted on GitHub Pages and may load slowly on some networks. If it is slow, try the mirror: <a href="https://revachol-archive-64975.app.workbuddy.host/?sharecode=Q4N34A3JBQ" target="_blank" rel="noopener">https://revachol-archive-64975.app.workbuddy.host/?sharecode=Q4N34A3JBQ</a>.'
    );
    var html=crumb([{label:tr("主页","Home")}])+heading(tr("极乐迪斯科文案库","Disco Elysium Text Library"),tr("The Final Cut · 游戏原始文本 · 官方简体中文、繁体中文、日文与英文对照","The Final Cut · Original game text · Official Simplified Chinese, Traditional Chinese, Japanese & English"));
    html+='<div class="notice home-notice"><img class="notice-icon" src="'+APP_BASE+'assets/icons/xp-warning.svg" alt=""><div class="notice-text">'+tr("馆藏文案来源于游戏数据库与官方语言包。该网站仅用于收录、查找思维、对话、物品等文案，不提供游戏攻略帮助。","All texts are taken directly from the game database and official language packs. This site only indexes and searches thoughts, dialogues, items and other narrative text; it is not a walkthrough or strategy guide.")+'<br>'+tr("总而言之，如果你还不希望被剧透，请先不要访问此网站。","In short: if you still do not want spoilers, please do not visit this site yet.")+MIRROR_TIP+'</div></div>';
    html+='<div class="stat-grid">';
    html+=stat(tr('地点名称','Area names'),s.areas,'areas')+stat(tr('任务','Tasks'),s.tasks,'tasks')+stat(tr('对话组','Dialogue groups'),s.locations,'locations')+stat(tr('场景交互点','Examine points'),s.orbGroups,'orbs')+stat(tr('角色','Characters'),s.characters,'actors')+stat(tr('可对话物体','Interactables'),s.interactables,'interactables')+stat(tr('其他','Other'),s.otherActors,'other-actors')+stat(tr('技能','Skills'),s.skills,'skills')+stat(tr('思维','Thoughts'),s.thoughts,'thoughts')+stat(tr('物品','Items'),s.items,'items')+stat(tr('结局报刊','Ending newspapers'),s.newspapers,'newspapers')+stat(tr('彩蛋文本','Easter eggs'),s.easterEggs,'eastereggs')+'</div>';
    html+='<div class="rblock"><div class="rh">'+esc(tr("浏览馆藏","Browse the archive"))+'</div><div class="task-list">';
    html+=task('tasks',tr('按任务浏览说明与子任务','Browse tasks, notes & subtasks'))+task('locations',tr('按对话组浏览会话','Browse conversations by dialogue group'))+task('orbs',tr('浏览场景交互点（含检视说明）','Browse examine points (with examine notes)'))+task('eastereggs',tr('浏览彩蛋文本','Browse easter eggs'))+task('actors',tr('按角色浏览','Browse characters'))+task('interactables',tr('浏览可对话物体与环境文本','Browse interactables & environment text'))+task('other-actors',tr('浏览其他游戏记录','Browse other game records'))+task('conversations',tr('查看全部会话','View all conversations'))+task('thoughts',tr('查看思维描述与全部加成','View thought descriptions & all bonuses'))+task('items',tr('查看物品文案','View item texts'))+task('search',tr('全文搜索简体中文、繁体中文、日文与英文','Full-text search across Simplified Chinese, Traditional Chinese, Japanese & English'))+'</div></div>';
    html+='<div class="rblock"><div class="rh">'+esc(tr("数据导出","Data exports"))+'</div><div class="notice"><a href="'+APP_BASE+'export/core.json">'+esc(tr("分类索引与结构化文案（JSON）","Category index & structured texts (JSON)"))+'</a><br><a href="'+APP_BASE+'export/dialogues.jsonl.gz">'+esc(tr("全部对话文本（JSONL，gzip 压缩）","All dialogue text (JSONL, gzip)"))+'</a></div></div>';
    main.innerHTML=html;status(tr('就绪','Ready'),s.dialogueEntries+s.conversations+s.actors+s.thoughts+s.items);
  }
  function stat(label,value,route){return '<a class="stat-card" data-route="'+route+'" href="#'+esc(route)+'"><strong>'+Number(value).toLocaleString(locale())+'</strong><span>'+esc(label)+'</span></a>';}
  function task(route,label){return '<a class="task" data-route="'+route+'" href="#'+esc(route)+'"><span class="g">▶</span><span>'+esc(label)+'</span></a>';}
  function sortMenu(r,modes){
    var current=r.query.get('sort')||modes[0][0];
    return '<label class="list-sort">'+esc(tr("排序：","Sort: "))+'<select data-route-sort>'+modes.map(function(m){return '<option value="'+esc(m[0])+'" '+(current===m[0]?'selected':'')+'>'+esc(m[1])+'</option>';}).join('')+'</select></label>';
  }
  function orderedRows(rows,r,modes,comparators){
    var mode=r.query.get('sort')||modes[0][0];var copy=rows.slice();
    if(comparators[mode])copy.sort(comparators[mode]);return copy;
  }
  function byName(a,b){return display(a.name||a.title).localeCompare(display(b.name||b.title),locale());}
  function byGame(a,b){return (a.gameOrder||0)-(b.gameOrder||0)||byName(a,b);}
  function encounterNote(){return '<div class="sort-note">'+esc(tr("“游戏内首次出现”按游戏数据中首次登场的先后排列；网状叙事并无唯一的通关顺序。","“First appearance” follows the order in which entries first appear in the game data; a branching narrative has no single playthrough order."))+'</div>';}
  function indexPage(){
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('索引','Index')}])+heading(tr('全部文案索引','Full text index'),tr('按内容类别编排','Organized by content category'));
    var G=function(route,zh,en,count){return [route,tr(zh,en),count];};
    var groups=[
      [tr('会话与任务','Conversations & Tasks'),[G('areas','地点名称','Area names',C.stats.areas),G('locations','对话组','Dialogue groups',C.stats.locations),G('orbs','场景交互点','Examine points',C.stats.orbGroups),G('tasks','任务','Tasks',C.stats.tasks),G('conversations','全部会话','All conversations',C.stats.conversations),G('code-groups','内部代码对话','Internal code groups',C.stats.codeGroups),G('orphans','语言包独立词条','Standalone language-pack terms',C.orphans.length)]],
      [tr('人物与能力','Characters & Abilities'),[G('actors','角色','Characters',C.stats.characters),G('interactables','可对话物体','Interactables',C.stats.interactables),G('other-actors','其他','Other',C.stats.otherActors),G('skills','技能','Skills',C.stats.skills),G('attributes','属性','Attributes',C.stats.attributes),G('archetypes','人物原型','Archetypes',C.stats.archetypes)]],
      [tr('物品与叙事','Items & Narrative'),[G('thoughts','思维阁','Thought Cabinet',C.stats.thoughts),G('items','物品','Items',C.stats.items),G('newspapers','结局报刊','Ending newspapers',C.stats.newspapers),G('eastereggs','彩蛋文本','Easter eggs',C.stats.easterEggs)]]
    ];
    html+='<div class="index-columns">'+groups.map(function(g){return '<div class="rblock"><div class="rh">'+esc(g[0])+'</div>'+g[1].map(function(x){return task(x[0],isEn()?x[1]+' ('+x[2].toLocaleString(locale())+')':x[1]+'（'+x[2]+'）');}).join('')+'</div>';}).join('')+'</div>';
    main.innerHTML=html;status(tr('索引','Index'));
  }
  function locations(){
    var r=currentRoute(),modes=[['game',tr('游戏内首次出现','First appearance')],['count',tr('文本数量','Text count')],['name',tr('名称','Name')]];
    var rows=orderedRows(C.locations,r,modes,{game:byGame,count:function(a,b){return b.entryCount-a.entryCount||byGame(a,b);},name:byName});
    var sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('会话','Conversations')},{label:tr('对话组','Dialogue groups')}])+heading(tr('对话组','Dialogue groups'),tr('依游戏内会话标题所标地点分卷，收录含对白正文的会话，共 '+C.locations.length+' 组；组名沿用游戏内通行称法。场景交互点与内部代码对话另见专目','Grouped by the location prefix in in-game conversation titles, covering conversations with dialogue text ('+C.locations.length+' groups). Group names follow the conventions used in the game; examine points and internal code groups have separate indexes.'))+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="sort-note">'+esc(tr('任务说明、无对白条目与测试记录，请在“任务”或“全部会话”中查阅；场景交互点、内部代码对话各有专目。','Task notes, text-only entries and test records are listed under Tasks or All conversations; examine points and internal code groups have their own indexes.'))+'</div><div class="record-list">';
    sliced.rows.forEach(function(l){html+=record(display(l.name),altText(l.name),'location/'+encodeURIComponent(l.name.en),'',tr(l.conversationCount+' 个会话 / '+l.entryCount+' 条',l.conversationCount+' conversations / '+l.entryCount+' entries'));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(tr('对话组','Dialogue groups'),rows.length);
  }
  function locationDetail(key){
    var loc=C.locations.find(function(l){return l.name.en===key;});if(!loc)return notFound();
    var rows=C.conversations.filter(function(c){return c.location.en===key&&c.entryCount>0;});var r=currentRoute(),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('对话组','Dialogue groups'),route:'locations'},{label:display(loc.name)}])+heading(display(loc.name),altText(loc.name))+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),altText(c.title),'conv/'+c.id,'',tr(c.entryCount+' 条',c.entryCount+' entries'));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(display(loc.name),rows.length);
  }
  function groupConfig(kind){
    if(kind==='orbs')return {title:tr('场景交互点（ORB）','Examine points (ORB)'),route:'orbs',detail:'orb',type:'orb',list:C.orbs,note:tr('场景交互点的检视说明与提示、触发文本，按所在区域编排；亦收录无对白的检视条目。区域名称沿用游戏内通行译名，无对应译名时保留英文代码。','Examine notes, prompts and trigger text for scene examine points, organized by area. Text-only examine entries are included. Area names follow the in-game conventions; where no translated name exists the English code is kept.')};
    return {title:tr('内部代码对话','Internal code groups'),route:'code-groups',detail:'codegroup',type:'code',list:C.codeGroups,note:tr('仅有内部区域或流程代码、暂无对应中文名的对话组，名称沿用英文代码。','Dialogue groups that only have internal area or flow codes and no localized name; English codes are kept as names.')};
  }
  function groupList(kind){
    var cfg=groupConfig(kind),r=currentRoute(),rows=cfg.list.slice().sort(byGame),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('对话组','Dialogue groups'),route:'locations'},{label:cfg.title}])+heading(cfg.title,cfg.note)+'<div class="record-list">';
    sliced.rows.forEach(function(g){var sub=cfg.type==='code'?tr('内部流程代码','Internal flow code'):altText(g.name);var count=cfg.type==='orb'?tr(g.conversationCount+' 个会话 / '+(g.entryCount+g.descriptionCount)+' 条文本',g.conversationCount+' conversations / '+(g.entryCount+g.descriptionCount)+' entries'):tr(g.conversationCount+' 个会话 / '+g.entryCount+' 条',g.conversationCount+' conversations / '+g.entryCount+' entries');html+=record(display(g.name),sub,cfg.detail+'/'+encodeURIComponent(g.name.en),'',count);});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(cfg.title,rows.length);
  }
  function groupDetail(kind,key){
    var cfg=groupConfig(kind),group=cfg.list.find(function(l){return l.name.en===key;});if(!group)return notFound();
    var rows=C.conversations.filter(function(c){return c.groupType===cfg.type&&c.location.en===key&&(cfg.type==='orb'||c.entryCount>0);});var r=currentRoute(),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('对话组','Dialogue groups'),route:'locations'},{label:cfg.title,route:cfg.route},{label:display(group.name)}])+heading(display(group.name),altText(group.name))+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),altText(c.title),'conv/'+c.id,'',countLabel(c));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(display(group.name),rows.length);
  }
  function easterEggs(){
    var r=currentRoute(),rows=C.conversations.filter(function(c){return c.groupType==='easteregg';}).sort(byGame),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('其他叙事','Archive'),route:'other'},{label:tr('彩蛋文本','Easter eggs')}])+heading(tr('彩蛋文本','Easter eggs'),tr('游戏内彩蛋流程的说明与对白文本，共 '+rows.length+' 条','Notes and dialogue text from in-game easter-egg flows, '+rows.length+' total'))+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),altText(c.title),'conv/'+c.id,'',countLabel(c));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(tr('彩蛋文本','Easter eggs'),rows.length);
  }
  function conversations(taskOnly){
    var r=currentRoute(),modes=[['game',tr('游戏内首次出现','First appearance')],['name',tr('名称','Name')],['count',tr('文本数量','Text count')]];
    var source=taskOnly?C.conversations.filter(function(c){return c.isTask;}):C.conversations;
    var rows=orderedRows(source,r,modes,{game:byGame,name:byName,count:function(a,b){return b.entryCount-a.entryCount||byGame(a,b);}});
    var sliced=slicePage(rows,60,pageOf(r));var label=taskOnly?tr('任务','Tasks'):tr('全部会话','All conversations');
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:label}])+heading(label,taskOnly?tr('游戏内任务的说明与子任务，共 '+rows.length+' 项','In-game task notes and subtasks, '+rows.length+' total'):tr('游戏内会话的标题、说明与对白正文；仅具说明的任务条目一并收入','Titles, notes and dialogue text of in-game conversations; text-only task entries are also included'))+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="record-list">';
    sliced.rows.forEach(function(c){var parts=[display(c.location),altText(c.title)];if(taskOnly&&c.subtasks.length)parts.push(tr(c.subtasks.length+' 个子任务',c.subtasks.length+' subtasks'));var sub=parts.filter(function(x,i){return x&&x!==display(c.title)&&parts.indexOf(x)===i;}).join(' · ');html+=record(display(c.title),sub,'conv/'+c.id,'',countLabel(c));});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(label,rows.length);
  }
  function loadScript(src){
    return new Promise(function(resolve,reject){var s=document.createElement('script');s.src=APP_BASE+src;s.onload=function(){resolve();};s.onerror=function(){reject(new Error(src));};document.head.appendChild(s);});
  }
  function dialogueNodes(rows){
    var nodes=[],byId=new Map();
    rows.forEach(function(row){
      var node=byId.get(String(row.id));
      if(!node){node=Object.assign({},row,{hant:row.hant||"",ja:row.ja||"",variants:[]});byId.set(String(row.id),node);nodes.push(node);}
      var variant=node.variants.find(function(v){return v.zh===row.zh&&v.en===row.en&&(v.hant||"")===(row.hant||"")&&(v.ja||"")===(row.ja||"");});
      if(variant){variant.fields.push(row.field);}
      else{node.variants.push({zh:row.zh,en:row.en,hant:row.hant||"",ja:row.ja||"",fields:[row.field]});}
    });
    return nodes;
  }
  function conversation(id,r){
    var c=convById.get(String(id));if(!c)return notFound();
    var groupRoute=c.groupType==='dialogue'?'location/'+encodeURIComponent(c.location.en):c.groupType==='orb'?'orb/'+encodeURIComponent(c.location.en):c.groupType==='easteregg'?'eastereggs':c.groupType==='code'?'codegroup/'+encodeURIComponent(c.location.en):'';
    var groupLabel=c.groupType==='easteregg'?tr('彩蛋文本','Easter eggs'):display(c.location);
    var crumbs=[{label:tr('主页','Home'),route:'home'}];
    if(groupRoute)crumbs.push({label:groupLabel,route:groupRoute});else if(display(c.location)&&display(c.location)!==display(c.title)&&c.groupType!=='hidden')crumbs.push({label:display(c.location)});
    crumbs.push({label:display(c.title)});
    var headingAlt=altText(c.title);
    main.innerHTML=crumb(crumbs)+heading(display(c.title),headingAlt)+'<div class="search-progress">'+esc(tr('正在载入对话文本…','Loading dialogue…'))+'</div>';status(tr('正在载入','Loading'));
    loadScript(c.file).then(function(){
      if(currentRoute().parts[1]!==String(id))return;
      var rows=window.DE_DIALOGUES[String(id)]||[];var nodes=dialogueNodes(rows);var nodeById=new Map(nodes.map(function(x){return[String(x.id),x];}));
      var nodesByBranch=new Map(),branchInfo=new Map();
      nodes.forEach(function(node){if(!nodesByBranch.has(node.branchId))nodesByBranch.set(node.branchId,[]);nodesByBranch.get(node.branchId).push(node);if(node.branchStart)branchInfo.set(node.branchId,node);});
      var mainNodes=nodesByBranch.get(0)||[];var mainUnits=mainNodes.map(function(node){return{node:node};});
      Array.from(branchInfo.values()).filter(function(node){return node.branchId!==0&&node.branchParent==null;}).forEach(function(node){mainUnits.push({branchId:node.branchId});});

      function optionText(node){
        var variant=node&&node.variants.find(function(v){return display(v).trim();});
        var text=variant?display(variant).replace(/\s+/g,' ').trim():'';
        if(!text)text='entry '+(node?node.id:'');
        return text.length>120?text.slice(0,120)+'…':text;
      }
      function nodeSpeaker(node){var actor=node&&actorById.get(String(node.actor));return actor?display(actor.name):'';}
      function speakerSep(){return tr('：',': ');}
      function returnLink(choice){
        var speaker=nodeSpeaker(choice),text=optionText(choice);
        var titleText=(speaker?speaker+speakerSep():'')+text;
        return '<a class="branch-return" href="#conv/'+c.id+'?entry='+choice.id+'" title="'+esc(titleText)+'"><span class="return-kind">'+(choice.isMerge?tr('汇合至','Merges into'):tr('转至','Goes to'))+'</span><span class="return-text">'+esc(titleText)+'</span><span class="return-id">entry '+choice.id+'</span></a>';
      }
      function branchContinuation(hub){
        return '<div class="branch-continuation"><span>'+esc(tr('此处连接 '+hub.choices.length+' 个后续分支。','This node connects to '+hub.choices.length+' following branches.'))+'</span>'+routeLink('conv/'+c.id+'?hub='+hub.id,tr('查看后续分支','View following branches'),'xp-btn')+'</div>';
      }
      function renderBranch(branchId){
        var html='<div class="branch-sequence">';
        (nodesByBranch.get(branchId)||[]).forEach(function(node){html+=dialogueEntry(node,c);if(node.choices&&node.choices.length)html+=branchContinuation(node);});
        return html+'</div>';
      }
      function branchOption(choice,hub,index){
        if(!choice.branchStart||String(choice.branchParent)!==String(hub.id))return returnLink(choice);
        var label=choice.branchRejoins?tr('汇合分支','Rejoining branch'):tr('独立后续','Independent follow-up');
        return '<details class="branch-option '+(choice.branchRejoins?'rejoins':'independent')+'" data-branch="'+choice.branchId+'"><summary><span class="option-text">'+esc(optionText(choice))+'</span><span class="option-number">'+esc(tr('选项 '+index+' / '+hub.choices.length,'Option '+index+' / '+hub.choices.length))+'</span><span class="option-kind">'+esc(label)+'</span></summary><div class="branch-option-body">'+renderBranch(choice.branchId)+'</div></details>';
      }
      function branchCluster(hub){
        var choices=hub.choices.map(function(choiceId){return nodeById.get(String(choiceId));}).filter(Boolean);
        var direct=choices.filter(function(choice){return choice.branchStart&&String(choice.branchParent)===String(hub.id);});
        var shared=direct.filter(function(choice){return choice.branchRejoins;});
        var independent=direct.filter(function(choice){return !choice.branchRejoins;});
        var returns=choices.filter(function(choice){return direct.indexOf(choice)<0;});
        var html='<div class="branch-cluster"><div class="branch-cluster-title">'+esc(tr(hub.branchKind==='choice'?'主角选项分支':'条件分支',hub.branchKind==='choice'?'Player choice branches':'Condition branches'))+' · '+esc(tr('共 '+choices.length+' 项',choices.length+' total'))+'<span>'+esc(tr('点击选项展开后续','Click an option to expand'))+'</span></div>';
        if(shared.length){html+='<div class="branch-shared"><div class="branch-shared-title">'+esc(tr('可汇合的分支','Branches that rejoin'))+'</div>';shared.forEach(function(choice){html+=branchOption(choice,hub,hub.choices.indexOf(choice.id)+1);});html+='</div>';}
        if(independent.length){html+='<div class="branch-independent-list"><div class="branch-shared-title">'+esc(tr('独立后续','Independent follow-ups'))+'</div>';independent.forEach(function(choice){html+=branchOption(choice,hub,hub.choices.indexOf(choice.id)+1);});html+='</div>';}
        if(returns.length){html+='<div class="branch-return-list"><div class="branch-shared-title">'+esc(tr('汇合或转至已有段落','Rejoin or go to existing sections'))+'</div>';returns.forEach(function(choice){html+=returnLink(choice);});html+='</div>';}
        return html+'</div>';
      }
      function renderUnit(unit){
        if(unit.node){var node=unit.node;return dialogueEntry(node,c)+(node.choices&&node.choices.length?branchCluster(node):'');}
        var branch=nodesByBranch.get(unit.branchId)||[],first=branch[0];
        return '<div class="branch-cluster orphan-branch"><div class="branch-cluster-title">'+esc(tr('未接入主流程的独立段落','Standalone sections not connected to the main flow'))+'</div><details class="branch-option independent"><summary><span class="option-text">'+esc(optionText(first))+'</span><span class="option-number">'+esc(tr('分支 ','Branch '))+unit.branchId+'</span><span class="option-kind">'+esc(tr('独立段落','Standalone section'))+'</span></summary><div class="branch-option-body">'+renderBranch(unit.branchId)+'</div></details></div>';
      }

      var target=r.query.get('entry'),targetNode=nodeById.get(String(target));
      var focusBranchId=r.query.has('branch')?Number(r.query.get('branch')):null;
      if(targetNode&&targetNode.branchId!==0)focusBranchId=targetNode.branchId;
      var hub=!targetNode&&focusBranchId==null&&r.query.has('hub')?nodeById.get(String(r.query.get('hub'))):null;
      var units=mainUnits,focusNote='';
      if(focusBranchId!=null&&focusBranchId!==0&&nodesByBranch.has(focusBranchId)){
        units=(nodesByBranch.get(focusBranchId)||[]).map(function(node){return{node:node};});
        var info=branchInfo.get(focusBranchId),parent=info&&info.branchParent!=null?nodeById.get(String(info.branchParent)):null;
        var backRoute=parent?'conv/'+c.id+'?hub='+parent.id:'conv/'+c.id;
        focusNote='<div class="branch-focus-note"><div><strong>'+esc(tr('正在查看独立分支：','Viewing standalone branch: '))+'</strong>'+esc(optionText(info||units[0]&&units[0].node))+'</div><span class="focus-actions">'+routeLink('conv/'+c.id,tr('回到开头','Back to start'),'xp-btn')+routeLink(backRoute,tr('返回上一级','Back one level'),'xp-btn')+'</span></div>';
      }else if(hub){
        units=[{node:hub}];
        var parentRoute=hub.branchId===0?'conv/'+c.id+'?entry='+hub.id:'conv/'+c.id+'?branch='+hub.branchId;
        focusNote='<div class="branch-focus-note"><div><strong>'+esc(tr('正在查看后续分支：','Viewing follow-up branch: '))+'</strong>'+esc(optionText(hub))+'</div><span class="focus-actions">'+routeLink('conv/'+c.id,tr('回到开头','Back to start'),'xp-btn')+routeLink(parentRoute,tr('返回上一级','Back one level'),'xp-btn')+'</span></div>';
      }

      var page=pageOf(r);
      if(target){var idx=units.findIndex(function(u){return u.node&&String(u.node.id)===String(target);});if(idx>=0)page=Math.floor(idx/40)+1;}
      var sliced=slicePage(units,40,page);var html=crumb(crumbs)+heading(display(c.title),headingAlt);
      var noticeMain,noticeHint;
      if(c.groupType==='hidden'){noticeMain=tr('内部占位文本（不列入导航与搜索） · 会话 ID '+c.id,'Internal placeholder text (excluded from navigation and search) · Conversation ID '+c.id);noticeHint=tr('此为开发阶段的占位、未完成记录或备注，仅收于“全部会话”与导出文件。','A development placeholder, unfinished record or note, kept only in All conversations and the exports.');}
      else if(!c.entryCount){noticeMain=(display(c.location)||tr('说明文本','Note'))+' · '+tr('检视说明 · 会话 ID ','Examine note · Conversation ID ')+c.id;noticeHint=tr('此条无对白，内容为游戏内的检视说明。','No dialogue; this is an in-game examine note.');}
      else {noticeMain=display(c.location)+' · '+tr(nodes.length+' 个条目 · '+rows.length+' 条文本 · 会话 ID '+c.id,nodes.length+' nodes · '+rows.length+' text rows · Conversation ID '+c.id);noticeHint=tr('正文按游戏内顺序排列；选项可展开阅读，后续分支可单独打开。','Text is ordered as in the game; options can be expanded and follow-up branches opened separately.');}
      html+='<div class="notice">'+esc(noticeMain)+'<br>'+esc(noticeHint)+'</div>'+focusNote;
      if(c.description.zh||c.description.en||c.description.hant||c.description.ja)html+='<div class="conversation-desc">'+pairHtml(c.description)+'</div>';
      if(c.subtasks.length){html+='<div class="bonus-section"><h3>'+esc(tr('子任务标题','Subtask titles'))+'</h3>'+c.subtasks.map(function(s){return pairHtml(s.text);}).join('')+'</div>';}
      if(!c.entryCount&&c.titleFromDescription&&c.originalTitle&&(c.originalTitle.en||c.originalTitle.zh||c.originalTitle.hant||c.originalTitle.ja))html+='<div class="sort-note">'+esc(tr('游戏内原始标题：','Original in-game title: '))+(function(){var ot=c.originalTitle;var t=display(ot);var a=altText(ot);return esc(t+(a?' / '+a:''));})()+'</div>';
      var fav=favButton('conv:'+c.id,{title:display(c.title),titlePair:c.title,zh:c.description.zh,hant:c.description.hant,ja:c.description.ja||'',en:c.description.en,route:'conv/'+c.id});
      if(c.entryCount){
        html+='<div class="toolbar-row"><span>'+esc(tr('本页 '+sliced.rows.length+' 个条目','Nodes on this page: '+sliced.rows.length))+'</span><span class="spacer"></span>'+fav+'</div><div class="main-sequence">';
        sliced.rows.forEach(function(unit){html+=renderUnit(unit);});
        html+='</div>'+pager(units.length,40,sliced.page,r.raw);
      }else{
        html+='<div class="toolbar-row"><span>'+esc(c.groupType==='hidden'?tr('内部占位','Internal placeholder'):(c.groupType==='easteregg'?tr('彩蛋文本','Easter eggs'):tr('检视说明','Examine note')))+'</span><span class="spacer"></span>'+fav+'</div>';
      }
      main.innerHTML=html;status(display(c.title),c.entryCount||((c.description.zh||c.description.en||c.description.hant||c.description.ja)?1:0));
      if(target){var el=document.getElementById('entry-'+target);if(el)setTimeout(function(){el.scrollIntoView({block:'center'});},0);}
    }).catch(function(){main.innerHTML+='<div class="notice yellow">'+esc(tr('对话文件加载失败：','Failed to load dialogue file: '))+'</div>';});
  }
  function fieldLabel(fields){
    return fields.map(function(f){return f==='Dialogue Text'?tr('正文','Dialogue'):f==='Menu Text'?tr('菜单文本','Menu text'):(isEn()?'Alternate '+f.replace('Alternate',''):f.replace('Alternate','条件变体 '));}).join(' / ');
  }
  function dialogueEntry(row,c){
    var actor=actorById.get(String(row.actor));var skill=actorByArticy.get(row.skill);var speaker=actor?display(actor.name):'';var altSpeaker=actor?altText(actor.name):'';
    if(skill&&skill!==actor){speaker+=(speaker?' · ':'')+display(skill.name);var skillAlt=altText(skill.name);if(skillAlt)altSpeaker=altSpeaker?altSpeaker+' · '+skillAlt:skillAlt;}
    var route='conv/'+c.id+'?entry='+row.id;var key='line:'+c.id+':'+row.id+':'+row.field;
    var html='<div class="entry '+(row.isPlayerOption?'player-option':'')+'" id="entry-'+row.id+'"><div class="entry-top">'+(actor?image('assets/portraits/'+actor.portrait,'entry-avatar',speaker):'')+'<div class="speaker">'+esc(speaker)+(altSpeaker?' <span class="speaker-alt">'+esc(altSpeaker)+'</span>':'')+'</div>';
    if(row.isPlayerOption)html+='<span class="branch-tag choice">'+esc(tr('主角选项','Player option'))+'</span>';else if(row.isPlayer)html+='<span class="branch-tag">'+esc(tr('主角台词','Player line'))+'</span>';
    if(row.isMerge)html+='<span class="branch-tag merge">'+esc(tr('分支汇合','Branch merge'))+'</span>';
    html+=favButton(key,{title:speaker||display(c.title),titlePair:actor?actor.name:null,zh:row.zh,hant:row.hant||"",ja:row.ja||"",en:row.en,route:route})+'</div><div class="eid">'+esc(row.articy)+' · entry '+row.id+'</div>';
    row.variants.forEach(function(v){
      html+='<div class="text-variant">'+((row.variants.length>1||v.fields[0]!=='Dialogue Text')?'<div class="variant-tag">'+esc(fieldLabel(v.fields))+'</div>':'')+pairHtml(v)+'</div>';
    });
    return html+'</div>';
  }
  function actorList(skillMode){
    var variants=C.actors.filter(function(a){return a.category==='skill-variant';});
    var source=skillMode==='skills'?C.skills.concat(variants):skillMode==='attributes'?C.attributes:skillMode==='interactables'?C.actors.filter(function(a){return a.category==='interactable';}):C.actors.filter(function(a){return a.category==='character';});
    var r=currentRoute(),modes=[['game',tr('游戏内首次出现','First appearance')],['count',tr('台词数量','Line count')],['name',tr('名称','Name')]];
    var rows=orderedRows(source,r,modes,{game:byGame,count:function(a,b){return b.dialogueCount-a.dialogueCount||byGame(a,b);},name:byName});
    var sliced=slicePage(rows,60,pageOf(r));var label=skillMode==='skills'?tr('技能','Skills'):skillMode==='attributes'?tr('属性','Attributes'):skillMode==='interactables'?tr('可对话物体','Interactables'):tr('角色','Characters');
    var subtitle=skillMode==='skills'?tr('24 项技能，另含 '+variants.length+' 条技能台词变体','24 skills, plus '+variants.length+' skill dialogue variants'):skillMode==='attributes'?tr('4 项基础属性','4 base attributes'):skillMode==='interactables'?tr('可对话物体、书刊与环境的交互文本及关联台词','Interactable objects, books and environment interaction text, with related lines'):tr('人物名称、说明与关联台词数量；可对话物体及其他记录另列','Character names, descriptions and related line counts; interactables and other records are listed separately');
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:label}])+heading(label,subtitle)+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="record-list">';
    sliced.rows.forEach(function(a){var sub=altText(a.name);if(a.category==='skill-variant')sub+=' · '+tr('技能台词变体','Skill dialogue variant');if(a.firstConversation)sub+=' · '+tr('首次：会话 ','First seen: conversation ')+a.firstConversation+' / entry '+a.firstEntry;html+=record(display(a.name),sub,'actor/'+a.id,image('assets/portraits/'+a.portrait,'thumb',display(a.name)),tr(a.dialogueCount+' 条',a.dialogueCount+' lines'));});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(label,rows.length);
  }
  function otherActors(){
    var source=C.actors.filter(function(a){return a.category==='other';});var r=currentRoute(),modes=[['original',tr('游戏数据原顺序','Original data order')],['name',tr('名称','Name')]];
    var rows=orderedRows(source,r,modes,{original:function(a,b){return a.id-b.id;},name:byName});var sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('其他','Other')}])+heading(tr('其他','Other'),tr('无对白正文的其他人物与物件记录，共 '+source.length+' 条','Other character and object records without dialogue text, '+source.length+' total'))+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    sliced.rows.forEach(function(a){var sub=altText(a.name)+' · Actor '+a.id+' · '+(a.isNPC?tr('NPC 标记','NPC flag'):tr('非 NPC','Not NPC'))+' · '+tr('源名：','Source name: ')+a.sourceName;html+=record(display(a.name),sub,'actor/'+a.id,image('assets/portraits/'+a.portrait,'thumb',display(a.name)),tr('0 条','0 lines'));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(tr('其他','Other'),rows.length);
  }
  function actorDetail(id){
    var a=actorById.get(String(id));if(!a)return notFound();
    var section=a.category==='interactable'?{label:tr('可对话物体','Interactables'),route:'interactables'}:a.category==='other'?{label:tr('其他','Other'),route:'other-actors'}:(a.category==='skill'||a.category==='skill-variant')?{label:tr('技能','Skills'),route:'skills'}:a.category==='attribute'?{label:tr('属性','Attributes'),route:'attributes'}:{label:tr('角色','Characters'),route:'actors'};
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:section.label,route:section.route},{label:display(a.name)}]);
    if(a.category==='other')html+='<div class="notice">'+esc(tr('该记录在游戏中没有对白正文。','This record has no dialogue text in the game.'))+'</div>';
    html+='<div class="detail-head">'+image('assets/portraits/'+a.portrait,'thumb large',display(a.name))+'<div class="detail-title"><h1>'+esc(display(a.name))+'</h1>'+altNamesHtml(a.name)+'<div class="mono articy">'+esc(a.articy)+'</div><div class="toolbar-row">'+routeLink('search?actor='+a.id,tr('查看 '+a.dialogueCount+' 条关联台词','View '+a.dialogueCount+' related lines'),'xp-btn')+favButton('actor:'+a.id,{title:display(a.name),titlePair:a.name,zh:a.description.zh,hant:a.description.hant,ja:a.description.ja||'',en:a.description.en,route:'actor/'+a.id})+'</div></div></div>';
    if(a.description.zh||a.description.en||a.description.hant||a.description.ja)html+='<div class="bonus-section"><h3>'+esc(tr('说明','Description'))+'</h3>'+pairHtml(a.description)+'</div>';
    if(a.longDescription.zh||a.longDescription.en||a.longDescription.hant||a.longDescription.ja)html+='<div class="bonus-section"><h3>'+esc(tr('完整描述','Long description'))+'</h3>'+pairHtml(a.longDescription)+'</div>';
    if(a.abilityDescription)html+='<div class="bonus-section"><h3>'+esc(tr('属性说明','Attribute description'))+'</h3>'+pairHtml(a.abilityDescription)+'</div>';
    main.innerHTML=html;status(display(a.name),a.dialogueCount);
  }
  function thoughtList(){
    var r=currentRoute(),modes=[['original',tr('游戏数据原顺序','Original data order')],['name',tr('名称','Name')]];var rows=orderedRows(C.thoughts,r,modes,{name:byName});
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('思维阁','Thought Cabinet')}])+heading(tr('思维阁','Thought Cabinet'),tr('53 个思维 · 研究描述、完成描述及全部加成','53 thoughts · research and completion descriptions with all bonuses'))+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    rows.forEach(function(t){var n=t.researchBonuses.length+t.completionBonuses.length;html+=record(display(t.name),altText(t.name),'thought/'+t.key,image('assets/thoughts/'+t.icon,'thumb square',display(t.name)),tr(n+' 条加成',n+' bonuses'));});main.innerHTML=html+'</div>';status(tr('思维阁','Thought Cabinet'),rows.length);
  }
  function thoughtDetail(key){
    var t=thoughtByKey.get(key);if(!t)return notFound();var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('思维阁','Thought Cabinet'),route:'thoughts'},{label:display(t.name)}]);
    html+='<div class="detail-head">'+image('assets/thoughts/'+t.icon,'thumb thought',display(t.name))+'<div class="detail-title"><h1>'+esc(display(t.name))+'</h1>'+altNamesHtml(t.name)+favButton('thought:'+t.key,{title:display(t.name),titlePair:t.name,zh:t.description.zh,hant:t.description.hant,ja:t.description.ja||'',en:t.description.en,route:'thought/'+t.key})+'</div></div>';
    html+='<div class="bonus-section"><h3>'+esc(tr('研究描述','Research description'))+'</h3>'+pairHtml(t.description)+'</div><div class="bonus-section"><h3>'+esc(tr('完成描述','Completion description'))+'</h3>'+pairHtml(t.completionDescription)+'</div>';
    html+=bonusSection(tr('研究加成','Research bonuses'),t.researchBonuses)+bonusSection(tr('完成加成','Completion bonuses'),t.completionBonuses);main.innerHTML=html;status(display(t.name),t.researchBonuses.length+t.completionBonuses.length);
  }
  function bonusSection(label,rows){var html='<div class="bonus-section"><h3>'+esc(label)+esc(tr('（'+rows.length+'）',' ('+rows.length+')'))+'</h3>';rows.forEach(function(b){html+='<div class="bonus-row"><div class="bonus-effect">'+esc(b.effect)+'</div>'+pairHtml(b.text)+'</div>';});return html+'</div>';}
  function itemList(){
    var r=currentRoute(),modes=[['original',tr('游戏数据原顺序','Original data order')],['name',tr('名称','Name')]];var rows=orderedRows(C.items,r,modes,{name:byName}),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('物品','Items')}])+heading(tr('物品','Items'),tr('物品名称、描述与装备台词（不含数值效果与加成）','Item names, descriptions and equip quips (numeric effects and bonuses excluded)'))+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    sliced.rows.forEach(function(i){html+=record(display(i.name),altText(i.name),'item/'+i.key,image('assets/items/'+i.icon,'thumb square',display(i.name)));});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(tr('物品','Items'),rows.length);
  }
  function itemDetail(key){
    var i=itemByKey.get(key);if(!i)return notFound();var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('物品','Items'),route:'items'},{label:display(i.name)}]);
    html+='<div class="detail-head">'+image('assets/items/'+i.icon,'thumb thought',display(i.name))+'<div class="detail-title"><h1>'+esc(display(i.name))+'</h1>'+altNamesHtml(i.name)+favButton('item:'+i.key,{title:display(i.name),titlePair:i.name,zh:i.description.zh,hant:i.description.hant,ja:i.description.ja||'',en:i.description.en,route:'item/'+i.key})+'</div></div><div class="bonus-section"><h3>'+esc(tr('物品描述','Item description'))+'</h3>'+pairHtml(i.description)+'</div>';
    if(i.quipLine.zh||i.quipLine.en||i.quipLine.hant||i.quipLine.ja)html+='<div class="bonus-section"><h3>'+esc(tr('装备台词','Equip quip'))+'</h3>'+pairHtml(i.quipLine)+'</div>';main.innerHTML=html;status(display(i.name));
  }
  function simpleConfig(type){
    if(type==='newspapers')return {label:tr('结局报刊','Ending newspapers'),list:C.newspapers,field:'title',desc:'description',subZh:'各结局的报刊原文',subEn:'Newspaper articles for each ending'};
    if(type==='areas')return {label:tr('地点名称','Area names'),list:C.areas,field:'name',desc:null,subZh:'同一地点的多场景名称合并列示；地点名称与对话组各自成目',subEn:'Multiple scene names for the same location are merged; area names and dialogue groups are indexed separately'};
    return {label:tr('人物原型','Archetypes'),list:C.archetypes,field:'name',desc:'description',subZh:'人物原型说明',subEn:'Character archetype descriptions'};
  }
  function simpleList(type){
    var config=simpleConfig(type);var field=config.field;
    var r=currentRoute(),modes=[['original',tr('游戏数据原顺序','Original data order')],['name',tr('名称','Name')]];var indexed=config.list.map(function(x,i){return{x:x,index:i};});
    var rows=orderedRows(indexed,r,modes,{name:function(a,b){return display(a.x[field]).localeCompare(display(b.x[field]),locale());}});
    var sub=tr(config.subZh,config.subEn);
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:config.label}])+heading(config.label,sub)+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    rows.forEach(function(row){var sub=altText(row.x[field]),img='';if(type==='areas'&&row.x.sourceKeys.length>1)sub+=' · '+tr('含 '+row.x.sourceKeys.length+' 个场景条目','includes '+row.x.sourceKeys.length+' scene entries');if(type==='newspapers')img=image('assets/newspapers/'+row.x.image,'thumb newspaper',display(row.x.title));html+=record(display(row.x[field]),sub,type+'/'+row.index,img);});main.innerHTML=html+'</div>';status(config.label,rows.length);
  }
  function simpleDetail(type,index){
    var config=simpleConfig(type);var x=config.list[Number(index)];if(!x)return notFound();
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:config.label,route:type},{label:display(x[config.field])}])+heading(display(x[config.field]),altText(x[config.field]));
    if(config.desc)html+='<div class="bonus-section">'+pairHtml(x[config.desc])+'</div>';
    if(type==='areas'&&x.sourceKeys.length>1)html+='<div class="notice">'+esc(tr('该地点包含 '+x.sourceKeys.length+' 个游戏场景。','This location includes '+x.sourceKeys.length+' game scenes.'))+'</div>';
    main.innerHTML=html;status(display(x[config.field]));
  }
  function orphans(){
    var r=currentRoute(),sliced=slicePage(C.orphans,80,pageOf(r));var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('语言包独立词条','Standalone language-pack terms')}])+heading(tr('语言包独立词条','Standalone language-pack terms'),tr('官方语言包中的独立词条，未与对话条目关联','Standalone terms from official language packs that are not linked to dialogue entries'))+'<div class="record-list">';
    sliced.rows.forEach(function(o){html+='<div class="entry"><div class="eid">'+esc(o.term)+'</div>'+pairHtml({zh:o.zh,en:o.en,hant:o.hant,ja:o.ja})+'</div>';});main.innerHTML=html+'</div>'+pager(C.orphans.length,80,sliced.page,r.raw);status(tr('语言包独立词条','Standalone language-pack terms'),C.orphans.length);
  }
  function displayTogglesHtml(){
    if(!isEn()){
      return '<label class="checkbox"><input type="checkbox" data-pref="hant" '+(prefs.hant?'checked':'')+'>显示繁体中文对照</label>'+
        '<label class="checkbox"><input type="checkbox" data-pref="ja" '+(prefs.ja?'checked':'')+'>显示日文对照</label>'+
        '<label class="checkbox"><input type="checkbox" data-pref="en" '+(prefs.en?'checked':'')+'>显示英文对照</label>'+
        '<label class="checkbox"><input type="checkbox" data-pref="ids" '+(prefs.ids?'checked':'')+'>显示条目 ID</label>';
    }
    return '<label class="checkbox"><input type="checkbox" data-pref="en" '+(prefs.en?'checked':'')+'>Show Simplified Chinese comparison</label>'+
      '<label class="checkbox"><input type="checkbox" data-pref="hant" '+(prefs.hant?'checked':'')+'>Show Traditional Chinese comparison</label>'+
      '<label class="checkbox"><input type="checkbox" data-pref="ja" '+(prefs.ja?'checked':'')+'>Show Japanese comparison</label>'+
      '<label class="checkbox"><input type="checkbox" data-pref="ids" '+(prefs.ids?'checked':'')+'>Show entry IDs</label>';
  }
  function options(){
    function sizeOptions(current){return [['small',tr('较小','Small')],['standard',tr('标准','Standard')],['larger',tr('较大','Larger')],['large',tr('大','Large')]].map(function(x){return '<option value="'+x[0]+'" '+(current===x[0]?'selected':'')+'>'+x[1]+'</option>';}).join('');}
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('选项','Options')}])+heading(tr('选项','Options'),tr('显示、界面与搜索设置保存在本机浏览器','Display, interface and search settings are stored in this browser'))+
      '<div class="filter-panel"><h3>'+esc(tr('界面语言','Interface language'))+'</h3><div class="size-setting"><label for="uiLang">'+esc(tr('界面语言','Interface language'))+'</label><select id="uiLang" data-lang-pref><option value="zh" '+(prefs.lang==='zh'?'selected':'')+'>简体中文</option><option value="en" '+(prefs.lang==='en'?'selected':'')+'>English</option></select><span>'+esc(tr('设置界面语言。该选项会同时影响主要对比语言。','Set the interface language. This option also determines the primary comparison language.'))+'</span></div></div>'+
      '<div class="filter-panel"><h3>'+esc(tr('界面与字体','Interface & font'))+'</h3>'+
      '<div class="size-setting"><label for="uiSize">'+esc(tr('界面大小','Interface size'))+'</label><select id="uiSize" data-size-pref="ui">'+sizeOptions(prefs.ui)+'</select><span>'+esc(tr('调整导航、图标、间距与整体布局。','Adjusts navigation, icons, spacing and overall layout.'))+'</span></div>'+
      '<div class="size-setting"><label for="fontSize">'+esc(tr('字体大小','Font size'))+'</label><select id="fontSize" data-size-pref="font">'+sizeOptions(prefs.font)+'</select><span>'+esc(tr('仅调整文字大小，不改变界面布局。','Adjusts text size only, without changing layout.'))+'</span></div>'+
      '<div class="size-note">'+esc(tr('界面与字体各分较小、标准、较大、大四档，默认为“标准”；更改即时生效，并保存在本机浏览器中。','Interface and font each have four steps: Small, Standard, Larger and Large (default: Standard). Changes apply immediately and are saved in this browser.'))+'</div></div>'+
      '<div class="filter-panel"><h3>'+esc(tr('显示选项','Display options'))+'</h3>'+displayTogglesHtml()+'</div><div class="filter-panel"><h3>'+esc(tr('主题','Theme'))+'</h3><div class="rbody">'+esc(tr('可使用顶部工具栏右侧的主题选择器切换 Luna 蓝、橄榄绿、银色、Windows 经典和 XP Embedded。','Use the theme selector on the right side of the top toolbar to switch between Luna Blue, Olive, Silver, Windows Classic and XP Embedded.'))+'</div></div>';main.innerHTML=html;status(tr('选项','Options'));
  }
  function support(){
    var s=C.stats;var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('支持','Support')}])+heading(tr('数据与来源','Data & sources'),tr('站内游戏文案均取自游戏原始文件','All game texts on this site come directly from the original game files'));
    var rows=isEn()?[
      ['Dialogue (English) source','DialogueDatabase (dialoguebundle)'],
      ['Dialogue (Simplified Chinese) source','DialoguesLockitChinese (official Simplified Chinese)'],
      ['Dialogue (Traditional Chinese) source','DialoguesLockitTraditional Chinese (official Traditional Chinese)'],
      ['Dialogue (Japanese) source','DialoguesLockitJapanese (official Japanese)'],
      ['General (English) source','GeneralLockitEnglish'],
      ['General (Simplified Chinese) source','GeneralLockitChinese (official Simplified Chinese)'],
      ['General (Traditional Chinese) source','GeneralLockitTraditional Chinese (official Traditional Chinese)'],
      ['General (Japanese) source','GeneralLockitJapanese (official Japanese)'],
      ['Matching','Matched entry-by-entry by internal game text IDs (Articy ID / I2 Localization Term)'],
      ['Excluded','Numeric item effects and bonuses, UI buttons, settings text, tutorials, font assets'],
      ['Thoughts & standalone terms',s.thoughts+' thoughts with research and completion descriptions and '+s.thoughtBonuses+' research/completion bonuses; '+C.orphans.length+' standalone language-pack terms']
    ]:[
      ['对话英文源','DialogueDatabase（dialoguebundle）'],
      ['对话简体中文源','DialoguesLockitChinese（官方简体中文）'],
      ['对话繁体中文源','DialoguesLockitTraditional Chinese（官方繁體中文）'],
      ['对话日文源','DialoguesLockitJapanese（官方日文）'],
      ['通用英文源','GeneralLockitEnglish'],
      ['通用简体中文源','GeneralLockitChinese（官方简体中文）'],
      ['通用繁体中文源','GeneralLockitTraditional Chinese（官方繁體中文）'],
      ['通用日文源','GeneralLockitJapanese（官方日文）'],
      ['条目对应','按游戏内部文本编号逐条对应（Articy ID / I2 Localization Term）'],
      ['未收录内容','物品数值效果与加成、界面按钮、设置说明、操作教程、字体资源'],
      ['思维与单列文本',s.thoughts+' 个思维的研究描述与完成描述、'+s.thoughtBonuses+' 条研究/完成加成；'+C.orphans.length+' 条语言包独立词条']
    ];
    html+='<table class="about-table">'+rows.map(function(r){return '<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td></tr>';}).join('')+'</table>';
    var coverage=tr(
      '对话简体中文词条覆盖：'+s.chineseDialogueTermsMatched.toLocaleString('zh-CN')+' / '+s.chineseDialogueTermsTotal.toLocaleString('zh-CN')+'；对话繁体中文词条覆盖：'+s.traditionalDialogueTermsMatched.toLocaleString('zh-CN')+' / '+s.traditionalDialogueTermsTotal.toLocaleString('zh-CN')+'（非空 '+s.traditionalNonEmptyDialogue.toLocaleString('zh-CN')+' 条）；对话日文词条覆盖：'+s.japaneseDialogueTermsMatched.toLocaleString('zh-CN')+' / '+s.japaneseDialogueTermsTotal.toLocaleString('zh-CN')+'（非空 '+s.japaneseNonEmptyDialogue.toLocaleString('zh-CN')+' 条）。仅呈现游戏提供的语言版本，缺失处留空。',
      'Dialogue text coverage — Simplified Chinese: '+s.chineseDialogueTermsMatched.toLocaleString('en-US')+' / '+s.chineseDialogueTermsTotal.toLocaleString('en-US')+'; Traditional Chinese: '+s.traditionalDialogueTermsMatched.toLocaleString('en-US')+' / '+s.traditionalDialogueTermsTotal.toLocaleString('en-US')+' ('+s.traditionalNonEmptyDialogue.toLocaleString('en-US')+' non-empty); Japanese: '+s.japaneseDialogueTermsMatched.toLocaleString('en-US')+' / '+s.japaneseDialogueTermsTotal.toLocaleString('en-US')+' ('+s.japaneseNonEmptyDialogue.toLocaleString('en-US')+' non-empty). Only language versions provided by the game are shown; missing entries are left blank.'
    );
    html+='<div class="notice">'+esc(coverage)+'</div><div class="toolbar-row"><a class="xp-btn" href="'+APP_BASE+'export/core.json">'+esc(tr('打开结构化数据','Open structured data'))+'</a><a class="xp-btn" href="'+APP_BASE+'export/dialogues.jsonl.gz">'+esc(tr('下载对话 JSONL（gzip）','Download dialogue JSONL (gzip)'))+'</a></div>';
    html+='<div class="credit"><div class="credit-line">'+esc(tr('编制：深度求索（DeepSeek） · 勘定：月之暗面（Kimi 3.1）','Compiled by: DeepSeek · Revised by: Kimi 3.1 (Moonshot AI)'))+'</div><div class="credit-line">'+esc(tr('版权说明：游戏内容版权归 ZA/UM 所有；本档案仅供个人检索与阅读','Copyright notice: Game content is the property of ZA/UM; this archive is for personal reference and reading only.'))+'</div></div>';
    main.innerHTML=html;status(tr('数据与来源','Data & sources'));
  }
  function favTitle(x){return x.titlePair?display(x.titlePair):(x.title||"");}
  function favoritesPage(){
    var rows=Object.keys(favorites).map(function(k){return favorites[k];});var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('收藏夹','Favorites')}])+heading(tr('收藏夹','Favorites'),tr('保存在本机浏览器','Stored in this browser'));
    if(!rows.length)html+='<div class="empty">'+esc(tr('尚无收藏。可点击文案条目右上角的“☆ 收藏”。','Nothing saved yet. Click “☆ Save” at the upper right of a text entry.'))+'</div>';
    rows.forEach(function(x){html+='<a class="result" data-route="'+esc(x.route)+'" href="#'+esc(x.route)+'"><div class="speaker">'+esc(favTitle(x))+'</div>'+pairHtml({zh:x.zh||"",en:x.en||"",hant:x.hant||"",ja:x.ja||""})+'</a>';});main.innerHTML=html;status(tr('收藏夹','Favorites'),rows.length);
  }
  function historyPage(){
    var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('历史','History')}])+heading(tr('历史','History'),tr('最近浏览的页面','Recently visited pages'));
    if(!historyRows.length)html+='<div class="empty">'+esc(tr('暂无浏览历史。','No browsing history yet.'))+'</div>';else html+='<div class="record-list">'+historyRows.map(function(x){return record(x.title,new Date(x.time).toLocaleString(locale()),x.route);}).join('')+'</div>';main.innerHTML=html;status(tr('历史','History'),historyRows.length);
  }
  function loadSearch(){
    if(searchPromise)return searchPromise;
    var files=window.DE_SEARCH_MANIFEST.files;var loaded=0;
    status(tr('正在加载全文索引','Loading full-text index'));searchPromise=files.reduce(function(p,file){return p.then(function(){return loadScript(file).then(function(){loaded++;var el=document.querySelector('.search-progress');if(el)el.textContent=tr('正在加载全文索引 '+loaded+' / '+files.length+'…','Loading full-text index '+loaded+' / '+files.length+'…');});});},Promise.resolve());return searchPromise;
  }
  function coreMatches(q,scope){
    if(!q)return[];var out=[];function match(){for(var i=0;i<arguments.length;i++){var t=arguments[i];if(t&&String(t).toLowerCase().indexOf(q)>=0)return true;}return false;}
    function add(type,obj,text,route,subtype,extra){
      if(match(obj.zh,obj.en,obj.hant,obj.ja,text.zh,text.en,text.hant,text.ja))
        out.push(Object.assign({type:subtype||type,title:display(obj),zh:text.zh||"",en:text.en||"",hant:text.hant||"",ja:text.ja||"",route:route},extra||{}));
    }
    if(scope==='all'||scope==='thoughts')C.thoughts.forEach(function(t){add(tr('思维','Thought'),t.name,t.description,'thought/'+t.key);if(t.completionDescription.zh.toLowerCase().indexOf(q)>=0||t.completionDescription.en.toLowerCase().indexOf(q)>=0||(t.completionDescription.hant||'').toLowerCase().indexOf(q)>=0||(t.completionDescription.ja||'').toLowerCase().indexOf(q)>=0)add(tr('思维','Thought'),t.name,t.completionDescription,'thought/'+t.key,tr('思维完成描述','Thought completion description'));});
    if(scope==='all'||scope==='items')C.items.forEach(function(i){add(tr('物品','Item'),i.name,i.description,'item/'+i.key);});
    if(scope==='all'||scope==='actors')C.actors.forEach(function(a){if(a.category==='character')add(tr('角色','Character'),a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='interactables')C.actors.forEach(function(a){if(a.category==='interactable')add(tr('可对话物体','Interactable'),a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='skills')C.actors.forEach(function(a){if(a.category==='skill'||a.category==='skill-variant')add(tr('技能','Skill'),a.name,a.longDescription,'actor/'+a.id,a.category==='skill-variant'?tr('技能台词变体','Skill dialogue variant'):tr('技能','Skill'),{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='locations'){
      C.locations.forEach(function(l){if(match(l.name.zh,l.name.en,l.name.hant,l.name.ja))out.push({type:tr('对话组','Dialogue group'),title:display(l.name),zh:'',en:'',hant:'',ja:'',route:'location/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.orbs.forEach(function(l){if(match(l.name.zh,l.name.en,l.name.hant,l.name.ja))out.push({type:tr('场景交互点','Examine point'),title:display(l.name),zh:'',en:'',hant:'',ja:'',route:'orb/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.codeGroups.forEach(function(l){if(match(l.name.zh,l.name.en,l.name.hant,l.name.ja))out.push({type:tr('内部代码对话','Internal code group'),title:display(l.name),zh:'',en:'',hant:'',ja:'',route:'codegroup/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.areas.forEach(function(a,i){if(match(a.name.zh,a.name.en,a.name.hant,a.name.ja))out.push({type:tr('地点名称','Area name'),title:display(a.name),zh:'',en:'',hant:'',ja:'',route:'areas/'+i});});
    }
    if(scope==='all'||scope==='tasks')C.conversations.forEach(function(c){
      if(c.isTask){
        add(tr('任务','Task'),c.title,c.description,'conv/'+c.id,null,{location:display(c.location),conversation:display(c.title),gameOrder:c.gameOrder,locationOrder:c.gameOrder});
        (c.subtasks||[]).forEach(function(s){add(tr('子任务','Subtask'),c.title,s.text,'conv/'+c.id,null,{location:display(c.location),conversation:display(c.title),gameOrder:c.gameOrder,locationOrder:c.gameOrder});});
      }else if(scope==='all'&&c.entryCount>0&&c.groupType!=='hidden'){
        var dt=c.groupType==='easteregg'?tr('彩蛋文本','Easter egg text'):c.groupType==='orb'?tr('场景交互点文本','Examine point text'):tr('对话组说明','Conversation group note');
        add(dt,c.title,c.description,'conv/'+c.id,null,{location:display(c.location),conversation:display(c.title),gameOrder:c.gameOrder,locationOrder:c.gameOrder});
      }
    });
    if(scope==='all'||scope==='other'){
      C.newspapers.forEach(function(n,i){add(tr('报刊','Newspaper'),n.title,n.description,'newspapers/'+i);});
      C.archetypes.forEach(function(a,i){add(tr('人物原型','Archetype'),a.name,a.description,'archetypes/'+i);});
      C.actors.forEach(function(a){if(a.category==='other')add(tr('其他','Other'),a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
      C.orphans.forEach(function(o,i){if(match(o.zh,o.hant,o.ja))out.push({type:tr('语言包独立词条','Standalone language-pack term'),title:o.term,zh:o.zh||'',en:'',hant:o.hant||'',ja:o.ja||'',route:'orphans?p='+(Math.floor(i/80)+1)});});
    }return out;
  }
  function searchKey(r){var q=new URLSearchParams(r.query);q.delete('p');return r.path+'?'+q.toString();}
  function dedupeResults(rows){
    var seen=new Map(),out=[];
    rows.forEach(function(x){
      var key=x.dialogueResult?('dialogue\0'+x.convId+'\0'+x.actorId+'\0'+x.zh+'\0'+x.en+'\0'+(x.hant||'')+'\0'+(x.ja||'')):(x.route+'\0'+x.zh+'\0'+x.en+'\0'+(x.hant||'')+'\0'+(x.ja||''));
      if(seen.has(key)){var existing=seen.get(key);existing.occurrences=(existing.occurrences||1)+1;return;}
      x.occurrences=1;seen.set(key,x);out.push(x);
    });return out;
  }
  function sortSearchResults(rows,mode){
    function locOrder(x){return x.locationOrder==null?1000000000:x.locationOrder;}
    function gameOrder(x){return x.gameOrder==null?1000000000:x.gameOrder;}
    rows.sort(function(a,b){
      if(mode==='actor')return (a.actorOrder==null?1000000000:a.actorOrder)-(b.actorOrder==null?1000000000:b.actorOrder)||String(a.title).localeCompare(String(b.title),locale())||locOrder(a)-locOrder(b)||gameOrder(a)-gameOrder(b)||(a.entryOrder||0)-(b.entryOrder||0);
      if(!!a.dialogueResult!==!!b.dialogueResult)return a.dialogueResult?1:-1;
      return locOrder(a)-locOrder(b)||gameOrder(a)-gameOrder(b)||(a.entryOrder||0)-(b.entryOrder||0)||String(a.type).localeCompare(String(b.type),locale());
    });
  }
  function performSearch(r){
    var q=(r.query.get('q')||'').trim();var query=q.toLowerCase();var scope=r.query.get('scope')||'all';var actor=r.query.get('actor')||'';var skill=r.query.get('skill')||'';var loc=r.query.get('loc')||'';
    var signature=searchKey(r);if(signature===searchSignature)return Promise.resolve();searchSignature=signature;searchResults=[];searchLoading=true;renderSearchShell(r,tr('正在检索…','Searching…'));
    var needsDialogue=scope==='all'||scope==='dialogue'||scope==='examine'||scope==='other';var loader=needsDialogue?loadSearch():Promise.resolve();
    return loader.then(function(){
      var out=coreMatches(query,scope);
      if(needsDialogue){window.DE_SEARCH.forEach(function(row){
        var conv=convById.get(String(row[0]));if(!conv)return;var isDesc=row[4]==='Description';
        if(scope==='dialogue'&&isDesc)return;
        if(scope==='other'&&conv.groupType!=='easteregg')return;
        if(scope==='examine'&&!isDesc&&conv.groupType!=='easteregg')return;
        if(actor&&String(row[2])!==actor)return;if(skill&&row[3]!==skill)return;if(loc&&conv.location.en!==loc)return;
        var zh=row[5]||'',en=row[6]||'',hant=row[9]||'',ja=row[10]||'';if(query&&zh.toLowerCase().indexOf(query)<0&&en.toLowerCase().indexOf(query)<0&&hant.toLowerCase().indexOf(query)<0&&ja.toLowerCase().indexOf(query)<0)return;
        var a=actorById.get(String(row[2]));var location=C.locations.find(function(l){return l.name.en===conv.location.en;})||C.orbs.find(function(l){return l.name.en===conv.location.en;});
        if(isDesc){out.push({type:conv.groupType==='easteregg'?tr('彩蛋文本','Easter egg text'):tr('场景交互点文本','Examine point text'),title:display(conv.title),zh:zh,en:en,hant:hant,ja:ja,route:'conv/'+conv.id,location:conv.groupType==='easteregg'?tr('彩蛋文本','Easter eggs'):display(conv.location),conversation:display(conv.title),field:'Description',dialogueResult:false,convId:conv.id,actorId:0,gameOrder:conv.gameOrder,entryOrder:0,locationOrder:location?location.gameOrder:conv.gameOrder,actorOrder:1000000000});return;}
        out.push({type:conv.groupType==='easteregg'?tr('彩蛋文本','Easter egg text'):row[8]?tr('主角选项','Player option'):row[4]==='Menu Text'?tr('菜单文本','Menu text'):tr('对话','Dialogue'),title:a?display(a.name):display(conv.title),zh:zh,en:en,hant:hant,ja:ja,route:'conv/'+row[0]+'?entry='+row[1],location:display(conv.location),conversation:display(conv.title),field:row[4],articy:row[1],dialogueResult:true,convId:conv.id,actorId:row[2],gameOrder:conv.gameOrder,entryOrder:row[7]||0,locationOrder:location?location.gameOrder:conv.gameOrder,actorOrder:a?a.gameOrder:1000000000});
      });}
      out=dedupeResults(out);sortSearchResults(out,r.query.get('sort')||'game');
      searchResults=out;searchLoading=false;if(searchKey(currentRoute())===signature)renderSearchResults(currentRoute());
    }).catch(function(e){searchLoading=false;main.innerHTML+='<div class="notice yellow">'+esc(tr('全文索引加载失败，请检查 data/search 目录。','Failed to load the full-text index; please check the data/search directory.'))+'</div>';});
  }
  function searchFilters(r){
    var scope=r.query.get('scope')||'all',actor=r.query.get('actor')||'',skill=r.query.get('skill')||'',loc=r.query.get('loc')||'';
    function options(rows,value,label){return rows.map(function(x){return '<option value="'+esc(x[0])+'" '+(value===String(x[0])?'selected':'')+'>'+esc(x[1])+'</option>';}).join('');}
    var scopes=isEn()?[
      ['all','All texts'],['dialogue','Dialogue text only'],['examine','Examine points & easter eggs only'],['tasks','Tasks only'],['locations','Locations & dialogue groups'],['thoughts','Thoughts only'],['items','Items only'],['actors','Characters only'],['interactables','Interactables only'],['skills','Skills only'],['other','Newspapers & other']
    ]:[
      ['all','全部文案'],['dialogue','仅对话正文'],['examine','仅场景交互点与彩蛋文本'],['tasks','仅任务'],['locations','地点与对话组'],['thoughts','仅思维'],['items','仅物品'],['actors','仅角色'],['interactables','仅可对话物体'],['skills','仅技能'],['other','报刊与其他']
    ];
    return '<div class="filter-panel"><h3>'+esc(tr('搜索选项','Search options'))+'</h3><div class="filter-group"><label class="fg">'+esc(tr('搜索范围','Search scope'))+'</label><select data-search-filter="scope">'+options(scopes,scope)+'</select></div><div class="filter-group"><label class="fg">'+esc(tr('按说话者筛选','Filter by speaker'))+'</label><select data-search-filter="actor"><option value="">'+esc(tr('全部说话者','All speakers'))+'</option>'+options(C.actors.filter(function(a){return a.dialogueCount>0;}).map(function(a){return[a.id,display(a.name)];}),actor)+'</select></div><div class="filter-group"><label class="fg">'+esc(tr('按技能筛选','Filter by skill'))+'</label><select data-search-filter="skill"><option value="">'+esc(tr('全部技能','All skills'))+'</option>'+options(C.skills.map(function(a){return[a.articy,display(a.name)];}),skill)+'</select></div><div class="filter-group"><label class="fg">'+esc(tr('按对话组筛选','Filter by dialogue group'))+'</label><select data-search-filter="loc"><option value="">'+esc(tr('全部对话组','All dialogue groups'))+'</option>'+options(C.locations.map(function(l){return[l.name.en,display(l.name)];}).concat(C.orbs.map(function(l){return[l.name.en,tr('交互点 · ','Examine point · ')+display(l.name)];})),loc)+'</select></div>'+displayTogglesHtml()+'<button class="search-btn" data-action="search">'+esc(tr('重新搜索','Search again'))+'</button></div>';
  }
  function searchSortOptions(r){var sort=r.query.get('sort')||'game';return '<select data-search-filter="sort"><option value="game" '+(sort==='game'?'selected':'')+'>'+esc(tr('游戏内顺序','In-game order'))+'</option><option value="location" '+(sort==='location'?'selected':'')+'>'+esc(tr('按地点归类','Group by location'))+'</option><option value="actor" '+(sort==='actor'?'selected':'')+'>'+esc(tr('按说话者归类','Group by speaker'))+'</option></select>';}
  function renderSearchShell(r,message){
    var q=r.query.get('q')||'';main.innerHTML=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('全文搜索','Full-text search')}])+heading(tr('全文搜索','Full-text search'),q?tr('检索“'+q+'”','Results for “'+q+'”'):tr('输入关键词，或使用角色/技能/对话组筛选','Enter a keyword or filter by character / skill / dialogue group'))+'<div class="toolbar-row"><input type="text" id="resultQuery" value="'+esc(q)+'" style="flex:1;min-width:180px">'+searchSortOptions(r)+'<button class="xp-btn" data-action="search">'+esc(tr('搜索','Search'))+'</button></div><div class="search-progress">'+esc(message||'')+'</div>';status(tr('正在搜索','Searching'));
  }
  function renderSearchResults(r){
    var q=r.query.get('q')||'';var sliced=slicePage(searchResults,50,pageOf(r));var html=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('全文搜索','Full-text search')}])+heading(tr('全文搜索','Full-text search'),q?tr('检索“'+q+'”','Results for “'+q+'”'):tr('筛选结果','Filtered results'))+'<div class="result-head"><span class="count">'+esc(tr('共 '+searchResults.length.toLocaleString('zh-CN')+' 条',searchResults.length.toLocaleString('en-US')+' results'))+'</span><span class="spacer"></span><span class="sort">'+esc(tr('排序：','Sort: '))+searchSortOptions(r)+'</span></div><div class="sort-note">'+esc(tr('同一会话、同一说话者的重复语句合并显示，并注明出现次数；对话页保留游戏内全部原始条目。','Duplicate lines from the same conversation and speaker are merged with an occurrence count; conversation pages keep every original in-game entry.'))+'</div>';
    if(!searchResults.length)html+='<div class="empty">'+esc(tr('没有找到匹配文案。','No matching text found.'))+'</div>';
    var previousGroup='',sortMode=r.query.get('sort')||'game';
    sliced.rows.forEach(function(x){var group=sortMode==='actor'?x.title:(x.dialogueResult?(x.location+' › '+x.conversation):x.type);if(group!==previousGroup){html+='<div class="search-group">'+esc(group)+'</div>';previousGroup=group;}html+='<a class="result" data-route="'+esc(x.route)+'" href="#'+esc(x.route)+'"><div class="rmeta"><span class="loc">'+esc(x.location||x.type)+'</span><span class="cat">'+esc(x.type)+'</span>'+(x.occurrences>1?'<span class="occurrence-tag">'+esc(tr('出现 '+x.occurrences+' 次','Appears '+x.occurrences+'×'))+'</span>':'')+(x.articy?'<span class="eid">entry '+esc(x.articy)+'</span>':'')+'</div>'+(x.dialogueResult?'<div class="result-context">'+esc(x.conversation)+'</div>':'')+'<div class="speaker">'+esc(x.title)+'</div>'+pairSearchHtml(x,q)+'</a>';});
    html+=pager(searchResults.length,50,sliced.page,r.raw);main.innerHTML=html;status(tr('搜索完成','Search complete'),searchResults.length);
  }
  function highlight(text,q){var safe=esc(text);if(!q)return safe;var safeQ=esc(q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');try{return safe.replace(new RegExp(safeQ,'gi'),function(m){return'<mark>'+m+'</mark>';});}catch(e){return safe;}}
  function searchPage(r){
    sidebar.classList.remove('nav-mode');sidebar.innerHTML=searchFilters(r);
    var hasQuery=(r.query.get('q')||'').trim()||r.query.get('actor')||r.query.get('skill')||r.query.get('loc');
    if(!hasQuery){searchSignature='';searchResults=[];main.innerHTML=crumb([{label:tr('主页','Home'),route:'home'},{label:tr('全文搜索','Full-text search')}])+heading(tr('全文搜索','Full-text search'),tr('可检索简体中文、繁体中文、日文、英文，以及角色、技能、物品、思维、任务、报刊、场景交互点与彩蛋文本','Search Simplified Chinese, Traditional Chinese, Japanese and English across characters, skills, items, thoughts, tasks, newspapers, examine points and easter eggs'))+'<div class="notice">'+esc(tr('输入关键词后按 Enter 开始搜索，也可按说话者、技能、对话组或场景交互点筛选。','Press Enter after typing a keyword, or filter by speaker, skill, dialogue group or examine point.'))+'</div>';status(tr('全文搜索','Full-text search'));return;}
    if(searchSignature===searchKey(r)&&!searchLoading)renderSearchResults(r);else performSearch(r);
  }
  function notFound(){main.innerHTML=heading(tr('未找到条目','Not found'),tr('未找到该条目，链接可能已失效或不存在','The requested entry was not found; the link may be invalid or removed.'));status(tr('未找到','Not found'));}
  function other(){indexPage();}
  function render(){
    favRegistry={};applyPrefs();var r=currentRoute();renderSidebar(r.name);searchInput.value=r.query.get('q')||searchInput.value;
    var title=tr('瑞瓦肖城档案馆 · 极乐迪斯科文案库','Revachol Archive · Disco Elysium Text Library');document.getElementById('windowTitle').textContent=title;document.title=title;
    if(r.name==='home')home();else if(r.name==='index')indexPage();else if(r.name==='locations')locations();else if(r.name==='location')locationDetail(decodeURIComponent(r.parts[1]||''));else if(r.name==='orbs'||r.name==='code-groups')groupList(r.name);else if(r.name==='eastereggs')easterEggs();else if(r.name==='orb'||r.name==='codegroup')groupDetail(r.name==='orb'?'orbs':'code-groups',decodeURIComponent(r.parts[1]||''));else if(r.name==='tasks')conversations(true);else if(r.name==='conversations')conversations(false);else if(r.name==='conv')conversation(r.parts[1],r);else if(r.name==='actors')actorList();else if(r.name==='interactables')actorList('interactables');else if(r.name==='other-actors'||r.name==='empty-actors')otherActors();else if(r.name==='skills')actorList('skills');else if(r.name==='attributes')actorList('attributes');else if(r.name==='actor')actorDetail(r.parts[1]);else if(r.name==='thoughts')thoughtList();else if(r.name==='thought')thoughtDetail(r.parts[1]);else if(r.name==='items')itemList();else if(r.name==='item')itemDetail(r.parts[1]);else if(['newspapers','areas','archetypes'].indexOf(r.name)>=0&&r.parts[1]!=null)simpleDetail(r.name,r.parts[1]);else if(['newspapers','areas','archetypes'].indexOf(r.name)>=0)simpleList(r.name);else if(r.name==='orphans')orphans();else if(r.name==='options')options();else if(r.name==='support')support();else if(r.name==='favorites')favoritesPage();else if(r.name==='history')historyPage();else if(r.name==='search')searchPage(r);else if(r.name==='other')other();else notFound();
    var pageHeading=main.querySelector('h1');var headingText=pageHeading?pageHeading.textContent.trim():'';
    var siteTitle=tr('瑞瓦肖城档案馆 · 极乐迪斯科文案库','Revachol Archive · Disco Elysium Text Library');
    document.title=(r.name==='home'||!headingText)?siteTitle:(headingText+' · '+siteTitle);
    saveHistory(r,headingText||title);document.querySelector('.rightcol').scrollTop=0;
  }
  function submitSearch(){
    var r=currentRoute();var q=(r.name==='search'&&document.getElementById('resultQuery')?document.getElementById('resultQuery').value:searchInput.value).trim();var params=new URLSearchParams(r.name==='search'?r.raw.split('?')[1]||'':'');
    params.set('q',q);params.delete('p');go('search?'+params.toString());
  }
  document.addEventListener('click',function(e){
    var routeEl=e.target.closest('[data-route]');if(routeEl){if(routeEl.tagName==='A'&&(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;e.preventDefault();go(routeEl.getAttribute('data-route'));return;}
    var fav=e.target.closest('[data-fav]');if(fav){e.stopPropagation();var key=fav.getAttribute('data-fav');if(favorites[key])delete favorites[key];else favorites[key]=favRegistry[key];writeStore('disco-favorites',favorites);render();return;}
    if(e.target.closest('#searchGo')||e.target.closest('[data-action="search"]')){submitSearch();return;}
    if(e.target.closest('#backBtn')){history.back();return;}if(e.target.closest('#forwardBtn')){history.forward();return;}
  });
  document.addEventListener('change',function(e){
    if(e.target.id==='themeSelect'){applyTheme(e.target.value);return;}
    if(e.target.hasAttribute('data-lang-pref')){prefs.lang=e.target.value==='en'?'en':'zh';writeStore('disco-prefs',prefs);if(urlLangParam){urlLangParam='';try{var u=new URL(location.href);u.searchParams.delete('lang');history.replaceState(null,'',u.pathname+u.search+u.hash);}catch(e){}}searchSignature='';render();return;}
    if(e.target.hasAttribute('data-size-pref')){prefs[e.target.getAttribute('data-size-pref')]=e.target.value;writeStore('disco-prefs',prefs);applyPrefs();return;}
    if(e.target.hasAttribute('data-pref')){var pk=e.target.getAttribute('data-pref');prefs[pk]=e.target.checked;if(pk==='ids')prefs.idsChosen=true;writeStore('disco-prefs',prefs);searchSignature='';applyPrefs();render();return;}
    if(e.target.hasAttribute('data-route-sort')){var route=currentRoute(),query=new URLSearchParams(route.query);query.set('sort',e.target.value);query.delete('p');go(route.path+'?'+query.toString());return;}
    if(e.target.hasAttribute('data-search-filter')){var r=currentRoute();if(r.name!=='search')r={path:'search',query:new URLSearchParams()};var q=r.query;q.set(e.target.getAttribute('data-search-filter'),e.target.value);q.delete('p');go(r.path+'?'+q.toString());}
  });
  document.addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.target===searchInput||e.target.id==='resultQuery')){e.preventDefault();submitSearch();}});
  window.addEventListener('hashchange',render);
  var savedTheme='default';try{savedTheme=localStorage.getItem('disco-theme')||'default';}catch(e){}
  applyTheme(savedTheme);applyPrefs();render();window.DE_BOOTED=true;
})();
