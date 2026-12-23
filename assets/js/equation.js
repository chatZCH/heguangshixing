/* ============================================================================
   鹤光拾星 · 一元二次方程求解器 (window.ShixiangQeq)
   ----------------------------------------------------------------------------
   输入 a、b、c，解 ax² + bx + c = 0：
     · 用精确有理数（BigInt）计算，避免浮点误差
     · 判别式 Δ = b² − 4ac：
         Δ > 0  两个不相等实根；Δ 为完全平方时给出最简分数，否则化为
                (p ± k√m) / q 的最简根号形式
         Δ = 0  重根 x₁ = x₂ = −b / 2a（最简分数）
         Δ < 0  无实数根，一对共轭复根 (p ± k√m·i) / q
     · 精确解之后用 ≈ 展示小数近似值，支持指定保留小数位数（0–10 位）
     · 边界：a = 0 退化为一次方程 / 恒等式 / 无解，均单独处理
   ========================================================================== */
(function () {
  'use strict';

  var MAX_DP = 10, DEFAULT_DP = 4;
  var DP_KEY = 'shixiang.qeq.dp';
  var NUM_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

  /* ------------------------------------------------------------------ 整数工具 */
  function bigAbs(n) { return n < 0n ? -n : n; }
  function bigGcd(a, b) {
    a = bigAbs(a); b = bigAbs(b);
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }
  function lcm(a, b) { return a / bigGcd(a, b) * b; }

  function isqrt(n) {
    if (n < 2n) return n;
    var x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
    for (;;) {
      var y = (x + n / x) >> 1n;
      if (y >= x) return x;
      x = y;
    }
  }

  /* ------------------------------------------------------------------ 系数解析
     支持整数、小数、分数（如 -0.5、3/4、-1/2），空串按 0 处理 */
  function parseDecimalToken(tok) {
    tok = tok.trim();
    var neg = false;
    if (tok.charAt(0) === '+') tok = tok.slice(1);
    else if (tok.charAt(0) === '-') { neg = true; tok = tok.slice(1); }
    var dot = tok.indexOf('.');
    var intPart = dot === -1 ? tok : tok.slice(0, dot);
    var fracPart = dot === -1 ? '' : tok.slice(dot + 1);
    intPart = intPart.replace(/^0+(?=\d)/, '');
    if (intPart.length + fracPart.length > 12) return null;
    var num = BigInt((intPart || '0') + fracPart);
    var den = 10n ** BigInt(fracPart.length);
    if (neg) num = -num;
    return { num: num, den: den };
  }

  function normFrac(num, den) {
    if (den === 0n) return { bad: true, zeroDen: true };
    if (den < 0n) { num = -num; den = -den; }
    if (num === 0n) return { num: 0n, den: 1n };
    var g = bigGcd(num, den);
    return { num: num / g, den: den / g };
  }

  function parseCoef(raw) {
    var s = raw == null ? '' : String(raw);
    s = s.replace(/\s+/g, '')
         .replace(/[\u2212\u2014\u2013\uFF0D]/g, '-')
         .replace(/\uFF0B/g, '+')
         .replace(/[\uFF0E\u3002]/g, '.')
         .replace(/\uFF0F/g, '/');
    if (!s) return { empty: true };
    if (s.indexOf('/') !== -1) {
      var segs = s.split('/');
      if (segs.length !== 2 || !NUM_RE.test(segs[0]) || !NUM_RE.test(segs[1])) return { bad: true };
      var n1 = parseDecimalToken(segs[0]), n2 = parseDecimalToken(segs[1]);
      if (!n1 || !n2) return { bad: true, tooLong: true };
      if (n2.num === 0n) return { bad: true, zeroDen: true };
      return normFrac(n1.num * n2.den, n1.den * n2.num);
    }
    if (!NUM_RE.test(s)) return { bad: true };
    var d = parseDecimalToken(s);
    if (!d) return { bad: true, tooLong: true };
    return normFrac(d.num, d.den);
  }

  /* 化简 √n = k√m（m 尽量无平方因子；大于 10^5 的平方因子只尝试整体开方） */
  function simplifyRad(n) {
    var k = 1n, m = 1n, t = n;
    function take(p) {
      if (t % p !== 0n) return;
      var e = 0;
      while (t % p === 0n) { t /= p; e++; }
      var half = e >> 1;
      if (half > 0) k *= p ** BigInt(half);
      if (e & 1) m *= p;
    }
    take(2n);
    for (var p = 3n; p * p <= t && p <= 100000n; p += 2n) take(p);
    if (t > 1n) {
      var rt = isqrt(t);
      if (rt * rt === t) k *= rt; else m *= t;
    }
    return { k: k, m: m };
  }

  /* 分数约分，返回 [分子, 正分母] */
  function fracParts(p, q) {
    if (q < 0n) { p = -p; q = -q; }
    if (p === 0n) return [0n, 1n];
    var g = bigGcd(p, q);
    return [p / g, q / g];
  }

  /* ------------------------------------------------------------------ TeX 输出 */
  function texFrac(n, d) {
    return d === 1n ? n.toString() : '\\frac{' + n.toString() + '}{' + d.toString() + '}';
  }

  /* (P + S·√m [·i]) / D，D > 0；S 可正可负 */
  function texRadical(P, S, m, D, complex) {
    var rad = (bigAbs(S) === 1n ? '' : bigAbs(S).toString()) +
              (m === 1n ? '' : '\\sqrt{' + m.toString() + '}') +
              (complex ? 'i' : '');
    var num;
    if (P === 0n) num = (S < 0n ? '-' : '') + rad;
    else num = P.toString() + (S < 0n ? ' - ' : ' + ') + rad;
    return D === 1n ? num : '\\frac{' + num + '}{' + D.toString() + '}';
  }

  function fixedStr(x, dp) {
    if (typeof x !== 'number' || !isFinite(x)) return '\\text{未定义}';
    var s = x.toFixed(dp);
    if (Number(s) === 0) s = (0).toFixed(dp); /* 去掉 -0.000 */
    return s;
  }

  function approxComplexTex(sym, re, im, dp) {
    var reS = fixedStr(re, dp);
    var imAbsS = fixedStr(Math.abs(im), dp);
    var reZero = Number(reS) === 0;
    var imZero = Number(imAbsS) === 0;
    var body;
    if (imZero) body = reS;
    else if (reZero) body = (im < 0 ? '-' : '') + imAbsS + 'i';
    else body = reS + (im < 0 ? ' - ' : ' + ') + imAbsS + 'i';
    return sym + ' \\approx ' + body;
  }

  function clampDp(dp) {
    var n = parseInt(dp, 10);
    if (isNaN(n)) n = DEFAULT_DP;
    return Math.max(0, Math.min(MAX_DP, n));
  }

  /* ------------------------------------------------------------------ 求解核心
     返回结构化结果：
       { ok:false, error } | { ok:false, empty:true } |
       { ok:true, dp, deltaTex?, badge, tone, note?, roots:[{exactTex, approxTex, complex?}],
         conclusion?:{title,text}, footnote? } */
  function solveQuadratic(aRaw, bRaw, cRaw, dp) {
    dp = clampDp(dp);
    var list = [parseCoef(aRaw), parseCoef(bRaw), parseCoef(cRaw)];
    var allEmpty = true, i;
    for (i = 0; i < 3; i++) {
      var p = list[i];
      if (p.empty) { list[i] = { num: 0n, den: 1n }; continue; }
      allEmpty = false;
      if (p.bad) {
        if (p.zeroDen) return { ok: false, error: '分母不能为 0：分数系数请写成 1/2 这样的形式。' };
        if (p.tooLong) return { ok: false, error: '系数位数过长：每个系数最多输入 12 位数字。' };
        return { ok: false, error: '系数格式不正确：请输入整数、小数或分数，例如 2、-0.5、1/2。' };
      }
    }
    if (allEmpty) return { ok: false, empty: true };
    var pa = list[0], pb = list[1], pc = list[2];

    /* ---------- a = 0：退化情况 ---------- */
    if (pa.num === 0n) {
      if (pb.num === 0n) {
        if (pc.num === 0n) {
          return {
            ok: true, dp: dp, tone: 'muted',
            badge: 'a = b = c = 0 · 恒等式',
            note: '三个系数都为 0，方程退化为 0 = 0。',
            conclusion: {
              title: '任意实数都是解',
              text: '等式对任意实数 x 都成立，解集为全体实数。'
            }
          };
        }
        return {
          ok: true, dp: dp, tone: 'neg',
          badge: 'a = b = 0 · 无解',
          note: '二次项系数与一次项系数都为 0，方程退化为常数等式。',
          conclusion: {
            title: '方程无解',
            text: '化简后得到一个不成立的等式（常数不等于 0），因此既没有实数解，也没有复数解。'
          }
        };
      }
      /* 一次方程 bx + c = 0 → x = −c / b */
      var fr = fracParts(-(pc.num * pb.den), pc.den * pb.num);
      var lv = Number(fr[0]) / Number(fr[1]);
      return {
        ok: true, dp: dp, tone: 'linear',
        badge: 'a = 0 · 按一元一次方程求解',
        note: '二次项系数 a = 0，这不是一元二次方程；方程退化为 bx + c = 0，直接移项求解。',
        roots: [{
          exactTex: 'x_{1} = ' + texFrac(fr[0], fr[1]),
          approxTex: 'x_{1} \\approx ' + fixedStr(lv, dp)
        }],
        footnote: '精确解已化为最简分数。'
      };
    }

    /* ---------- a ≠ 0：化为整数系数，判别式保持同号 ---------- */
    var K = lcm(lcm(pa.den, pb.den), pc.den);
    var A = pa.num * (K / pa.den);
    var B = pb.num * (K / pb.den);
    var C = pc.num * (K / pc.den);
    var D = B * B - 4n * A * C;
    var K2 = K * K;
    var dg = bigGcd(D, K2);
    var dN = D / dg, dD = K2 / dg;
    var deltaTex = dN === 0n
      ? '\\Delta = 0'
      : '\\Delta = ' + texFrac(dN, dD) + (dN > 0n ? ' > 0' : ' < 0');

    /* ---------- Δ = 0：重根 ---------- */
    if (D === 0n) {
      var fr0 = fracParts(-B, 2n * A);
      var v0 = Number(fr0[0]) / Number(fr0[1]);
      return {
        ok: true, dp: dp, deltaTex: deltaTex, tone: 'zero',
        badge: 'Δ = 0 · 两个相等的实数根（重根）',
        roots: [{
          exactTex: 'x_{1} = x_{2} = ' + texFrac(fr0[0], fr0[1]),
          approxTex: 'x_{1} = x_{2} \\approx ' + fixedStr(v0, dp)
        }],
        footnote: '判别式 Δ = 0，方程有两个相等的实数根（重根）。'
      };
    }

    /* ---------- Δ > 0：两个不相等实根 ---------- */
    if (D > 0n) {
      var s = isqrt(D);
      var items = [];
      if (s * s === D) {
        var f1 = fracParts(-B - s, 2n * A);
        var f2 = fracParts(-B + s, 2n * A);
        items = [
          { exactTex: texFrac(f1[0], f1[1]), val: Number(f1[0]) / Number(f1[1]) },
          { exactTex: texFrac(f2[0], f2[1]), val: Number(f2[0]) / Number(f2[1]) }
        ];
      } else {
        var sq = simplifyRad(D);
        var P = -B, S = sq.k, m = sq.m, den = 2n * A;
        if (den < 0n) { P = -P; S = -S; den = -den; }
        var g = bigGcd(bigGcd(P, S), den);
        if (g > 1n) { P /= g; S /= g; den /= g; }
        var sqm = Math.sqrt(Number(m));
        var base = Number(P) / Number(den), coef = Number(S) / Number(den);
        items = [
          { exactTex: texRadical(P, S, m, den, false), val: base + coef * sqm },
          { exactTex: texRadical(P, -S, m, den, false), val: base - coef * sqm }
        ];
      }
      items.sort(function (x, y) { return x.val - y.val; });
      return {
        ok: true, dp: dp, deltaTex: deltaTex, tone: 'pos',
        badge: 'Δ > 0 · 两个不相等的实数根',
        roots: items.map(function (it, idx) {
          var sym = idx === 0 ? 'x_{1}' : 'x_{2}';
          return {
            exactTex: sym + ' = ' + it.exactTex,
            approxTex: sym + ' \\approx ' + fixedStr(it.val, dp)
          };
        }),
        footnote: '判别式 Δ > 0，方程有两个不相等的实数根；精确解已化为根号或分数的最简形式。'
      };
    }

    /* ---------- Δ < 0：一对共轭复根 ---------- */
    var sqn = simplifyRad(-D);
    var Pn = -B, Sn = sqn.k, mn = sqn.m, dn = 2n * A;
    if (dn < 0n) { Pn = -Pn; Sn = -Sn; dn = -dn; }
    var gn = bigGcd(bigGcd(Pn, Sn), dn);
    if (gn > 1n) { Pn /= gn; Sn /= gn; dn /= gn; }
    if (Sn < 0n) Sn = -Sn;
    var sqmN = Math.sqrt(Number(mn));
    var re = Number(Pn) / Number(dn);
    var im = Number(Sn) * sqmN / Number(dn);
    return {
      ok: true, dp: dp, deltaTex: deltaTex, tone: 'neg',
      badge: 'Δ < 0 · 无实数根（一对共轭复根）',
      roots: [
        {
          complex: true,
          exactTex: 'x_{1} = ' + texRadical(Pn, Sn, mn, dn, true),
          approxTex: approxComplexTex('x_{1}', re, im, dp)
        },
        {
          complex: true,
          exactTex: 'x_{2} = ' + texRadical(Pn, -Sn, mn, dn, true),
          approxTex: approxComplexTex('x_{2}', re, -im, dp)
        }
      ],
      footnote: '判别式 Δ < 0，方程在实数范围内无解；在复数范围内有一对共轭复根，其中 i² = −1。'
    };
  }

  /* ------------------------------------------------------------------ 渲染工具 */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* 用 KaTeX 排版；不可用时退化为纯文本近似 */
  function tex(texStr) {
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        return window.katex.renderToString(texStr, { throwOnError: false, displayMode: false });
      } catch (e) { /* fallthrough */ }
    }
    var fallback = String(texStr)
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\Delta/g, 'Δ')
      .replace(/\\approx/g, '≈')
      .replace(/_\{(\d)\}/g, '$1')
      .replace(/\\(?:text)\{([^{}]*)\}/g, '$1');
    return '<span class="qeq-raw">' + esc(fallback) + '</span>';
  }

  function resultHTML(res) {
    var html = '<div class="qeq-summary">';
    if (res.deltaTex) html += '<span class="qeq-summary-math">' + tex(res.deltaTex) + '</span>';
    html += '<span class="qeq-badge is-' + esc(res.tone || 'muted') + '">' + esc(res.badge) + '</span>';
    html += '</div>';

    if (res.note) html += '<p class="qeq-note">' + esc(res.note) + '</p>';

    if (res.roots && res.roots.length) {
      html += '<div class="qeq-roots' + (res.roots.length === 1 ? ' is-single' : '') + '">';
      res.roots.forEach(function (r) {
        html += '<div class="qeq-root' + (r.complex ? ' is-complex' : '') + '">' +
          '<div class="qeq-root-line"><span class="qeq-tag">精确解</span><span class="qeq-math">' + tex(r.exactTex) + '</span></div>' +
          '<div class="qeq-root-line qeq-approx"><span class="qeq-tag">近似值</span><span class="qeq-math">' + tex(r.approxTex) + '</span></div>' +
        '</div>';
      });
      html += '</div>';
      var foot = res.footnote || '精确解由判别式 Δ = b² − 4ac 推出，根号已化为最简形式。';
      html += '<p class="qeq-footnote">近似值保留 ' + res.dp + ' 位小数（四舍五入）；' + esc(foot) + '</p>';
    }

    if (res.conclusion) {
      html += '<div class="qeq-conclusion"><b>' + esc(res.conclusion.title) + '</b><span>' + esc(res.conclusion.text) + '</span></div>';
    }
    return html;
  }

  /* ------------------------------------------------------------------ 界面挂载 */
  function readSavedDp() {
    try {
      var v = localStorage.getItem(DP_KEY);
      if (v != null && v !== '') return clampDp(v);
    } catch (e) {}
    return DEFAULT_DP;
  }

  function mount(container) {
    if (!container) return;
    var dp = readSavedDp();
    var debounceTimer = null;

    container.innerHTML = '' +
      '<div class="qeq-card"><div class="qeq-inner">' +
        '<div class="qeq-head">' +
          '<div class="eyebrow">Quadratic solver</div>' +
          '<h2>一元二次方程求解器 <span class="qeq-formula">ax² + bx + c = 0</span></h2>' +
          '<p class="qeq-sub">输入系数 a、b、c：先按判别式 Δ = b² − 4ac 输出精确解（根号形式、最简分数、重根或复数形式），再用约等号给出对应的小数近似值；近似值可指定保留的小数位数。</p>' +
        '</div>' +
        '<form class="qeq-form" id="qeqForm" novalidate autocomplete="off">' +
          '<div class="qeq-eq">' +
            '<label class="qeq-coef"><input id="qeqA" type="text" inputmode="decimal" placeholder="a" aria-label="二次项系数 a" spellcheck="false"><span class="qeq-var">x<sup>2</sup></span></label>' +
            '<span class="qeq-op" aria-hidden="true">+</span>' +
            '<label class="qeq-coef"><input id="qeqB" type="text" inputmode="decimal" placeholder="b" aria-label="一次项系数 b" spellcheck="false"><span class="qeq-var">x</span></label>' +
            '<span class="qeq-op" aria-hidden="true">+</span>' +
            '<label class="qeq-coef"><input id="qeqC" type="text" inputmode="decimal" placeholder="c" aria-label="常数项 c" spellcheck="false"></label>' +
            '<span class="qeq-op qeq-eq0">= 0</span>' +
          '</div>' +
          '<div class="qeq-controls">' +
            '<div class="qeq-dp" role="group" aria-label="小数保留位数">' +
              '<span class="qeq-dp-label">近似值保留小数</span>' +
              '<button type="button" class="qeq-step" data-dp="-1" aria-label="减少一位小数">−</button>' +
              '<output class="qeq-dp-val" id="qeqDp">4</output>' +
              '<button type="button" class="qeq-step" data-dp="1" aria-label="增加一位小数">+</button>' +
              '<span class="qeq-dp-label">位</span>' +
            '</div>' +
            '<button type="submit" class="btn btn-primary qeq-go">求解</button>' +
          '</div>' +
          '<div class="qeq-examples" aria-label="示例方程">' +
            '<span class="qeq-ex-label">试一试</span>' +
            '<button type="button" class="qeq-chip" data-a="1" data-b="-4" data-c="3">x²−4x+3=0</button>' +
            '<button type="button" class="qeq-chip" data-a="1" data-b="-2" data-c="1">x²−2x+1=0</button>' +
            '<button type="button" class="qeq-chip" data-a="1" data-b="1" data-c="1">x²+x+1=0</button>' +
            '<button type="button" class="qeq-chip" data-a="2" data-b="3" data-c="-2">2x²+3x−2=0</button>' +
            '<button type="button" class="qeq-chip" data-a="1" data-b="0" data-c="-2">x²−2=0</button>' +
            '<button type="button" class="qeq-chip" data-a="0" data-b="2" data-c="-4">0·x²+2x−4=0</button>' +
          '</div>' +
        '</form>' +
        '<div class="qeq-error" id="qeqError" role="alert" hidden></div>' +
        '<div class="qeq-result" id="qeqResult" aria-live="polite"></div>' +
      '</div></div>';

    var inpA = container.querySelector('#qeqA');
    var inpB = container.querySelector('#qeqB');
    var inpC = container.querySelector('#qeqC');
    var elDp = container.querySelector('#qeqDp');
    var elErr = container.querySelector('#qeqError');
    var elRes = container.querySelector('#qeqResult');
    var elForm = container.querySelector('#qeqForm');
    var chips = Array.prototype.slice.call(container.querySelectorAll('.qeq-chip'));

    /* 默认填一个示例，打开页面即可看到完整输出 */
    inpA.value = '1'; inpB.value = '-4'; inpC.value = '3';
    elDp.textContent = String(dp);

    function markChips() {
      var a = inpA.value.trim(), b = inpB.value.trim(), c = inpC.value.trim();
      chips.forEach(function (ch) {
        var on = ch.getAttribute('data-a') === a && ch.getAttribute('data-b') === b && ch.getAttribute('data-c') === c;
        ch.classList.toggle('is-on', on);
      });
    }

    function solveNow() {
      var res = solveQuadratic(inpA.value, inpB.value, inpC.value, dp);
      markChips();
      if (!res.ok) {
        elRes.innerHTML = '';
        if (res.empty) {
          elErr.hidden = true;
          elRes.innerHTML = '<div class="qeq-empty">填写 a、b、c 三个系数（可为整数、小数或分数；留空按 0 处理），即可查看精确解与近似值。</div>';
        } else {
          elErr.textContent = res.error;
          elErr.hidden = false;
        }
        return;
      }
      elErr.hidden = true;
      elRes.innerHTML = resultHTML(res);
    }

    function setDp(next) {
      next = clampDp(next);
      if (next === dp) return;
      dp = next;
      elDp.textContent = String(dp);
      try { localStorage.setItem(DP_KEY, String(dp)); } catch (e) {}
      solveNow();
    }

    elForm.addEventListener('submit', function (e) {
      e.preventDefault();
      solveNow();
    });

    [inpA, inpB, inpC].forEach(function (inp) {
      inp.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(solveNow, 140);
      });
    });

    container.querySelectorAll('.qeq-step').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setDp(dp + parseInt(btn.getAttribute('data-dp'), 10));
      });
    });

    chips.forEach(function (ch) {
      ch.addEventListener('click', function () {
        inpA.value = ch.getAttribute('data-a');
        inpB.value = ch.getAttribute('data-b');
        inpC.value = ch.getAttribute('data-c');
        solveNow();
      });
    });

    solveNow();
  }

  window.ShixiangQeq = { solve: solveQuadratic, mount: mount };
})();
