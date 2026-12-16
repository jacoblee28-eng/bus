(function () {
  'use strict';
  var KEY = 'busdash.cfg.v1';
  var REFRESH_MS = 60000;          // 每 60 秒更新一次
  var AUTO_STOP_MS = 3 * 60000;     // 打開 3 分鐘後停止自動更新，省 TDX 免費額度
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- 設定（存在這支手機） ---------- */
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function loadCfg() {
    try { var c = JSON.parse(localStorage.getItem(KEY)); if (c && c.pages) return c; } catch (e) {}
    return { pages: clone(window.BUS_DEFAULT_PAGES || []), api: '' };
  }
  function saveCfg(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
  var cfg = loadCfg();
  function apiUrl() { return (cfg.api || '').trim() || window.BUS_API_URL; }

  // 分享連結：#cfg=... 匯入別人的設定
  function b64e(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  (function importFromHash() {
    var m = location.hash.match(/cfg=([^&]+)/);
    if (!m) return;
    try {
      var c = JSON.parse(b64d(m[1]));
      if (c && c.pages && confirm('要用分享連結裡的站點設定，取代這支手機目前的設定嗎？')) {
        cfg.pages = c.pages; saveCfg(cfg);
      }
    } catch (e) { alert('分享連結的設定讀不出來'); }
    history.replaceState(null, '', location.pathname + location.search);
  })();

  /* ---------- 目前頁面 ---------- */
  var params = new URLSearchParams(location.search);
  var pageId = document.body.getAttribute('data-page') || params.get('p') || localStorage.getItem('busdash.last') || '';
  function currentPage() {
    return cfg.pages.filter(function (p) { return p.id === pageId; })[0] || cfg.pages[0];
  }

  function renderTabs() {
    var cur = currentPage();
    $('#title').textContent = cur ? cur.name : '公車到站';
    document.title = (cur ? cur.name + ' ' : '') + '公車到站';
    $('#tabs').innerHTML = cfg.pages.map(function (p) {
      return '<button class="tab' + (cur && p.id === cur.id ? ' on' : '') + '" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button>';
    }).join('');
  }
  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b) return;
    pageId = b.getAttribute('data-id');
    localStorage.setItem('busdash.last', pageId);
    renderTabs(); $('#content').innerHTML = ''; lastOk = 0; refresh();
  });

  /* ---------- 顯示到站 ---------- */
  function hhmm(iso) {
    var d = new Date(iso);
    return d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });
  }
  var STATUS = { 1: '尚未發車', 2: '交管不停靠', 3: '末班車已過', 4: '今日未營運' };
  function etaView(a) {
    if (a.eta != null) {
      if (a.eta <= 60) return { cls: 'now', txt: '進站中' };
      var m = Math.floor(a.eta / 60);
      return { cls: m <= 3 ? 'soon' : '', txt: m + ' 分鐘後' };
    }
    if (a.next) return { cls: 'wait', txt: '未發車 ' + hhmm(a.next) };
    return { cls: 'wait', txt: STATUS[a.status] || '暫無資料' };
  }
  function isComing(a) { return a.eta != null || (a.status === 1 && a.next) || (a.status === 0 && a.next); }

  function renderSection(def, sec, j) {
    var coming = sec.arrivals.filter(isComing);
    var top = coming.slice(0, 3);
    var h = '<div class="sec"><h2>' + esc(def.title || ('往' + def.to)) + '</h2>';
    if (!top.length) {
      var why = (sec.pending || []).length ? '正在整理路線，稍等一下' :
        (j.limited && !sec.arrivals.length) ? '查詢次數暫時用完，稍後再試' : '目前指定路線都沒有車';
      h += '<div class="empty">' + why + '</div>';
    }
    top.forEach(function (a) {
      var v = etaView(a);
      var at = a.eta != null ? '約 ' + hhmm(new Date(Date.now() + a.eta * 1000).toISOString()) + ' 到' : '';
      var info = [at, a.last ? '末班車' : ''].filter(Boolean).join(' · ');
      h += '<div class="bus"><div class="no">' + esc(a.route) + '</div><div class="info">' + esc(info) +
        '</div><div class="eta ' + v.cls + '">' + esc(v.txt) + '</div></div>';
    });
    // 每條路線的狀況，含找不到的
    var firstByRoute = {};
    sec.arrivals.forEach(function (a) { if (!firstByRoute[a.route]) firstByRoute[a.route] = a; });
    var items = def.routes.map(function (r) {
      var p = sec.problems.filter(function (x) { return x.route === r; })[0];
      if (p) return '<li class="warn">' + esc(r) + '：' + esc(p.msg) + '</li>';
      if ((sec.pending || []).indexOf(r) >= 0) return '<li>' + esc(r) + '：整理路線中…</li>';
      var a = firstByRoute[r];
      var m = sec.matched.filter(function (x) { return x.route === r; })[0];
      var where = m ? '（' + esc(m.stop) + ' → ' + esc(m.dest) + (m.sub && m.sub !== r ? '，' + esc(m.sub) : '') + '）' : '';
      return '<li>' + esc(r) + '：' + esc(a ? etaView(a).txt : '暫無資料') + ' <span class="hint">' + where + '</span></li>';
    });
    var warn = sec.problems.length ? ' <span class="warn">⚠ ' + sec.problems.length + ' 條有問題</span>' : '';
    h += '<details><summary>全部路線狀況' + warn + '</summary><ul>' + items.join('') + '</ul></details></div>';
    return h;
  }

  var reqNo = 0, lastOk = 0;
  function refresh() {
    var page = currentPage();
    renderTabs();
    if (!page) { $('#content').innerHTML = '<div class="empty">還沒有站點，請到設定新增</div>'; return; }
    var url = apiUrl();
    if (!url || url.indexOf('PASTE_') === 0) {
      $('#content').innerHTML = '<div class="err">還沒設定轉接程式網址（config.js 或 設定 → 進階）</div>'; return;
    }
    var my = ++reqNo;
    $('#meta').textContent = '更新中…';
    var q = { sections: page.sections.map(function (s) { return { from: s.from, to: s.to, routes: s.routes }; }) };
    fetch(url + '?q=' + encodeURIComponent(JSON.stringify(q)))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || '轉接程式回傳錯誤');
        if (my !== reqNo) return;
        $('#content').innerHTML = page.sections.map(function (s, i) { return renderSection(s, j.sections[i], j); }).join('');
        lastOk = Date.now();
        showMeta(j);
        if (j.warming || j.limited === 'rate') scheduleRetry();
      })
      .catch(function (e) {
        if (my !== reqNo) return;
        $('#meta').textContent = lastOk ? '更新失敗，顯示的是上次的資料' : '';
        if (!lastOk) $('#content').innerHTML = '<div class="err">讀不到到站資料：' + esc(e.message) + '</div>';
      });
  }
  function showMeta(j) {
    var t = new Date(Date.now() - (j.dataAge || 0) * 1000).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var msg = '資料時間 ' + t;
    if (j.warming) msg = '第一次整理路線中，約 1 分鐘後會自動更新';
    else if (j.limited === 'rate') msg += '・查詢有點頻繁，稍等一下會自動更新';
    else if (j.limited === 'daily') msg += '・今天的免費查詢次數用完了，明天會恢復';
    else if (j.limited === 'monthly') msg += '・本月的免費查詢次數用完了';
    else if (Date.now() - activeSince > AUTO_STOP_MS) msg += '・已暫停自動更新，按 ↻ 更新';
    else msg += '・每 60 秒自動更新';
    if (j.usage) msg += '（今天已查 ' + j.usage.today + '/' + j.usage.capDay + ' 次）';
    $('#meta').textContent = msg;
  }
  var retryTimer = null;
  function scheduleRetry() {
    if (retryTimer) return;
    retryTimer = setTimeout(function () { retryTimer = null; if (document.visibilityState === 'visible') refresh(); }, 65000);
  }
  // 自動更新：畫面開著、而且打開不到 3 分鐘才更新
  var activeSince = Date.now();
  $('#reload').addEventListener('click', function () { activeSince = Date.now(); refresh(); });
  setInterval(function () {
    if (document.visibilityState === 'visible' && Date.now() - activeSince <= AUTO_STOP_MS) refresh();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    activeSince = Date.now();
    if (Date.now() - lastOk > 20000) refresh();
  });

  /* ---------- 設定頁 ---------- */
  var draft;
  function slug() { return 's' + Math.random().toString(36).slice(2, 8); }
  function renderSettings() {
    var h = '<div class="top"><h1 style="flex:1;margin:0;font-size:20px">設定</h1>' +
      '<button class="iconbtn" data-act="close">完成</button></div>' +
      '<p class="hint">這裡的設定只存在這支手機，不會影響別人。路線用逗號分開，例如：605, 668, 藍22。<br>' +
      '「上車站」和「往」填公車站牌的名稱；只會顯示在上車站之後會開到「往」那一站的車。</p>';
    draft.pages.forEach(function (p, pi) {
      h += '<div class="card"><div class="row"><label>站點名稱</label><input type="text" data-f="name" data-p="' + pi + '" value="' + esc(p.name) + '"></div>';
      p.sections.forEach(function (s, si) {
        var a = 'data-p="' + pi + '" data-s="' + si + '"';
        h += '<div class="subsec"><div class="row"><label>標題</label><input type="text" data-f="title" ' + a + ' value="' + esc(s.title) + '"></div>' +
          '<div class="row"><label>上車站</label><input type="text" data-f="from" ' + a + ' value="' + esc(s.from) + '"></div>' +
          '<div class="row"><label>往</label><input type="text" data-f="to" ' + a + ' value="' + esc(s.to) + '"></div>' +
          '<div class="row"><label>路線</label><input type="text" data-f="routes" ' + a + ' value="' + esc(s.routes.join(', ')) + '"></div>' +
          '<div class="btns"><button class="btn danger" data-act="delsec" ' + a + '>刪除這個方向</button></div></div>';
      });
      h += '<div class="btns"><button class="btn ghost" data-act="addsec" data-p="' + pi + '">＋ 加一個方向</button>' +
        (pi > 0 ? '<button class="btn ghost" data-act="up" data-p="' + pi + '">往上移</button>' : '') +
        '<button class="btn danger" data-act="delpage" data-p="' + pi + '">刪除站點</button></div>' +
        '<p class="hint">這一站的網址：' + esc(location.origin + basePath() + 'index.html?p=' + p.id) + '</p></div>';
    });
    h += '<div class="btns"><button class="btn" data-act="addpage">＋ 新增站點</button></div>' +
      '<div class="card" style="margin-top:14px"><b>分享</b><p class="hint">把目前的站點設定做成連結傳給朋友，他打開後可以選擇套用。</p>' +
      '<div class="btns"><button class="btn ghost" data-act="share">複製分享連結</button>' +
      '<button class="btn danger" data-act="reset">還原成預設站點</button></div></div>' +
      '<div class="card"><b>進階</b><div class="row"><label>轉接網址</label><input type="text" data-f="api" value="' + esc(draft.api || '') + '" placeholder="留白就用預設"></div></div>';
    $('#settings').innerHTML = h;
  }
  function basePath() { var b = document.body.getAttribute('data-base') || ''; return location.pathname.replace(/[^/]*$/, '') + b; }
  function readInputs() {
    document.querySelectorAll('#settings input[data-f]').forEach(function (el) {
      var f = el.getAttribute('data-f'), pi = el.getAttribute('data-p'), si = el.getAttribute('data-s'), v = el.value.trim();
      if (f === 'api') { draft.api = v; return; }
      var p = draft.pages[+pi];
      if (si == null) { p[f] = v; return; }
      var s = p.sections[+si];
      if (f === 'routes') s.routes = v.split(/[,，、\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
      else s[f] = v;
    });
  }
  $('#settings').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    readInputs();
    var act = b.getAttribute('data-act'), pi = +b.getAttribute('data-p'), si = +b.getAttribute('data-s');
    if (act === 'close') {
      draft.pages = draft.pages.filter(function (p) { return p.name; });
      draft.pages.forEach(function (p) { p.sections = p.sections.filter(function (s) { return s.from && s.to && s.routes.length; }); });
      cfg = draft; saveCfg(cfg);
      $('#settings').classList.remove('show'); refresh(); return;
    }
    if (act === 'addpage') draft.pages.push({ id: slug(), name: '新站點', sections: [{ title: '', from: '', to: '', routes: [] }] });
    if (act === 'addsec') draft.pages[pi].sections.push({ title: '', from: draft.pages[pi].sections[0] ? draft.pages[pi].sections[0].from : '', to: '', routes: [] });
    if (act === 'delsec' && confirm('刪除這個方向？')) draft.pages[pi].sections.splice(si, 1);
    if (act === 'delpage' && confirm('刪除「' + draft.pages[pi].name + '」？')) draft.pages.splice(pi, 1);
    if (act === 'up') { var t = draft.pages[pi]; draft.pages[pi] = draft.pages[pi - 1]; draft.pages[pi - 1] = t; }
    if (act === 'reset' && confirm('還原成預設站點？你自己加的會不見')) draft.pages = clone(window.BUS_DEFAULT_PAGES);
    if (act === 'share') {
      var link = location.origin + basePath() + 'index.html#cfg=' + b64e(JSON.stringify({ pages: draft.pages }));
      (navigator.share ? navigator.share({ title: '公車到站設定', url: link }) : navigator.clipboard.writeText(link).then(function () { alert('已複製分享連結'); }))
        .catch(function () { prompt('複製這個連結：', link); });
      return;
    }
    renderSettings();
  });
  $('#gear').addEventListener('click', function () {
    draft = clone(cfg); renderSettings(); $('#settings').classList.add('show');
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register(basePath() + 'sw.js').catch(function () {});
  refresh();
})();
