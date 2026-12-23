/* ============================================================================
   鹤光拾星 · 精准绘图板  (window.ShixiangPlotter)
   ----------------------------------------------------------------------------
   横轴与纵轴共用同一个像素/单位比例尺，所以圆永远是圆、不会变成椭圆。
   支持：函数 y=f(x)（多行叠加）、参数方程、极坐标 r(θ)、隐式曲线 F(x,y)=0、
   几何作图（点、线段、直线、射线、向量、多边形、圆、椭圆、角与派生点）。
   交互：拖动平移、滚轮缩放（以鼠标为中心）、双指捏合、坐标读数、导出 SVG/PNG。
   ========================================================================== */
(function () {
  'use strict';

  var W = 820, H = 560;
  var PAPER = '#fffefb', INK = '#15213a', AXIS = '#1c2a45', MUTED = '#8b93a5', GRID_MINOR = '#f0ece2', GRID_MAJOR = '#e2ddcf';
  var COLORS = ['#ec6b38', '#2f4b8f', '#2f8f6b', '#c98a2c', '#b8414f', '#6d4fa1'];
  var FONT_UI = "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif";
  var FONT_MATH = "Georgia, 'Times New Roman', 'Cambria Math', serif";
  var FONT_NUM = "'Cascadia Code', Consolas, 'Courier New', monospace";
  var MIN_SCALE = 5, MAX_SCALE = 800;
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  /* ==========================================================================
     一、表达式引擎：词法 → 语法树 → 闭包求值
     ========================================================================== */

  var FUNCS = {
    sin: { min: 1, max: 1, f: function (a, deg) { return Math.sin(deg ? a[0] * D2R : a[0]); } },
    cos: { min: 1, max: 1, f: function (a, deg) { return Math.cos(deg ? a[0] * D2R : a[0]); } },
    tan: { min: 1, max: 1, f: function (a, deg) { return Math.tan(deg ? a[0] * D2R : a[0]); } },
    cot: { min: 1, max: 1, f: function (a, deg) { var x = deg ? a[0] * D2R : a[0]; return Math.cos(x) / Math.sin(x); } },
    sec: { min: 1, max: 1, f: function (a, deg) { return 1 / Math.cos(deg ? a[0] * D2R : a[0]); } },
    csc: { min: 1, max: 1, f: function (a, deg) { return 1 / Math.sin(deg ? a[0] * D2R : a[0]); } },
    asin: { min: 1, max: 1, f: function (a, deg) { var v = Math.asin(a[0]); return deg ? v * R2D : v; } },
    acos: { min: 1, max: 1, f: function (a, deg) { var v = Math.acos(a[0]); return deg ? v * R2D : v; } },
    atan: { min: 1, max: 1, f: function (a, deg) { var v = Math.atan(a[0]); return deg ? v * R2D : v; } },
    atan2: { min: 2, max: 2, f: function (a, deg) { var v = Math.atan2(a[0], a[1]); return deg ? v * R2D : v; } },
    sinh: { min: 1, max: 1, f: function (a) { return Math.sinh(a[0]); } },
    cosh: { min: 1, max: 1, f: function (a) { return Math.cosh(a[0]); } },
    tanh: { min: 1, max: 1, f: function (a) { return Math.tanh(a[0]); } },
    sqrt: { min: 1, max: 1, f: function (a) { return Math.sqrt(a[0]); } },
    cbrt: { min: 1, max: 1, f: function (a) { return Math.cbrt(a[0]); } },
    abs: { min: 1, max: 1, f: function (a) { return Math.abs(a[0]); } },
    ln: { min: 1, max: 1, f: function (a) { return Math.log(a[0]); } },
    log: { min: 1, max: 1, f: function (a) { return Math.log10(a[0]); } },
    log2: { min: 1, max: 1, f: function (a) { return Math.log2(a[0]); } },
    exp: { min: 1, max: 1, f: function (a) { return Math.exp(a[0]); } },
    floor: { min: 1, max: 1, f: function (a) { return Math.floor(a[0]); } },
    ceil: { min: 1, max: 1, f: function (a) { return Math.ceil(a[0]); } },
    round: { min: 1, max: 1, f: function (a) { return Math.round(a[0]); } },
    sign: { min: 1, max: 1, f: function (a) { return Math.sign(a[0]); } },
    pow: { min: 2, max: 2, f: function (a) { return Math.pow(a[0], a[1]); } },
    min: { min: 2, max: 16, f: function (a) { return Math.min.apply(null, a); } },
    max: { min: 2, max: 16, f: function (a) { return Math.max.apply(null, a); } },
    hypot: { min: 2, max: 16, f: function (a) { return Math.hypot.apply(null, a); } },
    rad: { min: 1, max: 1, f: function (a) { return a[0] * D2R; } }
  };

  var CONSTS = { pi: Math.PI, PI: Math.PI, 'π': Math.PI, e: Math.E, tau: Math.PI * 2 };

  function tokenize(src) {
    var s = String(src), i = 0, n = s.length, out = [];
    while (i < n) {
      var ch = s.charAt(i);
      if (/\s/.test(ch)) { i++; continue; }
      var numMatch = null;
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s.charAt(i + 1)))) {
        numMatch = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
      }
      if (numMatch) {
        out.push({ t: 'num', v: parseFloat(numMatch[0]) });
        i += numMatch[0].length;
        continue;
      }
      if (/[A-Za-z_\u0370-\u03ff]/.test(ch)) {
        var m = /^[A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*/.exec(s.slice(i));
        out.push({ t: 'id', v: m[0] });
        i += m[0].length;
        continue;
      }
      if ('+-*/^(),.'.indexOf(ch) !== -1) {
        out.push({ t: ch });
        i++;
        continue;
      }
      throw new Error('表达式中有无法识别的字符 “' + ch + '”');
    }
    out.push({ t: 'eof' });
    return out;
  }

  function parseExpression(src) {
    var tokens = tokenize(src), p = 0;
    function peek() { return tokens[p]; }
    function eat(t) {
      if (tokens[p].t === t) return tokens[p++];
      throw new Error('缺少 “' + t + '”');
    }
    function parseExpr() {
      var node = parseTerm();
      while (peek().t === '+' || peek().t === '-') {
        var op = tokens[p++].t;
        node = { k: 'bin', op: op, a: node, b: parseTerm() };
      }
      return node;
    }
    function parseTerm() {
      var node = parseUnary();
      while (peek().t === '*' || peek().t === '/') {
        var op = tokens[p++].t;
        node = { k: 'bin', op: op, a: node, b: parseUnary() };
      }
      return node;
    }
    function parseUnary() {
      if (peek().t === '-') { p++; return { k: 'neg', a: parseUnary() }; }
      if (peek().t === '+') { p++; return parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      var base = parsePrimary();
      if (peek().t === '^') { p++; return { k: 'bin', op: '^', a: base, b: parseUnary() }; }
      return base;
    }
    function parsePrimary() {
      var tk = peek();
      if (tk.t === 'num') { p++; return { k: 'num', v: tk.v }; }
      if (tk.t === '(') {
        p++;
        var inner = parseExpr();
        eat(')');
        return inner;
      }
      if (tk.t === 'id') {
        p++;
        if (peek().t === '(') {
          p++;
          var args = [];
          if (peek().t !== ')') {
            args.push(parseExpr());
            while (peek().t === ',') { p++; args.push(parseExpr()); }
          }
          eat(')');
          return { k: 'call', name: tk.v, args: args };
        }
        if (peek().t === '.') {
          p++;
          var field = eat('id');
          return { k: 'member', obj: tk.v, prop: field.v };
        }
        return { k: 'var', name: tk.v };
      }
      if (tk.t === 'eof') throw new Error('表达式不完整');
      throw new Error('意外的符号 “' + (tk.v !== undefined ? tk.v : tk.t) + '”');
    }
    var ast = parseExpr();
    if (peek().t !== 'eof') throw new Error('表达式末尾有多余内容');
    return ast;
  }

  function compileCall(node, deg) {
    var name = node.name;
    var spec = FUNCS[name];
    if (!spec) throw new Error('未知函数 “' + name + '”');
    if (node.args.length < spec.min || node.args.length > spec.max) {
      var need = spec.min === spec.max ? String(spec.min) : spec.min + '—' + spec.max;
      throw new Error('函数 ' + name + ' 需要 ' + need + ' 个参数，实际给了 ' + node.args.length + ' 个');
    }
    var argFns = node.args.map(function (a) { return compileNode(a, deg); });
    var n = argFns.length;
    // 第二参数是「角度制模式」开关：仅三角函数会使用它，其余函数忽略
    var f = spec.f;
    if (n === 1) { var a0 = argFns[0]; return function (s) { return f([a0(s)], deg); }; }
    if (n === 2) { var b0 = argFns[0], b1 = argFns[1]; return function (s) { return f([b0(s), b1(s)], deg); }; }
    return function (s) {
      var vals = new Array(n);
      for (var i = 0; i < n; i++) vals[i] = argFns[i](s);
      return f(vals, deg);
    };
  }

  function compileNode(node, deg) {
    switch (node.k) {
      case 'num': {
        var cv = node.v;
        return function () { return cv; };
      }
      case 'var': {
        var name = node.name;
        if (Object.prototype.hasOwnProperty.call(CONSTS, name)) {
          var kc = CONSTS[name];
          return function (s) {
            if (s && Object.prototype.hasOwnProperty.call(s, name)) {
              var sv = s[name];
              if (typeof sv !== 'number') throw new Error('“' + name + '”不是数，请写成 ' + name + '.x 或 ' + name + '.y');
              return sv;
            }
            return kc;
          };
        }
        return function (s) {
          if (s && Object.prototype.hasOwnProperty.call(s, name)) {
            var v = s[name];
            if (typeof v !== 'number') throw new Error('“' + name + '”不是数，请写成 ' + name + '.x 或 ' + name + '.y');
            return v;
          }
          throw new Error('未知变量 “' + name + '”');
        };
      }
      case 'member': {
        var obj = node.obj, prop = node.prop;
        if (prop !== 'x' && prop !== 'y') throw new Error('只能取点的 .x 或 .y 坐标');
        return function (s) {
          var o = s ? s[obj] : undefined;
          if (!o || typeof o !== 'object' || typeof o[prop] !== 'number') throw new Error('未知的点 “' + obj + '”');
          return o[prop];
        };
      }
      case 'neg': {
        var na = compileNode(node.a, deg);
        return function (s) { return -na(s); };
      }
      case 'bin': {
        var ba = compileNode(node.a, deg), bb = compileNode(node.b, deg);
        switch (node.op) {
          case '+': return function (s) { return ba(s) + bb(s); };
          case '-': return function (s) { return ba(s) - bb(s); };
          case '*': return function (s) { return ba(s) * bb(s); };
          case '/': return function (s) { return ba(s) / bb(s); };
          case '^': return function (s) { return Math.pow(ba(s), bb(s)); };
        }
        break;
      }
      case 'call':
        return compileCall(node, deg);
    }
    throw new Error('表达式解析失败');
  }

  function compileExpr(src, deg) {
    return compileNode(parseExpression(String(src == null ? '' : src).trim()), !!deg);
  }

  /* ==========================================================================
     二、通用小工具
     ========================================================================== */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function splitTop(str) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      if (ch === '(') { depth++; cur += ch; }
      else if (ch === ')') { depth--; cur += ch; }
      else if (ch === ',' && depth === 0) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function niceStep(scale, minPx) {
    var raw = minPx / scale;
    if (!(raw > 0)) return 1;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
    return step * mag;
  }

  function tickDecimals(step) {
    return Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  }

  function fmtTick(v, dec) {
    var s = v.toFixed(dec);
    if (/^-0(\.0+)?$/.test(s)) s = s.slice(1);
    return s;
  }

  function shortLabel(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > 18 ? t.slice(0, 17) + '…' : t;
  }

  /* 表达式 → LaTeX：图例与控件标签统一交给 KaTeX 排版，不再以纯文本显示公式 */
  function katexHTML(tex) {
    try {
      if (!window.katex) return null;
      return window.katex.renderToString(String(tex), { displayMode: false, throwOnError: false, strict: 'ignore' });
    } catch (e) { return null; }
  }

  function texNum(v) {
    var s = String(v);
    var m = /^([+-]?[\d.]+)e([+-]?\d+)$/i.exec(s);
    if (m) return m[1] + '\\times 10^{' + Number(m[2]) + '}';
    return s;
  }

  var TEX_FUNCS = {
    sin: '\\sin', cos: '\\cos', tan: '\\tan', cot: '\\cot', sec: '\\sec', csc: '\\csc',
    asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
    ln: '\\ln', log: '\\log', log2: '\\log_{2}', exp: '\\exp'
  };
  var TEX_VARS = {
    pi: '\\pi', PI: '\\pi', 'π': '\\pi', tau: '2\\pi', e: '\\mathrm{e}',
    alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', delta: '\\delta', theta: '\\theta',
    varphi: '\\varphi', phi: '\\phi', omega: '\\omega', lambda: '\\lambda', mu: '\\mu', sigma: '\\sigma'
  };

  function astToTex(node, parentPrec, rightSide) {
    parentPrec = parentPrec || 0;
    var out = '', myPrec = 5;
    switch (node.k) {
      case 'num': out = texNum(node.v); break;
      case 'var':
        out = TEX_VARS[node.name] || (/^[A-Za-z]$/.test(node.name) ? node.name : '\\mathrm{' + String(node.name).replace(/_/g, '\\_') + '}');
        break;
      case 'member':
        out = astToTex({ k: 'var', name: node.obj }, 5, false) + '_{' + (/^[A-Za-z]$/.test(node.prop) ? node.prop : '\\mathrm{' + String(node.prop).replace(/_/g, '\\_') + '}') + '}';
        break;
      case 'neg':
        out = '-' + astToTex(node.a, 2, true);
        myPrec = 3;
        break;
      case 'call': {
        var args = node.args || [], name = node.name;
        if (name === 'sqrt' && args.length === 1) out = '\\sqrt{' + astToTex(args[0], 0, false) + '}';
        else if (name === 'cbrt' && args.length === 1) out = '\\sqrt[3]{' + astToTex(args[0], 0, false) + '}';
        else if (name === 'abs' && args.length === 1) out = '\\left|' + astToTex(args[0], 0, false) + '\\right|';
        else if (name === 'floor' && args.length === 1) out = '\\left\\lfloor ' + astToTex(args[0], 0, false) + '\\right\\rfloor';
        else if (name === 'ceil' && args.length === 1) out = '\\left\\lceil ' + astToTex(args[0], 0, false) + '\\right\\rceil';
        else if (name === 'pow' && args.length === 2) {
          out = astToTex(args[0], 4, false) + '^{' + astToTex(args[1], 0, false) + '}';
          myPrec = 4;
        } else {
          var fn = TEX_FUNCS[name] || ('\\operatorname{' + String(name).replace(/_/g, '\\_') + '}');
          out = fn + '\\left(' + args.map(function (a) { return astToTex(a, 0, false); }).join(', ') + '\\right)';
        }
        break;
      }
      case 'bin': {
        var op = node.op;
        if (op === '/') out = '\\frac{' + astToTex(node.a, 0, false) + '}{' + astToTex(node.b, 0, false) + '}';
        else if (op === '^') {
          out = astToTex(node.a, 4, false) + '^{' + astToTex(node.b, 0, false) + '}';
          myPrec = 4;
        } else {
          myPrec = (op === '+' || op === '-') ? 1 : 2;
          out = astToTex(node.a, myPrec, false) + (op === '*' ? '\\cdot ' : op) + astToTex(node.b, myPrec, true);
        }
        break;
      }
      default: throw new Error('无法转换为 LaTeX');
    }
    if (myPrec < parentPrec || (rightSide && myPrec === parentPrec && myPrec <= 2)) out = '\\left(' + out + '\\right)';
    return out;
  }

  function exprToTex(src) {
    return astToTex(parseExpression(String(src == null ? '' : src)), 0, false);
  }
  function equationToTex(src) {
    var s = String(src == null ? '' : src).trim();
    var eq = s.indexOf('=');
    if (eq !== -1 && s.indexOf('=', eq + 1) !== -1) throw new Error('等号过多');
    if (eq === -1) return exprToTex(s) + '=0';
    return exprToTex(s.slice(0, eq)) + '=' + exprToTex(s.slice(eq + 1));
  }
  function safeTex(fn) { try { return fn(); } catch (e) { return ''; } }

  function n1(v) { return v.toFixed(1); }

  /* 把屏幕坐标直线裁剪到画布（可限制参数范围：射线 t0=0，直线 t0=-Infinity） */
  function clipLine(p, q, tMinInit, tMaxInit) {
    var dx = q.x - p.x, dy = q.y - p.y;
    var t0 = tMinInit, t1 = tMaxInit;
    var PAD = 24;
    var bounds = [[p.x, dx, -PAD, W + PAD], [p.y, dy, -PAD, H + PAD]];
    for (var i = 0; i < 2; i++) {
      var o = bounds[i][0], d = bounds[i][1], lo = bounds[i][2], hi = bounds[i][3];
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) return null;
        continue;
      }
      var a = (lo - o) / d, b = (hi - o) / d;
      if (a > b) { var tmp = a; a = b; b = tmp; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return null;
    }
    return [
      { x: p.x + dx * t0, y: p.y + dy * t0 },
      { x: p.x + dx * t1, y: p.y + dy * t1 }
    ];
  }

  /* ==========================================================================
     三、派生点函数（几何作图用）
     ========================================================================== */

  var PT_FUNCS = { mid: 1, foot: 1, sym: 1, inter: 1, circum: 1, rot: 1, on: 1, unit: 1, polar: 1 };

  function evalPtFunc(fn, args, gpt, gnum) {
    function need(n) {
      if (args.length < n) throw new Error(fn + ' 需要至少 ' + n + ' 个参数');
    }
    switch (fn) {
      case 'mid': {
        need(2);
        var A = gpt(args[0]), B = gpt(args[1]);
        return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      }
      case 'foot': {
        need(3);
        var P = gpt(args[0]), A1 = gpt(args[1]), B1 = gpt(args[2]);
        var vx = B1.x - A1.x, vy = B1.y - A1.y;
        var L2 = vx * vx + vy * vy;
        if (L2 < 1e-15) throw new Error('foot：A、B 两点重合，无法确定直线');
        var t = ((P.x - A1.x) * vx + (P.y - A1.y) * vy) / L2;
        return { x: A1.x + t * vx, y: A1.y + t * vy };
      }
      case 'sym': {
        need(3);
        var F = evalPtFunc('foot', args, gpt, gnum);
        var S0 = gpt(args[0]);
        return { x: 2 * F.x - S0.x, y: 2 * F.y - S0.y };
      }
      case 'inter': {
        need(4);
        var A2 = gpt(args[0]), B2 = gpt(args[1]), C2 = gpt(args[2]), D2 = gpt(args[3]);
        var r1x = B2.x - A2.x, r1y = B2.y - A2.y, r2x = D2.x - C2.x, r2y = D2.y - C2.y;
        var den = r1x * r2y - r1y * r2x;
        if (Math.abs(den) < 1e-12) throw new Error('inter：两直线平行或重合，没有唯一交点');
        var t2 = ((C2.x - A2.x) * r2y - (C2.y - A2.y) * r2x) / den;
        return { x: A2.x + t2 * r1x, y: A2.y + t2 * r1y };
      }
      case 'circum': {
        need(3);
        var A3 = gpt(args[0]), B3 = gpt(args[1]), C3 = gpt(args[2]);
        var d = 2 * (A3.x * (B3.y - C3.y) + B3.x * (C3.y - A3.y) + C3.x * (A3.y - B3.y));
        if (Math.abs(d) < 1e-12) throw new Error('circum：三点共线，没有外接圆');
        var a2 = A3.x * A3.x + A3.y * A3.y, b2 = B3.x * B3.x + B3.y * B3.y, c2 = C3.x * C3.x + C3.y * C3.y;
        return {
          x: (a2 * (B3.y - C3.y) + b2 * (C3.y - A3.y) + c2 * (A3.y - B3.y)) / d,
          y: (a2 * (C3.x - B3.x) + b2 * (A3.x - C3.x) + c2 * (B3.x - A3.x)) / d
        };
      }
      case 'rot': {
        need(3);
        var P4 = gpt(args[0]), O4 = gpt(args[1]);
        var ang = gnum(args[2]) * D2R;
        var dx4 = P4.x - O4.x, dy4 = P4.y - O4.y;
        var c4 = Math.cos(ang), s4 = Math.sin(ang);
        return { x: O4.x + dx4 * c4 - dy4 * s4, y: O4.y + dx4 * s4 + dy4 * c4 };
      }
      case 'on': {
        need(3);
        var A5 = gpt(args[0]), B5 = gpt(args[1]);
        var t5 = gnum(args[2]);
        return { x: A5.x + t5 * (B5.x - A5.x), y: A5.y + t5 * (B5.y - A5.y) };
      }
      case 'unit': {
        need(3);
        var P6 = gpt(args[0]), Q6 = gpt(args[1]);
        var len6 = gnum(args[2]);
        var dx6 = Q6.x - P6.x, dy6 = Q6.y - P6.y, dd6 = Math.hypot(dx6, dy6);
        if (dd6 < 1e-15) throw new Error('unit：两点重合，无法确定方向');
        return { x: P6.x + dx6 / dd6 * len6, y: P6.y + dy6 / dd6 * len6 };
      }
      case 'polar': {
        need(3);
        var O7 = gpt(args[0]);
        var r7 = gnum(args[1]), ang7 = gnum(args[2]) * D2R;
        return { x: O7.x + r7 * Math.cos(ang7), y: O7.y + r7 * Math.sin(ang7) };
      }
    }
    throw new Error('未知的点函数 “' + fn + '”');
  }

  /* ==========================================================================
     四、界面模板与预设
     ========================================================================== */

  var TEMPLATE = [
    '<div class="plotter-layout">',
    '  <aside class="plot-controls" aria-label="绘图参数">',
    '    <div class="plot-tabs" role="tablist">',
    '      <button type="button" class="plot-tab" role="tab" data-plot-tab="func">函数</button>',
    '      <button type="button" class="plot-tab" role="tab" data-plot-tab="param">参数</button>',
    '      <button type="button" class="plot-tab" role="tab" data-plot-tab="polar">极坐标</button>',
    '      <button type="button" class="plot-tab" role="tab" data-plot-tab="implicit">隐式</button>',
    '    </div>',
    '    <div class="plot-pane" data-pane="func">',
    '      <div class="plot-field"><label>函数表达式 <span>每行一条，最多 6 条</span></label>',
    '        <textarea class="plot-input" data-plot-input="func" spellcheck="false" placeholder="y = sin(x)&#10;y = x^2/4 - 2"></textarea></div>',
    '      <div class="plot-check-row"><label class="plot-check"><input type="checkbox" data-plot-check="deg"> 三角函数用角度制</label></div>',
    '    </div>',
    '    <div class="plot-pane" data-pane="param" hidden>',
    '      <div class="plot-field"><label>' + (katexHTML('x(t)') || 'x(t)') + ' <span>变量 t</span></label><input class="plot-input" data-plot-input="paramX" spellcheck="false" autocomplete="off"></div>',
    '      <div class="plot-field"><label>' + (katexHTML('y(t)') || 'y(t)') + ' <span>变量 t</span></label><input class="plot-input" data-plot-input="paramY" spellcheck="false" autocomplete="off"></div>',
    '      <div class="plot-row">',
    '        <div class="plot-field"><label>t 起点</label><input class="plot-input" data-plot-input="paramT0" spellcheck="false" autocomplete="off"></div>',
    '        <div class="plot-field"><label>t 终点</label><input class="plot-input" data-plot-input="paramT1" spellcheck="false" autocomplete="off"></div>',
    '      </div>',
    '    </div>',
    '    <div class="plot-pane" data-pane="polar" hidden>',
    '      <div class="plot-field"><label>' + (katexHTML('r=f(t)') || 'r = f(t)') + ' <span>极角 t，可写 t 或 theta</span></label><input class="plot-input" data-plot-input="polar" spellcheck="false" autocomplete="off" placeholder="3*cos(3*t)"></div>',
    '    </div>',
    '    <div class="plot-pane" data-pane="implicit" hidden>',
    '      <div class="plot-field"><label>' + (katexHTML('F(x,y)=0') || 'F(x, y) = 0') + ' <span>变量 x、y，可含等号</span></label><input class="plot-input" data-plot-input="implicit" spellcheck="false" autocomplete="off" placeholder="x^2/9 + y^2/4 - 1 = 0"></div>',
    '    </div>',
    '    <div class="plot-error" role="alert"></div>',
    '    <div class="plot-section-title">预设示例</div>',
    '    <div class="plot-presets" id="pltPresets"></div>',
    '    <div class="plot-section-title">几何作图</div>',
    '    <div class="plot-field"><label>点、线与圆 <span>每行一条，与上方曲线叠加</span></label>',
    '      <textarea class="plot-input" data-plot-input="geom" spellcheck="false" style="height:104px" placeholder="A=(0,0)&#10;B=(4,0)&#10;C=(0,3)&#10;H=foot(A,B,C)&#10;polygon A,B,C&#10;segment C,H"></textarea></div>',
    '    <div class="plot-check-row">',
    '      <label class="plot-check"><input type="checkbox" data-plot-check="grid"> 网格</label>',
    '      <label class="plot-check"><input type="checkbox" data-plot-check="labels"> 点标签</label>',
    '    </div>',
    '  </aside>',
    '  <section class="plot-stage-wrap">',
    '    <div class="plot-stage-bar">',
    '      <div class="legend"></div>',
    '      <div class="plot-readout">移动鼠标查看坐标</div>',
    '      <button type="button" class="btn btn-ghost" data-plot-act="reset" title="回到原点、恢复默认比例">重置视图</button>',
    '      <button type="button" class="btn btn-ghost" data-plot-act="zoom-in" title="以画面中心放大">放大</button>',
    '      <button type="button" class="btn btn-ghost" data-plot-act="zoom-out" title="以画面中心缩小">缩小</button>',
    '      <button type="button" class="btn btn-ghost" data-plot-act="svg" title="导出矢量图">导出 SVG</button>',
    '      <button type="button" class="btn btn-ghost" data-plot-act="png" title="导出 2 倍高清位图">导出 PNG</button>',
    '    </div>',
    '    <div class="plot-stage"></div>',
    '    <div class="plot-hint"><b>操作：</b>拖动平移 · 滚轮缩放（以鼠标位置为中心）· 触屏双指捏合 · 鼠标停留读取坐标。横纵轴使用同一比例尺，1 个单位在横、纵方向都是同样的像素数，因此圆不会变形成椭圆。绘制出的图与坐标轴刻度一致，可导出 SVG 或 2 倍 PNG。</div>',
    '    <div class="plot-hint"><b>几何语法：</b>A=(1,2) 定义点（坐标可写表达式，引用已有点写作 A.x、A.y）；线段 A,B、直线 A,B、射线 A,B、向量 A,B、多边形 A,B,C（三角形 A,B,C）、圆 O,r=2（或 圆 O,A 表示过点 A）、椭圆 O,3,2、角 A,B,C（B 为顶点，直角自动画成方角）。派生点：M=mid(A,B) 中点、H=foot(P,A,B) 垂足、S=sym(P,A,B) 对称点、I=inter(A,B,C,D) 两直线交点、O=circum(A,B,C) 外心、Q=rot(P,O,60) 绕 O 逆时针转 60°、T=on(A,B,0.5) 定比分点、U=unit(A,B,2) 沿 AB 方向量取 2、V=polar(O,2,45) 以 O 为极点取点。以下划线开头的点（如 _T=(1,0)）只参与作图，不显示点与标签。# 号后为注释。</div>',
    '  </section>',
    '</div>'
  ].join('\n');

  var PRESETS = [
    { name: '抛物线', tab: 'func', set: { func: 'y = x^2/4 - 2' }, view: { scale: 40, cx: 0, cy: 0 } },
    { name: '正弦与余弦', tab: 'func', set: { func: 'y = sin(x)\ny = cos(x)' }, view: { scale: 40, cx: 0, cy: 0 } },
    { name: '玫瑰线', tab: 'polar', set: { polar: '3*cos(3*t)' }, view: { scale: 66, cx: 0, cy: 0 } },
    { name: '心脏线', tab: 'polar', set: { polar: '2*(1 + cos(t))' }, view: { scale: 58, cx: 1, cy: 0 } },
    { name: '椭圆', tab: 'implicit', set: { implicit: 'x^2/9 + y^2/4 - 1 = 0' }, view: { scale: 62, cx: 0, cy: 0 } },
    { name: '双曲线', tab: 'implicit', set: { implicit: 'x^2/4 - y^2/3 - 1 = 0' }, view: { scale: 56, cx: 0, cy: 0 } },
    {
      name: '单位圆与切线', tab: 'func',
      set: {
        func: '',
        geom: 'O=(0,0)\nA=(1,0)\nP=(cos(pi/3),sin(pi/3))\n_T1=(1,-1.4)\n_T2=(1,1.4)\ncircle O,r=1\nline _T1,_T2\nsegment O,P\nsegment P,A\nangle P,O,A'
      },
      view: { scale: 124, cx: 0.55, cy: 0.32 }
    },
    {
      name: '等边三角形', tab: 'func',
      set: {
        func: '',
        geom: 'A=(0,2)\nB=(-sqrt(3),-1)\nC=(sqrt(3),-1)\nO=(0,0)\npolygon A,B,C\ncircle O,r=2\nsegment O,A\nsegment O,B\nsegment O,C'
      },
      view: { scale: 92, cx: 0, cy: 0.45 }
    },
    {
      name: '直角三角形与高', tab: 'func',
      set: {
        func: '',
        geom: 'A=(0,0)\nB=(4,0)\nC=(0,3)\nH=foot(A,B,C)\npolygon A,B,C\nsegment C,H\nangle B,A,C\nangle A,H,C'
      },
      view: { scale: 92, cx: 1.75, cy: 1.25 }
    },
    {
      name: '外接圆', tab: 'func',
      set: {
        func: '',
        geom: 'O=(0,0)\nA=(2,0)\nB=rot(A,O,110)\nC=rot(A,O,235)\nO2=circum(A,B,C)\ncircle O2,A\npolygon A,B,C\nsegment O2,A\nsegment O2,B\nsegment O2,C'
      },
      view: { scale: 92, cx: 0, cy: 0.1 }
    }
  ];

  /* ==========================================================================
     五、挂载
     ========================================================================== */

  function mount(container) {
    if (!container) return;
    var state = {
      cx: 0, cy: 0, scale: 40,
      tab: 'func', deg: false, grid: true, labels: true,
      inputs: {
        func: 'y = sin(x)\ny = x^2/4 - 2',
        paramX: '3*cos(t)', paramY: '2*sin(t)', paramT0: '0', paramT1: '2*pi',
        polar: '2*(1 + cos(t))',
        implicit: 'x^2 + y^2 - 9 = 0',
        geom: ''
      }
    };
    var lastView = null;
    var compileCache = new Map();

    container.innerHTML = TEMPLATE;

    var stage = container.querySelector('.plot-stage');
    var errEl = container.querySelector('.plot-error');
    var legendEl = container.querySelector('.plot-stage-bar .legend');
    var readoutEl = container.querySelector('.plot-readout');
    var tabs = Array.prototype.slice.call(container.querySelectorAll('[data-plot-tab]'));
    var panes = Array.prototype.slice.call(container.querySelectorAll('.plot-pane'));
    var inputEls = Array.prototype.slice.call(container.querySelectorAll('[data-plot-input]'));
    var checkEls = Array.prototype.slice.call(container.querySelectorAll('[data-plot-check]'));

    // 预设按钮
    var presetWrap = container.querySelector('#pltPresets');
    presetWrap.innerHTML = PRESETS.map(function (p, i) {
      return '<button type="button" class="plot-preset" data-plot-preset="' + i + '">' + p.name + '</button>';
    }).join('');

    function ce(src, deg) {
      var key = (deg ? 'd|' : 'r|') + src;
      if (compileCache.has(key)) return compileCache.get(key);
      var f = compileExpr(src, deg);
      compileCache.set(key, f);
      return f;
    }

    function syncInputs() {
      inputEls.forEach(function (el) {
        var k = el.dataset.plotInput;
        if (state.inputs[k] !== undefined) el.value = state.inputs[k];
      });
      checkEls.forEach(function (el) {
        var k = el.dataset.plotCheck;
        if (k === 'deg') el.checked = state.deg;
        else if (k === 'grid') el.checked = state.grid;
        else if (k === 'labels') el.checked = state.labels;
      });
      tabs.forEach(function (b) {
        var on = b.dataset.plotTab === state.tab;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      panes.forEach(function (p) { p.hidden = p.dataset.pane !== state.tab; });
    }

    /* ---------------------------------------------------------------------- 渲染 */
    function render() {
      var scale = state.scale;
      var xMin = state.cx - W / (2 * scale), xMax = state.cx + W / (2 * scale);
      var yMin = state.cy - H / (2 * scale), yMax = state.cy + H / (2 * scale);
      lastView = { xMin: xMin, xMax: xMax, yMin: yMin, yMax: yMax };

      function sx(x) { return (x - xMin) * scale; }
      function sy(y) { return (yMax - y) * scale; }

      var errors = [];
      var legend = [];
      var colorIdx = 0;

      /* ---------- 网格 ---------- */
      var major = niceStep(scale, 52);
      var minor = major / 5;
      var dec = tickDecimals(major);
      var gridSvg = '';
      if (state.grid) {
        var drawMinor = minor * scale >= 10;
        var dm = '', dM = '';
        var kx0 = Math.ceil((xMin - 1e-9) / minor), kx1 = Math.floor((xMax + 1e-9) / minor);
        if (kx1 - kx0 < 3000) {
          for (var kx = kx0; kx <= kx1; kx++) {
            if (kx % 5 === 0) { if (kx !== 0) dM += 'M' + n1(sx(kx * minor)) + ' 0V' + H; }
            else if (drawMinor) dm += 'M' + n1(sx(kx * minor)) + ' 0V' + H;
          }
        }
        var ky0 = Math.ceil((yMin - 1e-9) / minor), ky1 = Math.floor((yMax + 1e-9) / minor);
        if (ky1 - ky0 < 3000) {
          for (var ky = ky0; ky <= ky1; ky++) {
            if (ky % 5 === 0) { if (ky !== 0) dM += 'M0 ' + n1(sy(ky * minor)) + 'H' + W; }
            else if (drawMinor) dm += 'M0 ' + n1(sy(ky * minor)) + 'H' + W;
          }
        }
        if (dm) gridSvg += '<path d="' + dm + '" fill="none" stroke="' + GRID_MINOR + '" stroke-width="1"/>';
        if (dM) gridSvg += '<path d="' + dM + '" fill="none" stroke="' + GRID_MAJOR + '" stroke-width="1"/>';
      }

      /* ---------- 坐标轴与刻度 ---------- */
      var axisY = clamp(sy(0), 6, H - 6);
      var axisX = clamp(sx(0), 6, W - 6);
      var zeroVisible = (xMin < 0 && xMax > 0 && yMin < 0 && yMax > 0);
      var axesSvg = '';
      axesSvg += '<path d="M0 ' + n1(axisY) + 'H' + (W - 8) + '" fill="none" stroke="' + AXIS + '" stroke-width="1.25" stroke-opacity=".78" marker-end="url(#pltArrow)"/>';
      axesSvg += '<path d="M' + n1(axisX) + ' ' + H + 'V8" fill="none" stroke="' + AXIS + '" stroke-width="1.25" stroke-opacity=".78" marker-end="url(#pltArrow)"/>';

      var tickLabelY = (axisY > H - 26) ? axisY - 9 : axisY + 16;
      var tickLen = 4.2;
      var mk0 = Math.ceil((xMin - 1e-9) / major), mk1 = Math.floor((xMax + 1e-9) / major);
      if (mk1 - mk0 < 600) {
        for (var mx = mk0; mx <= mk1; mx++) {
          var wx = mx * major, px = sx(wx);
          axesSvg += '<path d="M' + n1(px) + ' ' + n1(axisY - tickLen) + 'V' + n1(axisY + tickLen) + '" stroke="' + AXIS + '" stroke-width="1.1" stroke-opacity=".7"/>';
          if (mx !== 0) {
            axesSvg += '<text x="' + n1(px) + '" y="' + n1(tickLabelY) + '" text-anchor="middle" font-family="' + FONT_NUM + '" font-size="11.5" fill="' + MUTED + '">' + fmtTick(wx, dec) + '</text>';
          }
        }
      }
      var my0 = Math.ceil((yMin - 1e-9) / major), my1 = Math.floor((yMax + 1e-9) / major);
      var yLabelAnchorEnd = axisX > 46;
      var yLabelX = yLabelAnchorEnd ? axisX - 9 : axisX + 9;
      if (my1 - my0 < 600) {
        for (var my = my0; my <= my1; my++) {
          var wy = my * major, py = sy(wy);
          if (py < 12 || py > H - 4) { /* 贴近边缘的刻度仍画，标签略去 */ }
          axesSvg += '<path d="M' + n1(axisX - tickLen) + ' ' + n1(py) + 'H' + n1(axisX + tickLen) + '" stroke="' + AXIS + '" stroke-width="1.1" stroke-opacity=".7"/>';
          if (my !== 0 && py >= 14 && py <= H - 6) {
            axesSvg += '<text x="' + n1(yLabelX) + '" y="' + n1(py + 4) + '" text-anchor="' + (yLabelAnchorEnd ? 'end' : 'start') + '" font-family="' + FONT_NUM + '" font-size="11.5" fill="' + MUTED + '">' + fmtTick(wy, dec) + '</text>';
          }
        }
      }
      var axisOriginSvg = '';
      if (zeroVisible) {
        axisOriginSvg = '<text x="' + n1(axisX - 10) + '" y="' + n1(axisY + 16) + '" text-anchor="end" font-family="' + FONT_MATH + '" font-style="italic" font-size="13" fill="' + AXIS + '">O</text>';
      }
      axesSvg += '<text x="' + (W - 16) + '" y="' + n1(axisY > 22 ? axisY - 9 : axisY + 17) + '" font-family="' + FONT_MATH + '" font-style="italic" font-size="14" fill="' + AXIS + '">x</text>';
      axesSvg += '<text x="' + n1(axisX + 9) + '" y="16" font-family="' + FONT_MATH + '" font-style="italic" font-size="14" fill="' + AXIS + '">y</text>';

      /* ---------- 曲线绘制辅助 ---------- */
      function flushLegendCurve(label, d, tex, prefix) {
        if (!d) return;
        var color = COLORS[colorIdx % COLORS.length];
        colorIdx++;
        curveSvg += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>';
        legend.push({ label: label, color: color, tex: tex || '', prefix: prefix || '' });
      }

      var curveSvg = '';

      /* ---------- 函数 y = f(x) ---------- */
      function drawFunction(fn) {
        var d = '', prev = null;
        var scope = Object.create(null);
        var ySpan = yMax - yMin;
        var limitY = Math.max(1e6, ySpan * 3000);
        for (var px = 0; px <= W; px += 1) {
          var xv = xMin + px / scale;
          scope.x = xv;
          var y = fn(scope);
          if (typeof y !== 'number' || !isFinite(y) || Math.abs(y) > limitY) { prev = null; continue; }
          if (prev !== null && Math.abs(y - prev.y) > ySpan * 1.5) prev = null;
          var py = H / 2 - (y - state.cy) * scale;
          if (prev === null) d += 'M' + px + ' ' + n1(py);
          else d += 'L' + px + ' ' + n1(py);
          prev = { y: y };
        }
        return d;
      }

      /* ---------- 参数方程 x(t), y(t) ---------- */
      function drawParam(fx, fy, t0, t1) {
        var N = 1800;
        var scope = Object.create(null);
        var d = '', started = false, lx = 0, ly = 0;
        var diag = Math.hypot(W, H);
        for (var i = 0; i <= N; i++) {
          var t = t0 + (t1 - t0) * i / N;
          scope.t = t;
          var x = fx(scope), y = fy(scope);
          if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) { started = false; continue; }
          var px = sx(x), py = sy(y);
          if (!started) { d += 'M' + n1(px) + ' ' + n1(py); started = true; }
          else if (Math.hypot(px - lx, py - ly) > diag * 2.5) { d += 'M' + n1(px) + ' ' + n1(py); }
          else { d += 'L' + n1(px) + ' ' + n1(py); }
          lx = px; ly = py;
        }
        return d;
      }

      /* ---------- 极坐标 r = f(t) ---------- */
      function drawPolar(fr, degOn) {
        var N = 2000;
        var scope = Object.create(null);
        var span = degOn ? 360 : Math.PI * 2;
        var d = '', started = false, lx = 0, ly = 0;
        var diag = Math.hypot(W, H);
        for (var i = 0; i <= N; i++) {
          var t = span * i / N;
          scope.t = t; scope.theta = t; scope['θ'] = t;
          var r = fr(scope);
          if (typeof r !== 'number' || !isFinite(r)) { started = false; continue; }
          var ang = degOn ? t * D2R : t;
          var x = r * Math.cos(ang), y = r * Math.sin(ang);
          if (!isFinite(x) || !isFinite(y)) { started = false; continue; }
          var px = sx(x), py = sy(y);
          if (!started) { d += 'M' + n1(px) + ' ' + n1(py); started = true; }
          else if (Math.hypot(px - lx, py - ly) > diag * 2.5) { d += 'M' + n1(px) + ' ' + n1(py); }
          else { d += 'L' + n1(px) + ' ' + n1(py); }
          lx = px; ly = py;
        }
        return d;
      }

      /* ---------- 隐式曲线 F(x, y) = 0：Marching Squares ---------- */
      function drawImplicit(f) {
        var nx = 176, ny = 120;
        var scope = Object.create(null);
        var vals = new Float64Array((nx + 1) * (ny + 1));
        var wxs = new Float64Array(nx + 1), wys = new Float64Array(ny + 1);
        var pxs = new Float64Array(nx + 1), pys = new Float64Array(ny + 1);
        for (var i = 0; i <= nx; i++) {
          wxs[i] = xMin + (xMax - xMin) * i / nx;
          pxs[i] = sx(wxs[i]);
        }
        for (var j = 0; j <= ny; j++) {
          wys[j] = yMin + (yMax - yMin) * j / ny;
          pys[j] = sy(wys[j]);
        }
        var stride = nx + 1;
        for (var jj = 0; jj <= ny; jj++) {
          scope.y = wys[jj];
          for (var ii = 0; ii <= nx; ii++) {
            scope.x = wxs[ii];
            var v = f(scope);
            vals[jj * stride + ii] = (typeof v === 'number') ? v : NaN;
          }
        }
        function V(ii, jj) { return vals[jj * stride + ii]; }
        function pBottom(ii, jj, v0, v1) {
          var t = v0 / (v0 - v1);
          return [pxs[ii] + (pxs[ii + 1] - pxs[ii]) * t, pys[jj]];
        }
        function pRight(ii, jj, v1, v2) {
          var t = v1 / (v1 - v2);
          return [pxs[ii + 1], pys[jj] + (pys[jj + 1] - pys[jj]) * t];
        }
        function pTop(ii, jj, v2, v3) {
          var t = v3 / (v3 - v2);
          return [pxs[ii] + (pxs[ii + 1] - pxs[ii]) * t, pys[jj + 1]];
        }
        function pLeft(ii, jj, v0, v3) {
          var t = v0 / (v0 - v3);
          return [pxs[ii], pys[jj] + (pys[jj + 1] - pys[jj]) * t];
        }
        var d = '';
        function seg(a, b) {
          d += 'M' + n1(a[0]) + ' ' + n1(a[1]) + 'L' + n1(b[0]) + ' ' + n1(b[1]);
        }
        for (var cj = 0; cj < ny; cj++) {
          for (var ci = 0; ci < nx; ci++) {
            var v0 = V(ci, cj), v1 = V(ci + 1, cj), v2 = V(ci + 1, cj + 1), v3 = V(ci, cj + 1);
            if (!(isFinite(v0) && isFinite(v1) && isFinite(v2) && isFinite(v3))) continue;
            var idx = 0;
            if (v0 > 0) idx |= 1;
            if (v1 > 0) idx |= 2;
            if (v2 > 0) idx |= 4;
            if (v3 > 0) idx |= 8;
            if (idx === 0 || idx === 15) continue;
            switch (idx) {
              case 1: seg(pLeft(ci, cj, v0, v3), pBottom(ci, cj, v0, v1)); break;
              case 2: seg(pBottom(ci, cj, v0, v1), pRight(ci, cj, v1, v2)); break;
              case 3: seg(pLeft(ci, cj, v0, v3), pRight(ci, cj, v1, v2)); break;
              case 4: seg(pRight(ci, cj, v1, v2), pTop(ci, cj, v2, v3)); break;
              case 5: {
                scope.x = (wxs[ci] + wxs[ci + 1]) / 2;
                scope.y = (wys[cj] + wys[cj + 1]) / 2;
                var c5 = f(scope);
                if (c5 > 0) {
                  seg(pBottom(ci, cj, v0, v1), pRight(ci, cj, v1, v2));
                  seg(pTop(ci, cj, v2, v3), pLeft(ci, cj, v0, v3));
                } else {
                  seg(pLeft(ci, cj, v0, v3), pBottom(ci, cj, v0, v1));
                  seg(pRight(ci, cj, v1, v2), pTop(ci, cj, v2, v3));
                }
                break;
              }
              case 6: seg(pBottom(ci, cj, v0, v1), pTop(ci, cj, v2, v3)); break;
              case 7: seg(pLeft(ci, cj, v0, v3), pTop(ci, cj, v2, v3)); break;
              case 8: seg(pLeft(ci, cj, v0, v3), pTop(ci, cj, v2, v3)); break;
              case 9: seg(pBottom(ci, cj, v0, v1), pTop(ci, cj, v2, v3)); break;
              case 10: {
                scope.x = (wxs[ci] + wxs[ci + 1]) / 2;
                scope.y = (wys[cj] + wys[cj + 1]) / 2;
                var c10 = f(scope);
                if (c10 > 0) {
                  seg(pLeft(ci, cj, v0, v3), pBottom(ci, cj, v0, v1));
                  seg(pRight(ci, cj, v1, v2), pTop(ci, cj, v2, v3));
                } else {
                  seg(pBottom(ci, cj, v0, v1), pRight(ci, cj, v1, v2));
                  seg(pTop(ci, cj, v2, v3), pLeft(ci, cj, v0, v3));
                }
                break;
              }
              case 11: seg(pRight(ci, cj, v1, v2), pTop(ci, cj, v2, v3)); break;
              case 12: seg(pLeft(ci, cj, v0, v3), pRight(ci, cj, v1, v2)); break;
              case 13: seg(pBottom(ci, cj, v0, v1), pRight(ci, cj, v1, v2)); break;
              case 14: seg(pLeft(ci, cj, v0, v3), pBottom(ci, cj, v0, v1)); break;
            }
          }
        }
        return d;
      }

      /* ---------- 按当前页签收集曲线 ---------- */
      if (state.tab === 'func') {
        var funcCount = 0;
        state.inputs.func.split(/\r?\n/).forEach(function (raw, idx) {
          var line = raw.replace(/#.*$/, '').trim();
          if (!line) return;
          if (funcCount >= 6) return;
          funcCount++;
          try {
            var expr = line.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '');
            var fn = ce(expr, state.deg);
            var d = drawFunction(fn);
            if (!d) { errors.push('函数第 ' + (idx + 1) + ' 行：在当前视图内没有可画出的点'); return; }
            flushLegendCurve(shortLabel(line), d, safeTex(function () { return 'y=' + exprToTex(expr); }));
          } catch (err) {
            errors.push('函数第 ' + (idx + 1) + ' 行：' + err.message);
          }
        });
      } else if (state.tab === 'param') {
        try {
          var fx = ce(state.inputs.paramX, state.deg);
          var fy = ce(state.inputs.paramY, state.deg);
          var t0 = compileExpr(state.inputs.paramT0, false)({});
          var t1 = compileExpr(state.inputs.paramT1, false)({});
          if (!isFinite(t0) || !isFinite(t1)) throw new Error('t 的起点与终点必须是有限数');
          if (!(t1 > t0)) throw new Error('t 的终点必须大于起点');
          if (t1 - t0 > 1e5) throw new Error('t 的区间过大（上限 100000）');
          var dp = drawParam(fx, fy, t0, t1);
          flushLegendCurve('参数曲线 x=' + shortLabel(state.inputs.paramX) + ', y=' + shortLabel(state.inputs.paramY), dp, safeTex(function () { return 'x=' + exprToTex(state.inputs.paramX) + ',\\; y=' + exprToTex(state.inputs.paramY); }), '参数曲线');
        } catch (err) {
          errors.push('参数方程：' + err.message);
        }
      } else if (state.tab === 'polar') {
        try {
          var fr = ce(state.inputs.polar, state.deg);
          var dr = drawPolar(fr, state.deg);
          flushLegendCurve('r = ' + shortLabel(state.inputs.polar), dr, safeTex(function () { return 'r=' + exprToTex(state.inputs.polar); }));
        } catch (err) {
          errors.push('极坐标：' + err.message);
        }
      } else if (state.tab === 'implicit') {
        try {
          var srcI = String(state.inputs.implicit || '').trim();
          if (srcI) {
            var exprI = srcI;
            var eqPos = srcI.indexOf('=');
            if (eqPos !== -1) {
              if (srcI.indexOf('=', eqPos + 1) !== -1) throw new Error('等号只能出现一次');
              exprI = '(' + srcI.slice(0, eqPos) + ')-(' + srcI.slice(eqPos + 1) + ')';
            }
            var fi = ce(exprI, false);
            var di = drawImplicit(fi);
            if (!di) { errors.push('隐式方程：在当前视图内没有找到 F(x, y) = 0 的曲线（可尝试缩小视图）'); }
            else flushLegendCurve(shortLabel(srcI), di, safeTex(function () { return equationToTex(srcI); }));
          }
        } catch (err) {
          errors.push('隐式方程：' + err.message);
        }
      }

      /* ---------- 几何作图 ---------- */
      var geomSvg = '';
      var geomAtOrigin = false;
      (function buildGeometry() {
        var src = String(state.inputs.geom || '');
        if (!src.trim()) return;
        var parts = [];
        var pts = Object.create(null);
        var scal = Object.create(null);
        var drawn = 0;

        function scopeNow() {
          var s = Object.create(null);
          for (var k in scal) s[k] = scal[k];
          for (var k2 in pts) s[k2] = pts[k2];
          return s;
        }
        function gpt(name) {
          var key = String(name).trim();
          var p = pts[key];
          if (!p) throw new Error('未定义的点 “' + key + '”');
          return p;
        }
        function gnum(txt) {
          var v = ce(String(txt).trim(), false)(scopeNow());
          if (typeof v !== 'number' || !isFinite(v)) throw new Error('“' + txt + '” 不是有效的数值');
          return v;
        }

        var ALIAS = {
          '线段': 'segment', '直线': 'line', '射线': 'ray', '向量': 'vector',
          '多边形': 'polygon', '三角形': 'polygon', triangle: 'polygon',
          '圆': 'circle', '椭圆': 'ellipse', '角': 'angle'
        };
        var KINDS = { segment: 1, line: 1, ray: 1, vector: 1, polygon: 1, circle: 1, ellipse: 1, angle: 1 };

        var strokeAttrs = ' fill="none" stroke="' + INK + '" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"';

        src.split(/\r?\n/).forEach(function (raw, idx) {
          var no = idx + 1;
          var line = raw.replace(/#.*$/, '').trim();
          if (!line) return;
          try {
            var firstMatch = /^[A-Za-z\u0370-\u03ff\u4e00-\u9fff]+/.exec(line);
            var firstWord = firstMatch ? firstMatch[0] : '';
            var am = /^([A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*)\s*=\s*(.+)$/.exec(line);
            if (am && !KINDS[firstWord] && !ALIAS[firstWord]) {
              var name = am[1], rhs = am[2].trim();
              var pm = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*)\)\s*$/.exec(rhs);
              if (pm && PT_FUNCS[pm[1]]) {
                var fargs = splitTop(pm[2]).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
                var P = evalPtFunc(pm[1], fargs, gpt, gnum);
                if (typeof P.x !== 'number' || typeof P.y !== 'number' || !isFinite(P.x) || !isFinite(P.y)) throw new Error('结果不是有限坐标');
                pts[name] = { x: P.x, y: P.y, name: name };
                return;
              }
              if (rhs.charAt(0) === '(' && rhs.charAt(rhs.length - 1) === ')') {
                var inner = splitTop(rhs.slice(1, -1));
                if (inner.length === 2) {
                  var pxw = gnum(inner[0]), pyw = gnum(inner[1]);
                  pts[name] = { x: pxw, y: pyw, name: name };
                  return;
                }
              }
              scal[name] = gnum(rhs);
              return;
            }

            var kind = ALIAS[firstWord] || (KINDS[firstWord] ? firstWord : null);
            if (!kind) throw new Error('无法识别的语句：' + line);
            var rest = line.slice(firstWord.length).replace(/^[\s,，]+/, '').replace(/，/g, ',');
            var args = splitTop(rest).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });

            if (kind === 'segment') {
              if (args.length < 2) throw new Error('需要两个点，例如：segment A,B');
              var A = gpt(args[0]), B = gpt(args[1]);
              if (A.x === B.x && A.y === B.y) throw new Error('两点重合，无法连线');
              var pa = { x: sx(A.x), y: sy(A.y) }, pb = { x: sx(B.x), y: sy(B.y) };
              parts.push('<line x1="' + n1(pa.x) + '" y1="' + n1(pa.y) + '" x2="' + n1(pb.x) + '" y2="' + n1(pb.y) + '"' + strokeAttrs + '/>');
              drawn++;
            } else if (kind === 'line' || kind === 'ray' || kind === 'vector') {
              if (args.length < 2) throw new Error('需要两个点，例如：' + firstWord + ' A,B');
              var A2 = gpt(args[0]), B2 = gpt(args[1]);
              if (A2.x === B2.x && A2.y === B2.y) throw new Error('两点重合，无法确定方向');
              var pa2 = { x: sx(A2.x), y: sy(A2.y) }, pb2 = { x: sx(B2.x), y: sy(B2.y) };
              if (kind === 'vector') {
                parts.push('<line x1="' + n1(pa2.x) + '" y1="' + n1(pa2.y) + '" x2="' + n1(pb2.x) + '" y2="' + n1(pb2.y) + '"' + strokeAttrs + ' marker-end="url(#pltArrow)"/>');
                drawn++;
              } else {
                var cl = clipLine(pa2, pb2, kind === 'ray' ? 0 : -Infinity, Infinity);
                if (!cl) throw new Error('该直线不在当前视图内');
                parts.push('<line x1="' + n1(cl[0].x) + '" y1="' + n1(cl[0].y) + '" x2="' + n1(cl[1].x) + '" y2="' + n1(cl[1].y) + '"' + strokeAttrs + '/>');
                drawn++;
              }
            } else if (kind === 'polygon') {
              if (args.length < 3) throw new Error('多边形至少需要 3 个点，例如：多边形 A,B,C');
              var Pg = args.map(gpt);
              var pathP = '';
              Pg.forEach(function (p, i) {
                var spx = sx(p.x), spy = sy(p.y);
                pathP += (i ? 'L' : 'M') + n1(spx) + ' ' + n1(spy);
              });
              parts.push('<path d="' + pathP + 'Z" fill="rgba(47, 75, 143, .07)" stroke="' + INK + '" stroke-width="1.9" stroke-linejoin="round"/>');
              drawn++;
            } else if (kind === 'circle') {
              if (args.length < 2) throw new Error('圆的写法：圆 O,r=2 或 圆 O,A');
              var O = gpt(args[0]);
              var rArg = args[1].trim();
              var mr = /^r\s*=\s*(.+)$/i.exec(rArg);
              var rad;
              if (mr) rad = gnum(mr[1]);
              else {
                var T = gpt(rArg);
                rad = Math.hypot(T.x - O.x, T.y - O.y);
              }
              if (!(rad > 0)) throw new Error('圆的半径必须大于 0');
              parts.push('<circle cx="' + n1(sx(O.x)) + '" cy="' + n1(sy(O.y)) + '" r="' + n1(rad * scale) + '"' + strokeAttrs + '/>');
              drawn++;
            } else if (kind === 'ellipse') {
              if (args.length < 3) throw new Error('椭圆的写法：椭圆 O,a,b（a、b 为半长轴、半短轴）');
              var Oe = gpt(args[0]);
              var ea = gnum(args[1]), eb = gnum(args[2]);
              if (!(ea > 0 && eb > 0)) throw new Error('椭圆的半长轴、半短轴必须大于 0');
              parts.push('<ellipse cx="' + n1(sx(Oe.x)) + '" cy="' + n1(sy(Oe.y)) + '" rx="' + n1(ea * scale) + '" ry="' + n1(eb * scale) + '"' + strokeAttrs + '/>');
              drawn++;
            } else if (kind === 'angle') {
              if (args.length < 3) throw new Error('角的写法：角 A,B,C（B 为顶点）');
              var Ag = gpt(args[0]), Bg = gpt(args[1]), Cg = gpt(args[2]);
              var bx = sx(Bg.x), by = sy(Bg.y), ax = sx(Ag.x), ay = sy(Ag.y), cx2 = sx(Cg.x), cy2 = sy(Cg.y);
              var ux = ax - bx, uy = ay - by, vx = cx2 - bx, vy = cy2 - by;
              var l1 = Math.hypot(ux, uy), l2 = Math.hypot(vx, vy);
              if (!(l1 > 1e-6 && l2 > 1e-6)) throw new Error('角的两边不能退化为一个点');
              var rr = Math.min(46, 0.26 * Math.min(l1, l2));
              if (rr < 2) throw new Error('角太小，无法画出标记');
              var cosT = (ux * vx + uy * vy) / (l1 * l2);
              if (Math.abs(cosT) < 0.02 && rr >= 8) {
                var s = rr * 0.94;
                var u1x = ux / l1 * s, u1y = uy / l1 * s, v1x = vx / l2 * s, v1y = vy / l2 * s;
                parts.push('<path d="M' + n1(bx + u1x) + ' ' + n1(by + u1y) + 'L' + n1(bx + u1x + v1x) + ' ' + n1(by + u1y + v1y) + 'L' + n1(bx + v1x) + ' ' + n1(by + v1y) + '" fill="none" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="miter"/>');
              } else {
                var a1 = Math.atan2(uy, ux), a2 = Math.atan2(vy, vx);
                var delta = a2 - a1;
                while (delta > Math.PI) delta -= 2 * Math.PI;
                while (delta < -Math.PI) delta += 2 * Math.PI;
                var ex1 = bx + rr * Math.cos(a1), ey1 = by + rr * Math.sin(a1);
                var ex2 = bx + rr * Math.cos(a1 + delta), ey2 = by + rr * Math.sin(a1 + delta);
                var sweep = delta > 0 ? 1 : 0;
                parts.push('<path d="M' + n1(ex1) + ' ' + n1(ey1) + 'A' + n1(rr) + ',' + n1(rr) + ' 0 0 ' + sweep + ' ' + n1(ex2) + ' ' + n1(ey2) + '" fill="none" stroke="' + INK + '" stroke-width="1.4"/>');
              }
              drawn++;
            }
          } catch (err) {
            errors.push('几何第 ' + no + ' 行：' + err.message);
          }
        });

        // 点与标签（下划线开头的点只参与作图，不显示）
        for (var pk in pts) {
          if (pk.charAt(0) === '_') continue;
          var pp = pts[pk];
          if (Math.hypot(pp.x, pp.y) < 0.28) geomAtOrigin = true;
          var spx2 = sx(pp.x), spy2 = sy(pp.y);
          parts.push('<circle cx="' + n1(spx2) + '" cy="' + n1(spy2) + '" r="3.4" fill="' + INK + '" stroke="' + PAPER + '" stroke-width="1.4"/>');
          drawn++;
          if (state.labels) {
            parts.push('<text x="' + n1(spx2 + 7) + '" y="' + n1(Math.max(14, spy2 - 7)) + '" font-family="' + FONT_UI + '" font-size="13.5" font-weight="600" fill="' + INK + '" paint-order="stroke" stroke="' + PAPER + '" stroke-width="3">' + escapeText(pk) + '</text>');
          }
        }
        if (drawn > 0) {
          geomSvg = parts.join('');
          legend.push({ label: '几何作图', color: INK });
        }
      })();

      /* ---------- 组装 SVG ---------- */
      var defs = '<defs>' +
        '<clipPath id="pltClip"><rect x="0" y="0" width="' + W + '" height="' + H + '"/></clipPath>' +
        '<marker id="pltArrow" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6.4" markerHeight="6.4" orient="auto-start-reverse">' +
        '<path d="M0,1.2 L8.8,5 L0,8.8 Z" fill="' + INK + '"/></marker>' +
        '</defs>';
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="等比例坐标图">' +
        defs +
        '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + PAPER + '"/>' +
        gridSvg + axesSvg + (geomAtOrigin ? '' : axisOriginSvg) +
        '<g clip-path="url(#pltClip)">' + curveSvg + geomSvg + '</g>' +
        '</svg>';
      stage.innerHTML = svg;

      // 图例
      if (legend.length) {
        legendEl.innerHTML = legend.map(function (it) {
          var body = it.tex ? katexHTML(it.tex) : null;
          if (!body) body = escapeText(it.label);
          var prefix = it.prefix ? '<span class="legend-prefix">' + escapeText(it.prefix) + '</span>' : '';
          return '<span title="' + escapeText(it.label) + '"><i style="background:' + it.color + '"></i>' + prefix + body + '</span>';
        }).join('');
      } else {
        legendEl.innerHTML = '';
      }

      // 错误提示
      if (errors.length) {
        errEl.textContent = errors.join('\n');
        errEl.style.whiteSpace = 'pre-line';
        errEl.classList.add('is-show');
      } else {
        errEl.textContent = '';
        errEl.classList.remove('is-show');
      }
    }

    function escapeText(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function flashError(msg) {
      errEl.textContent = msg;
      errEl.style.whiteSpace = 'pre-line';
      errEl.classList.add('is-show');
    }

    /* ---------------------------------------------------------------------- 坐标换算 */
    function clientToWorld(svg, clientX, clientY) {
      if (!svg || !lastView) return null;
      var ctm = svg.getScreenCTM();
      if (!ctm) return null;
      var pt = svg.createSVGPoint();
      pt.x = clientX; pt.y = clientY;
      var p = pt.matrixTransform(ctm.inverse());
      return { x: lastView.xMin + p.x / state.scale, y: lastView.yMax - p.y / state.scale };
    }

    function zoomAtClient(clientX, clientY, newScale) {
      newScale = clamp(newScale, MIN_SCALE, MAX_SCALE);
      var svg = stage.querySelector('svg');
      var w = clientToWorld(svg, clientX, clientY);
      if (!w) { state.scale = newScale; render(); return; }
      var offX = (w.x - state.cx) * state.scale;
      var offY = (w.y - state.cy) * state.scale;
      state.scale = newScale;
      state.cx = w.x - offX / newScale;
      state.cy = w.y - offY / newScale;
      render();
    }

    function zoomAtCenter(factor) {
      var ns = clamp(state.scale * factor, MIN_SCALE, MAX_SCALE);
      state.scale = ns;
      render();
    }

    function updateReadout(clientX, clientY) {
      var svg = stage.querySelector('svg');
      var w = clientToWorld(svg, clientX, clientY);
      if (!w) return;
      var dp = state.scale >= 120 ? 3 : (state.scale >= 15 ? 2 : 1);
      readoutEl.textContent = 'x = ' + w.x.toFixed(dp) + '   y = ' + w.y.toFixed(dp);
    }

    /* ---------------------------------------------------------------------- 指针交互 */
    var pointers = new Map();
    var drag = null;
    var pinch = null;

    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (pointers.size === 1) {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: state.cx, cy: state.cy };
        pinch = null;
        stage.classList.add('is-dragging');
      } else if (pointers.size === 2) {
        drag = null;
        var arr = [];
        pointers.forEach(function (p) { arr.push(p); });
        var mid = { x: (arr[0].x + arr[1].x) / 2, y: (arr[0].y + arr[1].y) / 2 };
        var svg = stage.querySelector('svg');
        pinch = {
          dist: Math.max(1, Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y)),
          scale: state.scale, midX: mid.x, midY: mid.y,
          cx: state.cx, cy: state.cy,
          world: clientToWorld(svg, mid.x, mid.y)
        };
      }
      e.preventDefault();
    });

    function updatePinch() {
      if (!pinch) return;
      var arr = [];
      pointers.forEach(function (p) { arr.push(p); });
      if (arr.length < 2) return;
      var svg = stage.querySelector('svg');
      if (!svg || !pinch.world) return;
      var ctm = svg.getScreenCTM();
      if (!ctm) return;
      var d = Math.max(1, Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y));
      var midX = (arr[0].x + arr[1].x) / 2, midY = (arr[0].y + arr[1].y) / 2;
      var ns = clamp(pinch.scale * d / pinch.dist, MIN_SCALE, MAX_SCALE);
      // 1) 以初始触点为锚缩放
      var offX = (pinch.world.x - pinch.cx) * pinch.scale;
      var offY = (pinch.world.y - pinch.cy) * pinch.scale;
      var ncx = pinch.world.x - offX / ns;
      var ncy = pinch.world.y - offY / ns;
      // 2) 跟随两指中点平移
      var dxUser = (midX - pinch.midX) / ctm.a;
      var dyUser = (midY - pinch.midY) / ctm.d;
      state.scale = ns;
      state.cx = ncx - dxUser / ns;
      state.cy = ncy + dyUser / ns;
      render();
    }

    stage.addEventListener('pointermove', function (e) {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (drag && e.pointerId === drag.id && pointers.size === 1) {
        var svg = stage.querySelector('svg');
        var ctm = svg && svg.getScreenCTM();
        if (ctm) {
          var dxUser = (e.clientX - drag.x) / ctm.a;
          var dyUser = (e.clientY - drag.y) / ctm.d;
          state.cx = drag.cx - dxUser / state.scale;
          state.cy = drag.cy + dyUser / state.scale;
          render();
        }
      } else if (pinch && pointers.size >= 2) {
        updatePinch();
      }
      updateReadout(e.clientX, e.clientY);
    });

    function endPointer(e) {
      pointers.delete(e.pointerId);
      if (drag && drag.id === e.pointerId) {
        drag = null;
        stage.classList.remove('is-dragging');
      }
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1 && e.type !== 'pointercancel') {
        var remaining = null, rid = null;
        pointers.forEach(function (p, id) { remaining = p; rid = id; });
        drag = { id: rid, x: remaining.x, y: remaining.y, cx: state.cx, cy: state.cy };
        stage.classList.add('is-dragging');
      }
    }
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', endPointer);

    stage.addEventListener('pointerleave', function () {
      if (!drag && !pinch) readoutEl.textContent = '移动鼠标查看坐标';
    });

    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      var factor = Math.exp(-dy * 0.0014);
      zoomAtClient(e.clientX, e.clientY, state.scale * factor);
    }, { passive: false });

    /* ---------------------------------------------------------------------- 导出 */
    function svgString() {
      var svg = stage.querySelector('svg');
      if (!svg) return '';
      var clone = svg.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(W * 2));
      clone.setAttribute('height', String(H * 2));
      return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    }

    function downloadBlob(blob, filename) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    function exportSvg() {
      var src = svgString();
      if (!src) return;
      downloadBlob(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }), 'shixiang-plot.svg');
    }

    function exportPng() {
      var src = svgString();
      if (!src) return;
      var url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
      var img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = W * 2; c.height = H * 2;
          var ctx = c.getContext('2d');
          ctx.fillStyle = PAPER;
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (blob) {
            if (blob) downloadBlob(blob, 'shixiang-plot.png');
            else flashError('导出 PNG 失败，请改用 SVG 导出。');
          }, 'image/png');
        } catch (err) {
          flashError('导出 PNG 失败，请改用 SVG 导出。');
        }
        URL.revokeObjectURL(url);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        flashError('导出 PNG 失败，请改用 SVG 导出。');
      };
      img.src = url;
    }

    /* ---------------------------------------------------------------------- 事件绑定 */
    container.addEventListener('input', function (e) {
      var el = e.target.closest ? e.target.closest('[data-plot-input]') : null;
      if (!el) return;
      state.inputs[el.dataset.plotInput] = el.value;
      render();
    });

    container.addEventListener('change', function (e) {
      var ck = e.target.closest ? e.target.closest('[data-plot-check]') : null;
      if (!ck) return;
      var k = ck.dataset.plotCheck;
      if (k === 'deg') state.deg = ck.checked;
      else if (k === 'grid') state.grid = ck.checked;
      else if (k === 'labels') state.labels = ck.checked;
      render();
    });

    function applyPreset(i) {
      var p = PRESETS[i];
      if (!p) return;
      Object.keys(p.set).forEach(function (k) { state.inputs[k] = p.set[k]; });
      state.tab = p.tab;
      if (p.view) { state.scale = p.view.scale; state.cx = p.view.cx; state.cy = p.view.cy; }
      else { state.cx = 0; state.cy = 0; state.scale = 40; }
      syncInputs();
      render();
    }

    container.addEventListener('click', function (e) {
      var t = e.target;
      var tab = t.closest ? t.closest('[data-plot-tab]') : null;
      if (tab) {
        state.tab = tab.dataset.plotTab;
        syncInputs();
        render();
        return;
      }
      var pre = t.closest ? t.closest('[data-plot-preset]') : null;
      if (pre) {
        applyPreset(parseInt(pre.dataset.plotPreset, 10));
        return;
      }
      var act = t.closest ? t.closest('[data-plot-act]') : null;
      if (act) {
        var a = act.dataset.plotAct;
        if (a === 'reset') { state.cx = 0; state.cy = 0; state.scale = 40; render(); }
        else if (a === 'zoom-in') zoomAtCenter(1.3);
        else if (a === 'zoom-out') zoomAtCenter(1 / 1.3);
        else if (a === 'svg') exportSvg();
        else if (a === 'png') exportPng();
      }
    });

    // 初始状态
    syncInputs();
    render();
  }

  window.ShixiangPlotter = { mount: mount };
})();
