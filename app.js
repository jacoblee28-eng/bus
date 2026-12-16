(function () {
  'use strict';
  var KEY = 'busdash.cfg.v1', LAST = 'busdash.last.v2';
  var REFRESH_MS = 60000;          // 每 60 秒更新一次
  var AUTO_STOP_MS = 3 * 60000;     // 打開 3 分鐘後停止自動更新，省 TDX 免費額度
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function slug() { return 's' + Math.random().toString(36).slice(2, 8); }
  function splitRoutes(v) { return String(v || '').split(/[,，、\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); }

  /* ---------- 設定（存在這支手機） ---------- */
  function loadCfg() {
    try { var c = JSON.parse(localStorage.getItem(KEY)); if (c && c.pages) return c; } catch (e) {}
    return { pages: clone(window.BUS_DEFAULT_PAGES || []), api: '' };
  }
  function saveCfg(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
  var cfg = loadCfg();
  function apiUrl() { return (cfg.api || '').trim() || window.BUS_API_URL; }
  function basePath() { return location.pathname.replace(/[^/]*$/, ''); }

  // 分享連結：#cfg=... 匯入別人的設定
  function b64e(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  (function importFromHash() {
    var m = location.hash.match(/cfg=([^&]+)/);
    if (!m) return;
    try {
      var c = JSON.parse(b64d(m[1]));
      if (c && c.pages && confirm('要用分享連結裡的站牌設定，取代這支手機目前的設定嗎？')) {
        cfg.pages = c.pages; saveCfg(cfg); localStorage.removeItem(LAST);
      }
    } catch (e) { alert('分享連結的設定讀不出來'); }
    history.replaceState(null, '', location.pathname + location.search);
  })();

  /* ---------- 顯示到站 ---------- */
  function hhmm(d) {
    return new Date(d).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });
  }
  var STATUS = { 1: '尚未發車', 2: '交管不停靠', 3: '末班車已過', 4: '今日未營運' };
  // skew：這份資料是幾秒前拿到的（重開 App 時先顯示上次的資料用）
  function etaOf(a, skew) { return a.eta == null ? null : Math.max(0, a.eta - skew); }
  function etaView(a, skew) {
    var e = etaOf(a, skew);
    if (e != null) {
      if (e <= 60) return { cls: 'hot', txt: '進站中' };
      var m = Math.floor(e / 60);
      return { cls: m <= 3 ? 'hot' : '', txt: m + ' 分鐘後' };
    }
    if (a.next) return { cls: 'wait', txt: '未發車 ' + hhmm(a.next) };
    return { cls: 'wait', txt: STATUS[a.status] || '暫無資料' };
  }
  function isComing(a) { return a.eta != null || (a.next && (a.status === 1 || a.status === 0)); }

  function busRows(sec, skew) {
    var top = sec.arrivals.filter(isComing).slice(0, 3);
    if (!top.length) {
      return '<div class="empty">' + ((sec.pending || []).length ? '正在整理路線，稍等一下' : '目前指定路線都沒有車') + '</div>';
    }
    var base = Date.now();
    return top.map(function (a) {
      var v = etaView(a, skew), e = etaOf(a, skew);
      var info = [e != null ? '約 ' + hhmm(base + e * 1000) + ' 到' : '', a.last ? '末班車' : ''].filter(Boolean).join(' · ');
      return '<div class="bus"><span class="no">' + esc(a.route) + '</span><span class="at">' + esc(info) +
        '</span><span class="eta ' + v.cls + '">' + esc(v.txt) + '</span></div>';
    }).join('');
  }

  function routeStatus(def, sec, skew, prefix) {
    var first = {};
    sec.arrivals.forEach(function (a) { if (!first[a.route]) first[a.route] = a; });
    return def.routes.map(function (r) {
      var p = sec.problems.filter(function (x) { return x.route === r; })[0];
      var head = prefix ? esc(prefix) + ' ' : '';
      if (p) return '<li class="warn">' + head + esc(r) + '：⚠ ' + esc(p.msg) + '</li>';
      if ((sec.pending || []).indexOf(r) >= 0) return '<li>' + head + esc(r) + '：整理路線中…</li>';
      var a = first[r];
      return '<li>' + head + esc(r) + '：' + esc(a ? etaView(a, skew).txt : '暫無資料') + '</li>';
    }).join('');
  }

  function renderCards(res, skew, limited) {
    var k = 0;
    var html = cfg.pages.map(function (p) {
      var multi = p.sections.length > 1, rows = '', list = '', probs = 0;
      p.sections.forEach(function (s) {
        var sec = res ? res[k] : null; k++;
        var title = s.title || ('往' + s.to);
        if (multi) rows += '<div class="sub">' + esc(title) + '</div>';
        if (!sec) { rows += '<div class="empty">' + (limited ? '查詢次數暫時用完，稍後再試' : '讀取中…') + '</div>'; return; }
        rows += busRows(sec, skew);
        list += routeStatus(s, sec, skew, multi ? title : '');
        probs += sec.problems.length;
      });
      return '<section class="card" id="card-' + esc(p.id) + '"><div class="chead"><h2>' + esc(p.name) + '</h2>' +
        (multi || !p.sections[0] ? '' : '<span class="dir">' + esc(p.sections[0].title || ('往' + p.sections[0].to)) + '</span>') +
        '</div>' + rows +
        (list ? '<details><summary>全部路線狀況' + (probs ? ' <span class="warn">⚠ ' + probs + ' 條有問題</span>' : '') +
          '</summary><ul>' + list + '</ul></details>' : '') + '</section>';
    }).join('');
    if (!cfg.pages.length) html = '<div class="empty" style="text-align:center">還沒有站牌，按下面的按鈕新增</div>';
    html += '<button class="addbtn" id="addstop">＋ 新增站牌</button>' +
      '<p class="foot">往下滑看全部站牌，順序可以在設定裡調整</p>';
    $('#content').innerHTML = html;
  }

  function allSections() {
    var out = [];
    cfg.pages.forEach(function (p) { p.sections.forEach(function (s) { out.push({ from: s.from || p.name, to: s.to, routes: s.routes }); }); });
    return out;
  }
  function sigOf() { return JSON.stringify(allSections()); }

  var reqNo = 0, lastOk = 0, activeSince = Date.now(), retryTimer = null;
  function showMeta(j, fromCache) {
    var t = hhmm(Date.now() - (j.dataAge || 0) * 1000 - (fromCache || 0) * 1000);
    var msg = t + ' 更新';
    if (j.warming) msg = '第一次整理路線中，約 1 分鐘後會自動更新';
    else if (j.limited === 'rate') msg += ' · 查詢有點頻繁，稍等會自動更新';
    else if (j.limited === 'daily') msg += ' · 今天的免費查詢次數用完了，明天恢復';
    else if (j.limited === 'monthly') msg += ' · 本月的免費查詢次數用完了';
    else if (Date.now() - activeSince > AUTO_STOP_MS) msg += ' · 已暫停自動更新，按右上角更新';
    else msg += ' · 每分鐘自動更新';
    $('#meta').textContent = msg;
  }

  function refresh() {
    var url = apiUrl();
    if (!url || url.indexOf('PASTE_') === 0) {
      renderCards(null, 0, false);
      $('#meta').textContent = '還沒設定轉接程式網址（設定 → 進階）'; return;
    }
    if (!cfg.pages.length) { renderCards(null, 0, false); $('#meta').textContent = ''; return; }
    var my = ++reqNo, sig = sigOf();
    $('#reload').classList.add('spin');
    fetch(url + '?q=' + encodeURIComponent(JSON.stringify({ sections: allSections() })))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (my !== reqNo) return;
        if (!j.ok) throw new Error(j.error || '轉接程式回傳錯誤');
        renderCards(j.sections, 0, j.limited);
        lastOk = Date.now();
        showMeta(j, 0);
        try { localStorage.setItem(LAST, JSON.stringify({ t: lastOk, sig: sig, j: j })); } catch (e) {}
        if (j.warming || j.limited === 'rate') scheduleRetry();
      })
      .catch(function (e) {
        if (my !== reqNo) return;
        if (lastOk) $('#meta').textContent = '更新失敗，顯示的是上次的資料';
        else {
          $('#meta').textContent = '';
          $('#content').insertAdjacentHTML('afterbegin', '<div class="err">讀不到到站資料：' + esc(e.message) + '</div>');
        }
      })
      .then(function () { if (my === reqNo) $('#reload').classList.remove('spin'); });
  }
  function scheduleRetry() {
    if (retryTimer) return;
    retryTimer = setTimeout(function () { retryTimer = null; if (document.visibilityState === 'visible') refresh(); }, 65000);
  }

  // 一打開先顯示上次的資料（扣掉經過的時間），再去拿新的
  function showCached() {
    try {
      var c = JSON.parse(localStorage.getItem(LAST));
      var age = c ? (Date.now() - c.t) / 1000 : 1e9;
      if (c && c.sig === sigOf() && age < 180) { renderCards(c.j.sections, age, false); showMeta(c.j, age); return; }
    } catch (e) {}
    renderCards(null, 0, false);
  }

  $('#reload').addEventListener('click', function () { activeSince = Date.now(); refresh(); });
  setInterval(function () {
    if (document.visibilityState === 'visible' && !$('#settings').classList.contains('show') &&
        Date.now() - activeSince <= AUTO_STOP_MS) refresh();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    activeSince = Date.now();
    if (Date.now() - lastOk > 20000) refresh();
  });
  $('#content').addEventListener('click', function (e) {
    if (e.target.closest('#addstop')) openSettings(true);
  });

  /* ---------- 設定頁 ---------- */
  var draft, editing = {}, add, finds = {}, findTimers = {};

  function chipsHtml(key, current) {
    var f = finds[key];
    if (!f) return '';
    var h = '';
    if (f.state === 'loading') h += '<div class="status">查詢中…</div>';
    if (f.state === 'error') h += '<div class="status bad">' + esc(f.msg) + '</div>';
    if (f.routes && f.routes.length) {
      h += '<div class="chips">' + f.routes.map(function (r) {
        var on = current.indexOf(r.name) >= 0 ? ' checked' : '';
        return '<label class="chip"><input type="checkbox" data-chk="' + esc(key) + '" value="' + esc(r.name) + '"' + on + '>' +
          esc(r.name) + ' <small>' + r.n + ' 站</small></label>';
      }).join('') + '</div>';
    }
    if (f.state === 'more') h += '<div class="status">已找到一部分，免費額度每分鐘有限，約 1 分鐘後自動查完…</div>';
    if (f.state === 'done') {
      h += '<div class="status">' + (f.routes.length ? '「幾站」是從上車站到目的站經過幾站，數字越小越直達。' :
        '找不到會從這站直達的公車，請確認站名，或自己在上面輸入路線。') +
        (f.stops && f.stops.length ? '（找到的站牌：' + esc(f.stops.join('、')) + '）' : '') + '</div>';
    }
    return h;
  }

  function dirEditor(key, to, routes, withDelete) {
    var a = 'data-k="' + esc(key) + '"';
    return '<div class="dirbox"><label class="fld">要往哪一站<input type="text" data-f="to" ' + a + ' value="' + esc(to) + '" placeholder="例如：南港展覽館"></label>' +
      '<label class="fld">要追的路線（用逗號分開，也可以按「查路線」勾選）<input type="text" data-f="routes" ' + a + ' value="' + esc(routes.join(', ')) + '"></label>' +
      '<div class="row2"><button class="obtn" data-act="find" ' + a + '>查路線</button>' +
      (withDelete ? '<button class="sbtn danger" data-act="deldir" ' + a + '>刪除這個方向</button>' : '') + '</div>' +
      chipsHtml(key, routes) + '</div>';
  }

  function renderSettings() {
    var h = '<div class="shead"><button class="ibtn" data-act="close" aria-label="完成並返回"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button><h1>設定</h1>' +
      '<button class="sbtn" data-act="close">完成</button></div><div class="sbody">';
    // 我追的站牌
    h += '<section class="box"><h2>我追的站牌</h2>';
    if (!draft.pages.length) h += '<div class="status">還沒有站牌</div>';
    draft.pages.forEach(function (p, pi) {
      var sum = p.sections.map(function (s) { return (s.title || '往' + s.to) + '：' + s.routes.join('、'); }).join('；');
      h += '<div class="mine"><div class="t"><div class="n">' + esc(p.name) + '</div><div class="r">' + esc(sum) + '</div></div>' +
        '<button class="sbtn" data-act="edit" data-p="' + pi + '">' + (editing[pi] ? '收起' : '編輯') + '</button></div>';
      if (editing[pi]) {
        h += '<div class="edit"><label class="fld">站名（上車的站牌）<input type="text" data-f="name" data-p="' + pi + '" value="' + esc(p.name) + '"></label>';
        p.sections.forEach(function (s, si) { h += dirEditor('p' + pi + 's' + si, s.to, s.routes, true); });
        h += '<div class="row2"><button class="sbtn" data-act="adddir" data-p="' + pi + '">＋ 加一個方向</button>' +
          (pi > 0 ? '<button class="sbtn" data-act="up" data-p="' + pi + '">往上移</button>' : '') +
          (pi < draft.pages.length - 1 ? '<button class="sbtn" data-act="down" data-p="' + pi + '">往下移</button>' : '') +
          '<button class="sbtn danger" data-act="delpage" data-p="' + pi + '">刪除這個站牌</button></div></div>';
      }
    });
    h += '</section>';
    // 新增站牌
    h += '<section class="box" id="addbox"><h2>新增站牌</h2>' +
      '<label class="fld">1. 上車的站名<input type="text" data-f="addstop" value="' + esc(add.stop) + '" placeholder="例如：汐止國小"></label>' +
      dirEditor('add', add.to, add.routes, false).replace('要往哪一站', '2. 要往哪一站').replace('要追的路線', '3. 要追的路線') +
      '<button class="pbtn" data-act="addsave">加入我的站牌</button>' +
      '<p class="hint">同一個站名再加一次，會變成那張卡片的另一個方向（例如南港展覽館往汐止、往連興街口）。</p></section>';
    // 分享、進階
    h += '<section class="box"><h2>分享給朋友</h2><p class="hint" style="margin:0">把你的站牌和路線做成一個連結，朋友點開就有一樣的設定，之後他可以自己改。</p>' +
      '<div class="row2"><button class="obtn" data-act="share">複製分享連結</button><button class="sbtn danger" data-act="reset">還原成預設站牌</button></div></section>' +
      '<section class="box"><h2>進階</h2><label class="fld">轉接網址（留白就用預設）<input type="text" data-f="api" value="' + esc(draft.api || '') + '"></label></section>';
    h += '</div>';
    var y = $('#settings').scrollTop;
    $('#settings').innerHTML = h;
    $('#settings').scrollTop = y;
  }

  function secByKey(key) {
    var m = key.match(/^p(\d+)s(\d+)$/);
    return m ? draft.pages[+m[1]].sections[+m[2]] : null;
  }
  function readInputs() {
    document.querySelectorAll('#settings input[data-f]').forEach(function (el) {
      var f = el.getAttribute('data-f'), v = el.value.trim(), k = el.getAttribute('data-k');
      if (f === 'api') draft.api = v;
      else if (f === 'addstop') add.stop = v;
      else if (f === 'name') draft.pages[+el.getAttribute('data-p')].name = v;
      else if (k === 'add') { if (f === 'to') add.to = v; else add.routes = splitRoutes(v); }
      else if (k) { var s = secByKey(k); if (f === 'to') { s.to = v; s.title = '往' + v; } else s.routes = splitRoutes(v); }
    });
  }

  function runFind(key) {
    var from, to;
    if (key === 'add') { from = add.stop; to = add.to; }
    else { var pi = +key.match(/^p(\d+)/)[1]; from = draft.pages[pi].name; to = secByKey(key).to; }
    if (!from || !to) { finds[key] = { state: 'error', msg: '請先填上車的站名和要往哪一站' }; renderSettings(); return; }
    var prev = finds[key];
    finds[key] = { state: 'loading', routes: prev && prev.q === from + '>' + to ? prev.routes : [], q: from + '>' + to };
    renderSettings();
    fetch(apiUrl() + '?find=' + encodeURIComponent(JSON.stringify({ from: from, to: to })))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || '查詢失敗');
        if (!j.find) throw new Error('轉接程式還是舊版，請照說明更新 Apps Script，或先自己輸入路線');
        var f = finds[key] = { state: j.done ? 'done' : 'more', routes: j.routes || [], stops: j.stops || [], q: from + '>' + to };
        if (!j.done) {
          clearTimeout(findTimers[key]);
          findTimers[key] = setTimeout(function () {
            if ($('#settings').classList.contains('show') && finds[key] === f) { readInputs(); runFind(key); }
          }, 65000);
        }
      })
      .catch(function (e) { finds[key] = { state: 'error', msg: '查路線失敗：' + e.message + '。可以先自己輸入路線。' }; })
      .then(function () { if ($('#settings').classList.contains('show')) { readInputs(); renderSettings(); } });
  }

  $('#settings').addEventListener('change', function (e) {
    var c = e.target.closest('[data-chk]'); if (!c) return;
    var key = c.getAttribute('data-chk');
    var inp = document.querySelector('#settings input[data-f="routes"][data-k="' + key + '"]');
    var list = splitRoutes(inp.value).filter(function (r) { return r !== c.value; });
    if (c.checked) list.push(c.value);
    inp.value = list.join(', ');
  });

  $('#settings').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    readInputs();
    var act = b.getAttribute('data-act'), pi = +b.getAttribute('data-p'), key = b.getAttribute('data-k');
    if (act === 'close') {
      draft.pages.forEach(function (p) {
        p.sections = p.sections.filter(function (s) { return s.to && s.routes.length; });
        p.sections.forEach(function (s) { s.from = p.name; if (!s.title) s.title = '往' + s.to; });
      });
      draft.pages = draft.pages.filter(function (p) { return p.name && p.sections.length; });
      cfg = draft; saveCfg(cfg);
      $('#settings').classList.remove('show');
      activeSince = Date.now(); showCached(); refresh(); return;
    }
    if (act === 'edit') { editing[pi] = !editing[pi]; }
    if (act === 'find') { runFind(key); return; }
    if (act === 'adddir') { draft.pages[pi].sections.push({ title: '', from: draft.pages[pi].name, to: '', routes: [] }); }
    if (act === 'deldir' && confirm('刪除這個方向？')) {
      var m = key.match(/^p(\d+)s(\d+)$/); draft.pages[+m[1]].sections.splice(+m[2], 1); finds = {};
    }
    if (act === 'delpage' && confirm('刪除「' + draft.pages[pi].name + '」？')) { draft.pages.splice(pi, 1); editing = {}; finds = {}; }
    if (act === 'up' || act === 'down') {
      var j = act === 'up' ? pi - 1 : pi + 1, t = draft.pages[pi];
      draft.pages[pi] = draft.pages[j]; draft.pages[j] = t; editing = {}; editing[j] = true; finds = {};
    }
    if (act === 'addsave') {
      if (!add.stop || !add.to || !add.routes.length) { alert('請填上車的站名、要往哪一站，並至少選一條路線'); return; }
      var sec = { title: '往' + add.to, from: add.stop, to: add.to, routes: add.routes };
      var same = draft.pages.filter(function (p) { return p.name === add.stop; })[0];
      if (same) same.sections.push(sec);
      else draft.pages.push({ id: slug(), name: add.stop, sections: [sec] });
      add = { stop: '', to: '', routes: [] }; delete finds.add;
      alert('已加入，按「完成」回到看板');
    }
    if (act === 'reset' && confirm('還原成預設站牌？你自己加的會不見')) { draft.pages = clone(window.BUS_DEFAULT_PAGES); editing = {}; finds = {}; }
    if (act === 'share') {
      var link = location.origin + basePath() + '#cfg=' + b64e(JSON.stringify({ pages: draft.pages }));
      (navigator.share ? navigator.share({ title: '我的公車 站牌設定', url: link }) :
        navigator.clipboard.writeText(link).then(function () { alert('已複製分享連結'); }))
        .catch(function () { prompt('複製這個連結：', link); });
      return;
    }
    renderSettings();
  });

  function openSettings(toAdd) {
    draft = clone(cfg); editing = {}; finds = {}; add = add || { stop: '', to: '', routes: [] };
    renderSettings(); $('#settings').classList.add('show');
    $('#settings').scrollTop = 0;
    if (toAdd) { var a = $('#addbox'); if (a && a.scrollIntoView) a.scrollIntoView(); }
  }
  $('#gear').addEventListener('click', function () { openSettings(false); });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register(basePath() + 'sw.js').catch(function () {});
  showCached();
  refresh();
})();
