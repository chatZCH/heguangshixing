/* ==========================================================================
   鹤光拾星 · 高考数学真题库 —— 前端应用
   纯静态、零构建；数据来自 data/bank.js（window.MATHBANK）
   ========================================================================== */
(async function () {
  'use strict';

  if (document.documentElement.classList.contains('wechat-browser')) return;

  // 登录凭据不写入站点文件。这里只配置云函数公开地址。
  const endpoint = 'https://xfqfkpwhmliwgrnutvlt.supabase.co/functions/v1/hgs-account';
  const byId = id => document.getElementById(id);
  const form = byId('accountForm');
  const status = byId('accountStatus');
  const submit = byId('accountSubmit');
  const toggle = byId('accountToggle');
  const wechatBtn = byId('accountWechat');
  const wechatFields = byId('wechatFields');
  const pass = byId('accountPassword');
  const sessionKey = 'hgs.account.v1';
  let session, renewal, member, ending = false;
  const panel = byId('usagePanel');
  const messages = {
    invalid:'用户名或密码不正确。',
    limit:'操作太频繁，请稍后再试。', format:'请检查用户名和密码格式，密码最多 72 字节。',
    denied:'此入口仅供站长使用。', expired:'登录已过期，请重新登录。',
    unavailable:'暂时无法连接账号服务，请稍后重试。'
  };
  async function request(data, token) {
    const headers = {'Content-Type':'application/json'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(endpoint, {method:'POST', headers, body:JSON.stringify(data),
      cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
      signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(25000):undefined});
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'unavailable');
    return result;
  }
  function remember(value, via) {
    if (ending) return;
    session = {access:value.access_token, refresh:value.refresh_token, until:Date.now()+value.expires_in*1000, via:via || 'admin'};
    sessionStorage.setItem(sessionKey,JSON.stringify(session));
  }
  function forget() {
    session = null;
    try { sessionStorage.removeItem(sessionKey); } catch {}
  }
  async function authorized(data) {
    if (!session || ending) throw new Error('expired');
    if (Date.now() >= session.until-60000) {
      if (!renewal) renewal = request({action:'refresh',refresh_token:session.refresh})
        .then(remember).finally(() => { renewal=null; });
      await renewal;
    }
    return request(data,session.access);
  }
  async function endSession(logout) {
    if (ending) return;
    ending = true;
    const token = session?.access;
    forget();
    try { if (member && member.guest) sessionStorage.setItem('hgs.prevNick.v1', member.name); } catch {}
    try { sessionStorage.removeItem(guestKey); sessionStorage.removeItem('hgs.entered.v1'); } catch {}
    if (panel.open) panel.close();
    document.body.classList.add('hgs-locked');
    byId('accountGate').hidden = false;
    form.reset();
    submit.disabled = toggle.disabled = true;
    status.textContent = '正在返回入口…';
    if (logout && token) await request({action:'logout'},token).catch(()=>{});
    location.reload();
  }
  const expired = e => ['expired','invalid'].includes(e.message);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const guestKey = 'hgs.visitor.v1';
  const PREV_NICK_KEY = 'hgs.prevNick.v1';
  const validName = name => typeof name === 'string' && /^[\p{L}\p{N}_-]{1,20}$/u.test(name);
  function visitor(name) {
    let id;
    try { id = localStorage.getItem(guestKey); } catch {}
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      try { localStorage.setItem(guestKey, id); } catch {}
    }
    return {name, id, guest:true, admin:false};
  }

  /* ---------------------------------------------------- 微信扫码登录（开放平台网站应用） */
  const WX_STATE_KEY = 'hgs.wx.state';
  let wxCfg = null;
  async function wechatConfig() {
    if (wxCfg) return wxCfg;
    try {
      const r = await request({action:'wxconfig'});
      wxCfg = (r && r.enabled && r.appid) ? {enabled:true, appid:r.appid} : {enabled:false};
    } catch (e) { wxCfg = {enabled:false}; }
    return wxCfg;
  }
  function wechatStart(cfg) {
    const state = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    try { sessionStorage.setItem(WX_STATE_KEY, state); } catch (e) {}
    const redirect = location.origin + location.pathname;
    location.href = 'https://open.weixin.qq.com/connect/qrconnect?appid=' + encodeURIComponent(cfg.appid) +
      '&redirect_uri=' + encodeURIComponent(redirect) +
      '&response_type=code&scope=snsapi_login&state=' + encodeURIComponent(state) + '#wechat_redirect';
  }
  function startLogin() {
    const transfer = document.body.classList.contains('pdf-transfer');
    const nameInput = byId('accountName');
    const backBtn = byId('accountBack');
    let prevNick = '';
    try { prevNick = sessionStorage.getItem(PREV_NICK_KEY) || ''; } catch {}
    let adminMode = false;
    function showWechat() {
      if (!wechatFields) return;
      if (adminMode) { wechatFields.hidden = true; return; }
      wechatFields.hidden = true;
      wechatConfig().then(cfg => { if (cfg.enabled && !adminMode) wechatFields.hidden = false; });
    }
    function showForm() {
      byId('accountTitle').textContent = adminMode ? '站长登录' : '进入题库';
      byId('accountLead').textContent = transfer ? '进入后将直接打开试卷下载页面。' :
        adminMode ? '登录后可查看使用统计。' : '输入昵称即可使用中考和高考数学真题库。';
      byId('passwordFields').hidden = !adminMode;
      pass.disabled = !adminMode;
      pass.value = '';
      nameInput.autocomplete = adminMode ? 'username' : 'off';
      submit.textContent = adminMode ? '登录' : '进入题库';
      toggle.textContent = adminMode ? '返回访客入口' : '站长登录';
      if (backBtn) backBtn.hidden = adminMode || !prevNick;
      if (wechatFields) wechatFields.hidden = true;
      status.textContent = '';
      showWechat();
    }
    showForm();
    submit.disabled = toggle.disabled = false;
    return new Promise(resolve => {
      if (backBtn) backBtn.onclick = () => {
        if (!prevNick || adminMode) return;
        try { sessionStorage.setItem(guestKey, prevNick); sessionStorage.removeItem(PREV_NICK_KEY); } catch {}
        resolve(visitor(prevNick));
      };
      toggle.onclick = () => {
        adminMode = !adminMode;
        showForm();
        nameInput.focus();
      };
      async function login(resume) {
        submit.disabled = toggle.disabled = true;
        status.textContent = '正在验证站长身份…';
        try {
          if (!resume) {
            const name = nameInput.value.trim().toLowerCase();
            const password = pass.value;
            pass.value = '';
            remember(await request({action:'login',name,password}));
          }
          const result = await authorized({action:'check'});
          if (!result.admin || !result.id || !validName(result.name)) {
            await request({action:'logout'},session.access).catch(()=>{});
            throw new Error('denied');
          }
          resolve(result);
        } catch (e) {
          forget();
          status.textContent = resume && expired(e)?messages.expired:(messages[e.message]||messages.unavailable);
          submit.disabled = toggle.disabled = false;
        }
      }
      form.onsubmit = e => {
        e.preventDefault();
        if (submit.disabled) return;
        if (adminMode) return login(false);
        const name = nameInput.value.trim();
        if (!validName(name)) {
          status.textContent = '请输入 1–20 个文字、数字、下划线或短横线。';
          return;
        }
        submit.disabled = toggle.disabled = true;
        try { sessionStorage.setItem(guestKey,name); sessionStorage.removeItem(PREV_NICK_KEY); } catch {}
        resolve(visitor(name));
      };
      async function finishWechat() {
        const query = new URLSearchParams(location.search);
        const code = query.get('code');
        if (!code) return null;
        const gotState = query.get('state') || '';
        let wantState = '';
        try { wantState = sessionStorage.getItem(WX_STATE_KEY) || ''; sessionStorage.removeItem(WX_STATE_KEY); } catch (e) {}
        history.replaceState(null, '', location.pathname);
        if (!gotState || gotState !== wantState) { status.textContent = '微信登录状态校验失败，请重新登录。'; return null; }
        submit.disabled = toggle.disabled = true;
        status.textContent = '正在完成微信登录…';
        try {
          remember(await request({action:'wechat', code}), 'wx');
          const result = await authorized({action:'check'});
          if (!result.id || !validName(result.name)) throw new Error('expired');
          return result;
        } catch (e) {
          forget();
          status.textContent = messages[e.message] || messages.unavailable;
          submit.disabled = toggle.disabled = false;
          return null;
        }
      }
      async function resumeWechat() {
        submit.disabled = toggle.disabled = true;
        try {
          const result = await authorized({action:'check'});
          if (!result.id || !validName(result.name)) throw new Error('expired');
          return result;
        } catch (e) {
          forget(); adminMode = false; showForm();
          status.textContent = messages[e.message] || messages.unavailable;
          return null;
        }
      }
      if (wechatBtn) wechatBtn.onclick = async () => {
        const cfg = await wechatConfig();
        if (!cfg.enabled) { wechatFields.hidden = true; return; }
        wechatStart(cfg);
      };
      if (new URLSearchParams(location.search).has('code')) {
        finishWechat().then(m => { if (m) resolve(m); });
        return;
      }
      try {
        session = JSON.parse(sessionStorage.getItem(sessionKey));
        if (session?.access) {
          if (session.via === 'wx') { resumeWechat().then(m => { if (m) resolve(m); }); return; }
          adminMode = true;
          showForm();
          return login(true);
        }
        const name = sessionStorage.getItem(guestKey);
        if (validName(name)) resolve(visitor(name));
      } catch { forget(); }
    });
  }

  function accountLinks() {
    const label = member.admin ? '站长' : (member.guest ? '访客' : '微信用户');
    return '<div class="hgs-account"><span>'+label+' · '+esc(member.name)+'</span>'+
      (member.admin?'<button type="button" data-hgs="report">使用统计</button>':'')+
      '<button type="button" data-hgs="logout">'+(member.guest?'更换昵称':'退出登录')+'</button></div>';
  }
  const ENTER_KEY = 'hgs.entered.v1';
  function watchAccount() {
    let lastInput = Date.now(), pending = false, lastSent = 0, attempted = 0, lastVerified = Date.now();
    // 本次打开网站是否已计入「使用次数」；同一标签页内刷新不重复计
    let entered = false;
    try { entered = sessionStorage.getItem(ENTER_KEY) === '1'; } catch {}
    async function tick() {
      if (pending || ending || document.hidden || Date.now()-attempted<15000) return;
      const active = Date.now()-lastInput<60000;
      if (active ? Date.now()-lastSent<45000 : Date.now()-lastVerified<240000) return;
      pending = true;
      attempted = Date.now();
      try {
        if (member.guest) {
          if (!active && entered) return;
          await request({action:'visit',browser_id:member.id,name:member.name,begin:!entered});
          entered = true;
          try { sessionStorage.setItem(ENTER_KEY, '1'); } catch {}
          lastSent = Date.now();
          return;
        }
        const result = await authorized((active || !entered) ? {action:'pulse',begin:!entered} : {action:'check'});
        entered = true;
        try { sessionStorage.setItem(ENTER_KEY, '1'); } catch {}
        if (result.id!==member.id || result.admin!==member.admin) return location.reload();
        lastVerified = Date.now();
        if (active) lastSent = lastVerified;
      } catch (e) {
        if (!member.guest && (expired(e) || Date.now()-lastVerified>300000)) endSession(false);
      } finally { pending=false; }
    }
    function activity() { lastInput=Date.now(); tick(); }
    for (const event of ['pointerdown','keydown','scroll','visibilitychange'])
      document.addEventListener(event,activity,{passive:true,capture:true});
    window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
    setInterval(tick,15000);
    tick();
    document.addEventListener('click',e=>{
      const action = e.target.closest('[data-hgs]')?.dataset.hgs;
      if (action==='logout') endSession(true);
      if (action==='report' && member.admin) { panel.showModal(); refreshReport(0); }
    });
  }
  /* ---------------------------------------------------------- 背景音乐 */
  /* 页面一打开就尝试播放（登录页也能听）；浏览器若拦截自动播放，
     则用户第一次输入昵称 / 点击 / 触摸时立即开始。登录后不重建音频。 */
  function startBgm() {
    if (window.__bgmAudio) return;
    /* 默认「音乐开」：只有用户主动点过「音乐关」才保持关闭。
       旧键 hgs.bgm.muted 不再读取（避免历史测试留下的关闭标记把默认状态带偏）。 */
    const KEY = 'hgs.bgm.off';
    let muted = false;
    try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}
    const audio = new Audio('assets/bgm-chuxingqu.m4a?v=20270102-0440');
    audio.loop = true;
    // 不在页面加载时就下载：等第一次交互（输入昵称）或题库就绪后再加载，避免和题库抢带宽
    audio.preload = 'none';
    audio.volume = 0.55;
    window.__bgmAudio = audio;
    let btn = null;
    function paint() {
      if (!btn) return;
      /* 按钮显示的是「用户想要的状态」：默认开；等待手势起播时也算开 */
      const on = !muted;
      btn.classList.toggle('is-playing', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? '暂停背景音乐' : '播放背景音乐');
      btn.title = on ? '暂停背景音乐' : '播放背景音乐';
      btn.innerHTML = (on
        ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.6"/><circle cx="16.5" cy="16" r="2.6"/></svg>') +
        '<span>' + (on ? '音乐开' : '音乐关') + '</span>';
    }
    function tryPlay() {
      if (muted) { paint(); return; }
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => { paint(); });
      paint();
    }
    function ensureBtn() {
      if (btn || !document.body) return;
      if (document.documentElement.classList.contains('wechat-browser')) return;
      btn = document.createElement('button');
      btn.id = 'bgmToggle';
      btn.type = 'button';
      btn.className = 'bgm-toggle';
      btn.addEventListener('click', () => {
        if (!muted) {
          muted = true;
          audio.pause();
          try { localStorage.setItem(KEY, '1'); } catch (e) {}
        } else {
          muted = false;
          try { localStorage.removeItem(KEY); } catch (e) {}
          tryPlay();
        }
        paint();
      });
      document.body.appendChild(btn);
      paint();
    }
    // 首次用户手势：若自动播放被拦截，就在这里启动
    function unlock() {
      if (!muted && audio.paused) tryPlay();
    }
    document.addEventListener('pointerdown', unlock, { passive: true, capture: true });
    document.addEventListener('keydown', unlock, { capture: true });
    /* 中文输入法/手机输入常只发 input 而不发 keydown：输入昵称时也要能起播 */
    document.addEventListener('input', unlock, { capture: true });
    document.addEventListener('compositionend', unlock, { capture: true });
    audio.addEventListener('play', paint);
    audio.addEventListener('pause', paint);
    ensureBtn();
    window.__bgmWake = tryPlay;
  }
  const dateText = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium',hour12:false});
  let reportPage = 0, sequence = 0;
  async function refreshReport(page) {
    if (!panel.open || !member.admin || document.hidden) return;
    const current = ++sequence;
    const online = byId('usageOnline').checked;
    const list = byId('usageList'), summary = byId('usageTotals'), note = byId('usageStatus');
    note.textContent = '正在更新…';
    try {
      const result = await authorized({action:'report',page,online});
      if (current!==sequence || !panel.open) return;
      const count = online?result.online:result.total;
      if (page>0 && page*50>=count) return refreshReport(0);
      reportPage = page;
      summary.replaceChildren();
      for (const [label,value] of [['累计使用',result.total],['今日使用',result.today],['当前在线',result.online],['总使用次数',result.uses || 0]]) {
        const card = document.createElement('div');
        card.textContent = label;
        const number = document.createElement('strong');
        number.textContent = value;
        card.append(number);
        summary.append(card);
      }
      list.replaceChildren();
      for (const item of result.rows) {
        const row = list.insertRow();
        row.insertCell().textContent = item.account + (item.visitor?' · '+item.visitor:' · 账号');
        row.insertCell().textContent = String(item.visits == null ? 0 : item.visits);
        const state = row.insertCell();
        state.textContent = item.online?'● 在线':'离线';
        if (item.online) state.className = 'hgs-online';
        for (const date of [item.first_seen,item.last_seen])
          row.insertCell().textContent = dateText.format(new Date(date));
      }
      byId('usagePage').textContent = (page+1)+' / '+Math.max(1,Math.ceil(count/50));
      byId('usagePrev').disabled = page===0;
      byId('usageNext').disabled = (page+1)*50>=count;
      note.textContent = (count?'':'暂无符合条件的访客 · ')+'更新于 '+dateText.format(new Date(result.at));
    } catch (e) {
      if (current!==sequence) return;
      summary.replaceChildren(); list.replaceChildren();
      note.textContent = messages[e.message]||messages.unavailable;
      if (expired(e)) endSession(false);
    }
  }
  byId('usageClose').onclick = () => panel.close();
  panel.onclose = () => { sequence++; byId('usageList').replaceChildren(); byId('usageTotals').replaceChildren(); };
  byId('usageOnline').onchange = () => refreshReport(0);
  byId('usagePrev').onclick = () => refreshReport(Math.max(0,reportPage-1));
  byId('usageNext').onclick = () => refreshReport(reportPage+1);
  byId('usageRefresh').onclick = () => refreshReport(reportPage);
  setInterval(()=>refreshReport(reportPage),30000);

  const catalogs = JSON.parse(byId('paperCatalog').textContent);
  const SITE_TITLE = '鹤光拾星.中考高考数学真题库';
  const fmt = n => Number(n).toLocaleString('en-US');
  const resources = new Map();
  // 同一资源只请求一次，失败后允许单独重试。脚本按模板顺序执行。
  function loadModule(name) {
    const items = byId('resources').content.querySelectorAll('[data-module="' + name + '"]');
    return Promise.all(Array.from(items, item => {
      if (!resources.has(item)) {
        const job = new Promise((resolve, reject) => {
          const el = document.createElement(item.localName);
          if (item.localName === 'script') el.async = false;
          for (const attr of item.attributes) el.setAttribute(attr.name, attr.value);
          el.onload = resolve;
          el.onerror = () => {
            resources.delete(item);
            el.remove();
            reject(new Error('组件加载失败，请检查网络后重试'));
          };
          document.head.appendChild(el);
        });
        resources.set(item, job);
      }
      return resources.get(item);
    }));
  }

  const view = document.getElementById('view');
  const overlayRoot = document.getElementById('overlayRoot');
  const toastRoot = document.getElementById('toastRoot');
  const header = document.getElementById('siteHeader');
  const drawer = document.getElementById('mobileDrawer');
  const menuBtn = document.getElementById('menuBtn');

  // 已记住题库时，利用输入用户名的时间准备公式和标签。题库仍在确认用户名后请求。
  function bankModules(exam) {
    const jobs = [loadModule('math'), loadModule('tags')];
    if (exam === 'gaokao') jobs.push(loadModule('scores'));
    return jobs;
  }
  // 同版本复用浏览器缓存。通过流读取已解压字节，避免拿压缩后的 Content-Length 计算错误百分比。
  // 题库下载单飞：同一题库只发一次请求；登录前可以先预取，进度条订阅已读字节。
  const bankFetchJobs = new Map();
  const BANK_TOTAL = { gaokao: 3118085, zhongkao: 873591 };
  function bankFileOf(exam) {
    return exam === 'zhongkao'
      ? { key: 'MATHBANK_ZK', src: 'data/bank_zk.js' }
      : { key: 'MATHBANK', src: 'data/bank.js' };
  }
  function startBankFetch(exam, retry) {
    const info = bankFileOf(exam);
    const old = bankFetchJobs.get(exam);
    if (old && !retry) return old;
    const job = { bytes: 0, subs: new Set(), promise: null };
    bankFetchJobs.set(exam, job);
    const V = '?v=20270102-0440';
    if (location.protocol === 'file:' || !window.fetch || !window.AbortController || !window.TextDecoder) {
      job.promise = new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = info.src + V;
        sc.onload = () => (window[info.key] ? resolve(window[info.key]) : reject(new Error('题库未加载')));
        sc.onerror = () => reject(new Error('题库未加载'));
        document.head.appendChild(sc);
      });
      return job;
    }
    const controller = new AbortController();
    let timer;
    const resetTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 30000);
    };
    resetTimeout();
    job.promise = (async () => {
      try {
        let opts = { cache: retry ? 'reload' : 'force-cache', signal: controller.signal };
        try { opts.priority = 'high'; } catch (e) {}
        const res = await fetch(info.src + V, opts);
        if (!res.ok) throw new Error('题库请求失败');
        let source = '';
        if (res.body && res.body.getReader) {
          const reader = res.body.getReader(), decoder = new TextDecoder();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            resetTimeout();
            job.bytes += value.byteLength;
            source += decoder.decode(value, { stream: true });
            for (const fn of job.subs) fn(job.bytes);
          }
          source += decoder.decode();
        } else {
          source = await res.text();
          job.bytes = 1 << 30;
          for (const fn of job.subs) fn(job.bytes);
        }
        // 两份静态文件都是 window.变量 = JSON，直接解析数据，不执行下载的代码。
        const bank = JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1));
        if (!bank.meta || !Array.isArray(bank.questions) || !Array.isArray(bank.papers)) throw new Error('题库不完整');
        window[info.key] = bank;
        return bank;
      } finally {
        clearTimeout(timer);
      }
    })();
    job.promise.catch(() => {});
    return job;
  }

  if (window.__EXAM && parseHash().path !== '/exam') {
    Promise.allSettled(bankModules(window.__EXAM));
    startBankFetch(window.__EXAM);          // 题库同时预取，登录一完成就能用
  }
  /* 登录页就开始准备播放：在昵称框敲第一个字（或首次点击）即触发播放 */
  startBgm();
  member = await startLogin();
  window.__hgsScope = member.guest ? '.guest.'+member.name : '.'+member.id;
  byId('accountGate').hidden = true;
  document.body.classList.remove('hgs-locked');
  document.body.classList.add('gate-locked');
  watchAccount();
  startBgm();

  // 首次选择直接继续初始化，避免刷新页面、重复验证和重复统计。
  function transferDuringStart() {
    if (parseHash().params.get('transfer') === '1') location.reload();
  }
  window.addEventListener('hashchange', transferDuringStart);
  if (!window.__EXAM || parseHash().path === '/exam') {
    window.__EXAM = await new Promise(resolve => {
      view.innerHTML = '<div class="view-enter">' + examGateHTML() + '</div>';
      bindExamGate(resolve);
    });
  }
  const EXAM = window.__EXAM;
  const EXAM_IS_ZK = EXAM === 'zhongkao';
  const HOT_TERMS_GK = ['导数大题', '指对同构法', '离心率问题', '解三角形大题', '二项式系数与项的系数', '空间角：异面直线角、线面角、二面角', '错位相减求和', '极值点偏移问题', '基本不等式求最值'];
  const HOT_TERMS_ZK = ["二次函数的图象与性质", "切线的性质与判定", "相似三角形的判定与性质", "全等三角形的判定", "垂径定理", "解直角三角形应用", "一元二次方程根的判别式", "概率与树状图法"];
  const HOT_TERMS = EXAM_IS_ZK ? HOT_TERMS_ZK : HOT_TERMS_GK;
  /* 中考标签规范化前的旧名 -> 规范名（仅搜索时兜底：输入旧名也能找到题） */
  const ZK_TAG_ALIAS = {"正负数的意义":"正数和负数","同类项":"合并同类项","数字规律":"规律探索","数字类规律探索":"规律探索","图形规律":"规律探索","平移变换":"平移","命题与定理":"命题与概念辨析","基本命题与概念辨析":"命题与概念辨析","数学概念辨析":"命题与概念辨析","数轴与实数大小比较":"实数的大小比较","实数运算":"实数的运算","实数的运算与方程":"实数的运算","无理数估算":"无理数的估算","整式运算":"整式的运算","二次根式运算":"二次根式的运算","二次根式与分式的有意义条件":"分式有意义的条件","平面直角坐标系与象限":"平面直角坐标系","平面直角坐标系与点的坐标":"平面直角坐标系","点的坐标":"平面直角坐标系","方程组":"二元一次方程组","二元一次方程的应用":"二元一次方程组的应用","解一元一次不等式":"一元一次不等式","解一元一次不等式组":"一元一次不等式组","正方体的展开图":"立体图形的展开图","长方体展开图":"立体图形的展开图","三角形面积":"三角形的面积","多边形内角和":"多边形的内角和","多边形的内角和与对角线":"多边形的内角和","正多边形":"正多边形的性质","正多边形与角度":"正多边形的性质","正多边形与面积":"正多边形的性质","正多边形与圆":"正多边形的性质","角平分线的尺规作图":"尺规作图","轴对称图形":"轴对称","轴对称与折叠":"轴对称","垂直平分线的性质":"线段垂直平分线的性质","线段垂直平分线":"线段垂直平分线的性质","等腰三角形的判定":"等腰三角形","等腰三角形的性质":"等腰三角形","三角形中位线":"三角形中位线定理","三角形的中位线":"三角形中位线定理","等腰梯形":"梯形","正方形":"正方形的性质","一次函数与规律":"一次函数","一次函数的图象与性质":"一次函数的性质","函数图象与实际问题":"函数图象","函数图象与性质":"函数图象","函数的自变量取值范围":"函数自变量的取值范围","二次函数图象与性质":"二次函数的图象与性质","函数的轴对称":"二次函数的图象与性质","一次函数与反比例函数":"一次函数与反比例函数综合","反比例型函数":"反比例函数","反比例关系":"反比例函数","统计图表读取":"统计图表","统计与几何概念":"统计与概率","统计图表与概率":"统计与概率","列表法与树状图":"概率与树状图法","列表法与树状图求概率":"概率与树状图法","概率":"概率的计算","一元二次方程的判别式":"一元二次方程根的判别式","根的判别式":"一元二次方程根的判别式","一元二次方程的根与系数":"一元二次方程根与系数的关系","中心对称图形":"中心对称","关于原点对称的点":"中心对称","平面直角坐标系与对称":"中心对称","旋转变换":"旋转的性质","旋转与最值":"最值问题","折叠与最值":"最值问题","动点与最值":"最值问题","圆与最值":"最值问题","圆的切线":"切线的性质与判定","圆锥":"圆锥的侧面积","圆锥侧面积":"圆锥的侧面积","圆柱侧面展开图":"圆柱、圆锥的表面积","圆柱与圆锥表面积":"圆柱、圆锥的表面积","扇形与阴影面积":"扇形面积","相交圆":"圆和圆的位置关系","圆与圆的位置关系":"圆和圆的位置关系","相似三角形":"相似三角形的判定与性质","相似三角形的判定":"相似三角形的判定与性质","相似三角形的性质":"相似三角形的判定与性质","相似三角形面积比":"相似三角形的判定与性质","解直角三角形的应用":"解直角三角形应用","测量方案":"解直角三角形应用","简单几何体的三视图":"三视图","几何体的三视图":"三视图","组合体的三视图":"三视图","投影与视图":"三视图","动点与存在性问题":"存在性问题","平行四边形的存在性":"存在性问题","正方形的存在性":"存在性问题","直角三角形的存在性":"存在性问题","函数图象与动点":"动点问题"};
  /* 站点文案随题库切换；高考保持原文案不变 */
  const EXAM_EYEBROW = EXAM_IS_ZK ? '四川中考数学真题档案' : '高考数学真题档案';
  const catalog = catalogs[EXAM];
  let P = catalog.papers, META = catalog.meta;
  let catalogOnly = true;
  const FAMILY_COLOR = { '全国卷': '#2f5d8a', '新高考卷': '#b0526b', '自主命题': '#3f7a63', '春季高考': '#b4832b', '四川中考': '#3f7a63' };
  const EXAM_NAME = EXAM_IS_ZK ? '四川省中考数学试卷' : '高考数学试卷';
  let years, YEAR_RANGE;
  const papersByYear = new Map();
  let yearCounts, provinceList;
  function updatePaperFilters() {
    papersByYear.clear();
    for (const p of P) {
      if (!papersByYear.has(p.year)) papersByYear.set(p.year, []);
      papersByYear.get(p.year).push(p);
    }
    years = EXAM_IS_ZK
      ? [...papersByYear.keys()].sort((a, b) => a - b)
      : Array.from({ length: META.years[1] - META.years[0] + 1 }, (_, i) => META.years[0] + i);
    YEAR_RANGE = years.length > 1 ? years[0] + '—' + years[years.length - 1] : years.join('');
    yearCounts = new Map(years.map(y => [y, (papersByYear.get(y) || []).length]));
    provinceList = Array.from(new Set(P.flatMap(p => p.provinces))).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  }
  updatePaperFilters();
  let emptyZk = EXAM_IS_ZK && P.length === 0;
  const BANK = await startBank();
  catalogOnly = false;
  P = BANK.papers;
  META = BANK.meta;
  emptyZk = EXAM_IS_ZK && !P.length && !BANK.questions.length;
  updatePaperFilters();
  window.removeEventListener('hashchange', transferDuringStart);
  if (ending) return;
  document.body.classList.remove('gate-locked');

  /* ---------------------------------------------- 题目正文按需加载（bank_detail.js）
     主包 bank.js 只带索引/答案/标签/难度，题干和选项在 bank_detail.js；
     首页只用统计索引就能完整渲染，正文在后台拉，第一次进题目页前 await 一次。 */
  var DETAIL_KEY = EXAM_IS_ZK ? 'MATHBANK_ZK_DETAIL' : 'MATHBANK_DETAIL';
  var DETAIL_FILE = EXAM_IS_ZK ? 'data/bank_zk_detail.js' : 'data/bank_detail.js';
  var detailPromise = null;
  function applyDetail(map) {
    if (window.__detailApplied || !map) return;
    window.__detailApplied = true;
    for (const q of Q) {
      const it = map[q.id];
      if (!it) continue;
      if (typeof it.stem === 'string') q.stem = it.stem;
      if (Array.isArray(it.options)) q.options = it.options;
    }
  }
  function detailReady() {
    const dk = (typeof EXAM_IS_ZK !== 'undefined' && EXAM_IS_ZK) ? 'MATHBANK_ZK_DETAIL' : 'MATHBANK_DETAIL';
    const file = dk === 'MATHBANK_ZK_DETAIL' ? 'data/bank_zk_detail.js' : 'data/bank_detail.js';
    if (window[dk]) { applyDetail(window[dk]); return Promise.resolve(true); }
    if (!detailPromise) {
      detailPromise = new Promise(resolve => {
        const sc = document.createElement('script');
        sc.src = file + '?v=20270102-0440';
        sc.onload = () => {
          if (!window[dk]) { detailPromise = null; resolve(false); return; }
          applyDetail(window[dk]); resolve(true);
        };
        sc.onerror = () => { detailPromise = null; resolve(false); };
        document.head.appendChild(sc);
      });
    }
    return detailPromise;
  }

  const Q = BANK.questions;
  const qById = new Map(Q.map(q => [q.id, q]));
  const pById = new Map(P.map(p => [p.id, p]));

  /* 题干、选项拆在 bank_detail.js；这里先把关键词索引 kw 还原成 keywords 对象数组 */
  {
    const kt = BANK.kwTable || [];
    for (const q of Q) {
      if (Array.isArray(q.kw)) {
        q.keywords = q.kw.map(i => ({ name: kt[i][0], chapter: kt[i][1] }));
        delete q.kw;
      }
      if (!q.keywords) q.keywords = [];
      if (q.stem === undefined) q.stem = '';
      if (!q.options) q.options = [];
    }
  }
  const BANK_DETAIL_FILE = DETAIL_FILE;
  window.__detailReady = detailReady;

  /* ---------------------------------------------------- 开发者自定义标签
     内置：data/dev_tags.js → window.DEV_TAGS = { questions:{qid:[...]}, papers:{pid:[...]} }
     本机：localStorage['shixiang.devtags.v1'] 与内置同构；某个 id 在本机有记录时整条覆盖内置。
     页面内「＋标签」可给任意题目/试卷加任意文本标签，可导出 dev_tags.js 替换站点文件。 */
  const DEV_TAG_KEY = 'shixiang.devtags.v1' + window.__hgsScope;
  const DEV_BASE = (window.DEV_TAGS && typeof window.DEV_TAGS === 'object') ? window.DEV_TAGS : {};
  let devOverlay = { questions: {}, papers: {} };
  try {
    const o = JSON.parse(localStorage.getItem(DEV_TAG_KEY) || 'null');
    if (o && typeof o === 'object') {
      devOverlay = {
        questions: (o.questions && typeof o.questions === 'object') ? o.questions : {},
        papers: (o.papers && typeof o.papers === 'object') ? o.papers : {},
      };
    }
  } catch (e) { /* 忽略隐私模式 */ }
  const devSearchCache = new Map();
  function devTagListClean(arr) {
    return [...new Set((Array.isArray(arr) ? arr : []).map(x => String(x == null ? '' : x).trim()).filter(Boolean))];
  }
  function devBaseTags(kind, id) {
    const m = (DEV_BASE[kind] && typeof DEV_BASE[kind] === 'object') ? DEV_BASE[kind] : {};
    return devTagListClean(m[id]);
  }
  function devOverlayTags(kind, id) {
    const m = devOverlay[kind] || {};
    return Object.prototype.hasOwnProperty.call(m, id) ? devTagListClean(m[id]) : null;
  }
  function devTagsFor(kind, id) {
    const ov = devOverlayTags(kind, id);
    return ov !== null ? ov : devBaseTags(kind, id);
  }
  function setDevTags(kind, id, list) {
    if (!devOverlay[kind] || typeof devOverlay[kind] !== 'object') devOverlay[kind] = {};
    if (list === null) {
      delete devOverlay[kind][id];
    } else {
      const clean = devTagListClean(list);
      const base = devBaseTags(kind, id);
      if (clean.join('\u0001') === base.join('\u0001')) delete devOverlay[kind][id];
      else devOverlay[kind][id] = clean;
    }
    try { localStorage.setItem(DEV_TAG_KEY, JSON.stringify(devOverlay)); } catch (e) { /* 忽略隐私模式 */ }
    devSearchCache.clear();
  }
  function devSearchHay(q) {
    if (!devSearchCache.has(q.id)) {
      devSearchCache.set(q.id, devTagsFor('questions', q.id).concat(devTagsFor('papers', q.paperId)).join(' ').toLowerCase());
    }
    return devSearchCache.get(q.id);
  }
  function devTagsMergedExport() {
    const out = { updated: new Date().toISOString().slice(0, 10), questions: {}, papers: {} };
    ['questions', 'papers'].forEach(kind => {
      const ids = new Set([...Object.keys(DEV_BASE[kind] || {}), ...Object.keys(devOverlay[kind] || {})]);
      ids.forEach(id => {
        const list = devTagsFor(kind, id);
        if (list.length) out[kind][id] = list;
      });
    });
    return out;
  }
  function devTagsFileText() {
    return '/* 鹤光拾星 · 开发者自定义标签（任意文本）\n' +
      ' * window.DEV_TAGS.questions[题目id] / .papers[试卷id] = 标签数组；保存后刷新页面生效。\n' +
      ' * 页面里点题目/试卷旁的「＋标签」可即时编辑，点「导出 dev_tags.js」下载后替换本文件即可全员可见。\n' +
      ' */\n' +
      'window.DEV_TAGS = ' + JSON.stringify(devTagsMergedExport(), null, 2) + ';\n';
  }
  function devTagChipsHTML(kind, id) {
    return devTagsFor(kind, id).map(t => '<span class="kw dev-tag" title="开发者自定义标签">' + esc(t) + '</span>').join('');
  }
  function devTagAddHTML(kind, id, tag) {
    const el = tag || 'button';
    const extra = el === 'button' ? ' type="button"' : ' role="button" tabindex="0"';
    return '<' + el + extra + ' class="dev-tag-add" data-action="edit-devtags" data-kind="' + kind + '" data-id="' + esc(id) + '" title="开发者：为' + (kind === 'papers' ? '本卷' : '本题') + '添加任意标签" aria-label="开发者添加标签">＋标签</' + el + '>';
  }
  function openDevTagEditor(kind, id) {
    const label = kind === 'papers'
      ? ('试卷 · ' + (((pById.get(id) || {}).title) || id))
      : ('题目 · ' + id);
    const cur = devTagsFor(kind, id);
    openOverlay('<div class="modal-backdrop devt-backdrop" data-action="close-modal" role="presentation">' +
      '<div class="devt-modal" role="dialog" aria-modal="true" aria-label="开发者标签">' +
      '<div class="devt-head"><div><h3>开发者标签</h3><span class="devt-target">' + esc(label) + '</span></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭开发者标签">×</button></div>' +
      '<p class="devt-note">可给任意题目或试卷加任意文本标签（不限字数、不限个数）。标签会显示在题目卡片、详情弹层和试卷页，并进入站内搜索。本机修改即时生效、只保存在当前浏览器；让所有访客看到请点「导出 dev_tags.js」，用下载的文件替换站点 <code>data/dev_tags.js</code>。</p>' +
      '<div id="devtChips" class="devt-chips"></div>' +
      '<input id="devtInput" class="devt-input" type="text" placeholder="输入标签，多个用逗号、顿号或分号分隔；留空保存 = 清除本条的开发者标签" autocomplete="off">' +
      '<div class="devt-actions"><button type="button" class="btn btn-primary btn-sm" id="devtSave">保存</button><button type="button" class="btn btn-ghost btn-sm" id="devtExport">导出 dev_tags.js</button><button type="button" class="btn btn-ghost btn-sm" id="devtReset">还原本机修改</button></div>' +
      '<div id="devtExportBox" class="devt-export" hidden><div class="devt-export-head"><span>dev_tags.js 内容（若浏览器拦截下载，可全选复制后写入站点 data/dev_tags.js）</span><button type="button" class="btn btn-ghost btn-sm" id="devtCopy">复制</button></div><textarea id="devtExportText" class="devt-textarea" readonly rows="7" spellcheck="false"></textarea></div>' +
      '</div></div>');
    const input = document.getElementById('devtInput');
    const chips = document.getElementById('devtChips');
    if (input) { input.value = cur.join('，'); setTimeout(() => input.focus(), 30); }
    if (chips) {
      chips.innerHTML = cur.length
        ? cur.map(t => '<span class="kw dev-tag">' + esc(t) + '<button type="button" class="devt-x" data-devtag="' + esc(t) + '" aria-label="删除标签 ' + esc(t) + '">×</button></span>').join('')
        : '<span class="devt-empty">当前没有开发者标签</span>';
      chips.addEventListener('click', (ev) => {
        const b = ev.target.closest('.devt-x');
        if (!b) return;
        setDevTags(kind, id, devTagsFor(kind, id).filter(x => x !== b.dataset.devtag));
        openDevTagEditor(kind, id);
      });
    }
    const save = () => {
      const raw = input ? input.value : '';
      const list = raw.split(/[,，、;；\\n]+/).map(x => x.trim()).filter(Boolean);
      setDevTags(kind, id, list);
      closeOverlay();
      handleRoute();
      showToast(list.length ? '已保存开发者标签：' + list.join('、') : '已清除该条目的开发者标签');
    };
    const saveBtn = document.getElementById('devtSave');
    if (saveBtn) saveBtn.addEventListener('click', save);
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    const ex = document.getElementById('devtExport');
    if (ex) ex.addEventListener('click', () => {
      const fileText = devTagsFileText();
      const blob = new Blob([fileText], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dev_tags.js';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); } catch (e) {} URL.revokeObjectURL(url); }, 4000);
      const box = document.getElementById('devtExportBox');
      const ta = document.getElementById('devtExportText');
      if (box && ta) { ta.value = fileText; box.hidden = false; ta.focus(); ta.select(); }
      showToast('已导出 dev_tags.js，替换站点 data/dev_tags.js 后对所有访客生效');
    });
    const cp = document.getElementById('devtCopy');
    if (cp) cp.addEventListener('click', () => {
      const ta = document.getElementById('devtExportText');
      if (!ta) return;
      ta.focus();
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(() => showToast('已复制 dev_tags.js 内容')).catch(() => showToast(ok ? '已复制 dev_tags.js 内容' : '复制失败，请手动全选复制'));
      } else {
        showToast(ok ? '已复制 dev_tags.js 内容' : '复制失败，请手动全选复制');
      }
    });
    const rs = document.getElementById('devtReset');
    if (rs) rs.addEventListener('click', () => {
      setDevTags(kind, id, null);
      closeOverlay();
      handleRoute();
      showToast('已还原为文件内置的开发者标签');
    });
  }

  /* 真题分值：高考用 data/scores.js 的 window.MATH_SCORES[paperId] = [第1题分值, ...]；
     中考逐题记录在题库题目的 score 字段（q.score），题号后同样追加“（X分）”。 */
  function scoreOf(q) {
    if (!q) return 0;
    if (EXAM_IS_ZK) {
      const own = q.score;
      return typeof own === 'number' && own > 0 ? own : 0;
    }
    const table = window.MATH_SCORES;
    const arr = table && table[q.paperId];
    if (!arr) return 0;
    const s = arr[q.no - 1];
    return typeof s === 'number' && s > 0 ? s : 0;
  }
  function scoreTag(q) {
    const s = scoreOf(q);
    return s ? '（' + s + '分）' : '';
  }
  function scoreEm(q) {
    const s = scoreOf(q);
    return s ? '<em class="p-score">（' + s + '分）</em>' : '';
  }

  /* ------------------------------------------------------------------ 常量 */
  const CHAPTERS_GK = [
    { id: '集合、逻辑、不等式', en: 'Sets, Logic & Inequalities', color: '#c3653f', soft: '#f5e4da', glyph: '∩', desc: '集合的运算与关系、常用逻辑用语、各类不等式与线性规划。', short: '集合',
      book: '必修第一册', bookCh: '第一章「集合与常用逻辑用语」· 第二章「一元二次函数、方程和不等式」' },
    { id: '函数', en: 'Functions', color: '#2f5d8a', soft: '#e2ebf4', glyph: 'ƒ', desc: '定义域值域、单调性、奇偶性与图象、指对幂比较、零点与函数模型。', short: '函数',
      book: '必修第一册', bookCh: '第三章「函数的概念与性质」· 第四章「指数函数与对数函数」' },
    { id: '导数', en: 'Derivatives', color: '#4a5fa8', soft: '#e4e7f5', glyph: '∂', desc: '切线方程、单调性、极值最值、零点与不等式证明等导数综合。', short: '导数',
      book: '选择性必修第二册', bookCh: '第五章「一元函数的导数及其应用」' },
    { id: '三角函数与解三角形', en: 'Trigonometry & Triangles', color: '#b4832b', soft: '#f6ecd8', glyph: '∿', desc: '三角化简、图象与变换、恒等变换、正余弦定理与解三角形。', short: '三角',
      books: ['必修第一册', '必修第二册'], bookCh: '第五章「三角函数」（必修第一册）· 第六章「平面向量的应用」解三角形部分（必修第二册）' },
    { id: '平面向量与复数', en: 'Vectors & Complex Numbers', color: '#70589a', soft: '#ebe5f4', glyph: 'z', desc: '向量的线性运算、数量积、模与夹角，复数的运算与几何意义。', short: '向量',
      book: '必修第二册', bookCh: '第六章「平面向量及其应用」· 第七章「复数」' },
    { id: '数列', en: 'Sequences', color: '#3f7a63', soft: '#e0eee7', glyph: '∑', desc: '通项公式、等差等比数列、递推、各类求和方法与数列综合。', short: '数列',
      book: '选择性必修第二册', bookCh: '第四章「数列」' },
    { id: '立体几何', en: 'Solid Geometry', color: '#37798b', soft: '#deedf0', glyph: '◇', desc: '表面积与体积、三视图、位置关系、空间角与距离、外接球、空间向量。', short: '立体',
      books: ['必修第二册', '选择性必修第一册'], bookCh: '第八章「立体几何初步」（必修第二册）· 第一章「空间向量与立体几何」（选择性必修第一册）' },
    { id: '解析几何', en: 'Analytic Geometry', color: '#b0536c', soft: '#f5e2e8', glyph: '◎', desc: '直线与圆、圆锥曲线的方程与性质、弦长、定点定值、最值与范围。', short: '解析',
      book: '选择性必修第一册', bookCh: '第二章「直线和圆的方程」· 第三章「圆锥曲线的方程」' },
    { id: '概率与统计', en: 'Probability & Statistics', color: '#6e7c3e', soft: '#ebeedb', glyph: 'P', desc: '抽样、直方图与数字特征、各类概率模型、分布列与统计案例。', short: '统计',
      books: ['必修第二册', '选择性必修第三册'], bookCh: '第九章「统计」· 第十章「概率」（必修第二册）；第七章「随机变量及其分布」· 第八章「成对数据的统计分析」（选择性必修第三册）' },
    { id: '排列组合、二项式定理', en: 'Counting & Binomial Theorem', color: '#a35a2e', soft: '#f3e2d3', glyph: 'C', desc: '计数原理、排列组合模型、二项展开式通项与系数。', short: '计数',
      book: '选择性必修第三册', bookCh: '第六章「计数原理」' },
    { id: '常见高考大题题型', en: 'Exam Problem Types', color: '#d0523a', soft: '#fbe3dc', glyph: '✦', desc: '按解答题题型归类的十大类：解三角形、三角函数、数列、立体几何、概率统计、解析几何、导数、函数、新定义与建模。', short: '大题',
      book: '跨教材综合', bookCh: '贯通五册教材的六大解答题题型与创新、建模问题' },
    { id: '选做与拓展', en: 'Extended Topics', color: '#7a6a5c', soft: '#eee8e1', glyph: '✧', desc: '极坐标与参数方程、不等式选讲、程序框图、矩阵与行列式、数学文化。', short: '拓展',
      book: '跨教材综合', bookCh: '旧课标选考内容，现行教材已不设' },
    { id: '解题方法', en: 'Problem-Solving Methods', color: '#2f6f6a', soft: '#dcefed', glyph: '✎', desc: '按解题方法归类的高频技法：指对同构、必要性探路、隐零点代换、切线放缩、极点极线、齐次化、点差法、数学归纳、洛必达法则等。', short: '方法',
      book: '跨教材综合', bookCh: '贯通各模块的解题方法专题（同题可同时带方法标签与知识点标签）' }
  ];
  /* 人教A版（2019）教材册次，用于把 12 大模块按教材归类展示 */
  const BOOKS_GK = [
    { id: '必修第一册', desc: '第一章 集合与常用逻辑用语 · 第二章 一元二次函数、方程和不等式 · 第三、四章 函数与指对幂 · 第五章 三角函数' },
    { id: '必修第二册', desc: '第六章 平面向量及其应用 · 第七章 复数 · 第八章 立体几何初步 · 第九、十章 统计与概率' },
    { id: '选择性必修第一册', desc: '第一章 空间向量与立体几何 · 第二章 直线和圆的方程 · 第三章 圆锥曲线的方程' },
    { id: '选择性必修第二册', desc: '第四章 数列 · 第五章 一元函数的导数及其应用' },
    { id: '选择性必修第三册', desc: '第六章 计数原理 · 第七章 随机变量及其分布 · 第八章 成对数据的统计分析' },
    { id: '跨教材综合', desc: '贯通五册的解答题题型与创新建模问题，以及旧课标选考内容' }
  ];
  /* 成都中考知识模块（与 tools/taxonomy_zk.py 的模块定义一致），按初中四大领域归类 */
  const CHAPTERS_ZK = [
    { id: '数与式', en: 'Numbers & Expressions', color: '#c3653f', soft: '#f5e4da', glyph: '√', desc: '实数与数轴、科学记数法、整式运算与因式分解、分式、二次根式与规律探索。', short: '数式',
      book: '数与代数', bookCh: '实数 · 代数式 · 整式与分式 · 二次根式' },
    { id: '方程与不等式', en: 'Equations & Inequalities', color: '#b4832b', soft: '#f6ecd8', glyph: '＝', desc: '一元一次方程、二元一次方程组、一元二次方程、分式方程与各类不等式及应用。', short: '方程',
      book: '数与代数', bookCh: '方程与方程组 · 不等式与不等式组 · 实际应用' },
    { id: '函数', en: 'Functions', color: '#2f5d8a', soft: '#e2ebf4', glyph: 'ƒ', desc: '一次函数、反比例函数、二次函数的图象性质与应用，函数图象判断与函数综合。', short: '函数',
      book: '数与代数', bookCh: '一次函数 · 反比例函数 · 二次函数' },
    { id: '三角形与全等', en: 'Triangles & Congruence', color: '#37798b', soft: '#deedf0', glyph: '△', desc: '三角形基本性质、全等三角形判定与证明、等腰三角形、勾股定理与中位线。', short: '三角',
      book: '图形与几何', bookCh: '三角形 · 全等三角形 · 轴对称 · 勾股定理' },
    { id: '四边形', en: 'Quadrilaterals', color: '#70589a', soft: '#ebe5f4', glyph: '▢', desc: '平行四边形、矩形、菱形、正方形的性质与判定，中位线与多边形内角和。', short: '四边形',
      book: '图形与几何', bookCh: '平行四边形 · 特殊的平行四边形' },
    { id: '圆', en: 'Circles', color: '#b0536c', soft: '#f5e2e8', glyph: '◯', desc: '圆周角与垂径定理、切线的性质与判定、弧长与扇形面积、圆的综合问题。', short: '圆',
      book: '图形与几何', bookCh: '圆的有关性质 · 点圆位置关系 · 切线 · 弧长与扇形' },
    { id: '图形与变换', en: 'Transformation & Trig', color: '#3f7a63', soft: '#e0eee7', glyph: '⟳', desc: '平移、旋转与轴对称，相似三角形、位似、锐角三角函数与解直角三角形、投影与视图。', short: '变换',
      book: '图形与几何', bookCh: '图形的变换 · 相似 · 锐角三角函数 · 投影与视图' },
    { id: '统计与概率', en: 'Statistics & Probability', color: '#6e7c3e', soft: '#ebeedb', glyph: 'P', desc: '平均数、中位数、众数与方差，统计图表的读取与分析，列举法求概率与频率估计。', short: '统计',
      book: '统计与概率', bookCh: '数据的收集整理与分析 · 概率初步' },
    { id: '综合与压轴', en: 'Synthesis & Final Problems', color: '#d0523a', soft: '#fbe3dc', glyph: '✦', desc: '动点问题、几何与二次函数压轴题、新定义与创新题、多解与分类讨论。', short: '压轴',
      book: '综合与压轴', bookCh: '跨模块综合 · 压轴解答题 · 填空压轴' }
  ];
  const BOOKS_ZK = [
    { id: '数与代数', desc: '数与式 · 方程与不等式 · 函数（一次、反比例、二次）' },
    { id: '图形与几何', desc: '三角形与全等 · 四边形 · 圆 · 图形与变换（相似、三角函数、视图）' },
    { id: '统计与概率', desc: '数据分析（平均数、方差、统计图表）与概率初步' },
    { id: '综合与压轴', desc: '动点、压轴解答题与新定义创新题' }
  ];
  /* 人教版（2012/2013 年修订）初中数学教材章节与现有题库标签的对应关系。
     跨册标签按主要学习阶段归入一处，跨年级综合题仍可命中多个知识点。 */
  const ZK_GRADE_UNITS = [
    {"id": "zk-01", "grade": 7, "term": "上", "title": "有理数", "module": "数与式", "topics": ["倒数", "数轴", "有理数", "有理数的乘除运算", "有理数的加减运算", "有理数的大小比较", "有理数的运算", "正数和负数", "相反数", "科学记数法", "绝对值", "程序框图与计算"]},
    {"id": "zk-02", "grade": 7, "term": "上", "title": "整式的加减", "module": "数与式", "topics": ["代数式求值", "代数式的意义", "列代数式", "单项式", "合并同类项", "多项式", "整式化简求值", "规律探索"]},
    {"id": "zk-03", "grade": 7, "term": "上", "title": "一元一次方程", "module": "方程与不等式", "topics": ["一元一次方程", "一元一次方程的应用", "一元一次方程的解", "比例的性质"]},
    {"id": "zk-04", "grade": 7, "term": "上", "title": "几何图形初步", "module": "图形与变换", "topics": ["两点之间线段最短", "余角与补角", "平角", "角平分线的定义", "立体图形的展开图", "几何体识别", "面积"]},
    {"id": "zk-05", "grade": 7, "term": "下", "title": "相交线与平行线", "module": "图形与变换", "topics": ["对顶角", "垂线段最短", "平行线的性质", "平行线的判定", "平移", "命题与概念辨析"]},
    {"id": "zk-06", "grade": 7, "term": "下", "title": "实数", "module": "数与式", "topics": ["实数的大小比较", "实数的运算", "平方根", "无理数", "无理数的估算", "立方根", "算术平方根", "非负数的性质"]},
    {"id": "zk-07", "grade": 7, "term": "下", "title": "平面直角坐标系", "module": "图形与变换", "topics": ["平面直角坐标系"]},
    {"id": "zk-08", "grade": 7, "term": "下", "title": "二元一次方程组", "module": "方程与不等式", "topics": ["二元一次方程组的应用", "二元一次方程的解", "二元一次方程组"]},
    {"id": "zk-09", "grade": 7, "term": "下", "title": "不等式与不等式组", "module": "方程与不等式", "topics": ["一元一次不等式", "一元一次不等式的应用", "一元一次不等式组", "不等式的性质"]},
    {"id": "zk-10", "grade": 7, "term": "下", "title": "数据的收集、整理与描述", "module": "统计与概率", "topics": ["扇形统计图", "折线统计图", "条形统计图", "统计图表", "频数分布直方图"]},
    {"id": "zk-11", "grade": 8, "term": "上", "title": "三角形", "module": "三角形与全等", "topics": ["三角形的内角和", "三角形的外角", "三角形的边", "三角形的重心", "三角形的面积", "多边形的内角和"]},
    {"id": "zk-12", "grade": 8, "term": "上", "title": "全等三角形", "module": "三角形与全等", "topics": ["全等三角形", "全等三角形的判定", "全等三角形的性质", "角平分线的性质", "尺规作图"]},
    {"id": "zk-13", "grade": 8, "term": "上", "title": "轴对称", "module": "图形与变换", "topics": ["轴对称", "折叠", "线段垂直平分线的性质", "等腰三角形", "等腰直角三角形", "等边三角形", "轴对称求最短距离"]},
    {"id": "zk-14", "grade": 8, "term": "上", "title": "整式的乘法与因式分解", "module": "数与式", "topics": ["同底数幂的乘法", "同底数幂的除法", "因式分解", "完全平方公式", "平方差公式", "幂的运算", "整式的运算", "积的乘方"]},
    {"id": "zk-15", "grade": 8, "term": "上", "title": "分式", "module": "数与式", "topics": ["分式方程", "分式方程的应用", "分式方程的增根", "分式的化简求值", "分式的运算", "整数指数幂", "负整数指数幂", "零指数幂"]},
    {"id": "zk-16", "grade": 8, "term": "下", "title": "二次根式", "module": "数与式", "topics": ["分式有意义的条件", "二次根式的估算", "二次根式的性质", "二次根式的运算"]},
    {"id": "zk-17", "grade": 8, "term": "下", "title": "勾股定理", "module": "三角形与全等", "topics": ["勾股定理", "勾股定理的应用", "直角三角形的性质", "几何体表面最短路径"]},
    {"id": "zk-18", "grade": 8, "term": "下", "title": "平行四边形", "module": "四边形", "topics": ["三角形中位线定理", "平行四边形", "平行四边形的判定", "平行四边形的周长", "平行四边形的性质", "梯形", "正方形的性质", "正方形的判定", "特殊四边形的性质", "矩形的性质", "菱形的性质", "矩形的判定", "菱形的判定"]},
    {"id": "zk-19", "grade": 8, "term": "下", "title": "一次函数", "module": "函数", "topics": ["一次函数", "一次函数的性质", "一次函数的实际应用", "函数图象", "函数自变量的取值范围", "函数自变量取值范围", "待定系数法", "正比例函数", "分段函数与直线交点"]},
    {"id": "zk-20", "grade": 8, "term": "下", "title": "数据的分析", "module": "统计与概率", "topics": ["中位数", "众数", "方差", "加权平均数", "平均数", "极差", "用样本估计总体"]},
    {"id": "zk-21", "grade": 9, "term": "上", "title": "一元二次方程", "module": "方程与不等式", "topics": ["一元二次方程", "一元二次方程根与系数的关系", "一元二次方程根的判别式", "一元二次方程的应用", "一元二次方程的解"]},
    {"id": "zk-22", "grade": 9, "term": "上", "title": "二次函数", "module": "函数", "topics": ["二次函数", "二次函数的图象与性质", "二次函数的图象与系数的关系", "二次函数的实际应用", "二次函数的平移", "二次函数综合", "定点问题"]},
    {"id": "zk-23", "grade": 9, "term": "上", "title": "旋转", "module": "图形与变换", "topics": ["中心对称", "旋转的性质"]},
    {"id": "zk-24", "grade": 9, "term": "上", "title": "圆", "module": "圆", "topics": ["圆的半径", "三角形内切圆与外接圆", "切线的性质与判定", "切线长定理", "圆内接四边形", "圆周角定理", "圆柱、圆锥的表面积", "圆的滚动与数轴", "圆的滚动轨迹", "圆的综合", "垂径定理", "弧长", "圆锥的侧面积", "扇形面积", "正多边形的性质", "圆和圆的位置关系"]},
    {"id": "zk-25", "grade": 9, "term": "上", "title": "概率初步", "module": "统计与概率", "topics": ["几何概率", "概率与树状图法", "概率的计算", "统计与概率"]},
    {"id": "zk-26", "grade": 9, "term": "下", "title": "反比例函数", "module": "函数", "topics": ["一次函数与反比例函数综合", "反比例函数", "反比例函数的几何综合", "反比例函数的性质"]},
    {"id": "zk-27", "grade": 9, "term": "下", "title": "相似", "module": "图形与变换", "topics": ["位似", "平行线分线段成比例", "相似三角形的判定与性质", "黄金分割"]},
    {"id": "zk-28", "grade": 9, "term": "下", "title": "锐角三角函数", "module": "图形与变换", "topics": ["解直角三角形", "解直角三角形应用", "锐角三角函数"]},
    {"id": "zk-29", "grade": 9, "term": "下", "title": "投影与视图", "module": "图形与变换", "topics": ["三视图"]},
    {"id": "zk-30", "grade": 9, "term": "综合", "title": "跨年级综合应用", "module": "综合与压轴", "topics": ["存在性问题", "最值问题", "动点问题", "新定义运算", "格点多边形面积"]},
  ];
  const ZK_GRADES = [
    { grade: 7, label: '七年级（初一）' },
    { grade: 8, label: '八年级（初二）' },
    { grade: 9, label: '九年级（初三）' }
  ];
  const zkUnitByTopic = new Map(ZK_GRADE_UNITS.flatMap(unit => unit.topics.map(name => [name, unit])));
  const CHAPTERS = EXAM_IS_ZK ? CHAPTERS_ZK : CHAPTERS_GK;
  const BOOKS = EXAM_IS_ZK ? BOOKS_ZK : BOOKS_GK;
  /* 跨册内容允许重复归类：books 数组优先，兼容单册 book 字段 */
  const booksOf = c => c.books || [c.book];
  const chapterMap = new Map(CHAPTERS.map(c => [c.id, c]));
  function zkDisplayChapter(keyword) {
    // 早期导入的部分标签使用了领域名“图形与几何”，这里兼容其模块索引。
    return chapterMap.has(keyword.chapter) ? keyword.chapter
      : (zkUnitByTopic.get(keyword.name)?.module || '综合与压轴');
  }
  const CHAPTER_ORDER = CHAPTERS.map(c => c.id);
  const TYPE_LABEL = { single: '单选题', multiple: '多选题', fill: '填空题', solve: '解答题' };
  const TYPE_SHORT = { single: '单选', multiple: '多选', fill: '填空', solve: '解答' };
  const STAR_PATH = 'M12 2.6l2.9 5.9 6.5.95-4.7 4.58 1.1 6.47L12 17.45 6.2 20.5l1.1-6.47L2.6 9.45l6.5-.95z';
  /* 中考题库的组卷/搜索历史独立存放；高考保持原键名不变 */
  const SUFFIX = (EXAM_IS_ZK ? '.zk' : '') + window.__hgsScope;
  const PICK_KEY = 'shixiang.picked.v1' + SUFFIX;
  const COMPOSE_TITLE_KEY = 'shixiang.composeTitle.v1' + SUFFIX;
  const RECENT_KEY = 'shixiang.recent.v1' + SUFFIX;

  const normSpace = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

  /* ------------------------------------------------------- 统计派生数据 */
  Q.forEach(q => {
    const mainName = q.mainTag || (q.keywords[0] && q.keywords[0].name);
    const primary = q.keywords.find(k => k.name === mainName) || q.keywords[0] || { chapter: '选做与拓展', name: '综合应用' };
    q._ch = EXAM_IS_ZK ? zkDisplayChapter(primary) : (chapterMap.has(primary.chapter) ? primary.chapter : '选做与拓展');
  });

  /* 浏览某模块「全部题目」时用的题目集合：方法模块按「带方法标签的题」统计（一题可属多个方法） */
  function chapterBrowseQs(chapter) {
    if (chapter === '解题方法') return [...(chapterAllQs.get(chapter) || new Set())];
    return chapterPrimaryQs.get(chapter) || [];
  }

  function paperRank(p) {
    const s = p.shortName;
    if (/全国 I 卷/.test(s)) return 1;
    if (/全国 II 卷/.test(s)) return 2;
    if (/全国 III 卷/.test(s)) return 3;
    if (/新高考 I 卷/.test(s)) return 4;
    if (/新高考 II 卷/.test(s)) return 5;
    if (/全国甲卷/.test(s)) return 6;
    if (/全国乙卷/.test(s)) return 7;
    if (/北京卷/.test(s)) return 8;
    if (/天津卷/.test(s)) return 9;
    if (/上海卷（秋）/.test(s)) return 10;
    if (/上海卷（春）/.test(s)) return 11;
    if (/浙江卷/.test(s)) return 12;
    if (/江苏卷/.test(s)) return 13;
    return 20;
  }

  const questionsByPaper = new Map();
  Q.forEach(q => { if (!questionsByPaper.has(q.paperId)) questionsByPaper.set(q.paperId, []); questionsByPaper.get(q.paperId).push(q); });
  const paperAvgStars = new Map();
  const paperHasFig = new Set();
  P.forEach(p => {
    const qs = questionsByPaper.get(p.id) || [];
    paperAvgStars.set(p.id, qs.length ? qs.reduce((s, q) => s + q.stars, 0) / qs.length : 0);
    if (qs.some(q => hasFigure(q))) paperHasFig.add(p.id);
  });

  const topicStats = new Map();
  const chapterPrimaryQs = new Map(CHAPTERS.map(c => [c.id, []]));
  const chapterAllQs = new Map(CHAPTERS.map(c => [c.id, new Set()]));
  Q.forEach(q => {
    if (chapterPrimaryQs.has(q._ch)) chapterPrimaryQs.get(q._ch).push(q);
    q.keywords.forEach(k => {
      const chapter = EXAM_IS_ZK ? zkDisplayChapter(k) : k.chapter;
      if (!chapterMap.has(chapter)) return;
      if (!topicStats.has(k.name)) topicStats.set(k.name, { name: k.name, chapter, count: 0, starSum: 0, years: new Set(), papers: new Set() });
      const t = topicStats.get(k.name);
      t.count++; t.starSum += q.stars; t.years.add(q.year); t.papers.add(q.paperId);
      chapterAllQs.get(chapter).add(q);
    });
  });
  const topicList = [...topicStats.values()].map(t => { const item = { ...t, avg: t.starSum / t.count, yMin: Math.min(...t.years), yMax: Math.max(...t.years) }; topicStats.set(t.name, item); return item; });
  const topicsByChapter = new Map(CHAPTERS.map(c => [c.id, []]));
  topicList.forEach(t => { if (topicsByChapter.has(t.chapter)) topicsByChapter.get(t.chapter).push(t); });
  topicsByChapter.forEach(list => list.sort((a, b) => b.count - a.count));

  const chapterStats = new Map(CHAPTERS.map(c => {
    const qs = chapterPrimaryQs.get(c.id);
    const all = chapterAllQs.get(c.id) || new Set();
    const useAll = c.id === '解题方法';
    const list = useAll ? [...all] : qs;
    return [c.id, {
      count: list.length,
      avg: list.length ? list.reduce((s, q) => s + q.stars, 0) / list.length : 0,
      topics: topicsByChapter.get(c.id) || []
    }];
  }));

  const totalStarsAvg = Q.length ? Q.reduce((s, q) => s + q.stars, 0) / Q.length : null;
  /* 「解题方法」模块：带方法标签的题目数（一题可属多个方法，故按题去重） */
  const methodTagCount = (chapterAllQs.get('解题方法') || new Set()).size;

  /* ---------------------------------------------------------- 最近与组卷 */
  function readArray(key) {
    try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  let recent = readArray(RECENT_KEY).filter(x => typeof x === 'string').slice(0, 8);
  let picked = readArray(PICK_KEY).filter(id => qById.has(id));

  function addRecent(q) {
    q = (q || '').trim();
    if (!q) return;
    recent = [q, ...recent.filter(x => x !== q)].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------ KaTeX 富文本渲染 */
  const KATEX_MACROS = {
    '\\i': '\\mathrm{i}', '\\e': 'e', '\\bs': '\\boldsymbol',
    '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}',
    '\\degree': '^{\\circ}', '\\complement': '\\text{∁}', '\\lt': '<', '\\gt': '>',
    '\\ne': '\\neq'
  };
  const mathCache = new Map();

  function splitContent(text) {
    const out = [];
    let i = 0, buf = '';
    const push = () => { if (buf) { out.push({ type: 'text', content: buf }); buf = ''; } };
    while (i < text.length) {
      if (text.startsWith('[[fig:', i) || text.startsWith('[[pic:', i)) {
        const e = text.indexOf(']]', i);
        if (e !== -1) {
          push();
          out.push({ type: text[i + 2] === 'f' ? 'fig' : 'pic', content: text.slice(i + 6, e) });
          i = e + 2;
          continue;
        }
      }
      if (text[i] === '\\' && (text[i + 1] === '(' || text[i + 1] === '[')) {
        let bs = 0;
        for (let k = buf.length - 1; k >= 0 && buf[k] === '\\'; k--) bs++;
        if (bs % 2 === 0) {
          const close = text[i + 1] === '(' ? '\\)' : '\\]';
          let j = i + 2, found = -1;
          while ((j = text.indexOf(close, j)) !== -1) {
            let b = 0;
            for (let k = j - 1; k >= i + 2 && text[k] === '\\'; k--) b++;
            if (b % 2 === 0) { found = j; break; }
            j += 2;
          }
          if (found !== -1) {
            push();
            out.push({ type: 'math', display: text[i + 1] === '[', content: text.slice(i + 2, found) });
            i = found + 2;
            continue;
          }
        }
      }
      buf += text[i++];
    }
    push();
    return out;
  }

  // 全部行内公式与独立公式统一按展示级尺寸（\displaystyle）排版，对齐原卷数学排版：
  // 行内分数、根式、上下标均保持正常大小，不因夹在句子中间被压缩；行内 \tfrac 统一为 \frac。
  function inlineStyleTex(tex) {
    let t = String(tex).trim();
    if (/^\\displaystyle(?![A-Za-z])/.test(t)) return t;
    t = t.replace(/\\tfrac(?![A-Za-z])/g, '\\frac');
    return '\\displaystyle ' + t;
  }
  function forceDisplayStyleTex(tex) {
    return inlineStyleTex(tex);
  }

  // 分式参数里再套分式（连分数、繁分式）时，行内缩排会把内层压到极小，故保留展示尺寸
  function hasNestedFrac(tex) {
    for (let i = 0; i < tex.length; i++) {
      const m = /^\\[dt]?frac(?![A-Za-z])/.exec(tex.slice(i));
      if (!m) continue;
      let j = i + m[0].length;
      for (let arg = 0; arg < 2; arg++) {
        while (j < tex.length && /\s/.test(tex[j])) j++;
        if (tex[j] !== '{') break;
        let depth = 0, start = j;
        for (; j < tex.length; j++) {
          if (tex[j] === '\\') { j++; continue; }
          if (tex[j] === '{') depth++;
          else if (tex[j] === '}') { depth--; if (depth === 0) break; }
        }
        if (/\\[dt]?frac(?![A-Za-z])/.test(tex.slice(start + 1, j))) return true;
        j++;
      }
      i += m[0].length - 1;
    }
    return false;
  }

  function renderMath(tex, display, solo) {
    // 独立公式与独占一段的选项/答案一律用展示级尺寸；句中行内公式按结构选择文本级或展示级
    const keyPrefix = display ? 'D|' : (solo ? 'S|' : 'I|');
    const source = display ? tex : (solo ? forceDisplayStyleTex(tex) : inlineStyleTex(tex));
    const key = keyPrefix + source;
    if (mathCache.has(key)) return mathCache.get(key);
    let html;
    try {
      if (!window.katex) throw new Error('katex missing');
      html = window.katex.renderToString(source, { displayMode: !!display, throwOnError: false, strict: 'ignore', macros: KATEX_MACROS, trust: false });
    } catch (e) {
      window.__mathPending = true;      // KaTeX 还在路上，模块到位后再补一次渲染
      html = '<code class="math-fallback">' + esc(tex) + '</code>';
    }
    mathCache.set(key, html);
    return html;
  }

  // 静态文案里的公式也统一走 KaTeX（\(...\) 行内排版）
  function mathText(tex) { return renderMath(tex, false, false); }

  // 把 \cmd{...} 的参数（支持嵌套花括号）交给 fn 处理
  function replaceCmdArg(s, cmd, fn) {
    let out = '', i = 0;
    while (true) {
      const k = s.indexOf(cmd, i);
      if (k === -1) { out += s.slice(i); break; }
      const after = k + cmd.length;
      if (after < s.length && /[A-Za-z]/.test(s[after])) { out += s.slice(i, after); i = after; continue; }
      let j = after;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] !== '{') { out += s.slice(i, after); i = after; continue; }
      let depth = 0, e = j;
      for (; e < s.length; e++) {
        if (s[e] === '\\') { e++; continue; }
        if (s[e] === '{') depth++;
        else if (s[e] === '}') { depth--; if (depth === 0) break; }
      }
      if (e >= s.length) { out += s.slice(i); break; }
      out += s.slice(i, k) + fn(s.slice(j + 1, e));
      i = e + 1;
    }
    return out;
  }

  // 把 \cmd{...} 的参数（支持嵌套花括号）交给 fn 处理
  function replaceCmdArg(s, cmd, fn) {
    let out = '', i = 0;
    while (true) {
      const k = s.indexOf(cmd, i);
      if (k === -1) { out += s.slice(i); break; }
      const after = k + cmd.length;
      if (after < s.length && /[A-Za-z]/.test(s[after])) { out += s.slice(i, after); i = after; continue; }
      let j = after;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] !== '{') { out += s.slice(i, after); i = after; continue; }
      let depth = 0, e = j;
      for (; e < s.length; e++) {
        if (s[e] === '\\') { e++; continue; }
        if (s[e] === '{') depth++;
        else if (s[e] === '}') { depth--; if (depth === 0) break; }
      }
      if (e >= s.length) { out += s.slice(i); break; }
      out += s.slice(i, k) + fn(s.slice(j + 1, e));
      i = e + 1;
    }
    return out;
  }

  function renderTextSeg(content) {
    let t = content.replace(/\r/g, '');
    // 填空横线：\underline{...} 先换成占位符，转义后再还原为下划线空白（或带下划线的文字）
    const blanks = [];
    t = replaceCmdArg(t, '\\underline', (inner) => {
      blanks.push(inner);
      return '\u0001' + (blanks.length - 1) + '\u0002';
    });
    t = esc(t);
    t = t.replace(/\\qquad|\\quad/g, '　　')
      .replace(/\\[,;:!]/g, ' ')
      .replace(/\\%/g, '%').replace(/\\_/g, '_').replace(/\\&/g, '&').replace(/\\#/g, '#').replace(/\\\$/g, '$')
      .replace(/~/g, ' ')
      .replace(/\\ldots/g, '…').replace(/\\cdots/g, '…');
    if (blanks.length) {
      t = t.replace(/\u0001(\d+)\u0002/g, (m, idx) => {
        const inner = String(blanks[+idx] || '')
          .replace(/\\qquad|\\quad/g, ' ').replace(/\\[,;:!]/g, ' ')
          .replace(/\\ldots/g, '…').replace(/\\/g, '').replace(/[{}]/g, '').trim();
        return inner ? '<span class="fill-blank has-text">' + esc(inner) + '</span>' : '<span class="fill-blank"></span>';
      });
    }
    return t;
  }

  function figureHTML(src) {
    return '<figure class="q-figure"><button type="button" class="fig-zoom" data-action="zoom" data-src="' + esc(src) + '" aria-label="放大查看题图">' +
      '<img src="' + esc(src) + '" alt="题目配图" loading="lazy" onerror="this.closest(\'figure\').classList.add(\'fig-error\')"></button></figure>';
  }

  // 方式 C 行内公式位图：原样显示解析卷里的公式图片，不做 OCR 改写
  function inlinePicHTML(src) {
    return '<img class="rich-pic" src="' + esc(src) + '" alt="公式" loading="lazy" decoding="async" onerror="this.classList.add(\'pic-error\')">';
  }

  // 题目文字规范化：对齐标准高考真题排版
  // 1) \geqslant/\geq → \ge，\leqslant/\leq → \le（输出标准 ≥ / ≤）
  // 2) 小题编号「（1） 」后不留空格
  // 3) 中文与行内公式之间的多余空格去掉（间距交给 CSS）
  // 4) 相邻行内公式之间若只隔「，」或「、」，合并进同一公式并用英文逗号紧接（x_1,x_2）
  // 规则与 tools/exam_style.py 完全一致且幂等；以后新入库的题即使没跑脚本也按同一风格显示。
  const normCache = new Map();
  function normalizeExamTex(text) {
    const raw = String(text == null ? '' : text);
    if (normCache.has(raw)) return normCache.get(raw);
    let t = raw
      .replace(/\\geqslant(?![A-Za-z])/g, '\\ge')
      .replace(/\\geq(?![A-Za-z])/g, '\\ge')
      .replace(/\\leqslant(?![A-Za-z])/g, '\\le')
      .replace(/\\leq(?![A-Za-z])/g, '\\le');
    const toks = [];
    let i = 0, buf = '';
    const push = () => { if (buf) { toks.push({ k: 'text', v: buf }); buf = ''; } };
    const cjk = /[\u4e00-\u9fff]/;
    const SEP = /^[ \t]*[，、][ \t]*$/;
    const mergeable = (c) => !!c && c.length <= 80 && c.indexOf('\n') === -1 && !cjk.test(c)
      && ['\\text', '\\mbox', '\\begin', '\\end'].every(x => c.indexOf(x) === -1)
      && !',，、'.includes(c[0]) && !',，、'.includes(c[c.length - 1]);
    while (i < t.length) {
      if (t.startsWith('[[fig:', i)) {
        const e = t.indexOf(']]', i);
        if (e !== -1) { push(); toks.push({ k: 'fig', v: t.slice(i + 6, e) }); i = e + 2; continue; }
      }
      if (t.startsWith('[[pic:', i)) {
        const e = t.indexOf(']]', i);
        if (e !== -1) { push(); toks.push({ k: 'pic', v: t.slice(i + 6, e) }); i = e + 2; continue; }
      }
      if (t[i] === '\\' && (t[i + 1] === '(' || t[i + 1] === '[')) {
        let bs = 0;
        for (let k = buf.length - 1; k >= 0 && buf[k] === '\\'; k--) bs++;
        if (bs % 2 === 0) {
          const close = t[i + 1] === '(' ? '\\)' : '\\]';
          let j = i + 2, found = -1;
          while ((j = t.indexOf(close, j)) !== -1) {
            let b = 0;
            for (let k = j - 1; k >= i + 2 && t[k] === '\\'; k--) b++;
            if (b % 2 === 0) { found = j; break; }
            j += 2;
          }
          if (found !== -1) {
            push();
            toks.push({ k: t[i + 1] === '(' ? 'math' : 'display', v: t.slice(i + 2, found) });
            i = found + 2; continue;
          }
        }
      }
      buf += t[i++];
    }
    push();
    const normText = (x) => x
      .replace(/（(\d{1,2})）[ \t]+/g, '（$1）')
      .replace(/([\u4e00-\u9fff，。；：、！？）】》」』])[ \t]+$/g, '$1')
      .replace(/^[ \t]+(?=[\u4e00-\u9fff，。；：、！？）】》」』（《【「『])/g, '');
    let out = '';
    i = 0;
    while (i < toks.length) {
      const tk = toks[i];
      if (tk.k === 'math' && mergeable(tk.v)) {
        const parts = [tk.v];
        let j = i;
        while (j + 2 < toks.length && toks[j + 1].k === 'text' && SEP.test(toks[j + 1].v)
               && toks[j + 2].k === 'math' && mergeable(toks[j + 2].v)) {
          parts.push(toks[j + 2].v);
          j += 2;
        }
        if (parts.length > 1) { out += '\\(' + parts.join(',') + '\\)'; i = j + 1; continue; }
      }
      if (tk.k === 'math') out += '\\(' + tk.v + '\\)';
      else if (tk.k === 'display') out += '\\[' + tk.v + '\\]';
      else if (tk.k === 'fig') out += '[[fig:' + tk.v + ']]';
      else if (tk.k === 'pic') out += '[[pic:' + tk.v + ']]';
      else out += normText(tk.v);
      i++;
    }
    if (normCache.size < 9000) normCache.set(raw, out);
    return out;
  }

  const richCache = new Map();
  const RAW_ENV_RE = /\\(?:begin)\{(align\*?|aligned|gather\*?|gathered|equation\*?|multline\*?|split|eqnarray\*?)\}[\s\S]*?\\end\{\1\}/g;
  function renderRich(text) {
    const src = normalizeExamTex(text);
    if (richCache.has(src)) return richCache.get(src);
    const segs = splitContent(src);
    const blocks = [];
    let cur = '';
    const flush = () => {
      const t = cur.replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
      if (t) blocks.push('<p>' + t + '</p>');
      cur = '';
    };
    // 文本片段：按空行分段，段内换行变 <br>，与行内公式保持在同一段里
    const pushText = (text) => {
      const parts = renderTextSeg(text).split(/\n{2,}/);
      for (let k = 0; k < parts.length; k++) {
        if (k > 0) flush();
        cur += parts[k].replace(/^\n+|\n+$/g, '').replace(/\n/g, '<br>');
      }
    };
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.type === 'pic') {
        cur += inlinePicHTML(seg.content);
        continue;
      }
      if (seg.type === 'fig') {
        const figs = [];
        let j = i;
        while (j < segs.length && (segs[j].type === 'fig' || (segs[j].type === 'text' && !segs[j].content.trim()))) {
          if (segs[j].type === 'fig') figs.push(segs[j].content);
          j++;
        }
        flush();
        blocks.push('<div class="fig-row ' + (figs.length > 1 ? 'multi' : 'single') + '">' + figs.map(figureHTML).join('') + '</div>');
        i = j - 1;
        continue;
      }
      if (seg.type === 'math') {
        if (seg.display) {
          flush();
          blocks.push('<div class="math-display">' + renderMath(seg.content, true) + '</div>');
        } else {
          // 公式独占一段（如选项、答案）时保留展示尺寸；夹在句子里则按行内样式渲染
          const nxt = segs[i + 1];
          const soloAfter = !nxt || nxt.type === 'fig' || (nxt.type === 'math' && !nxt.display) || (nxt.type === 'text' && /^\s*(\n|$)/.test(nxt.content));
          const solo = cur.trim() === '' && soloAfter;
          cur += renderMath(seg.content, false, solo);
        }
        continue;
      }
      // 文本片段里可能夹着没有被 \[...\] 包裹的排版环境（如 align*），逐个提出来按块级公式渲染
      const raw = seg.content;
      RAW_ENV_RE.lastIndex = 0;
      let last = 0, m;
      while ((m = RAW_ENV_RE.exec(raw)) !== null) {
        if (m.index > last) pushText(raw.slice(last, m.index));
        flush();
        blocks.push('<div class="math-display">' + renderMath(m[0], true) + '</div>');
        last = RAW_ENV_RE.lastIndex;
      }
      if (last < raw.length) pushText(raw.slice(last));
    }
    flush();
    const html = blocks.join('');
    if (richCache.size < 6000) richCache.set(src, html);
    return html;
  }

  // 题干来源标注：（2022年甲卷理科第21题）与标准真题文档一致
  function paperSourceLabel(q) {
    const p = pById.get(q.paperId) || {};
    let name = String(p.shortName || '').trim();
    let subject = '';
    name = name.replace(/\s*·\s*([文理])\s*$/, (m, x) => { subject = x === '理' ? '理科' : '文科'; return ''; });
    name = name.replace(/^全国(甲卷|乙卷)/, '$1').replace(/\s+/g, '');
    name = name.replace(/（秋）$/, '').replace(/（春）$/, '春季卷');
    return '（' + q.year + '年' + name + subject + '第' + q.no + '题）';
  }
  function renderStem(q) {
    // 来源标注与题干第一段同处一行，格式同标准真题文档：（2022年甲卷理科第21题）已知函数……
    return renderRich(paperSourceLabel(q) + q.stem);
  }

  function hasFigure(q) {
    return !!q.hasFig || !!q.hasSolFigure;
  }

  /* ---------------------------------------------- 解析按需加载（bank_sol.js）
     主包 bank.js 只带题干/选项/答案，解析文本单独放 data/bank_sol.js，
     首屏不再下载 1.5MB 的解析；第一次看解析/导出答案时再拉取一次并缓存。 */
  const SOL_KEY = EXAM_IS_ZK ? 'MATHBANK_ZK_SOL' : 'MATHBANK_SOL';
  const SOL_FILE = EXAM_IS_ZK ? 'data/bank_zk_sol.js' : 'data/bank_sol.js';
  let solPromise = null;
  function solReady() {
    if (window[SOL_KEY]) { applySolutions(window[SOL_KEY]); return Promise.resolve(true); }
    if (!solPromise) {
      solPromise = new Promise(resolve => {
        const sc = document.createElement('script');
        sc.src = SOL_FILE + '?v=20270102-0440';
        sc.onload = () => {
          if (!window[SOL_KEY]) { solPromise = null; resolve(false); return; }
          applySolutions(window[SOL_KEY]); resolve(true);
        };
        sc.onerror = () => { solPromise = null; resolve(false); };
        document.head.appendChild(sc);
      });
    }
    return solPromise;
  }
  function applySolutions(map) {
    if (window.__solApplied) return;
    window.__solApplied = true;
    for (const q of Q) {
      const t = map[q.id];
      if (typeof t === 'string' && t) { q.solution = t; }
    }
  }

  /* ------------------------------------------------------------ 小组件 */
  function starsHTML(n, large) {
    let s = '<span class="stars' + (large ? ' lg' : '') + '" role="img" aria-label="难度 ' + n + ' 星，共 5 星" title="难度参考：' + n + ' / 5 星">';
    for (let i = 1; i <= 5; i++) s += '<svg viewBox="0 0 24 24" class="' + (i <= n ? 'on' : 'off') + '" aria-hidden="true"><path fill="currentColor" d="' + STAR_PATH + '"/></svg>';
    return s + '</span>';
  }
  function starsWithText(n, large) {
    return '<span class="stars-wrap">' + starsHTML(n, large) + '<span class="stars-text">' + n + '/5</span></span>';
  }
  function starsPlain(n) {
    let s = '';
    for (let i = 1; i <= 5; i++) s += '<svg viewBox="0 0 24 24" class="' + (i <= n ? 'on' : 'off') + '" aria-hidden="true"><path fill="currentColor" d="' + STAR_PATH + '"/></svg>';
    return s;
  }

  function arrowSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  }

  function hashUrl(path, params) {
    const sp = new URLSearchParams();
    Object.keys(params || {}).forEach(k => {
      const v = params[k];
      if (v !== undefined && v !== null && v !== '' && v !== 'all') sp.set(k, v);
    });
    const qs = sp.toString();
    return '#' + path + (qs ? '?' + qs : '');
  }

  function optionIsOnlyFig(content) {
    return content.includes('[[fig:') && content.replace(/\[\[fig:[^\]]+\]\]/g, '').trim() === '';
  }
  function plainOptionLen(content) {
    return content.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_\s]/g, '').length;
  }
  function renderOptions(q) {
    if (!q.options || !q.options.length) return '';
    const onlyFig = q.options.every(o => optionIsOnlyFig(o.content));
    const maxLen = Math.max(...q.options.map(o => optionIsOnlyFig(o.content) ? 0 : plainOptionLen(o.content)));
    const colsOne = !onlyFig && (maxLen > 28 || q.options.some(o => o.content.includes('\\begin{array}') || o.content.includes('\\begin{cases}')));
    return '<div class="opts-grid ' + (colsOne ? 'cols-1' : '') + '">' + q.options.map(o => {
      const fig = optionIsOnlyFig(o.content);
      return '<div class="opt' + (fig ? ' is-fig' : '') + '"><span class="opt-label">' + esc(o.label) + '</span><div class="opt-body rich-text">' + renderRich(o.content) + '</div></div>';
    }).join('') + '</div>';
  }

  function questionCard(q, opts) {
    opts = opts || {};
    const p = pById.get(q.paperId) || { year: q.year, shortName: '', id: q.paperId, title: '' };
    const ch = chapterMap.get(q._ch) || CHAPTERS[CHAPTERS.length - 1];
    const compact = !!opts.compact;
    const style = '--ch-color:' + ch.color + ';--ch-soft:' + ch.soft + ';';
    const origin = compact
      ? '<span class="q-no">第 ' + q.no + ' 题' + scoreTag(q) + '</span>'
      : '<a class="chip chip-paper" href="#/paper/' + encodeURIComponent(p.id) + '">' + p.year + ' · ' + esc(p.shortName) + '</a><span class="q-no">第 ' + q.no + ' 题' + scoreTag(q) + '</span>';
    const ansBtn = q.answer ? '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-answer" data-id="' + q.id + '" aria-expanded="false">看答案</button>' : '';
    const detailLabel = q.hasSolution ? '解析' : (q.answer ? '详情' : '题目详情');
    const detailBtn = '<button type="button" class="btn btn-ink btn-sm" data-action="open-q" data-id="' + q.id + '">' + detailLabel + arrowSvg() + '</button>';
    const kws = q.keywords.map(k => '<a class="kw" href="' + hashUrl('/knowledge', { topic: k.name }) + '" title="查看「' + esc(k.name) + '」相关题目">' + esc(k.name) + '</a>').join('') + devTagChipsHTML('questions', q.id) + devTagAddHTML('questions', q.id);
    return '<article class="q-card' + (compact ? ' is-compact' : '') + '" data-qid="' + q.id + '" style="' + style + '">' +
      '<div class="q-top"><div class="q-origin">' + origin + '<span class="chip chip-type type-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' + (q.optional ? '<span class="chip chip-soft">选做 ' + esc(q.optional) + '</span>' : '') + '</div>' +
      '<div class="q-top-right">' + starsWithText(q.stars) + pickButton(q) + '</div></div>' +
      '<div class="q-stem rich-text">' + renderStem(q) + '</div>' +
      renderOptions(q) +
      '<div class="q-foot"><div class="q-kws">' + kws + '</div><div class="q-actions">' + ansBtn + detailBtn + '</div></div>' +
      (q.answer ? '<div class="q-answer" hidden></div>' : '') +
      '</article>';
  }

  function questionList(qs, opts) {
    if (!qs.length) return '';
    return '<div class="q-list">' + qs.map(q => questionCard(q, opts)).join('') + '</div>';
  }

  function paperCard(p) {
    const fam = FAMILY_COLOR[p.family] || '#2f5d8a';
    const count = catalogOnly ? p.questionCount : (questionsByPaper.get(p.id) || []).length;
    const avg = catalogOnly ? 0 : paperAvgStars.get(p.id) || 0;
    const tags = (p.tags || []).map(t => '<span>' + esc(t) + '</span>').join('') +
      (catalogOnly ? '' : devTagChipsHTML('papers', p.id) + devTagAddHTML('papers', p.id, 'span'));
    let provs = '';
    if (p.provinces.length <= 5) provs = p.provinces.join('、');
    else provs = p.provinces.slice(0, 4).join('、') + ' 等 ' + p.provinces.length + ' 个省级行政区';
    return '<a class="paper-card" href="#/paper/' + encodeURIComponent(p.id) + '" style="--fam:' + fam + '">' +
      '<div class="paper-card-top"><h3>' + esc(p.shortName) + '</h3><span class="fam-badge">' + esc(p.family) + '</span><span class="chip chip-soft">' + p.year + ' 年</span></div>' +
      '<div class="paper-full-title">' + esc(p.title) + '</div>' +
      '<div class="paper-card-details"><div class="paper-tags">' + tags + '</div><div class="paper-provinces"><b>适用</b> ' + esc(provs) + '</div></div>' +
      '<div class="paper-card-foot"><div class="meta"><span><b>' + count + '</b> 题</span>' +
        (catalogOnly ? '' : '<span class="stars-wrap">' + '<span class="stars">' + starsPlain(Math.round(avg)) + '</span><span class="stars-text">均 ' + avg.toFixed(1) + '</span></span>' + (paperHasFig.has(p.id) ? '<span>含图题</span>' : '')) + '</div><span class="paper-go">' + arrowSvg() + '</span></div>' +
      '</a>';
  }

  /* ---------------------------------------------------------- Toast / 弹层 */
  let toastTimer = null;
  let pdfResultUrl = '';
  let pdfResultData = null;
  let pdfResultSource = null; // 当前 PDF 结果对应的答案来源：{ kind:'compose' } 或 { kind:'paper', pid }
  let pdfViewerEl = null;
  let pdfViewerIdx = 0;
  function showToast(msg) {
    if (!toastRoot) return;
    toastRoot.innerHTML = '<div class="toast">' + esc(msg) + '</div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastRoot.innerHTML = ''; }, 2200);
  }
  function openOverlay(html) {
    closePdfViewer();
    overlayRoot.innerHTML = html;
    document.body.classList.add('modal-open');
  }
  function closeOverlay() {
    closePdfViewer();
    const sf = document.getElementById('pdfSaveFrame');
    if (sf && sf.parentNode) sf.parentNode.removeChild(sf);
    if (overlayRoot.querySelector('.pdf-result') && pdfResultUrl) {
      try { URL.revokeObjectURL(pdfResultUrl); } catch (e) { /* 忽略 */ }
      pdfResultUrl = '';
    }
    pdfResultData = null;
    pdfResultSource = null;
    overlayRoot.innerHTML = '';
    document.body.classList.remove('modal-open');
    document.body.classList.remove('print-mode');
  }
  function dismissOverlay() {
    if (document.body.classList.contains('pdf-transfer')) {
      location.replace(hashUrl(currentPath, {}));
      return;
    }
    closeOverlay();
  }
  function openLightbox(src) {
    openOverlay('<div class="lightbox" data-action="close-modal" role="dialog" aria-modal="true" aria-label="题图放大查看"><button type="button" class="lightbox-close back-button" data-action="close-modal" aria-label="返回题目">返回</button><img src="' + esc(src) + '" alt="题目配图放大"><div class="lightbox-cap">题图 · 点击空白处或按 Esc 关闭</div></div>');
  }

  async function openQuestionModal(id) {
    const q = qById.get(id);
    if (!q) return;
    if (!window[DETAIL_KEY]) await detailReady();
    if (!q.solution && q.hasSolution) await solReady();
    const p = pById.get(q.paperId) || { title: '', shortName: '', year: q.year, id: q.paperId };
    const ch = chapterMap.get(q._ch) || CHAPTERS[CHAPTERS.length - 1];
    const style = '--ch-color:' + ch.color + ';--ch-soft:' + ch.soft + ';';
    const kws = q.keywords.map(k => '<a class="kw" href="' + hashUrl('/knowledge', { topic: k.name }) + '" data-close-on-click>' + esc(k.name) + '</a>').join('') + devTagChipsHTML('questions', q.id) + devTagAddHTML('questions', q.id);
    let answerBlock = '';
    if (q.answer) {
      answerBlock = '<div class="modal-block answer-block"><h4>参考答案</h4><div class="rich-text">' + renderRich(q.answer) + '</div></div>';
    }
    let solutionBlock;
    if (q.solution) {
      solutionBlock = '<div class="modal-block solution-block"><h4>解析</h4><div class="rich-text">' + renderRich(q.solution) + '</div></div>';
    } else if (q.hasSolution) {
      solutionBlock = '<div class="modal-block solution-block"><h4>解析</h4><div class="modal-missing">解析加载失败，请检查网络后重试。</div></div>';
    } else if (q.answer) {
      solutionBlock = '<div class="modal-block solution-block"><h4>解析</h4><div class="modal-missing">当前所据的公开整理资料只收录了本题的参考答案，没有附解析过程。你可以在纸上独立完成推导，再对照答案检查。</div></div>';
    } else {
      solutionBlock = '<div class="modal-block solution-block"><h4>解析</h4><div class="modal-missing">当前所据的公开整理资料只收录了本题题干，没有附参考答案与解析。</div></div>';
    }
    const geoHint = q.keywords.some(k => ['解析几何', '立体几何', '三角函数与解三角形'].includes(k.chapter)) || hasFigure(q)
      ? '<a class="btn btn-ghost btn-sm" href="#/plotter" data-close-on-click>去绘图板画图</a>' : '';
    const html = '<div class="modal-backdrop" data-action="close-modal" role="presentation">' +
      '<div class="qmodal" role="dialog" aria-modal="true" aria-labelledby="qmodalTitle" style="' + style + '">' +
      '<div class="qmodal-head"><div class="q-origin"><a class="chip chip-paper" href="#/paper/' + encodeURIComponent(p.id) + '" data-close-on-click>' + p.year + ' · ' + esc(p.shortName) + '</a><span class="q-no">第 ' + q.no + ' 题' + scoreTag(q) + '</span><span class="chip chip-type type-' + q.type + '" id="qmodalTitle">' + TYPE_LABEL[q.type] + '</span>' + (q.optional ? '<span class="chip chip-soft">选做 ' + esc(q.optional) + '</span>' : '') + '<span class="stars-wrap">' + starsHTML(q.stars, true) + '<span class="stars-text">' + q.stars + '/5</span></span></div>' +
      '<div class="modal-actions">' + pickButton(q) + '<button type="button" class="modal-close-btn back-button" data-action="close-modal" aria-label="返回题目列表">返回</button></div></div>' +
      '<div class="qmodal-body"><div class="q-stem rich-text">' + renderStem(q) + '</div>' + renderOptions(q) + answerBlock + solutionBlock +
      '<div class="modal-foot"><div class="q-kws">' + kws + '</div><div class="modal-links">' + geoHint + '<a class="btn btn-ghost btn-sm" href="#/paper/' + encodeURIComponent(p.id) + '" data-close-on-click>查看本卷全部题目</a></div></div></div></div></div>';
    openOverlay(html);
    const modal = overlayRoot.querySelector('.qmodal');
    if (modal) modal.scrollTop = 0;
  }

  function toggleAnswer(btn) {
    const card = btn.closest('.q-card');
    if (!card) return;
    const q = qById.get(btn.dataset.id);
    const box = card.querySelector('.q-answer');
    if (!q || !box) return;
    if (box.hidden) {
      if (!box.dataset.ready) {
        box.innerHTML = '<span class="ans-label">参考答案</span><div class="ans-body rich-text">' + renderRich(q.answer) + '</div>';
        box.dataset.ready = '1';
      }
      box.hidden = false;
      btn.textContent = '收起答案';
      btn.setAttribute('aria-expanded', 'true');
    } else {
      box.hidden = true;
      btn.textContent = '看答案';
      btn.setAttribute('aria-expanded', 'false');
    }
  }

  /* ---------------------------------------------------------- 组卷：选入试卷 → 生成 PDF */
  function savePicks() {
    try { localStorage.setItem(PICK_KEY, JSON.stringify(picked)); } catch (e) { /* 忽略隐私模式 */ }
  }
  function pickedQuestions() {
    return picked.map(id => qById.get(id)).filter(Boolean);
  }
  function pickButton(q) {
    const i = picked.indexOf(q.id);
    const on = i >= 0;
    const label = on ? '已选 · 第 ' + (i + 1) + ' 题' : '选中组卷';
    const tip = on ? '点击移出组卷' : '选入组卷';
    return '<button type="button" class="pick-btn' + (on ? ' is-active' : '') + '" data-action="toggle-pick" data-id="' + q.id + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + tip + '" title="' + tip + '">' + label + '</button>';
  }
  /* 组卷编号始终跟着 picked 的顺序走：移除/新增一题后，所有卡片上的「第 N 题」一起重排补位 */
  function refreshPickButtons() {
    document.querySelectorAll('.pick-btn').forEach(b => {
      const i = picked.indexOf(b.dataset.id);
      const on = i >= 0;
      b.classList.toggle('is-active', on);
      b.textContent = on ? '已选 · 第 ' + (i + 1) + ' 题' : '选中组卷';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const tip = on ? '点击移出组卷' : '选入组卷';
      b.title = tip;
      b.setAttribute('aria-label', tip);
    });
  }
  function togglePick(id) {
    const i = picked.indexOf(id);
    if (i >= 0) picked.splice(i, 1); else picked.push(id);
    savePicks();
    const on = picked.includes(id);
    refreshPickButtons();
    updatePickBar();
    showToast(on ? '已选入组卷，是你选中的第 ' + picked.length + ' 题' : '已从组卷移除，题号已自动重排');
  }
  function updatePickBar() {
    const bar = document.getElementById('pickBar');
    if (!bar) return;
    bar.hidden = picked.length === 0 || currentPath === '/compose';
    document.body.classList.toggle('pick-bar-visible', !bar.hidden);
    const cnt = bar.querySelector('.pick-count b');
    if (cnt) cnt.textContent = picked.length;
  }
  let composeTitleMemory = null;
  function composeTitle() {
    if (composeTitleMemory !== null) return composeTitleMemory;
    try { return localStorage.getItem(COMPOSE_TITLE_KEY) || ''; } catch (e) { return ''; }
  }
  function setComposeTitle(value) {
    composeTitleMemory = String(value || '').trim().slice(0, 40);
    try { localStorage.setItem(COMPOSE_TITLE_KEY, composeTitleMemory); } catch (e) {}
  }
  // Use stable question IDs in the URL fragment. The receiving browser can rebuild the
  // same sheet locally, even when WeChat and the system browser have separate storage.
  function paperTransferUrl(path, values) {
    const params = new URLSearchParams({ transfer: '1', exam: EXAM });
    Object.keys(values || {}).forEach(key => params.set(key, values[key]));
    const url = new URL(location.href);
    url.hash = path + '?' + params.toString();
    return url.href;
  }
  function composeTransferUrl(mode) {
    return paperTransferUrl('/compose', {
      items: pickedQuestions().map(q => q.id).join(','),
      title: composeTitle(),
      mode: mode === 'answer' ? 'answer' : 'paper'
    });
  }
  function restoreComposeTransfer(params) {
    const ids = (params.get('items') || '').split(',').filter(Boolean);
    const mode = params.get('mode');
    if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !qById.has(id)) ||
        (mode !== 'paper' && mode !== 'answer')) return null;
    const title = (params.get('title') || '').trim().slice(0, 40);
    if (picked.length && (JSON.stringify(picked) !== JSON.stringify(ids) || composeTitle() !== title)) {
      try { localStorage.setItem(PICK_KEY + '.previous', JSON.stringify({ items: picked, title: composeTitle() })); } catch (e) {}
    }
    picked = ids;
    savePicks();
    setComposeTitle(title);
    return mode;
  }
  /* 试卷内题目按用户点选顺序编号；移出后题号顺序补位（见 refreshPickButtons） */
  function sheetGroups() {
    return [{ type: null, items: pickedQuestions().map((q, i) => ({ q: q, no: i + 1 })) }];
  }
  function sheetTotal(groups) { return groups.reduce((s, g) => s + g.items.length, 0); }
  function composeYears() {
    const ys = [...new Set(pickedQuestions().map(q => q.year))].sort();
    if (!ys.length) return '';
    return ys[0] === ys[ys.length - 1] ? ys[0] + ' 年' : ys[0] + '–' + ys[ys.length - 1] + ' 年';
  }
  function stemDigest(q, n) {
    const raw = String(q.stem || '')
      .replace(/\[\[fig:[^\]]+\]\]/g, '[图]')
      .replace(/\[\[pic:[^\]]+\]\]/g, '[式]')
      .replace(/\\\[|\\\]|\\\(|\\\)/g, '')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}\\]/g, '')
      .replace(/\s+/g, ' ').trim();
    return raw.length > n ? raw.slice(0, n) + '……' : raw;
  }
  /* A4 试卷页：题干自带出处前缀（与真题文档一致的「（年份卷别第N题）」） */
  function paperBodyHTML(title, sub, groups) {
    let inner = '<div class="p-head"><h1>' + esc(title) + '</h1>' +
      '<div class="p-sub">' + esc(sub) + '</div>' +
      '<div class="p-note">姓名：＿＿＿＿＿＿　　班级：＿＿＿＿＿＿　　得分：＿＿＿＿＿＿</div></div>';
    groups.forEach(g => {
      inner += g.items.map(it =>
        '<div class="p-q' + (hasFigure(it.q) ? ' p-can-break' : '') + '"><span class="p-no">' + it.no + '.' + scoreEm(it.q) + '</span><div class="p-body rich-text">' + renderStem(it.q) + '</div>' + renderOptions(it.q) + '</div>'
      ).join('');
    });
    return '<div class="print-sheet p-paper">' + inner + '</div>';
  }
  function paperSheetHTML() {
    const groups = sheetGroups();
    return paperBodyHTML(composeTitle() || '数学自组试卷', '选自 ' + composeYears() + '高考真题 · 共 ' + sheetTotal(groups) + ' 题', groups);
  }
  /* 整套试卷：题目按原卷题号排列，卷头用试卷标题 */
  function paperPdfSheetHTML(p, qs) {
    const groups = [{ type: null, items: qs.map(q => ({ q: q, no: q.no })) }];
    const sub = p.year + ' 年 · ' + (p.family || '数学') + ' · 共 ' + qs.length + ' 题';
    const title = p.title || (p.year + ' 年' + (p.shortName || '') + '试卷');
    return paperBodyHTML(title, sub, groups) + answerBodyHTML(title, groups, true);
  }
  /* 整套试卷的答案页：只含参考答案与解析 */
  function paperAnswerSheetHTML(p, qs) {
    const groups = [{ type: null, items: qs.map(q => ({ q: q, no: q.no })) }];
    const title = p.title || (p.year + ' 年' + (p.shortName || '') + '试卷');
    return answerBodyHTML(title, groups, true);
  }
  /* A4 答案页：逐题给出出处、参考答案与解析 */
  function answerBodyHTML(title, groups, markMissingSolution = false) {
    let inner = '<div class="p-head"><h1>' + esc(title) + '</h1><div class="p-sub">参考答案与解析 · 共 ' + sheetTotal(groups) + ' 题</div></div>';
    groups.forEach(g => {
      inner += g.items.map(it => {
        const q = it.q;
        let block = '<div class="p-a"><div class="p-a-head"><span class="p-no">' + it.no + '.' + scoreTag(q) + '</span><span class="p-a-src">' + esc(paperSourceLabel(q)) + '</span><span class="p-chip">' + TYPE_LABEL[q.type] + '</span></div>';
        block += q.answer
          ? '<div class="p-ans"><span class="p-tag">答案</span><div class="p-ans-body rich-text">' + renderRich(q.answer) + '</div></div>'
          : '<div class="p-ans"><span class="p-tag">答案</span><span class="p-missing">资料未收录参考答案</span></div>';
        if (q.solution) block += '<div class="p-sol"><span class="p-tag">解析</span><div class="p-ans-body rich-text">' + renderRich(q.solution) + '</div></div>';
        else if (markMissingSolution) block += '<div class="p-sol"><span class="p-tag">解析</span><span class="p-missing">资料未收录解析</span></div>';
        return block + '</div>';
      }).join('');
    });
    return '<div class="print-sheet p-answer">' + inner + '</div>';
  }
  function answerSheetHTML() {
    return answerBodyHTML(composeTitle() || '数学自组试卷', sheetGroups());
  }
  let printSheetMode = 'paper';
  let exportBusy = false;
  /* 手机 / 平板 / 微信等内置浏览器：window.print() 多数没有反应，不展示「打印」按钮 */
  function isHandheld() {
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger|MQQBrowser|QQ\/|Weibo/i.test(ua)) return true;
    try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 900); } catch (e) { return false; }
  }
  function isInAppBrowser() { return /MicroMessenger|QQ\/|Weibo|Aweme|BytedanceWebview|baiduboxapp|AlipayClient|DingTalk/i.test(navigator.userAgent || ''); }
  async function openPrintStage(mode) {
    if (!picked.length) { showToast('请先在题目卡片上点「选入试卷」'); return; }
    printSheetMode = mode === 'answer' ? 'answer' : 'paper';
    await detailReady();
    if (printSheetMode === 'answer') await solReady();
    const sheet = printSheetMode === 'answer' ? answerSheetHTML() : paperSheetHTML();
    const label = printSheetMode === 'answer' ? '参考答案与解析' : '试卷';
    const handheld = isHandheld();
    document.body.classList.add('print-mode');
    openOverlay('<div class="print-stage" role="dialog" aria-modal="true" aria-label="打印预览">' +
      '<div class="print-toolbar"><span class="pt-label">' + esc(label) + ' · 共 ' + picked.length + ' 题 · A4 排版</span>' +
      '<div class="pt-actions"><button type="button" class="pb-btn pb-go" data-action="compose-print-pdf">导出 PDF 文件</button>' +
      (handheld ? '' : '<button type="button" class="pb-btn pb-ghost" data-action="compose-print">打印</button>') +
      '<button type="button" class="back-button" data-action="close-modal">返回修改</button></div></div>' +
      '<div class="print-tip">' + (handheld
        ? (isInAppBrowser() ? '点「导出 PDF 文件」生成预览，可长按保存图片或复制组卷链接到系统浏览器继续导出。' : '点「导出 PDF 文件」生成 PDF，可使用浏览器下载。')
        : '点「导出 PDF 文件」直接下载 PDF；也可以点「打印」，在打印对话框里把「目标打印机」选为「另存为 PDF」。') + '</div>' +
      sheet + '</div>');
    const stage = overlayRoot.querySelector('.print-stage');
    if (stage) stage.scrollTop = 0;
  }

  /* ---------------------------------------------------- PDF 导出（本地生成文件） */
  function pdfBusyEl(text, sub) {
    let el = document.getElementById('pdfBusy');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pdfBusy';
      el.className = 'pdf-busy';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="pdf-busy-card"><span class="pdf-spinner" aria-hidden="true"></span><b class="pdf-busy-title"></b><span class="pdf-busy-sub"></span></div>';
      document.body.appendChild(el);
    }
    el.hidden = false;
    const t = el.querySelector('.pdf-busy-title'), s = el.querySelector('.pdf-busy-sub');
    if (t && text != null) t.textContent = text;
    if (s && sub != null) s.textContent = sub;
    return el;
  }
  function pdfBusyUpdate(text, sub) { pdfBusyEl(text, sub); }
  function pdfBusyHide() {
    const el = document.getElementById('pdfBusy');
    if (!el) return;
    el.hidden = true;
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  function fmtFileSize(n) {
    if (!n) return '';
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function triggerPdfDownload(url, filename) {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { if (a.parentNode) a.parentNode.removeChild(a); }, 1500);
      return true;
    } catch (e) { return false; }
  }
  /* 全屏查看导出后的页面位图：不依赖新窗口 / blob 链接，微信等内置浏览器里也能用 */
  function pdfPreviews() {
    return (pdfResultData && pdfResultData.previews && pdfResultData.previews.length) ? pdfResultData.previews : [];
  }
  function updatePdfViewer() {
    if (!pdfViewerEl) return;
    const list = pdfPreviews();
    const total = list.length;
    if (!total) return;
    pdfViewerIdx = Math.max(0, Math.min(total - 1, pdfViewerIdx));
    const img = pdfViewerEl.querySelector('.pdf-viewer-img');
    if (img) { img.src = list[pdfViewerIdx]; img.alt = '第 ' + (pdfViewerIdx + 1) + ' 页'; }
    const cap = pdfViewerEl.querySelector('.pdf-viewer-cap');
    if (cap) cap.textContent = '第 ' + (pdfViewerIdx + 1) + ' / ' + total + ' 页';
    const hint = pdfViewerEl.querySelector('.pdf-viewer-hint');
    if (hint) hint.textContent = isHandheld()
      ? '在图片上长按 → 保存到相册（当前第 ' + (pdfViewerIdx + 1) + ' 页）'
      : '第 ' + (pdfViewerIdx + 1) + ' 页 / 共 ' + total + ' 页 · 可用下方按钮翻页，按 Esc 关闭';
    const prev = pdfViewerEl.querySelector('[data-action="pdf-viewer-prev"]');
    const next = pdfViewerEl.querySelector('[data-action="pdf-viewer-next"]');
    if (prev) prev.disabled = pdfViewerIdx <= 0;
    if (next) next.disabled = pdfViewerIdx >= total - 1;
  }
  function openPdfViewer(idx) {
    if (!pdfPreviews().length) return;
    closePdfViewer();
    pdfViewerIdx = Number(idx) || 0;
    pdfViewerEl = document.createElement('div');
    pdfViewerEl.className = 'pdf-viewer';
    pdfViewerEl.setAttribute('data-action', 'pdf-viewer-close');
    pdfViewerEl.setAttribute('role', 'dialog');
    pdfViewerEl.setAttribute('aria-modal', 'true');
    pdfViewerEl.setAttribute('aria-label', 'PDF 页面预览');
    pdfViewerEl.innerHTML =
      '<div class="pdf-viewer-bar"><button type="button" class="pdf-viewer-close back-button" data-action="pdf-viewer-close" aria-label="返回下载界面">返回</button><span class="pdf-viewer-cap"></span><span class="pdf-viewer-gap" aria-hidden="true"></span></div>' +
      '<div class="pdf-viewer-stage"><img class="pdf-viewer-img" src="" alt=""></div>' +
      '<div class="pdf-viewer-foot">' +
        '<div class="pdf-viewer-pager">' +
          '<button type="button" class="pdf-pager-btn" data-action="pdf-viewer-prev">‹ 上一页</button>' +
          '<button type="button" class="pdf-pager-btn" data-action="pdf-viewer-next">下一页 ›</button>' +
        '</div>' +
        '<div class="pdf-viewer-hint"></div>' +
      '</div>';
    document.body.appendChild(pdfViewerEl);
    updatePdfViewer();
  }
  function closePdfViewer() {
    if (pdfViewerEl && pdfViewerEl.parentNode) pdfViewerEl.parentNode.removeChild(pdfViewerEl);
    pdfViewerEl = null;
  }
  function canSharePdf(res) {
    try {
      if (typeof File !== 'function' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
      if (!res || !res.blob) return false;
      return !!navigator.canShare({ files: [new File([res.blob], res.filename, { type: 'application/pdf' })] });
    } catch (e) { return false; }
  }
  async function pdfShareFile() {
    const data = pdfResultData;
    if (!data || !data.blob) { showToast('没有可分享的 PDF 文件，请重新导出'); return; }
    try {
      if (typeof File !== 'function' || typeof navigator.share !== 'function') { showToast('当前浏览器不支持系统分享'); return; }
      const file = new File([data.blob], data.filename, { type: 'application/pdf' });
      if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) { showToast('当前浏览器不支持分享 PDF 文件'); return; }
      await navigator.share({ files: [file], title: data.filename });
      showToast('已调起系统分享');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showToast('没有分享成功，可以改用长按页面图片保存');
    }
  }
  async function copyPdfTransferLink() {
    const field = overlayRoot.querySelector('.pdf-transfer-link textarea');
    if (!field) return;
    const panel = field.closest('.pdf-transfer-link');
    panel.hidden = false;
    const value = field.value;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        showToast('链接已复制，请到系统浏览器地址栏粘贴打开');
        return;
      }
    } catch (e) { /* 微信可能不开放 Clipboard API，尝试原生选择复制。 */ }
    field.focus();
    field.select();
    try { field.setSelectionRange(0, value.length); } catch (e) {}
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (e) {}
    showToast(copied ? '链接已复制，请到系统浏览器地址栏粘贴打开' : '请长按下方链接，全选并复制');
  }
  function showPdfResult(res, url, opts = {}) {
    const inApp = isInAppBrowser();
    const handheld = isHandheld();
    const backLabel = opts.backLabel || '返回组卷页';
    const shareOk = (handheld || inApp) && canSharePdf(res);
    const direct = opts.direct;
    const transferUrl = opts.transferUrl;
    const transferLabel = opts.transferLabel || '复制组卷链接';
    const src = opts.answerSource || null;
    const otherLabel = src && src.answerOnly ? '去下载试卷' : '去下载答案';
    const docLabel = src && src.answerOnly ? '答案' : '试卷';
    const size = res.blob && res.blob.size ? fmtFileSize(res.blob.size) : '';
    pdfResultData = res;
    pdfResultSource = src;
    const imgs = (res.previews || []).map((src, i) =>
      '<figure class="pdf-pv"><button type="button" class="pdf-pv-btn" data-action="pdf-preview" data-idx="' + i + '" aria-label="全屏查看第 ' + (i + 1) + ' 页"><img src="' + src + '" alt="第 ' + (i + 1) + ' 页预览"></button><figcaption>第 ' + (i + 1) + ' / ' + res.pages + ' 页' + (handheld ? ' · 点开后可长按保存' : '') + '</figcaption></figure>'
    ).join('');
    let tip;
    if (inApp) {
      tip = '微信 / QQ 内置浏览器可能无法下载本地 PDF。可点「' + transferLabel + '」，打开手机浏览器并粘贴链接，即可进入下载页。也可点「全屏预览」后长按图片保存到相册' +
        (shareOk ? '，或尝试「分享 / 发送 PDF」' : '') + '。';
    } else if (direct) {
      tip = (src && src.answerOnly)
        ? '点击「' + otherLabel + '」继续下载试卷；也可以在下方预览每一页。'
        : '点击「下载 PDF 文件」保存到本机' + (src ? '，或点「' + otherLabel + '」下载另一份文档' : '') + '；也可以在下方预览每一页。';
    } else if (handheld) {
      tip = 'PDF 已生成。手机上推荐点「全屏预览」后长按页面图片保存到相册' + (shareOk ? '，或用「分享 / 发送 PDF」把文件发到其他应用' : '') + '；还要' + (src && src.answerOnly ? '试卷' : '答案') + '就点「' + otherLabel + '」。';
    } else {
      tip = 'PDF 已开始下载。如果浏览器没有弹出保存框，可点「新窗口打开 / 预览」后另存为 PDF' + (src ? '；还要' + docLabel + '就点「' + otherLabel + '」。' : '。');
    }
    let actions = '';
    if (direct && !inApp && url) {
      if (src && src.answerOnly) {
        // 答案的下载页：主按钮直接带去下载试卷
        actions += '<button type="button" class="btn btn-primary" data-action="pdf-other-doc">' + otherLabel + '</button>';
      } else {
        actions += '<a class="btn btn-primary" href="' + url + '" download="' + esc(res.filename) + '">下载 PDF 文件</a>';
        if (src) actions += '<button type="button" class="btn btn-ink" data-action="pdf-other-doc">' + otherLabel + '</button>';
      }
      if (shareOk) actions += '<button type="button" class="btn btn-ink" data-action="pdf-share">分享 / 发送 PDF</button>';
    } else if (handheld || inApp) {
      if (res.previews && res.previews.length) actions += '<button type="button" class="btn btn-primary" data-action="pdf-preview" data-idx="0">全屏预览 / 长按保存</button>';
      if (inApp && transferUrl) actions += '<button type="button" class="btn btn-ink" data-action="pdf-copy-link">' + esc(transferLabel) + '</button>';
      if (shareOk) actions += '<button type="button" class="btn btn-ink" data-action="pdf-share">分享 / 发送 PDF</button>';
      if (!inApp && url) actions += '<button type="button" class="btn btn-ghost" data-action="pdf-other-doc">' + otherLabel + '</button>';
    } else if (url) {
      actions += '<button type="button" class="btn btn-primary" data-action="pdf-other-doc">' + otherLabel + '</button>' +
                 '<a class="btn btn-ink" href="' + url + '" target="_blank" rel="noopener">新窗口打开 / 预览</a>';
    }
    actions += '<button type="button" class="back-button" data-action="close-modal">' + esc(backLabel) + '</button>';
    openOverlay('<div class="modal-backdrop pdf-result" data-action="close-modal" role="dialog" aria-modal="true" aria-label="PDF 导出完成">' +
      '<div class="pdf-result-panel">' +
        '<div class="pdf-result-head"><div><h3>' + (direct && !inApp ? '试卷下载' : 'PDF 已生成') + '</h3><p class="pdf-result-meta">' + esc(res.filename) + ' · 共 ' + res.pages + ' 页' + (size ? ' · ' + size : '') + '</p></div>' +
        '<button type="button" class="icon-btn pdf-result-close" data-action="close-modal" aria-label="关闭导出结果"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<div class="pdf-result-tip' + (inApp ? ' is-inapp' : '') + '">' + esc(tip) + '</div>' +
        '<div class="pdf-result-actions">' + actions + '</div>' +
        (inApp && transferUrl ? '<div class="pdf-transfer-link" hidden><label class="pdf-transfer-label" for="pdfTransferUrl">复制下方链接，并粘贴到手机浏览器地址栏。</label><textarea id="pdfTransferUrl" rows="3" readonly spellcheck="false">' + esc(transferUrl) + '</textarea></div>' : '') +
        '<div class="pdf-result-pages"><p class="pdf-result-hint">' + (handheld ? '逐页预览（点开可全屏查看，长按图片可保存到相册）' : '逐页预览（点击图片可全屏查看）') + '</p>' + imgs + '</div>' +
      '</div></div>');
  }
  function pdfFileBase(text, fallback) {
    return String(text || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || fallback;
  }
  function showExportError(message, direct) {
    if (!direct) { showToast(message); return; }
    view.innerHTML = '<section class="container empty-state" role="alert"><h3>暂时无法生成 PDF</h3><p>' + esc(message) + '</p>' +
      '<button type="button" class="btn btn-primary" data-action="retry-pdf">重新生成</button> ' +
      '<a class="back-button" href="' + esc(hashUrl(currentPath, {})) + '">返回查看</a></section>';
  }
  async function runPdfExport(job) {
    if (exportBusy) return;
    const trigger = job.trigger || null;
    exportBusy = true;
    pdfBusyEl('正在准备导出…', '第一次下载试卷会有些慢，请耐心等待。请保持页面打开，不要切走或锁屏');
    const btns = Array.from(document.querySelectorAll('[data-action="compose-print-pdf"], [data-action="paper-pdf"]'));
    btns.forEach(b => { b.disabled = true; });
    if (trigger) trigger.disabled = true;
    try {
      await loadModule('pdf');
      const res = await window.ShixiangPDF.exportSheet({
        sheetHTML: job.sheetHTML,
        filename: job.filename,
        onProgress: function (p) {
          if (!p) return;
          if (p.phase === 'render') pdfBusyUpdate('正在渲染第 ' + (p.done || 1) + ' / ' + p.total + ' 页…', '试卷越长耗时越久，请保持页面打开');
          else if (p.phase === 'assemble') pdfBusyUpdate('正在合并 PDF 文件…', '马上就好');
          else if (p.phase === 'lib') pdfBusyUpdate(p.text || '正在加载 PDF 引擎…', '第一次下载试卷会有些慢，请耐心等待。请保持页面打开，不要切走或锁屏');
          else pdfBusyUpdate(p.text || '正在生成 PDF…', '请保持页面打开，不要切走或锁屏');
        }
      });
      pdfBusyHide();
      if (pdfResultUrl) { try { URL.revokeObjectURL(pdfResultUrl); } catch (e) { /* 忽略 */ } pdfResultUrl = ''; }
      let url = '';
      try { url = URL.createObjectURL(res.blob); pdfResultUrl = url; } catch (e) { url = ''; }
      // A local blob URL cannot be reliably handed off from WeChat to another browser.
      if (job.direct && !url && !isInAppBrowser()) throw new Error('无法创建 PDF 下载链接');
      if (!job.direct && url && !isInAppBrowser()) triggerPdfDownload(url, res.filename);
      showPdfResult(res, url, job);
    } catch (err) {
      pdfBusyHide();
      console.error('[PDF 导出失败]', err);
      showExportError('导出失败：' + ((err && err.message) ? err.message : '未知错误') + '。可刷新页面后重试', job.direct);
    } finally {
      exportBusy = false;
      btns.forEach(b => { b.disabled = false; });
      if (trigger) trigger.disabled = false;
    }
  }
  async function runSheetExport(mode = printSheetMode, direct = false) {
    if (exportBusy) return;
    if (!picked.length) { showToast('请先在题目卡片上点「选入试卷」'); return; }
    await detailReady();
    if (mode === 'answer') await solReady();
    const sheet = mode === 'answer' ? answerSheetHTML() : paperSheetHTML();
    const base = pdfFileBase(composeTitle() || '数学自组试卷', '数学自组试卷');
    await runPdfExport({
      direct,
      sheetHTML: sheet,
      filename: base + (mode === 'answer' ? '_参考答案与解析' : '_试卷') + '.pdf',
      backLabel: '返回组卷页',
      transferUrl: composeTransferUrl(mode),
      transferLabel: '复制组卷链接',
      answerSource: { kind: 'compose', answerOnly: mode === 'answer' }
    });
  }
  /* 结果页的「去下载答案 / 去下载试卷」：用同一份组卷或试卷导出另一份文档 */
  async function exportOtherDoc() {
    const src = pdfResultSource;
    if (!src) return;
    if (src.kind === 'compose') await runSheetExport(src.answerOnly ? 'paper' : 'answer', false);
    else if (src.kind === 'paper') await runPaperExport(src.pid, null, false, !src.answerOnly);
  }
  async function runPaperExport(pid, trigger, direct = false, answerOnly = false) {
    if (exportBusy) return;
    const p = pById.get(pid);
    const qs = (questionsByPaper.get(pid) || []).slice().sort((a, b) => a.no - b.no);
    if (!p || !qs.length) { showToast('这套试卷暂时没有可下载的题目'); return; }
    const base = pdfFileBase(p.title || (p.year + ' 年' + (p.shortName || '数学') + '试卷'), '数学试卷');
    await detailReady();
    await solReady();
    await runPdfExport({
      direct,
      sheetHTML: answerOnly ? paperAnswerSheetHTML(p, qs) : paperPdfSheetHTML(p, qs),
      filename: base + (answerOnly ? '_参考答案与解析.pdf' : '_含答案与解析.pdf'),
      backLabel: '返回试卷页',
      transferUrl: paperTransferUrl('/paper/' + encodeURIComponent(pid)),
      transferLabel: '复制试卷链接',
      answerSource: { kind: 'paper', pid: pid, answerOnly: answerOnly },
      trigger: trigger
    });
  }
  function renderCompose() {
    const qs = pickedQuestions();
    if (!qs.length) {
      return '<section class="compose-wrap"><div class="compose-empty"><h2>试卷还是空的</h2><p>在题目卡片右上角点「选入试卷」（列表加勾图标），把想练的题先加进来；题目详情弹层里也可以添加。</p><a class="btn btn-primary" href="#/papers">去挑题</a></div></section>';
    }
    const groups = sheetGroups();
    let list = '';
    list += groups[0].items.map(function (it, idx) {
      const first = idx === 0, last = idx === groups[0].items.length - 1;
      return '<div class="cp-row"><span class="cp-no">' + it.no + '.' + scoreTag(it.q) + '</span>' +
        '<div class="cp-main"><span class="cp-src">' + esc(paperSourceLabel(it.q)) + '</span><span class="cp-digest">' + esc(stemDigest(it.q, 76)) + '</span></div>' +
        '<div class="cp-ops"><button type="button" class="cp-move" data-action="pick-up" data-id="' + it.q.id + '" aria-label="上移一位"' + (first ? ' disabled title="已是第一题"' : ' title="上移一位"') + '>↑</button>' +
        '<button type="button" class="cp-move" data-action="pick-down" data-id="' + it.q.id + '" aria-label="下移一位"' + (last ? ' disabled title="已是最后一题"' : ' title="下移一位"') + '>↓</button></div>' +
        '<button type="button" class="cp-remove" data-action="pick-remove" data-id="' + it.q.id + '" aria-label="移出试卷">移除</button></div>';
    }).join('');
    return '<section class="compose-wrap"><div class="view-enter">' +
      '<header class="cp-head"><h1>组卷</h1><p>试卷题目按你点「选入试卷」的先后顺序编号，移出某题后后面的题号自动补位重排；每道题标注真题出处。可先生成试卷与答案两份 A4 文档，再导出 PDF。</p></header>' +
      '<div class="cp-title-row"><label for="composeTitle">试卷标题</label><input id="composeTitle" type="text" maxlength="40" value="' + esc(composeTitle()) + '" placeholder="数学自组试卷"></div>' +
      '<div class="cp-toolbar"><span class="cp-total">共 <b>' + sheetTotal(groups) + '</b> 题</span>' +
      '<div class="cp-actions"><button type="button" class="btn btn-primary" data-action="open-print" data-mode="paper">生成试卷 PDF</button>' +
      '<button type="button" class="btn btn-ink" data-action="open-print" data-mode="answer">生成答案 PDF</button>' +
      '<button type="button" class="btn btn-ghost" data-action="pick-clear">清空全部</button></div></div>' +
      '<div class="cp-list">' + list + '</div>' +
      '<div class="cp-tip">点「生成试卷 PDF / 生成答案 PDF」先看排版预览。' + (isInAppBrowser() ? '导出后可全屏预览、长按保存图片，或复制组卷链接到系统浏览器继续导出。' : '确认无误后点「导出 PDF 文件」即可在浏览器本地下载 PDF；电脑浏览器也可点「打印」，在打印对话框里选「另存为 PDF」。') + '</div>' +
      '</div></section>';
  }
  function initCompose() {
    const input = document.getElementById('composeTitle');
    if (input) input.addEventListener('change', () => {
      setComposeTitle(input.value);
    });
  }

  /* ---------------------------------------------------------- 搜索索引 */
  function latexSearchText(s) {
    let t = String(s || '');
    for (let i = 0; i < 3; i++) {
      const n = t.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
        .replace(/\\sqrt(?:\[[^\]]*\])?\{([^{}]*)\}/g, 'sqrt($1)');
      if (n === t) break;
      t = n;
    }
    return t
      .replace(/\\leqslant|\\leq\b|\\le\b/g, '<=')
      .replace(/\\geqslant|\\geq\b|\\ge\b/g, '>=')
      .replace(/\\neq|\\ne\b/g, '!=')
      .replace(/\\times|\\cdot/g, '*')
      .replace(/\\pi\b/g, 'pi')
      .replace(/\\left|\\right|\\,|\\;|\\!|\\quad|\\qquad/g, ' ');
  }
  function compactSearch(s) {
    return latexSearchText(s).toLowerCase()
      .replace(/²/g, '^2').replace(/³/g, '^3')
      .replace(/[\\^_{}()\s\[\]]/g, '');
  }
  function stripSearchTokens(s) {
    return String(s || '').replace(/\[\[(?:fig|pic):[^\]]+\]\]/g, ' ');
  }
  let searchIndexReady = false;
  function buildSearchIndex() {
    if (searchIndexReady) return;
    searchIndexReady = true;
    Q.forEach(q => {
      const p = pById.get(q.paperId) || { title: '', shortName: '', year: q.year };
      const kw = q.keywords.map(k => k.name).join(' ');
      const title = p.title + ' ' + p.shortName + ' ' + p.year + ' ' + (p.tags || []).join(' ') + (EXAM_IS_ZK ? ' 四川' : '');
      const stemTxt = stripSearchTokens(q.stem);
      const opts = q.options.map(o => o.label + ' ' + stripSearchTokens(o.content)).join(' ');
      const body = stemTxt + ' ' + opts;
      q._idx = {
        kwRaw: normSpace(kw), kwC: compactSearch(kw),
        titleRaw: normSpace(title), titleC: compactSearch(title),
        stemRaw: normSpace(stemTxt), stemC: compactSearch(stemTxt),
        optRaw: normSpace(opts), optC: compactSearch(opts),
        bodyRaw: normSpace(title + ' ' + body), bodyC: compactSearch(title + ' ' + body)
      };
    });
  }

  function runSearch(query, scope, sort, yearFilter, typeFilter) {
    buildSearchIndex();
    const qn = normSpace(query);
    const rawTokens = qn.split(' ').filter(Boolean);
    if (!rawTokens.length) return { items: [], ms: 0, tokens: [] };
    /* 每个查询词可带一个规范别名（中考旧标签名 → 规范名），两者任一命中即算该词命中 */
    const tokens = rawTokens.map(t => {
      const alias = EXAM_IS_ZK ? (ZK_TAG_ALIAS[t] || '') : '';
      return { raw: t, c: compactSearch(t), alias: alias && alias !== t ? alias : '', aliasC: alias ? compactSearch(alias) : '' };
    });
    const t0 = performance.now();
    const out = [];
    for (const q of Q) {
      if (yearFilter && yearFilter !== 'all' && String(q.year) !== String(yearFilter)) continue;
      if (typeFilter && typeFilter !== 'all' && q.type !== typeFilter) continue;
      const ix = q._idx;
      const devHay = devSearchHay(q);
      let ok = true, score = 0, matchedAny = false;
      for (const tk of tokens) {
        const alts = tk.alias ? [{ raw: tk.raw, c: tk.c }, { raw: tk.alias, c: tk.aliasC }] : [{ raw: tk.raw, c: tk.c }];
        let hit = false, best = 0;
        for (const a of alts) {
          const inDev = !!devHay && (devHay.includes(a.raw.toLowerCase()) || (!!a.c && devHay.includes(a.c)));
          const inKw = (scope !== 'body') && (ix.kwRaw.includes(a.raw) || (!!a.c && ix.kwC.includes(a.c)) || inDev);
          const inBody = (scope !== 'keyword') && (ix.bodyRaw.includes(a.raw) || (!!a.c && ix.bodyC.includes(a.c)));
          if (!inKw && !inBody) continue;
          let sc = 0;
          if (inKw) sc += 14;
          if (inKw && ix.kwRaw === a.raw) sc += 8;
          if (scope !== 'keyword') {
            if (ix.titleRaw.includes(a.raw) || (!!a.c && ix.titleC.includes(a.c))) sc += 7;
            if (ix.stemRaw.includes(a.raw) || (!!a.c && ix.stemC.includes(a.c))) sc += 4;
            if (ix.optRaw.includes(a.raw) || (!!a.c && ix.optC.includes(a.c))) sc += 2;
          }
          hit = true;
          if (sc > best) best = sc;
        }
        if (!hit) { ok = false; break; }
        matchedAny = true;
        score += best;
      }
      if (!ok || !matchedAny) continue;
      out.push({ q, score });
    }
    const ms = Math.max(1, Math.round((performance.now() - t0) * 10) / 10);
    if (sort === 'stars-asc') out.sort((a, b) => a.q.stars - b.q.stars || b.q.year - a.q.year || a.q.no - b.q.no);
    else if (sort === 'stars-desc') out.sort((a, b) => b.q.stars - a.q.stars || b.q.year - a.q.year || a.q.no - b.q.no);
    else if (sort === 'year-desc') out.sort((a, b) => b.q.year - a.q.year || b.q.stars - a.q.stars || a.q.no - b.q.no);
    else if (sort === 'year-asc') out.sort((a, b) => a.q.year - b.q.year || a.q.stars - b.q.stars || a.q.no - b.q.no);
    else out.sort((a, b) => b.score - a.score || b.q.year - a.q.year || a.q.no - b.q.no);
    return { items: out, ms, tokens };
  }

  /* ====================================================================== 题库入口 */
  /* 注意：本组函数可能在文件顶部（其他 const 初始化之前）被调用，只能依赖函数声明与 window/DOM */
  function gateMeta(which) {
    if (which === 'zhongkao') return { key: 'zhongkao', name: '中考数学', sub: '四川中考 · 原卷档案', accent: '#3f7a63', soft: '#e0eee7',
      descMain: '2013—2025 年四川各地中考数学真题，支持按知识点、试卷、关键词检索',
      descTail: '' };
    var gb = window.MATHBANK, gmeta = gb && gb.meta;
    var gyr = (gmeta && gmeta.years && gmeta.years.length >= 2) ? (gmeta.years[0] + '—' + gmeta.years[gmeta.years.length - 1]) : '2016—2026';
    return { key: 'gaokao', name: '高考数学', sub: '全国高考 · 真题档案', accent: '#ec6b38', soft: '#fbe3dc',
      descMain: gyr + ' 年全国高考数学真题（全国卷、新高考卷、自主命题卷与上海春季卷）',
      descTail: '，按知识点、试卷、关键词检索，含难度星级与参考解析' };
  }
  function gateStats(which) {
    const b = which === 'zhongkao' ? window.MATHBANK_ZK : window.MATHBANK;
    if (!b) return { papers: catalogs[which].meta.paperCount, qs: catalogs[which].meta.questionCount };
    return { papers: b.papers.length, qs: b.questions.length };
  }
  function examGateHTML() {
    const currentKey = window.__EXAM;
    function card(which) {
      const cfg = gateMeta(which);
      const st = gateStats(which);
      const glyph = which === 'zhongkao' ? '◉' : '★';
      const stats = '<div class="gate-stats"><b>' + fmt(st.papers) + '</b><span>套试卷</span><i></i><b>' + fmt(st.qs) + '</b><span>道题目</span></div>';
      const cur = currentKey === which ? '<span class="gate-current">✓ 当前使用中</span>' : '';
      return '<button type="button" class="gate-card' + (currentKey === which ? ' is-current' : '') + '" data-exam="' + which + '" style="--g:' + cfg.accent + ';--g-soft:' + cfg.soft + '">' +
        '<span class="gate-glyph" aria-hidden="true">' + glyph + '</span>' +
        '<h2>' + cfg.name + '</h2><div class="gate-sub">' + cfg.sub + '</div>' +
        '<p>' + cfg.descMain + '<span class="gate-desc-tail">' + cfg.descTail + '</span>。</p>' + stats + cur +
        '<span class="gate-cta">进入' + cfg.name + '题库 →</span></button>';
    }
    return '<div class="exam-gate"><div class="gate-inner">' +
      '<div class="gate-brand"><span aria-hidden="true">✦</span>鹤光拾星</div>' +
      accountLinks() + '<h1>选择题库，开始找题</h1>' +
      '<p class="gate-lead">中考与高考两个题库相互独立，页面结构、交互与功能完全一致；选择会记住，下次进入不再询问。</p>' +
      '<div class="gate-cards">' + card('zhongkao') + card('gaokao') + '</div>' +
      '<div class="gate-foot">进入后也可随时点击页头「高考 / 中考」角标返回本页切换。</div>' +
      '</div></div>';
  }
  function bindExamGate(choose) {
    view.querySelectorAll('.gate-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const exam = btn.dataset.exam;
        try { localStorage.setItem('shixiang.exam.v1', exam); } catch {}
        if (parseHash().path !== '/') history.replaceState(null, '', '#/');
        if (choose) choose(exam);
        else if (exam === EXAM) handleRoute();
        else location.reload();
      });
    });
  }

  async function injectGateBank(progress, retry, onBytes) {
    const key = EXAM_IS_ZK ? 'MATHBANK_ZK' : 'MATHBANK';
    if (window[key]) return window[key];
    const job = startBankFetch(EXAM, retry);
    if (onBytes) {
      job.subs.add(onBytes);
      if (job.bytes) onBytes(job.bytes);
    }
    try {
      return await job.promise;
    } finally {
      if (onBytes) job.subs.delete(onBytes);
    }
  }

  var bankModulesJob = null;
  function afterBankModulesReady() {
    if (bankModulesJob) return;
    bankModulesJob = Promise.allSettled(bankModules(EXAM)).then(() => {
      if (!window.katex || !window.__mathPending) return;
      window.__mathPending = false;
      try { mathCache.clear(); richCache.clear(); normCache.clear(); } catch (e) {}
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
      if (!typing && !exportBusy && !document.body.classList.contains('pdf-transfer')) {
        try { handleRoute(); } catch (e) {}
      }
    });
  }

  async function startBank() {
    const transfer = document.body.classList.contains('pdf-transfer');
    const label = transfer ? '正在准备试卷下载' : '正在读取' + gateMeta(EXAM).name + '题库';
    const progress = document.createElement('div');
    progress.className = 'bank-progress';
    progress.innerHTML = '<div class="bank-bar-row"><div class="bank-bar" role="progressbar" aria-label="题库加载进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="bankBarFill"></i></div><span id="bankPct" aria-hidden="true">0%</span></div>' +
      '<span id="bankStatus" role="status"></span> <span id="bankBytes"></span> ' +
      '<button type="button" class="btn btn-primary" id="bankRetry" hidden>重新加载</button>';
    const notice = progress.querySelector('#bankStatus');
    const bytes = progress.querySelector('#bankBytes');
    const retry = progress.querySelector('#bankRetry');
    const barFill = progress.querySelector('#bankBarFill');
    const barEl = progress.querySelector('.bank-bar');
    const pctEl = progress.querySelector('#bankPct');
    // 首次进入时的加载进度：题库文件解压后的总字节数（更新 data/bank.js / data/bank_zk.js 后需同步修改）
    const totalBytes = (EXAM_IS_ZK ? 405762 : 927449);
    function setPct(pct) {
      pct = Math.max(0, Math.min(100, Math.round(pct)));
      if (barFill) barFill.style.width = pct + '%';
      if (pctEl) pctEl.textContent = pct + '%';
      if (barEl) barEl.setAttribute('aria-valuenow', String(pct));
    }
    let failed = false, retrying = false;
    function showCatalog() {
      const {path, params, frag} = parseHash();
      const home = path === '/';
      const listing = home || path === '/papers';
      const title = transfer ? '试卷下载' : gateMeta(EXAM).name;
      view.innerHTML = '<section class="hero bank-start"><div class="container hero-inner"><div class="hero-copy">' +
        accountLinks() + (home ? homeIntro(META.paperCount, META.questionCount) : '<h1>' + title + '</h1>') +
        '<div id="progressSlot"></div>' +
        (transfer ? '' : '<a href="#/exam" class="btn btn-soft" id="bankBack">切换题库</a>') +
        (home ? homeHotLinks() : '') + '</div></div></section>' + (listing ? renderPapers(params, path) : '');
      byId('progressSlot').appendChild(progress);
      notice.textContent = failed ? '加载未完成，请检查网络后重试。' :
        home ? '可以先搜索或浏览试卷，题目正在加载。' :
        path.startsWith('/paper/') && !transfer ? '正在打开试卷…' : label + '…';
      if (!transfer) byId('bankBack').onclick = e => {
        e.preventDefault();
        history.replaceState(null, '', '#/exam');
        location.reload();
      };
      if (home) {
        byId('heroSearch').onsubmit = e => {
          e.preventDefault();
          const q = byId('heroSearchInput').value.trim();
          if (q) location.hash = hashUrl('/knowledge', { q });
        };
      }
      if (listing) {
        initPapers(params, path);
        const reset = view.querySelector('[data-action="reset-papers"]');
        if (reset) reset.onclick = () => { location.hash = paperArchiveUrl(path, {}); };
      }
      if (frag === 'homePapers' && home) byId('homePapers').scrollIntoView();
      else window.scrollTo(0, 0);
    }
    showCatalog();
    window.addEventListener('hashchange', showCatalog);
    for (;;) {
      retry.hidden = true;
      bytes.textContent = '';
      setPct(0);
      let bank = null;
      try {
        // 只等题库本身：公式(KaTeX)、标签、分值模块随后补齐，不挡首屏
        bank = await injectGateBank(bytes, retrying, function (got) {
          if (totalBytes > 0) setPct(Math.min(99, got / totalBytes * 100));
        });
      } catch (e) {
        bank = null;
      }
      if (bank) {
        setPct(100);
        window.removeEventListener('hashchange', showCatalog);
        try { if (window.__bgmWake) window.__bgmWake(); } catch (e) {}
        afterBankModulesReady();
        detailReady();           // 正文后台拉取，进题目页时多半已就绪
        return bank;
      }
      failed = retrying = true;
      notice.textContent = '加载未完成，请检查网络后重试。';
      retry.hidden = false;
      await new Promise(resolve => { retry.onclick = resolve; });
      failed = false;
      notice.textContent = label + '…';
    }
  }

  function homeIntro(papers, count) {
    return '<div class="eyebrow light">' + EXAM_EYEBROW + '</div>' +
      '<h1>在一千道题里，<br>找到属于你的<em>那颗星</em>。</h1>' +
      '<p class="hero-sub">把 <strong>' + fmt(papers) + ' 套真题</strong>、<strong>' + fmt(count) + ' 道题目</strong>按知识点重新编排。按模块找题、按试卷刷题，或者直接搜关键词与公式——每道题都标了 <strong>1—5 颗星</strong>的难度参考。</p>' +
      '<form class="hero-search" id="heroSearch" role="search" autocomplete="off"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" id="heroSearchInput" placeholder="搜关键词、题目文字或公式…" aria-label="搜索题目"><button type="submit" class="btn btn-primary">搜题</button></form>';
  }
  function homeHotLinks() {
    return '<div class="hero-hot"><span>热门：</span>' + HOT_TERMS.slice(0, 6).map(t => '<a href="' + hashUrl('/knowledge', { q: t }) + '">' + esc(t) + '</a>').join('') + '</div>';
  }

  /* ====================================================================== 首页 */
  function renderConstellation() {
    const W = 480, H = 430, cx = 240, cy = 215, R = 152;
    const step = 360 / Math.max(1, CHAPTERS.length);
    const nodes = CHAPTERS.map((c, i) => {
      const ang = (-90 + i * step) * Math.PI / 180;
      const x = cx + R * Math.cos(ang);
      const y = cy + R * Math.sin(ang);
      return { c, x, y, i };
    });
    const maxCount = Math.max(...CHAPTERS.map(c => (chapterStats.get(c.id) || {}).count || 0));
    let svg = '<svg class="constellation" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (EXAM_IS_ZK ? '初中知识模块星图' : CHAPTERS.length + '大知识模块星图') + '">';
    svg += '<defs><radialGradient id="cg" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#f3c46c" stop-opacity=".28"/><stop offset="100%" stop-color="#f3c46c" stop-opacity="0"/></radialGradient></defs>';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="176" fill="url(#cg)"/>';
    svg += '<circle class="orbit" cx="' + cx + '" cy="' + cy + '" r="' + R + '"/>';
    svg += '<circle class="orbit dash" cx="' + cx + '" cy="' + cy + '" r="108"/>';
    svg += '<circle class="orbit" cx="' + cx + '" cy="' + cy + '" r="64"/>';
    // 背景小星
    const stars = [[54, 62], [402, 54], [424, 330], [38, 322], [188, 20], [310, 404], [140, 396], [392, 142], [74, 170], [342, 240]];
    stars.forEach((s, i) => { svg += '<circle class="twinkle-star" cx="' + s[0] + '" cy="' + s[1] + '" r="' + (i % 3 === 0 ? 2.1 : 1.4) + '" style="animation-delay:' + (i * .45) + 's"/>'; });
    // 星图连线（隔一个节点相连）
    nodes.forEach((n, i) => {
      const m = nodes[(i + 2) % nodes.length];
      svg += '<line class="link" x1="' + n.x.toFixed(1) + '" y1="' + n.y.toFixed(1) + '" x2="' + m.x.toFixed(1) + '" y2="' + m.y.toFixed(1) + '"/>';
    });
    nodes.forEach(n => { svg += '<line class="spoke" x1="' + cx + '" y1="' + cy + '" x2="' + n.x.toFixed(1) + '" y2="' + n.y.toFixed(1) + '"/>'; });
    // 中心
    svg += '<circle class="center-ring" cx="' + cx + '" cy="' + cy + '" r="57"/>';
    svg += '<text class="center-title" x="' + cx + '" y="' + (cy + 2) + '">' + fmt(Q.length) + '</text>';
    svg += '<text class="center-sub" x="' + cx + '" y="' + (cy + 24) + '">道真题 · ' + years.length + ' 年</text>';
    // 节点
    nodes.forEach(n => {
      const st = chapterStats.get(n.c.id) || { count: 0 };
      const r = 7.5 + 5 * (maxCount ? st.count / maxCount : 0);
      const href = '#/knowledge?chapter=' + encodeURIComponent(n.c.id);
      // 标签沿半径方向放在节点外侧，按方位决定左右对齐与上下顺序，避免压住节点
      const ang = (-90 + n.i * step) * Math.PI / 180;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const dist = r + 14;
      const ax = n.x + ux * dist, ay = n.y + uy * dist;
      let anchor = 'middle', lx = ax, ly, lyCount;
      if (ux > 0.35) anchor = 'start';
      else if (ux < -0.35) anchor = 'end';
      if (uy < -0.35) { ly = ay - 13; lyCount = ay - 1; }
      else if (uy > 0.35) { ly = ay + 7; lyCount = ay + 20; }
      else { ly = ay + 4; lyCount = ay + 17; }
      svg += '<a class="node" href="' + href + '" style="--ch:' + n.c.color + '"><title>' + esc(n.c.id) + '：' + st.count + ' 道题</title>' +
        '<circle class="halo" cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + (r + 8).toFixed(1) + '"/>' +
        '<circle class="core" cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + r.toFixed(1) + '"/>' +
        '<text class="node-label" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(n.c.short) + '</text>' +
        '<text class="node-count" x="' + lx.toFixed(1) + '" y="' + lyCount.toFixed(1) + '" text-anchor="' + anchor + '">' + st.count + '</text></a>';
    });
    svg += '</svg>';
    return svg;
  }

  function renderHome(params) {
    if (emptyZk) {
      return '<section class="page-head"><div class="container"><h1>四川中考数学真题库</h1>' +
        '<p class="lead">中考题库正在逐题重建，当前收录 0 套试卷、0 道题目。</p>' +
        '<a class="btn btn-primary" href="#/about">查看题库说明</a></div></section>' +
        renderPapers(params, '/');
    }
    const formulaWords = EXAM_IS_ZK ? ['圆', '全等三角形', '平行四边形'] : ['基本不等式', '导数', '圆锥曲线'];
    const formulaHint = '<div class="hero-formula-hint"><span class="hint-label">公式示例</span>' +
      formulaWords.map(w => '<span class="hint-word">' + esc(w) + '</span>').join('<i>·</i>') + '</div>';
    const html = '<section class="hero"><div class="container hero-inner">' +
      '<div class="hero-copy">' + accountLinks() +
      homeIntro(META.paperCount, Q.length) +
      formulaHint +
      homeHotLinks() +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><b>' + fmt(Q.length) + '</b><span>道真题</span></div>' +
      '<div class="hero-stat"><b>' + META.paperCount + '</b><span>套试卷</span></div>' +
      '<div class="hero-stat"><b>' + META.provinceCount + '</b><span>个省级行政区</span></div>' +
      '<div class="hero-stat"><b>' + years.length + '</b><span>个年份</span></div>' +
      '</div></div>' +
      '<div class="constellation-wrap">' + renderConstellation() + '<div class="hero-note"><i></i>点击星点，进入对应知识模块</div></div>' +
      '</div></section>' +
      renderPapers(params, '/');
    return html;
  }

  function chapterCard(c, attrs) {
    const st = chapterStats.get(c.id) || { count: 0, avg: 0, topics: [] };
    const top = (topicsByChapter.get(c.id) || []).slice(0, 2).map(t => '<span>' + esc(t.name) + '</span>').join('');
    return '<a class="chapter-card" ' + attrs + ' style="--ch:' + c.color + ';--ch-soft:' + c.soft + '">' +
      '<div class="chapter-top"><span class="chapter-glyph" aria-hidden="true">' + c.glyph + '</span><h3>' + esc(c.id) + '</h3><span class="chapter-count"><b>' + fmt(st.count) + '</b><span>道题</span></span></div>' +
      '<div class="chapter-book">' + booksOf(c).map(b => '<span class="book-chip">' + esc(b) + '</span>').join('') + '</div>' +
      '<div class="chapter-desc">' + esc(c.desc) + '</div>' +
      '<div class="chapter-foot"><div class="chapter-topics">' + top + '</div><span class="chapter-arrow">' + arrowSvg() + '</span></div></a>';
  }

  function renderTopicCard(t, ch, attrs) {
    const unit = EXAM_IS_ZK ? zkUnitByTopic.get(t.name) : null;
    const gradeAttr = unit ? ' data-grade="' + unit.grade + '" data-unit="' + unit.id + '"' : '';
    return '<a class="topic-card"' + gradeAttr + ' ' + attrs + ' style="--ch:' + ch.color + ';--ch-soft:' + ch.soft + '">' +
      '<h3>' + esc(t.name) + '<span>' + fmt(t.count) + ' 题</span></h3>' +
      '<div class="topic-meta"><span class="stars">' + starsPlain(Math.round(t.avg)) + '</span><span>均 ' + t.avg.toFixed(1) + ' 星</span><span class="topic-years">' + t.yMin + (t.yMax !== t.yMin ? '—' + t.yMax : '') + '</span><span>' + t.papers.size + ' 套试卷</span></div></a>';
  }

  const zkUnitQuestions = new Map(ZK_GRADE_UNITS.map(unit => [unit.id, new Set()]));
  if (EXAM_IS_ZK) {
    Q.forEach(q => q.keywords.forEach(k => {
      const unit = zkUnitByTopic.get(k.name);
      if (unit) zkUnitQuestions.get(unit.id).add(q.id);
    }));
  }

  function renderZkGradeNav(grade, opened) {
    const options = [{ grade: '', label: '全部年级' }, ...ZK_GRADES];
    return '<nav class="zk-grade-nav" aria-label="按年级找题">' + options.map(g => {
      const selected = (grade || '') === g.grade;
      const label = g.grade ? g.label.split('（')[0] : g.label;
      return '<a href="' + hashUrl('/knowledge', { grade: g.grade, open: g.grade ? opened.join(',') : '' }) + '"' + (selected ? ' aria-current="page"' : '') + '>' + label + '</a>';
    }).join('') + '</nav>';
  }

  /* 模块与知识点使用下拉导航，保留直接跳转与本模块全部题目入口。 */
  function renderKnowledgeNavigation(chapter, topic) {
    if (!chapter) return '';
    const moduleOpts = ['<option value="">全部知识模块</option>'].concat(CHAPTERS.map(c => {
      const st = chapterStats.get(c.id) || { count: 0 };
      return '<option value="' + esc(c.id) + '"' + (chapter === c.id ? ' selected' : '') + '>' + esc(c.id) + '（' + fmt(st.count) + '）</option>';
    })).join('');
    const topicOpts = ['<option value="">浏览本模块知识点</option>', '<option value="__all"' + (topic === '__all' ? ' selected' : '') + '>本模块全部题目</option>'].concat((topicsByChapter.get(chapter) || []).map(t =>
      '<option value="' + esc(t.name) + '"' + (topic === t.name ? ' selected' : '') + '>' + esc(t.name) + '（' + fmt(t.count) + '）</option>'
    )).join('');
    return '<div class="k-compact-nav" aria-label="知识点导航"><select class="select" id="kChapterSelect" aria-label="选择知识模块">' + moduleOpts + '</select><select class="select" id="kTopicSelect" aria-label="选择知识点">' + topicOpts + '</select></div>';
  }

  function filterQuestions(qs, yearFilter, typeFilter, sort) {
    let arr = qs.slice();
    if (yearFilter && yearFilter !== 'all') arr = arr.filter(q => String(q.year) === String(yearFilter));
    if (typeFilter && typeFilter !== 'all') arr = arr.filter(q => q.type === typeFilter);
    if (sort === 'stars-desc') arr.sort((a, b) => b.stars - a.stars || b.year - a.year || a.no - b.no);
    else if (sort === 'stars-asc') arr.sort((a, b) => a.stars - b.stars || b.year - a.year || a.no - b.no);
    else if (sort === 'year-asc') arr.sort((a, b) => a.year - b.year || a.no - b.no || paperRank(pById.get(a.paperId) || {}) - paperRank(pById.get(b.paperId) || {}));
    else arr.sort((a, b) => b.year - a.year || paperRank(pById.get(b.paperId) || {}) - paperRank(pById.get(a.paperId) || {}) || a.no - b.no);
    return arr;
  }


  // 跨册模块在每一册都有独立的位置。展开顺序只用于返回，展示顺序始终由教材决定。
  const knowledgeBlocks = new Map();
  BOOKS.forEach((book, bookIndex) => {
    CHAPTERS.forEach((chapter, chapterIndex) => {
      if (booksOf(chapter).includes(book.id)) {
        knowledgeBlocks.set('b' + bookIndex + 'c' + chapterIndex, { chapter: chapter.id, book: book.id });
      }
    });
  });
  if (EXAM_IS_ZK) {
    ZK_GRADE_UNITS.forEach(unit => knowledgeBlocks.set(unit.id, { grade: unit.grade, unit: unit.id }));
  }

  function knowledgeParams(opened, topic) {
    const current = knowledgeBlocks.get(opened[opened.length - 1]);
    return { ...current, open: opened.slice(0, -1).join(','), topic };
  }

  function knowledgeUrl(opened, topic) {
    return hashUrl('/knowledge', knowledgeParams(opened, topic));
  }

  function knowledgeState(params) {
    let topic = params.get('topic') || '';
    let chapter = params.get('chapter');
    if (topic && topic !== '__all') {
      const info = topicStats.get(topic);
      if (info) chapter = info.chapter;
      else topic = '';
    }
    const unit = EXAM_IS_ZK && !params.has('book') &&
      (topic ? zkUnitByTopic.get(topic) : ZK_GRADE_UNITS.find(u => u.id === params.get('unit')));
    const matches = [...knowledgeBlocks].filter(([, block]) => block.chapter && block.chapter === chapter);
    const match = matches.find(([, block]) => block.book === params.get('book')) || matches[0];
    const active = unit ? unit.id : match?.[0];
    const opened = [...new Set((params.get('open') || '').split(',').filter(key => knowledgeBlocks.has(key) && key !== active))];
    if (active) opened.push(active);
    return { active, opened, topic: active ? topic : '', grade: unit?.grade || Number(params.get('grade')) };
  }

  function renderTopicQuestions(params, chapter, topic, opened) {
    const yearFilter = params.get('year') || 'all';
    const typeFilter = params.get('type') || 'all';
    const sort = params.get('sort') || 'year-desc';
    let main = '';
    const baseQs = topic === '__all' ? chapterBrowseQs(chapter) : Q.filter(q => q.keywords.some(k => k.name === topic));
    const filtered = filterQuestions(baseQs, yearFilter, typeFilter, sort);
    const avg = baseQs.length ? baseQs.reduce((s, q) => s + q.stars, 0) / baseQs.length : 0;
    const yearOpts = ['<option value="all">全部年份</option>'].concat(years.slice().reverse().map(y => '<option value="' + y + '"' + (String(yearFilter) === String(y) ? ' selected' : '') + '>' + y + ' 年</option>')).join('');
    const typeOpts = [['all', '全部题型'], ['single', '单选题'], ['multiple', '多选题'], ['fill', '填空题'], ['solve', '解答题']].map(([v, l]) => '<option value="' + v + '"' + (typeFilter === v ? ' selected' : '') + '>' + l + '</option>').join('');
    const sortOpts = [['year-desc', '最新年份优先'], ['stars-desc', '难度从高到低'], ['stars-asc', '难度从低到高'], ['year-asc', '最早年份优先']].map(([v, l]) => '<option value="' + v + '"' + (sort === v ? ' selected' : '') + '>' + l + '</option>').join('');
    const limit = Math.max(6, parseInt(params.get('limit') || '12', 10) || 12);
    const visible = filtered.slice(0, limit);
    const solved = baseQs.filter(q => q.hasSolution).length;
    if (topic === '__all') {
      main += '<div class="k-hero"><h2>' + esc(chapter) + ' · 全部题目</h2><p>' + (chapter === '解题方法' ? '按解题方法归类，同一道题可以同时属于多个方法。' : '按主知识点归类，跨模块综合题只计一次。') + '</p>' +
        '<div class="k-hero-stats"><span>共 ' + fmt(baseQs.length) + ' 题</span><span>平均难度 ' + avg.toFixed(1) +
        ' 星</span><span>' + fmt(solved) + ' 题附解析</span></div></div>';
    } else {
      main += '<p class="k-book-detail">含跨模块综合题，' + fmt(solved) + ' 题附解析。标签为自动标注。</p>';
    }
    main += '<div class="filter-shelf k-filters"><div class="filter-row"><select class="select" id="kYear" aria-label="按年份筛选">' + yearOpts + '</select><select class="select" id="kType" aria-label="按题型筛选">' + typeOpts + '</select><select class="select" id="kSort" aria-label="排序方式">' + sortOpts + '</select><span class="filter-summary">筛出 <b>' + fmt(filtered.length) + '</b> 道题</span></div></div>';
    if (!filtered.length) {
      main += '<div class="empty-state"><div class="glyph">' + arrowSvg() + '</div><h3>这个组合下暂时没有题目</h3><p>换一个年份或题型试试，或者回到本模块查看全部题目。</p><a class="btn btn-ink btn-sm" href="' + knowledgeUrl(opened, topic) + '">清除筛选</a></div>';
    } else {
      main += '<div id="kQuestionWrap">' + questionList(visible) + '</div>';
      if (filtered.length > limit) {
        main += '<div class="load-more-row"><button type="button" class="btn btn-ghost btn-lg" data-action="k-more" data-total="' + filtered.length + '" data-shown="' + limit + '">加载更多题目（还有 ' + (filtered.length - limit) + ' 道）</button></div>';
      }
    }
    main += '<div id="kMoreData" hidden data-base-year="' + esc(yearFilter) + '" data-base-type="' + esc(typeFilter) + '" data-base-sort="' + esc(sort) + '" data-chapter="' + esc(chapter) + '" data-topic="' + esc(topic) + '"></div>';
    return '<div class="k-questions" id="kQuestions">' + main + '</div>';
  }

  function renderKnowledgeBlock(key, state, params) {
    const block = knowledgeBlocks.get(key);
    const unit = block.unit && ZK_GRADE_UNITS.find(u => u.id === key);
    const chapter = block.chapter;
    const c = chapterMap.get(chapter);
    const topics = unit ? unit.topics.map(name => topicStats.get(name)).filter(Boolean) : topicsByChapter.get(chapter) || [];
    const expanded = state.opened.includes(key);
    const others = state.opened.filter(id => id !== key);
    const opened = [...others, key];
    const topic = state.active === key ? state.topic : '';
    const id = 'k-' + key;
    const keepTopic = state.active !== key && state.active === others[others.length - 1];
    const href = expanded ? knowledgeUrl(others, keepTopic ? state.topic : '') + '#' + id : knowledgeUrl(opened);
    const attrs = 'id="' + id + '" aria-expanded="' + expanded + '" href="' + esc(href) + '"';
    let card;
    if (unit) {
      card = '<a class="zk-unit-card" data-grade="' + unit.grade + '" data-unit="' + unit.id + '" ' + attrs + '><strong>' + esc(unit.title) +
        '</strong><span>' + topics.length + ' 知识点 · ' + fmt(zkUnitQuestions.get(key).size) + ' 题</span></a>';
    } else {
      card = chapterCard(c, attrs);
    }
    if (!expanded) return card;
    const panel = [];
    if (!unit) {
      const st = chapterStats.get(chapter);
      panel.push('<div class="k-hero"><div class="k-book-detail">' + esc(c.bookCh) + '</div>' +
        '<div class="k-hero-stats"><span>' + topics.length + ' 个知识点</span><span>平均难度 ' + st.avg.toFixed(1) + ' 星</span>' +
        '<a class="btn btn-ink btn-sm" href="' + knowledgeUrl(opened, '__all') + '">浏览本模块全部题目 ' + arrowSvg() + '</a></div></div>');
      if (topic === '__all') panel.push(renderTopicQuestions(params, chapter, topic, opened));
    }
    const cards = topics.map((t, index) => {
      const selected = topic === t.name;
      const topicId = id + '-t' + index;
      const target = selected ? knowledgeUrl(opened) + '#' + topicId : knowledgeUrl(opened, t.name);
      const attrs = 'id="' + topicId + '" aria-expanded="' + selected + '" href="' + esc(target) + '"';
      const entry = renderTopicCard(t, chapterMap.get(t.chapter), attrs);
      return selected ? entry + renderTopicQuestions(params, t.chapter, topic, opened) : entry;
    });
    panel.push('<div class="topic-grid">' + cards.join('') + '</div>');
    return card + '<div class="k-expanded">' + panel.join('') + '</div>';
  }

  function renderGradeDirectory(state, params) {
    const sections = ZK_GRADES.map(g => {
      const terms = ['上', '下', '综合'].map(term => {
        const units = ZK_GRADE_UNITS.filter(u => u.grade === g.grade && u.term === term && u.topics.some(name => topicStats.has(name)));
        if (!units.length) return '';
        return '<div class="zk-term"><h4>' + (term === '综合' ? '中考综合' : term + '册') + '</h4><div class="zk-unit-grid">' +
          units.map(u => renderKnowledgeBlock(u.id, state, params)).join('') + '</div></div>';
      }).join('');
      const gUnits = ZK_GRADE_UNITS.filter(u => u.grade === g.grade && u.topics.some(name => topicStats.has(name)));
      const gTopics = gUnits.reduce((n, u) => n + u.topics.filter(name => topicStats.has(name)).length, 0);
      const termSub = gUnits.length ? gUnits.length + ' 个教材单元 · ' + gTopics + ' 个知识点' : '';
      return '<section class="zk-grade-group" id="k-grade-' + g.grade + '" data-grade="' + g.grade + '"><h3>' + g.label + '</h3>' +
        (termSub ? '<p class="zk-grade-sub">' + termSub + '</p>' : '') + terms + '</section>';
    });
    // 首页星图和旧链接仍可按初中知识领域浏览。
    const domains = [...knowledgeBlocks.keys()].filter(key => state.opened.includes(key) && knowledgeBlocks.get(key).chapter);
    const extra = domains.length ? '<div class="chapter-overview">' + domains.map(key => renderKnowledgeBlock(key, state, params)).join('') + '</div>' : '';
    const unassigned = topicList.filter(t => !zkUnitByTopic.has(t.name));
    if (unassigned.length) {
      sections.push('<section class="zk-grade-group"><h3>待归类知识点</h3><div class="topic-grid">' +
        unassigned.map(t => renderTopicCard(t, chapterMap.get(t.chapter), 'href="' + hashUrl('/knowledge', { topic: t.name }) + '"')).join('') + '</div></section>');
    }
    return '<div class="zk-grade-intro">按人教版教材的主要学习年级分类 · ' + topicList.length + ' 个知识点 · ' + fmt(Q.length) + ' 道真题</div>' + extra + sections.join('');
  }

  function renderBookDirectory(state, params) {
    const intro = '<div class="k-hero" style="--ch:#dfa84f;--ch-soft:#f6ecd8">' +
      '<div class="k-hero-top"><span class="k-glyph">✦</span><h2>十二大知识模块 + 解题方法，按人教A版教材分类</h2></div>' +
      '<p>按人教A版（2019）教材分类，跨册模块可重复归类；「解题方法」为站点新增，按解法归类（同题可带多个方法）。</p><div class="k-hero-stats">' +
      '<div><b>' + CHAPTERS.length + '</b><span>知识模块</span></div><span class="vline"></span>' +
      '<div><b>' + BOOKS.length + '</b><span>教材册次</span></div><span class="vline"></span>' +
      '<div><b>' + topicList.length + '</b><span>细分知识点</span></div><span class="vline"></span>' +
      '<div><b>' + fmt(Q.length) + '</b><span>道真题</span></div></div></div>';
    return intro + BOOKS.map(book => {
      const group = [...knowledgeBlocks].filter(([, block]) => block.book === book.id);
      if (!group.length) return '';
      return '<div class="k-book-section"><div class="k-book-head big"><h3>' + esc(book.id) + '</h3><span class="k-book-desc">' + esc(book.desc) + '</span></div><div class="chapter-overview">' +
        group.map(([key]) => renderKnowledgeBlock(key, state, params)).join('') + '</div></div>';
    }).join('');
  }

  function renderKnowledge(params, state) {
    const current = knowledgeBlocks.get(state.active);
    let navigation = EXAM_IS_ZK ? renderZkGradeNav(state.grade, state.opened) : '';
    if (current?.chapter) navigation += renderKnowledgeNavigation(current.chapter, state.topic);
    const directory = EXAM_IS_ZK ? renderGradeDirectory(state, params) : renderBookDirectory(state, params);
    return '<section class="section-tight knowledge-panel" id="knowledgePanel"><div class="container">' + navigation + '<div class="k-main" id="kMain">' + directory + '</div></div></section>';
  }

  function locateKnowledge(state, frag) {
    const panel = document.getElementById('knowledgePanel');
    if (!panel || panel.hidden) return;
    let target = frag && frag.startsWith('k-') ? document.getElementById(frag) : null;
    if (!target && state.topic) target = panel.querySelector('.topic-card[aria-expanded="true"]') || document.getElementById('kQuestions');
    if (!target && state.active) target = document.getElementById('k-' + state.active);
    if (!target && state.grade) target = document.getElementById('k-grade-' + state.grade);
    if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function initKnowledge(params, frag) {
    const state = knowledgeState(params);
    const selected = document.querySelector('.topic-card[aria-expanded="true"]');
    const back = document.getElementById('knowledgeBack');
    if (selected) back.setAttribute('href', back.getAttribute('href') + '#' + selected.id);
    locateKnowledge(state, frag);
    const moduleSelect = document.getElementById('kChapterSelect');
    const topicSelect = document.getElementById('kTopicSelect');
    if (moduleSelect) moduleSelect.addEventListener('change', () => {
      location.hash = hashUrl('/knowledge', { chapter: moduleSelect.value, open: moduleSelect.value ? state.opened.join(',') : '' });
    });
    if (topicSelect && moduleSelect) topicSelect.addEventListener('change', () => {
      location.hash = knowledgeUrl(state.opened, topicSelect.value);
    });
    const y = document.getElementById('kYear');
    const t = document.getElementById('kType');
    const s = document.getElementById('kSort');
    const more = document.querySelector('[data-action="k-more"]');
    const dataEl = document.getElementById('kMoreData');
    function go(extra) {
      const base = {
        ...knowledgeParams(state.opened),
        chapter: dataEl ? dataEl.dataset.chapter : (params.get('chapter') || ''),
        topic: dataEl ? dataEl.dataset.topic : (params.get('topic') || ''),
        year: y && y.value !== 'all' ? y.value : '',
        type: t && t.value !== 'all' ? t.value : '',
        sort: s && s.value !== 'year-desc' ? s.value : ''
      };
      location.hash = hashUrl('/knowledge', Object.assign(base, extra || {}));
    }
    if (y) y.addEventListener('change', () => go());
    if (t) t.addEventListener('change', () => go());
    if (s) s.addEventListener('change', () => go());
    if (more && dataEl) {
      more.addEventListener('click', () => {
        const wrap = document.getElementById('kQuestionWrap');
        const no = document.querySelector('[data-action="k-more"]');
        const shown = parseInt(no.dataset.shown, 10) + 12;
        const total = parseInt(no.dataset.total, 10);
        const baseQs = dataEl.dataset.topic === '__all' ? chapterBrowseQs(dataEl.dataset.chapter) : Q.filter(q => q.keywords.some(k => k.name === dataEl.dataset.topic));
        const arr = filterQuestions(baseQs, dataEl.dataset.baseYear, dataEl.dataset.baseType, dataEl.dataset.baseSort);
        wrap.innerHTML = questionList(arr.slice(0, shown));
        if (shown >= total) no.parentElement.remove();
        else { no.dataset.shown = shown; no.textContent = '加载更多题目（还有 ' + (total - shown) + ' 道）'; }
      });
    }
  }

  /* ====================================================================== 试卷 */
  function paperArchiveUrl(path, filters) {
    return hashUrl(path, filters) + (path === '/' ? '#homePapers' : '');
  }

  function renderPapers(params, archivePath = '/papers') {
    const onHome = archivePath === '/';
    const yearFilter = params.get('year') || 'all';
    const provFilter = params.get('province') || 'all';
    const famFilter = params.get('family') || 'all';
    const sort = params.get('sort') || 'year-desc';
    let arr = P.filter(p => (yearFilter === 'all' || String(p.year) === String(yearFilter)) && (provFilter === 'all' || p.provinces.includes(provFilter)) && (famFilter === 'all' || p.family === famFilter));
    arr.sort((a, b) => {
      if (sort === 'year-asc') return a.year - b.year || paperRank(a) - paperRank(b);
      if (sort === 'family') return paperRank(a) - paperRank(b) || b.year - a.year;
      return b.year - a.year || paperRank(a) - paperRank(b);
    });
    const limit = Math.max(12, parseInt(params.get('limit') || '18', 10) || 18);
    const visible = arr.slice(0, limit);
    const fams = EXAM_IS_ZK ? ['all', '四川中考'] : ['all', '全国卷', '新高考卷', '自主命题', '春季高考'];
    P.forEach(p => { if (p.family && !fams.includes(p.family)) fams.push(p.family); });
    const yearOpts = [['all', '全部年份（' + P.length + '）']].concat(years.slice().reverse().map(y => [String(y), y + ' 年（' + (yearCounts.get(y) || 0) + '）']))
      .map(([value, label]) => '<option value="' + value + '"' + (yearFilter === value ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
    const famOpts = fams.map(f => '<option value="' + esc(f) + '"' + (famFilter === f ? ' selected' : '') + '>' + esc(f === 'all' ? '全部卷别' : f) + '</option>').join('');
    const provOpts = ['<option value="all">全部省份</option>'].concat(provinceList.map(pr => '<option value="' + esc(pr) + '"' + (provFilter === pr ? ' selected' : '') + '>' + esc(pr) + '</option>')).join('');
    const sortOpts = [['year-desc', '最新年份优先'], ['year-asc', '最早年份优先'], ['family', '按卷别归并']].map(([v, l]) => '<option value="' + v + '"' + (sort === v ? ' selected' : '') + '>' + l + '</option>').join('');
    const description = EXAM_IS_ZK
      ? (META.paperCount ? META.paperCount + ' 套 ' + YEAR_RANGE + ' 年四川中考数学试卷' : '中考题库正在逐题重建，当前暂无可用试卷。')
      : META.paperCount + ' 套 ' + YEAR_RANGE + ' 年高考数学试卷 · 覆盖 ' + META.provinceCount + ' 个省级行政区';
    const head = onHome ? '' : '<section class="page-head"><div class="container"><div class="breadcrumb"><a href="#/">首页</a><i>/</i><span>试卷</span></div><div class="eyebrow">Exam archive</div><h1>按试卷找题</h1><p class="lead">' + description + '</p></div></section>';
    let html = '<section class="' + (onHome ? 'section' : 'section-tight') + ' paper-archive"' + (onHome ? ' id="homePapers"' : '') + '><div class="container">';
    if (onHome) html += '<div class="section-head"><div><div class="eyebrow">Exam archive</div><h2>按试卷找题</h2><p>' + description + '</p></div></div>';
    html += '<div class="filter-shelf paper-filters"><div class="paper-filter-controls">' +
      '<select class="select" id="paperYear" aria-label="按年份筛选">' + yearOpts + '</select>' +
      '<select class="select" id="paperFamily" aria-label="按卷别筛选">' + famOpts + '</select>' +
      '<select class="select" id="paperProvince" aria-label="按省份筛选">' + provOpts + '</select>' +
      '<select class="select" id="paperSort" aria-label="排序方式">' + sortOpts + '</select></div><div class="paper-filter-status">' +
      '<span class="filter-summary" aria-live="polite">共 <b>' + fmt(arr.length) + '</b> 套试卷</span>';
    if (yearFilter !== 'all' || provFilter !== 'all' || famFilter !== 'all' || sort !== 'year-desc') html += '<button type="button" class="filter-reset" data-action="reset-papers">清除筛选</button>';
    html += '</div></div>';

    if (emptyZk) {
      html += '<div class="empty-state"><div class="glyph">' + arrowSvg() + '</div><h3>暂无中考试卷</h3><p>题库正在逐题重建。</p><a class="btn btn-ink btn-sm" href="#/about">查看题库说明</a></div>';
    } else if (!arr.length) {
      html += '<div class="empty-state"><div class="glyph">' + arrowSvg() + '</div><h3>没有符合条件的历史试卷</h3><p>这个省份在该年份可能使用了全国卷，或者尚未独立命题。放宽省份或年份筛选再看看。</p><a class="btn btn-ink btn-sm" href="' + paperArchiveUrl(archivePath, {}) + '">查看全部试卷</a></div>';
    } else {
      html += '<div class="papers-grid" id="papersGrid">' + visible.map(paperCard).join('') + '</div>';
      if (arr.length > limit) html += '<div class="load-more-row"><button type="button" class="btn btn-ghost btn-lg" id="papersMore" data-shown="' + limit + '">再显示 ' + Math.min(18, arr.length - limit) + ' 套（还有 ' + (arr.length - limit) + ' 套）</button></div>';
    }
    html += '</div></section>';
    return head + html;
  }

  function initPapers(params, archivePath = '/papers') {
    const year = document.getElementById('paperYear');
    const family = document.getElementById('paperFamily');
    const prov = document.getElementById('paperProvince');
    const sort = document.getElementById('paperSort');
    const more = document.getElementById('papersMore');
    function filterPapers() {
      location.hash = paperArchiveUrl(archivePath, {
        year: year.value,
        family: family.value,
        province: prov.value,
        sort: sort.value === 'year-desc' ? '' : sort.value
      });
    }
    if (year && family && prov && sort) {
      [year, family, prov, sort].forEach(control => control.addEventListener('change', filterPapers));
    }
    if (more) {
      more.addEventListener('click', () => {
        const y = params.get('year') || 'all', pf = params.get('province') || 'all', ff = params.get('family') || 'all', so = params.get('sort') || 'year-desc';
        let arr = P.filter(p => (y === 'all' || String(p.year) === String(y)) && (pf === 'all' || p.provinces.includes(pf)) && (ff === 'all' || p.family === ff));
        arr.sort((a, b) => so === 'year-asc' ? a.year - b.year || paperRank(a) - paperRank(b) : so === 'family' ? paperRank(a) - paperRank(b) || b.year - a.year : b.year - a.year || paperRank(a) - paperRank(b));
        const shown = parseInt(more.dataset.shown, 10) + 18;
        const grid = document.getElementById('papersGrid');
        grid.innerHTML = arr.slice(0, shown).map(paperCard).join('');
        if (shown >= arr.length) more.parentElement.remove();
        else { more.dataset.shown = shown; more.textContent = '再显示 ' + Math.min(18, arr.length - shown) + ' 套（还有 ' + (arr.length - shown) + ' 套）'; }
      });
    }
  }

  /* ------------------------------------------------------------ 试卷详情 */
  function renderPaperDetail(id) {
    const p = pById.get(id);
    if (emptyZk) return renderNotFound('当前暂无可浏览的中考试卷', '题库正在逐题重建。', '#/papers');
    if (!p) return renderNotFound('没有找到这套试卷', '它可能不在 ' + YEAR_RANGE + ' 年的收录范围内。', '#/papers');
    const qs = (questionsByPaper.get(p.id) || []).slice().sort((a, b) => a.no - b.no);
    if (EXAM_IS_ZK && !qs.length) return renderNotFound(p.title, '这套试卷尚未收录题目。', '#/papers');
    const avg = paperAvgStars.get(p.id) || 0;
    const typeCounts = p.counts || {};
    const obj = (typeCounts.single || 0) + (typeCounts.multiple || 0) + (typeCounts.fill || 0);
    const c = CHAPTERS[0];
    const html = '<section class="page-head paper-head"><div class="container">' +
      '<div class="breadcrumb"><a href="#/">首页</a><i>/</i><a href="#/papers">试卷</a><i>/</i><span>' + p.year + ' 年</span></div>' +
      '<div class="paper-head-grid"><div><div class="eyebrow">' + esc(p.family) + ' · ' + p.year + '</div><h1>' + esc(p.title) + '</h1>' +
      '<div class="paper-head-meta"><span class="fam-badge" style="--fam:' + (FAMILY_COLOR[p.family] || '#2f5d8a') + '">' + esc(p.family) + '</span>' + (p.tags || []).map(t => '<span class="chip chip-soft">' + esc(t) + '</span>').join('') + devTagChipsHTML('papers', p.id) + devTagAddHTML('papers', p.id) + '<span class="stars-wrap">' + starsHTML(Math.round(avg), true) + '<span class="stars-text">平均 ' + avg.toFixed(1) + ' 星</span></span></div>' +
      '<div class="paper-head-provinces"><span style="background:transparent;padding-left:0;color:var(--muted)">适用地区</span>' + p.provinces.map(pr => '<span>' + esc(pr) + '</span>').join('') + '</div>' +
      '<div class="paper-stats"><div class="paper-stat"><b>' + qs.length + '</b><span>道题目</span></div><div class="paper-stat"><b>' + avg.toFixed(1) + '</b><span>平均难度（星）</span></div><div class="paper-stat"><b>' + obj + '</b><span>客观题（选择+填空）</span></div><div class="paper-stat"><b>' + (typeCounts.solve || 0) + '</b><span>解答题</span></div></div></div>' +
      '<div class="paper-head-actions"><button type="button" class="btn btn-ink btn-lg" data-action="paper-pdf" data-pid="' + p.id + '">下载这套试卷</button><button type="button" class="btn btn-primary btn-lg" data-action="paper-random" data-pid="' + p.id + '">随机抽一题 ' + arrowSvg() + '</button><a class="btn btn-ghost" href="#paperQList" data-action="scroll-to-list">按顺序开始练习</a></div></div>' +
      '</div></section>' +
      '<section class="section-tight"><div class="container"><div class="paper-layout"><div class="paper-main">' +
      '<div class="paper-toolbar" id="paperToolbar"><span class="filter-label" style="width:auto">题型</span><button type="button" class="pill is-active" data-ptype="all">全部 <small>' + qs.length + '</small></button>' + ['single', 'multiple', 'fill', 'solve'].filter(t => typeCounts[t]).map(t => '<button type="button" class="pill" data-ptype="' + t + '">' + TYPE_SHORT[t] + ' <small>' + typeCounts[t] + '</small></button>').join('') + '<span class="toolbar-divider"></span><label class="toggle-check"><input type="checkbox" id="figOnly"> 只看含图题</label><span class="toolbar-count" id="paperToolbarCount"></span></div>' +
      '<div id="paperList"></div></div>' +
      '</div></div></section>';
    return html;
  }

  function initPaperDetail(pid) {
    const p = pById.get(pid);
    if (!p) return;
    const all = (questionsByPaper.get(pid) || []).slice().sort((a, b) => a.no - b.no);
    if (EXAM_IS_ZK && !all.length) return;
    const state = { type: 'all', figOnly: false };
    const listEl = document.getElementById('paperList');
    const countEl = document.getElementById('paperToolbarCount');
    if (!listEl) return;
    function current() {
      return all.filter(q => (state.type === 'all' || q.type === state.type) && (!state.figOnly || hasFigure(q)));
    }
    function render() {
      const arr = current();
      listEl.innerHTML = arr.length ? questionList(arr, { compact: true }) : '<div class="empty-state"><div class="glyph">' + arrowSvg() + '</div><h3>这个筛选下没有题目</h3><p>取消「只看含图题」或切回「全部」题型。</p></div>';
      if (countEl) countEl.innerHTML = '显示 <b>' + arr.length + '</b> / ' + all.length + ' 题';
    }
    document.querySelectorAll('[data-ptype]').forEach(btn => btn.addEventListener('click', () => {
      state.type = btn.dataset.ptype;
      document.querySelectorAll('[data-ptype]').forEach(b => b.classList.toggle('is-active', b === btn));
      render();
    }));
    const fig = document.getElementById('figOnly');
    if (fig) fig.addEventListener('change', () => { state.figOnly = fig.checked; render(); });
    // 内部跳转用滚动，不改变外层路由
    document.getElementById('paperToolbar')?.addEventListener('click', () => {});
    window.__paperJump = function (qid) {
      const el = listEl.querySelector('[data-qid="' + qid + '"]');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    render();
  }

  /* ====================================================================== 搜索 */
  function knowledgeBackBar(state) {
    let href = '#/', label = '返回首页';
    if (state.topic) {
      href = knowledgeUrl(state.opened);
      label = '返回知识点';
    } else if (state.active) {
      href = knowledgeUrl(state.opened.slice(0, -1)) + '#k-' + state.active;
      label = EXAM_IS_ZK ? '返回单元目录' : '返回模块目录';
    } else if (state.grade || state.opened.length) {
      href = '#/knowledge';
      label = '返回全部年级';
    }
    return '<div class="back-bar knowledge-back"><div class="container">' +
      '<a class="back-button" id="knowledgeBack" href="' + esc(href) + '">' + label + '</a>' +
      '<button type="button" class="back-button" id="returnKnowledge" hidden>返回知识点</button>' +
      '<a class="back-directory" href="#/knowledge">' + (EXAM_IS_ZK ? '全部年级' : '全部模块') + '</a></div></div>';
  }

  function renderFind(params) {
    const state = knowledgeState(params);
    const q = params.get('q') || '';
    const head = '<section class="page-head find-head"><div class="container"><div class="find-title"><h1>知识点与搜题</h1></div>' +
      '<div class="find-search-row"><div class="search-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="searchInput" type="search" value="' + esc(q) + '" placeholder="输入知识点、题干或公式…" autocomplete="off" spellcheck="false" aria-label="搜索题目"><button type="button" class="search-clear" id="searchClear" aria-label="清空搜索">×</button><button type="button" class="btn btn-primary" id="searchGo">搜索</button></div>' +
      '<select class="select" id="searchScope" aria-label="搜索范围"><option value="all">全部范围</option><option value="keyword">只搜关键词</option><option value="body">只搜题干与公式</option></select></div>' +
      '<details class="find-suggestions" id="searchSuggestions"><summary>热门与最近搜索 · 搜索提示</summary><div id="searchIdle"></div></details></div></section>';
    const results = '<section class="section-tight search-body find-results" id="searchPanel" hidden><div class="container"><div class="find-result-head"><span class="search-status" id="searchStatus" aria-live="polite"></span></div><div class="filter-shelf find-result-filters"><select class="select" id="searchYear" aria-label="按年份筛选"><option value="all">全部年份</option>' + years.slice().reverse().map(y => '<option value="' + y + '">' + y + ' 年</option>').join('') + '</select><select class="select" id="searchType" aria-label="按题型筛选"><option value="all">全部题型</option><option value="single">单选题</option><option value="multiple">多选题</option><option value="fill">填空题</option><option value="solve">解答题</option></select><select class="select" id="searchSort" aria-label="排序方式"><option value="relevance">相关度优先</option><option value="stars-desc">难度从高到低</option><option value="stars-asc">难度从低到高</option><option value="year-desc">最新年份优先</option><option value="year-asc">最早年份优先</option></select></div><div id="searchResults"></div></div></section>';
    return knowledgeBackBar(state) + head + renderKnowledge(params, state) + results;
  }

  function renderSearchIdle() {
    const hot = HOT_TERMS.map(t => { const ts = topicStats.get(t); return '<a class="hot-tag" href="' + hashUrl('/knowledge', { q: t }) + '">' + esc(t) + (ts ? '<small>' + ts.count + '</small>' : '') + '</a>'; }).join('');
    const recentHtml = recent.length ? '<div class="search-recent"><span>最近搜索：</span>' + recent.map(r => '<button type="button" data-recent="' + esc(r) + '">' + esc(r) + '</button>').join('') + '</div>' : '';
    return '<div class="hot-tags">' + hot + '</div>' + recentHtml +
      '<p class="find-search-hint">输入关键词、题目文字或公式；多个词用空格分隔，也可切换搜索范围。</p>';
  }

  function initSearch(params) {
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('searchClear');
    const results = document.getElementById('searchResults');
    const status = document.getElementById('searchStatus');
    const scopeSel = document.getElementById('searchScope');
    const yearSel = document.getElementById('searchYear');
    const typeSel = document.getElementById('searchType');
    const sortSel = document.getElementById('searchSort');
    const knowledgePanel = document.getElementById('knowledgePanel');
    const searchPanel = document.getElementById('searchPanel');
    const suggestions = document.getElementById('searchSuggestions');
    const idle = document.getElementById('searchIdle');
    if (!input || !results || !knowledgePanel || !searchPanel) return;

    function selectParam(control, key, fallback) {
      const value = params.get(key);
      control.value = Array.from(control.options).some(option => option.value === value) ? value : fallback;
    }
    selectParam(scopeSel, 'scope', 'all');
    selectParam(yearSel, 'searchYear', 'all');
    selectParam(typeSel, 'searchType', 'all');
    selectParam(sortSel, 'searchSort', 'relevance');
    const st = { q: input.value || '', limit: 20 };
    const browse = {};
    ['chapter', 'topic', 'year', 'type', 'sort', 'limit', 'grade', 'unit', 'book', 'open'].forEach(key => {
      if (params.has(key)) browse[key] = params.get(key);
    });
    let timer = null;

    function syncHash() {
      const state = Object.assign({}, browse);
      if (st.q.trim()) {
        state.q = st.q;
        state.scope = scopeSel.value;
        state.searchYear = yearSel.value;
        state.searchType = typeSel.value;
        if (sortSel.value !== 'relevance') state.searchSort = sortSel.value;
      }
      try { history.replaceState(null, '', hashUrl('/knowledge', state)); } catch (e) { /* ignore */ }
    }
    function execute(resetLimit) {
      if (resetLimit) st.limit = 20;
      st.q = input.value || '';
      const query = st.q.trim();
      clearBtn.classList.toggle('is-show', !!st.q);
      document.getElementById('knowledgeBack').hidden = !!query;
      document.getElementById('returnKnowledge').hidden = !query;
      knowledgePanel.hidden = !!query;
      searchPanel.hidden = !query;
      suggestions.hidden = !!query;
      if (!query) {
        status.textContent = '';
        results.innerHTML = '';
        idle.innerHTML = renderSearchIdle();
        syncHash();
        return;
      }
      const res = runSearch(query, scopeSel.value, sortSel.value, yearSel.value, typeSel.value);
      const total = res.items.length;
      const visible = res.items.slice(0, st.limit).map(x => x.q);
      status.innerHTML = '关于 <em>“' + esc(query) + '”</em>：找到 <b>' + fmt(total) + '</b> 道题 · 用时 ' + res.ms + ' ms';
      if (!total) {
        results.innerHTML = '<div class="search-empty"><h3>没有找到匹配的题目</h3><p>试试更短的关键词、换一个公式写法，或选择全部范围。</p><a class="btn btn-ink btn-sm" href="' + hashUrl('/knowledge', { q: HOT_TERMS[0] }) + '">试试「' + esc(HOT_TERMS[0]) + '」</a></div>';
      } else {
        results.innerHTML = questionList(visible) + (total > st.limit ? '<div class="load-more-row"><button type="button" class="btn btn-ghost btn-lg" id="searchMore">加载更多（还有 ' + (total - st.limit) + ' 道）</button></div>' : '');
        const more = document.getElementById('searchMore');
        if (more) more.addEventListener('click', () => { st.limit += 20; execute(false); });
      }
      syncHash();
    }
    function clearSearch(focus) {
      clearTimeout(timer);
      input.value = '';
      yearSel.value = 'all';
      typeSel.value = 'all';
      sortSel.value = 'relevance';
      execute(true);
      if (focus) input.focus();
      else locateKnowledge(knowledgeState(params));
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => execute(true), 170); });
    clearBtn.addEventListener('click', () => clearSearch(true));
    document.getElementById('returnKnowledge').addEventListener('click', () => clearSearch(false));
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); execute(true); addRecent(st.q); }
    });
    document.getElementById('searchGo').addEventListener('click', () => { clearTimeout(timer); execute(true); addRecent(st.q); });
    [scopeSel, yearSel, typeSel, sortSel].forEach(control => control.addEventListener('change', () => execute(true)));
    idle.addEventListener('click', e => {
      const rec = e.target.closest('[data-recent]');
      if (rec) { input.value = rec.dataset.recent; execute(true); }
    });
    input.addEventListener('change', () => addRecent(input.value));
    window.__searchCleanup = () => { clearTimeout(timer); };
    execute(true);
  }

  /* ====================================================================== 关于 */
  function renderAbout() {
    if (EXAM_IS_ZK) {
      return '<section class="page-head"><div class="container"><div class="breadcrumb"><a href="#/">首页</a><i>/</i><span>数据说明</span></div>' +
        '<h1>中考题库数据说明</h1><p class="lead">当前收录 ' + fmt(P.length) + ' 套试卷、' + fmt(Q.length) + ' 道题目。</p>' +
        (emptyZk ? '<p>题库正在逐题重建。</p>' : '<p>收录年份：' + esc(YEAR_RANGE) + '</p>') +
        '<a class="btn btn-primary" href="#/papers">查看试卷列表</a></div></section>' +
        '<section class="section-tight"><div class="container"><div class="about-grid"><div>' +
        '<div class="about-card" id="zk-tags"><h2>标签怎么标、怎么归并</h2>' +
        '<p>中考题按「年级单元 → 知识点」组织：人教版（2012/2013 修订）<b>30 个教材单元</b>，共 <b>' + topicList.length + '</b> 个知识点标签，' + fmt(Q.length) + ' 道真题，每题带 1—4 个标签。</p>' +
        '<p>2026-12 对标签做了一次规范化：把同义的变体写法合并到同一个名字，常用考法统一成 <b>解直角三角形应用</b>、<b>一元二次方程根的判别式</b>、<b>概率与树状图法</b>（点开「九年级 · 锐角三角函数 / 一元二次方程 / 概率初步」即可看到）；其余如同义的「列表法与树状图求概率」「一元二次方程的判别式」「解直角三角形的应用」也已并入。原有 282 个标签归并到 ' + topicList.length + ' 个，一题多标时按题去重，主标签取第一个标签。</p>' +
        '<p>搜索框输入旧名仍然能找到题：输入「解直角三角形的应用」会按「解直角三角形应用」检索（旧名 → 规范名映射表内置）。</p>' +
        '<p>标签由原卷题面与解析整理而来，个别题目可能不够贴切；欢迎按年级单元逐题核对。</p></div>' +
        '<div class="about-card" id="source"><h2>题目与题图从哪里来</h2><p>题目、答案、解析与题图整理自 2013—2025 年四川各地中考真题（含官方参考答案与评分意见），按年份、市州重新归档；题面与解析中的图形保留原卷位图（PNG）。</p></div>' +
        '</div><aside class="about-toc"><div class="aside-card"><h4>本页目录</h4><a href="#/about" data-anchor="zk-tags">01 · 标签怎么标</a><a href="#/about" data-anchor="source">02 · 题目与题图来源</a><div class="aside-note" style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)">数据版本：' + esc(META.builtAt) + '</div></div></aside></div></div></section>';
    }
    const head = '<section class="page-head"><div class="container"><div class="breadcrumb"><a href="#/">首页</a><i>/</i><span>数据说明</span></div><div class="eyebrow">About the data</div><h1>数据来源、许可与做法说明</h1><p class="lead">题库来源、整理方式、完整性及许可说明。</p></div></section>';
    const content = '<section class="section-tight"><div class="container"><div class="about-grid"><div>' +
      '<div class="about-card" id="source"><h2>题目与题图从哪里来</h2><p>本站的题目正文、参考答案、解析与题图，整理自 DxAThing 维护的开源 LaTeX 项目 <a href="https://github.com/DxAThing/Gaokao-Math-Problems-Compilation" target="_blank" rel="noopener" style="color:var(--orange-dark);text-decoration:underline"><em>Gaokao-Math-Problems-Compilation</em> ↗</a>。该项目对 1952—2026 年的高考数学真题做了 LaTeX 重排、题图 TikZ 重绘与解析整理，并说明其大部分试题源头来自 deekur 的 <em>gaokaomath</em> 仓库。</p><p>2017 年另有 12 套省卷（北京文/理、天津文、山东理、全国 I/II/III 文理、江苏、浙江）来自解析版文档，经结构化后入库；这些卷的公式与图形保留原文档位图（PNG）在题面原位显示，未做 OCR 改写。</p><p>2016 年 20 套试卷也来自解析版文档，公式按原稿使用位图或数学排版。部分题目仅有参考答案。上海春考卷的附加题 1—7 在站内接续编号为 30—36，题干保留附加题原号。</p>' +
      '<div class="about-stat-grid"><div class="about-stat"><b>' + fmt(META.paperCount) + '</b><span>收录试卷（' + YEAR_RANGE + '）</span></div><div class="about-stat"><b>' + fmt(Q.length) + '</b><span>道题目</span></div><div class="about-stat"><b>' + META.provinceCount + '</b><span>个省级行政区（按适用试卷归并）</span></div><div class="about-stat"><b>' + fmt(new Set(Q.flatMap(q => q.keywords.map(k => k.name))).size) + '</b><span>个细粒度题型标签</span></div></div>' +
      '<h3>本站做了哪些修改</h3><ul><li>把 LaTeX 源文件解析成 JSON 数据结构，并按年份、卷别、适用省份重新归档；</li><li>为每道题自动标注 1—8 个细粒度题型标签，并为每道题估算 1—5 星难度；</li><li>将题图转为网页可直接加载的 PNG（共 ' + fmt(META.figRefs || 0) + ' 处引用），其中 3 张原仓库只提供 TikZ 源文件的图由本站用 XeLaTeX 预渲染补全；</li><li>增加了检索、按知识点/试卷浏览、选入组卷、精准绘图板等前端功能。</li></ul>' +
      '<div class="note-warn"><b>关于完整性：</b>原整理项目声明“全书试题均配有答案与解析”，但在当前 ' + YEAR_RANGE + ' 源文件中，有 ' + fmt(Q.filter(q => !q.hasSolution).length) + ' 道题未附解析（多数是客观题或个别年份的整卷），有 ' + fmt(Q.filter(q => !q.answer && !q.hasSolution).length) + ' 道题连答案也未单独列出。页面会如实显示“原资料未附解析”，不拿推测冒充分析。</div></div>' +

      '<div class="about-card" id="star"><h2>难度星级怎么来的</h2><p>高考没有公开的“官方题目难度系数”。本站的 ⭐ 是<strong>站内估算的参考值</strong>，不是实测得分率，也不代表命题方观点。</p><p>估算时综合了这些信号：题型（单选/多选/填空/解答）、题号位置、题干小问数量、解析文本长度、知识模块（如「导数大题」「直线与圆锥曲线综合」「外接球、内切球」会加权）、以及是否选做题。最后按全库相对排序分成 5 档：</p><ul><li>⭐ 很容易：约前 13% 的基础题，一般一步计算或直接套用一个概念；</li><li>⭐⭐ 较容易：约 27%，需要两步左右推理；</li><li>⭐⭐⭐ 中等：约 32%，需要组合两三个知识点；</li><li>⭐⭐⭐⭐ 较难：约 20%，多见于小题压轴或解答题后段；</li><li>⭐⭐⭐⭐⭐ 极其困难：约 8%，多为导数压轴、圆锥曲线综合或新定义题。</li></ul><p>因此同一道题在不同人眼里的体感难度可能差一星，这是正常的。你可以把它当作刷题顺序的粗略路标，而不是绝对标尺。</p></div>' +

      '<div class="about-card" id="keywords"><h2>题型标签与知识点怎么标</h2><p>每道题的标签由程序按 12 个知识模块、132 个细标签自动标注，其中 114 个标签来自高考题型清单，另有 18 个为站点补充的细化标签（如「指对幂运算」「综合应用」）。标注时以题干与选项为主要证据，解答过程只在该题所属模块已被题干激活时作为补充证据，避免解析里顺手用了某个方法就把整题误标过去。每道题可同时带 1—8 个标签。</p><p>题目的<strong>主标签</strong>取命中权重最高者，用于十二大模块的计数；其余标签作为跨模块关联，因此各标签题数之和会大于总题数。解答题会根据题型额外给出「常见高考大题题型」标签（如「解三角形大题」「导数大题」），选择/填空中的创新情境会给出「新定义/创新题」。</p><p>另外，面向高中常用解法新增了第 13 个模块<strong>「解题方法」</strong>（43 个方法标签）：指对同构法、必要性探路、泰勒展开式放缩、隐零点代换法、切线放缩法、拐点偏移、琴生不等式、拉格朗日中值定理、仿射变换、极点极线法、蝴蝶定理法、定比点差法、齐次化/手电筒模型、点差法、参数方程法、极坐标法、裂项放缩法、迭代法、极化恒等式、非对称结构处理法、分离参数法(分离参变量)、虚设零点法、对数分离法、三角放缩、零点差专题、三次导函数应用、叉积法求面积、对称被破韦达相除、对偶特征对称代换、线上动点不忘三角、距离面积化斜为直、切线定角等根破招、通项比较法、延迟放缩、倒序相加/乘、取对数转化、数学归纳法、极端原则、模式识别择优定法、设而不求整体代换、端点效应、极值点偏移、洛必达法则。它们与知识点标签并列显示（挂在该题标签末尾），不参与主标签计数；当前共 <b>' + methodTagCount + '</b> 道题命中，可由 <code>tools/method_tags.py</code> 的规则重新生成。</p><p>自动标注难免有偏差：如果你发现明显不贴切的标注，可以把它当作重新判断题目本质的练习，也欢迎在本地修改 <code>tools/taxonomy.py</code> 的规则，再运行 <code>python tools/build_bank.py</code> 重建数据。可用 <code>python tools/taxonomy.py audit --tag 标签名 --n 10</code> 逐条抽查。</p></div>' +

      '<div class="about-card" id="license"><h2>许可与署名</h2><p>原 LaTeX 项目除另有注明外采用 <strong>CC BY-SA 4.0</strong> 许可。本站的数据加工部分（结构化、关键词、星级、页面呈现）同样按 CC BY-SA 4.0 共享；转载或再分发时请保留署名、注明修改，并以相同方式共享。</p><p><span class="license-badge">CC BY-SA 4.0</span><span class="license-badge">署名 · 注明修改 · 相同方式共享</span></p>' +
      '<div class="citation"><strong>MLA 格式引用（原数据项目）</strong>DxAThing, editor. <em>Gaokao-Math-Problems-Compilation: Open-Source LaTeX &amp; TikZ Corpus for China Gaokao Math Exams (1952–2026)</em>. GitHub, 2026, github.com/DxAThing/Gaokao-Math-Problems-Compilation.<br><br>deekur. <em>gaokaomath: 历年高考数学真题, 1952–2026</em>. GitHub, 2026, github.com/deekur/gaokaomath.</div>' +
      '<p style="margin-top:14px;font-size:13px;color:var(--muted)">试题本身的版权归原命题方或出版方所有。本站为非商业性的学习、教研整理；如有侵权，请联系删除。</p></div>' +

      '<div class="about-card" id="limits"><h2>已知边界与不确定项</h2><ul><li><strong>2026 年试卷：</strong>来源项目收录了全国 I 卷、全国 II 卷、北京卷、上海卷（秋/春）、天津卷共 6 套；部分原始网络版本带有“网传”性质，建议以考试院正式发布文本核对。</li><li><strong>适用省份：</strong>按各年公开的用卷情况归并（例如 2024 年起全国甲卷、新课标 I/II 卷的省份调整；2025 年起全国卷分 I/II 两类）。省份归属可能随当年政策微调，不是官方声明。</li><li><strong>上海春季卷与江苏附加题：</strong>均按原卷整卷收录，可用卷别、标签和题型区分。</li><li><strong>解析缺失：</strong>源文件未附解析的题目，页面不会伪造解析；你可利用手写推导或其他权威资料补充。</li><li><strong>公式排版：</strong>网页用 KaTeX 实时渲染，与原 LaTeX 排版在个别表格、长公式换行上可能略有差异。</li></ul></div>' +
      '</div>' +
      '<aside class="about-toc"><div class="aside-card"><h4>本页目录</h4><a href="#/about" data-anchor="source">01 · 题目与题图来源</a><a href="#/about" data-anchor="star">02 · 难度星级怎么来的</a><a href="#/about" data-anchor="keywords">03 · 关键词与知识点</a><a href="#/about" data-anchor="license">04 · 许可与署名</a><a href="#/about" data-anchor="limits">05 · 已知边界</a><div class="aside-note" style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)">数据版本：' + esc(META.builtAt) + '<br>题库平均难度：' + totalStarsAvg.toFixed(1) + ' 星</div></div></aside>' +
      '</div></div></section>';
    return head + content;
  }

  /* ====================================================================== 绘图板容器 */
  async function mountTool(name, id, key) {
    const root = byId(id);
    root.textContent = '正在加载工具…';
    try {
      await loadModule(name);
      if (!root.isConnected) return;
      root.textContent = '';
      window[key].mount(root);
    } catch {
      if (!root.isConnected) return;
      root.innerHTML = '<button type="button" class="btn btn-primary">工具加载失败，点击重试</button>';
      root.firstChild.onclick = () => mountTool(name, id, key);
    }
  }

  function renderPlotter() {
    const head = '<section class="page-head"><div class="container"><div class="breadcrumb"><a href="#/">首页</a><i>/</i><span>绘图板</span></div><div class="eyebrow">Precision plotter</div><h1>精准绘图板</h1><p class="lead">按同一比例尺绘制函数、参数曲线与平面多边形：横纵轴单位长度严格相等，图形不会被压扁。滚轮缩放、拖动平移，支持导出 SVG / PNG。</p></div></section>';
    return head + '<section class="section-tight"><div class="container"><div id="plotterMount"></div></div></section>';
  }

  /* ====================================================================== 超级计算器容器 */
  function renderCalculator() {
    return '<section class="section-tight supercalc-section"><div class="container"><div id="supercalcMount"></div></div></section>';
  }

  /* ====================================================================== 404 */
  function renderNotFound(title, text, back) {
    return '<section class="section"><div class="container"><div class="empty-state"><div class="glyph">' + arrowSvg() + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p><a class="back-button" href="' + back + '">返回</a></div></div></section>';
  }

  /* ====================================================================== 路由 */
  let currentPath = '/';
  let beforeRouteCleanup = null;

  function parseHash() {
    let h = location.hash.replace(/^#/, '') || '/';
    // 剥离 hash 内部的二级锚点（如 /paper/xxx#q-yyy）：#q-yyy 只是页内跳转标记，
    // 若混进 path 会被当成试卷 ID 导致「没有找到这套试卷」
    let frag = '';
    const fragIdx = h.indexOf('#');
    if (fragIdx !== -1) { frag = h.slice(fragIdx + 1); h = h.slice(0, fragIdx); }
    if (!h.startsWith('/')) h = '/' + h;
    const idx = h.indexOf('?');
    const path = (idx === -1 ? h : h.slice(0, idx)).replace(/\/+$/, '') || '/';
    const params = new URLSearchParams(idx === -1 ? '' : h.slice(idx + 1));
    return { path, params, frag };
  }

  function updateNav(path) {
    let key = path;
    if (path.startsWith('/paper/')) key = '/papers';
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('is-active', a.dataset.nav === key));
  }

  function closeDrawer() {
    if (drawer) drawer.hidden = true;
    if (menuBtn) { menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.setAttribute('aria-label', '打开导航菜单'); }
  }

  function pageBackBar(path, previous) {
    if (path === '/' || path === '/knowledge') return '';
    let href = '#/', label = '返回首页';
    if (path.startsWith('/paper/') || path === '/compose' || path === '/exam') {
      if (previous && previous.startsWith('#/') && previous.split('?')[0] !== '#' + path && !previous.includes('transfer=1')) {
        href = previous;
        label = '返回上一页';
      } else if (path.startsWith('/paper/')) {
        href = '#/papers';
        label = '返回试卷列表';
      }
    }
    return '<div class="back-bar"><div class="container"><a class="back-button" href="' + esc(href) + '">' + label + '</a></div></div>';
  }

  function handleRoute(event) {
    let { path, params, frag } = parseHash();
    // Do not let an earlier export replace a different download in the same tab.
    if (exportBusy && (document.body.classList.contains('pdf-transfer') || params.get('transfer') === '1')) {
      location.reload();
      return;
    }
    document.body.classList.remove('pdf-transfer');
    if (typeof beforeRouteCleanup === 'function') { try { beforeRouteCleanup(); } catch (e) {} beforeRouteCleanup = null; }
    if (window.__searchCleanup) { try { window.__searchCleanup(); } catch (e) {} window.__searchCleanup = null; }
    closeOverlay();
    closeDrawer();
    const transferExam = params.get('exam');
    if (params.get('transfer') === '1' && (path === '/compose' || path.startsWith('/paper/')) &&
        (transferExam === 'gaokao' || transferExam === 'zhongkao')) {
      if (transferExam !== EXAM) {
        location.reload();
        return;
      }
      const isCompose = path === '/compose';
      const mode = isCompose ? restoreComposeTransfer(params) : null;
      let pid = '';
      if (!isCompose) {
        try { pid = decodeURIComponent(path.slice('/paper/'.length)); } catch (e) { /* malformed link */ }
      }
      const validPaper = pById.has(pid) && questionsByPaper.get(pid)?.length;
      if (mode || validPaper) {
        // Keep the link valid on refresh. Only dismissing the download returns to the editor or paper.
        currentPath = path;
        document.body.classList.add('pdf-transfer');
        document.title = '试卷下载 · 鹤光拾星';
        view.innerHTML = '';
        if (isCompose) runSheetExport(mode, true);
        else runPaperExport(pid, null, true);
        return;
      }
      showToast(isCompose ? '组卷链接无效或题目已不存在，原有组卷已保留' : '试卷链接无效或该试卷没有可下载的题目');
      if (!isCompose) path = '/papers';
      try { history.replaceState(null, '', hashUrl(path, {})); } catch (e) {}
      params = new URLSearchParams();
    }
    /* 兼容旧版搜题链接，保留原来的搜索词、范围及筛选条件。 */
    if (path === '/search') {
      const previous = params;
      params = new URLSearchParams();
      [['q', 'q'], ['scope', 'scope'], ['year', 'searchYear'], ['type', 'searchType'], ['sort', 'searchSort']].forEach(([oldKey, newKey]) => {
        if (previous.has(oldKey)) params.set(newKey, previous.get(oldKey));
      });
      path = '/knowledge';
      try { history.replaceState(null, '', hashUrl(path, Object.fromEntries(params))); } catch (e) { /* ignore */ }
    }
    currentPath = path;
    view.classList.toggle('is-exam-gate', path === '/exam');
    updateNav(path);
    /* 题目正文未就绪时，除首页/试卷列表/说明外都先等一下（几十到几百 KB，通常已在后台到位） */
    if (!window[DETAIL_KEY] && !(path === '/' || path === '/papers' || path === '/exam' || path === '/about')) {
      let alive = true;
      view.innerHTML = '<div class="view-enter"><section class="hero bank-start"><div class="container hero-inner"><div class="hero-copy"><p class="hero-sub" id="detailWait">正在载入题目正文…</p></div></div></section></div>';
      detailReady().then(ok => {
        if (!alive) return;
        if (ok) handleRoute();
        else { const el = byId('detailWait'); if (el) el.textContent = '题目正文加载失败，请检查网络后刷新重试。'; }
      });
      return;
    }
    let html = '', init = null, title = SITE_TITLE;
    if (path === '/') { html = renderHome(params); init = () => initPapers(params, '/'); title = SITE_TITLE; }
    else if (path === '/exam') { html = examGateHTML(); init = bindExamGate; title = '选择题库 · 鹤光拾星'; }
    else if (path === '/knowledge') { html = renderFind(params); init = () => { initSearch(params); initKnowledge(params, frag); }; title = '知识点与搜题 · 鹤光拾星'; }
    else if (path === '/papers') { html = renderPapers(params); init = () => initPapers(params); title = '按试卷找题 · 鹤光拾星'; }
    else if (path.startsWith('/paper/')) {
      const pid = decodeURIComponent(path.slice('/paper/'.length));
      html = renderPaperDetail(pid); init = () => initPaperDetail(pid);
      const p = pById.get(pid); title = (p ? p.title : '未找到试卷') + ' · 鹤光拾星';
    }
    else if (path === '/compose') { html = renderCompose(); init = initCompose; title = '组卷 · 鹤光拾星'; }
    else if (path === '/plotter') { html = renderPlotter(); init = () => mountTool('plotter', 'plotterMount', 'ShixiangPlotter'); title = '精准绘图板 · 鹤光拾星'; }
    else if (path === '/calculator') { html = renderCalculator(); init = () => mountTool('calculator', 'supercalcMount', 'SuperCalc'); title = '超级计算器 · 鹤光拾星'; }
    else if (path === '/about') { html = renderAbout(); title = '数据说明 · 鹤光拾星'; }
    else { html = renderNotFound('这条小路没有题目', '页面可能已被移动，或者链接写错了。回到首页重新出发吧。', '#/'); title = '未找到页面 · 鹤光拾星'; }
    const ad = path === '/exam' ? '' : '<section class="page-ad" aria-label="帮助提示与广告"><div class="page-ad-help">如果你需要帮助的话↓↓↓</div><img src="assets/ad-poster-20261222-1256.jpg?v=20270102-0440" width="456" height="643" alt="广告位招租" loading="lazy" decoding="async"></section>';
    const previous = event && event.oldURL ? new URL(event.oldURL).hash : '';
    view.innerHTML = pageBackBar(path, previous) + '<div class="view-enter">' + html + ad + '</div>';
    document.title = title;
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (typeof init === 'function') { try { init(); } catch (e) { console.error(e); } }
    if (path === '/' && frag === 'homePapers') {
      const archive = document.getElementById('homePapers');
      const header = document.querySelector('.site-header');
      if (archive) window.scrollTo({ top: Math.max(0, archive.getBoundingClientRect().top + window.scrollY - (header ? header.offsetHeight : 0)), behavior: 'instant' });
    }
    // 带 #q-题号 锚点进入试卷页时（新标签页打开等场景），落到对应题目
    if (frag && path.startsWith('/paper/') && typeof window.__paperJump === 'function') {
      const qid = frag.replace(/^q-/, '');
      setTimeout(() => window.__paperJump(qid), 350);
    }
    updatePickBar();
  }

  /* ====================================================================== 事件委托 */
  document.addEventListener('click', function (e) {
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const act = actionEl.dataset.action;
      if (act === 'toggle-menu') {
        e.preventDefault();
        const open = drawer.hidden;
        drawer.hidden = !open;
        menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        menuBtn.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
        return;
      }
      if (act === 'close-modal') {
        if (actionEl.classList.contains('modal-backdrop') && e.target !== actionEl) return;
        if (actionEl.classList.contains('lightbox') && !actionEl.classList.contains('lightbox-close') && e.target.tagName === 'IMG') return;
        dismissOverlay();
        return;
      }
      if (act === 'zoom') { openLightbox(actionEl.dataset.src); return; }
      if (act === 'pdf-preview') { e.preventDefault(); openPdfViewer(actionEl.dataset.idx || 0); return; }
      if (act === 'pdf-viewer-close') {
        if (actionEl.classList.contains('pdf-viewer') && e.target.closest && e.target.closest('.pdf-viewer-stage, .pdf-viewer-bar, .pdf-viewer-foot')) return;
        closePdfViewer();
        return;
      }
      if (act === 'pdf-viewer-prev') { pdfViewerIdx -= 1; updatePdfViewer(); return; }
      if (act === 'pdf-viewer-next') { pdfViewerIdx += 1; updatePdfViewer(); return; }
      if (act === 'pdf-share') { e.preventDefault(); pdfShareFile(); return; }
      if (act === 'pdf-other-doc') { e.preventDefault(); exportOtherDoc(); return; }
      if (act === 'retry-pdf') { e.preventDefault(); location.reload(); return; }
      if (act === 'pdf-copy-link') { e.preventDefault(); copyPdfTransferLink(); return; }
      if (act === 'edit-devtags') {
        e.preventDefault();
        e.stopPropagation();
        openDevTagEditor(actionEl.dataset.kind === 'papers' ? 'papers' : 'questions', actionEl.dataset.id);
        return;
      }
      if (act === 'toggle-answer') { toggleAnswer(actionEl); return; }
      if (act === 'open-q') { e.preventDefault(); openQuestionModal(actionEl.dataset.id); return; }
      if (act === 'toggle-pick') { e.preventDefault(); togglePick(actionEl.dataset.id); return; }
      if (act === 'pick-open') { e.preventDefault(); location.hash = '#/compose'; return; }
      if (act === 'pick-clear') {
        picked = [];
        savePicks();
        updatePickBar();
        handleRoute();
        showToast('已清空所选题目');
        return;
      }
      if (act === 'pick-up' || act === 'pick-down') {
        const id = actionEl.dataset.id;
        const i = picked.indexOf(id);
        const j = act === 'pick-up' ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < picked.length) {
          const tmp = picked[i]; picked[i] = picked[j]; picked[j] = tmp;
          savePicks();
          updatePickBar();
          handleRoute();
        }
        return;
      }
      if (act === 'pick-remove') {
        const i = picked.indexOf(actionEl.dataset.id);
        if (i >= 0) picked.splice(i, 1);
        savePicks();
        updatePickBar();
        handleRoute();
        return;
      }
      if (act === 'open-print') { openPrintStage(actionEl.dataset.mode); return; }
      if (act === 'compose-print') { window.print(); return; }
      if (act === 'compose-print-pdf') { e.preventDefault(); runSheetExport(); return; }
      if (act === 'paper-pdf') { e.preventDefault(); runPaperExport(actionEl.dataset.pid, actionEl); return; }
      if (act === 'paper-random') {
        e.preventDefault();
        const qs = questionsByPaper.get(actionEl.dataset.pid) || [];
        if (qs.length) openQuestionModal(qs[Math.floor(Math.random() * qs.length)].id);
        return;
      }
      if (act === 'jump-q') {
        e.preventDefault();
        if (typeof window.__paperJump === 'function') window.__paperJump(actionEl.dataset.qid);
        return;
      }
      if (act === 'scroll-to-list') {
        e.preventDefault();
        const el = document.getElementById('paperList');
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 198, behavior: 'smooth' });
        return;
      }
      if (act === 'reset-papers') { location.hash = paperArchiveUrl(currentPath === '/' ? '/' : '/papers', {}); return; }
    }
    // 关闭移动端抽屉 / 弹层内链接
    const anchor = e.target.closest('a[href^="#/"]');
    if (anchor) {
      closeDrawer();
      if (anchor.hasAttribute('data-close-on-click')) closeOverlay();
      if (anchor.dataset.anchor) {
        e.preventDefault();
        closeOverlay();
        const target = document.getElementById(anchor.dataset.anchor);
        if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 158, behavior: 'smooth' });
        return;
      }
      // 点击当前地址时手动触发重渲染
      if (anchor.getAttribute('href') === location.hash) {
        e.preventDefault();
        handleRoute();
      }
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'heroSearch') {
      e.preventDefault();
      const input = document.getElementById('heroSearchInput');
      const q = (input && input.value || '').trim();
      if (!q) { input && input.focus(); return; }
      addRecent(q);
      location.hash = hashUrl('/knowledge', { q });
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (pdfViewerEl) { closePdfViewer(); return; }
      if (overlayRoot.innerHTML) { dismissOverlay(); return; }
      closeDrawer();
      return;
    }
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
    if (e.key === '/' && !document.body.classList.contains('pdf-transfer') && !typing && !overlayRoot.innerHTML && currentPath !== '/calculator') {
      e.preventDefault();
      if (currentPath !== '/knowledge') location.hash = '#/knowledge';
      setTimeout(() => { const el = document.getElementById('searchInput'); if (el) el.focus(); }, 60);
    }
  });

  window.addEventListener('hashchange', handleRoute);
  window.addEventListener('scroll', () => { if (header) header.classList.toggle('is-scrolled', window.scrollY > 12); }, { passive: true });

  // 启动
  if (!document.getElementById('pickBar')) {
    const bar = document.createElement('div');
    bar.id = 'pickBar';
    bar.hidden = true;
    bar.innerHTML = '<span class="pick-count">已选 <b>0</b> 题</span>' +
      '<div class="pick-actions"><button type="button" class="pb-btn pb-ghost" data-action="pick-clear">清空</button>' +
      '<button type="button" class="pb-btn pb-go" data-action="pick-open">去组卷</button></div>';
    document.body.appendChild(bar);
  }
  // 题库标识：页头「中考 / 高考」角标（点击回入口选择页），中考模式替换站点文案
  if (header) {
    const actions = header.querySelector('.header-actions');
    if (actions) {
      const chip = document.createElement('a');
      chip.className = 'exam-chip' + (EXAM_IS_ZK ? ' is-zk' : '');
      chip.href = '#/exam';
      chip.title = '切换中考 / 高考题库';
      const label = EXAM_IS_ZK ? '中考' : '高考';
      chip.setAttribute('aria-label', '当前为' + label + '，切换题库');
      chip.innerHTML = label + '<svg class="exam-switch-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
        '<path d="M2 6h12l-3.5-3.5M14 10H2l3.5 3.5"/></svg>';
      actions.prepend(chip);
    }
  }
  if (EXAM_IS_ZK) {
    const brandSmall = document.querySelector('.brand-text small');
    if (brandSmall) brandSmall.textContent = '四川中考数学真题库';
  }

  (function syncYearCopy() {
    const desc = document.querySelector('meta[name="description"]');
    if (EXAM_IS_ZK) {
      if (desc) desc.setAttribute('content', emptyZk ? '鹤光拾星：四川中考数学题库正在逐题重建。' : '鹤光拾星：四川中考数学真题库。');
      return;
    }
    if (desc) desc.setAttribute('content', '鹤光拾星：' + YEAR_RANGE + ' 年中国高考数学真题库。按知识点、试卷、关键词或公式检索，含难度星级、参考解析与精准题图。');
  })();

  updatePickBar();
  const draft = byId('heroSearchInput');
  const oldGrid = byId('papersGrid');
  const oldCount = oldGrid?.children.length || 0;
  const oldTop = oldGrid?.getBoundingClientRect().top;
  const oldScroll = window.scrollY;
  const route = parseHash();
  const focused = draft && draft === document.activeElement;
  if (route.path === '/knowledge') addRecent(route.params.get('q'));
  if (oldCount > 18 && oldCount > Number(route.params.get('limit') || 0)) {
    route.params.set('limit', oldCount);
    history.replaceState(null, '', hashUrl(route.path, Object.fromEntries(route.params)));
  }
  handleRoute();
  const grid = byId('papersGrid');
  if (grid && oldGrid && oldScroll > 0 && oldTop < innerHeight) {
    window.scrollTo(0, grid.getBoundingClientRect().top - oldTop);
  }
  const input = byId('heroSearchInput');
  if (draft && input) {
    input.value = draft.value;
    if (focused) {
      input.focus({preventScroll:true});
      input.setSelectionRange(draft.selectionStart, draft.selectionEnd);
    }
  }
})();
