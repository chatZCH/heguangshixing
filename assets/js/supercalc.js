/* ==========================================================================
   鹤光拾星 · 超级计算器
   科学计算 + 方程/不等式求解（安全解析器，不执行任何 eval / Function）
   所有按键的数字、字母、函数名、变量、运算符、关系符均由 latexLabel()
   生成 LaTeX，再经 KaTeX 渲染进按钮。
   ========================================================================== */
(function (global) {
  'use strict';

  var UNSUPPORTED_MSG = '暂不支持该类型：目前支持一元一次、一元二次、绝对值、简单分式，以及形如 a^x、ln(x)、log(x) 的简单指数、对数方程或不等式。';

  function CalcError(message) {
    this.name = 'CalcError';
    this.message = message;
  }
  CalcError.prototype = Object.create(Error.prototype);
  CalcError.prototype.constructor = CalcError;

  function fail(message) { throw new CalcError(message); }

  /* ====================================================================== 文本规范化 */
  function normalizeMath(raw) {
    var s = String(raw == null ? '' : raw).trim();
    s = s.replace(/[×·∙]/g, '*')
         .replace(/÷/g, '/')
         .replace(/[−–—]/g, '-')
         .replace(/≤/g, '<=')
         .replace(/≥/g, '>=')
         .replace(/≠/g, '!=')
         .replace(/π/g, 'pi')
         .replace(/√/g, 'sqrt')
         .replace(/²/g, '^2')
         .replace(/³/g, '^3')
         .replace(/（/g, '(')
         .replace(/）/g, ')')
         .replace(/，/g, ',');
    return s;
  }

  /* ====================================================================== 数字格式 */
  var SIG = 12;

  function cleanNumber(x) {
    if (typeof x !== 'number') return NaN;
    if (!isFinite(x)) return x;
    if (x === 0) return 0;
    var r = Number(x.toPrecision(SIG));
    if (Math.abs(r) < 1e-300) return 0;
    return Object.is(r, -0) ? 0 : r;
  }

  function formatNumber(x) {
    if (typeof x !== 'number' || !isFinite(x)) return '未定义';
    x = cleanNumber(x);
    if (x === 0) return '0';
    var ax = Math.abs(x);
    if (ax >= 1e12 || ax < 1e-9) {
      var exp = x.toExponential(8);
      var parts = exp.split('e');
      var mant = parts[0].replace(/\.?0+$/, '');
      var pw = parseInt(parts[1], 10);
      return mant + 'e' + (pw >= 0 ? '+' : '') + pw;
    }
    var s = String(Number(x.toPrecision(SIG)));
    if (s.indexOf('e') >= 0) {
      // 12 位有效数字后恰好进位成科学计数法时保持普通写法
      s = x.toFixed(12).replace(/\.?0+$/, '');
    }
    return s === '-0' ? '0' : s;
  }

  function numberToLatex(x) {
    if (typeof x !== 'number' || !isFinite(x)) return '\\text{未定义}';
    x = cleanNumber(x);
    if (x === 0) return '0';
    var ax = Math.abs(x);
    if (ax >= 1e12 || ax < 1e-9) {
      var exp = x.toExponential(8);
      var parts = exp.split('e');
      var mant = parts[0].replace(/\.?0+$/, '');
      var pw = parseInt(parts[1], 10);
      return mant + ' \\times 10^{' + pw + '}';
    }
    var s = String(Number(x.toPrecision(SIG)));
    if (s.indexOf('e') >= 0) s = x.toFixed(12).replace(/\.?0+$/, '');
    return s === '-0' ? '0' : s;
  }

  /* 连分数有理逼近，用于把 0.5、2/3 等还原成漂亮分数 */
  function rationalApprox(x, maxDen, tol) {
    if (!isFinite(x)) return null;
    maxDen = maxDen || 1000;
    tol = tol == null ? 1e-9 : tol;
    if (Math.abs(x - Math.round(x)) <= tol * Math.max(1, Math.abs(x))) {
      return { p: Math.round(x), q: 1 };
    }
    var sign = x < 0 ? -1 : 1;
    var ax = Math.abs(x);
    var h0 = 0, h1 = 1, k0 = 1, k1 = 0, b = ax;
    for (var i = 0; i < 40; i++) {
      var a = Math.floor(b);
      var h2 = a * h1 + h0;
      var k2 = a * k1 + k0;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (k1 > maxDen) return null;
      if (Math.abs(ax - h1 / k1) <= tol * Math.max(1, ax)) {
        return { p: sign * h1, q: k1 };
      }
      var frac = b - a;
      if (frac < 1e-15) break;
      b = 1 / frac;
      if (!isFinite(b)) break;
    }
    return null;
  }

  function fracToLatex(p, q) {
    if (q === 1) return String(p);
    return '\\frac{' + p + '}{' + q + '}';
  }

  /* 解集边界/解使用的 LaTeX 数字：优先最简分数 */
  function latexNumber(x) {
    if (typeof x !== 'number' || !isFinite(x)) return '\\text{未定义}';
    x = cleanNumber(x);
    if (Number.isInteger(x)) return String(x);
    var fr = rationalApprox(x, 1000, 1e-9);
    if (fr) return fracToLatex(fr.p, fr.q);
    return numberToLatex(x);
  }

  /* ====================================================================== LaTeX 标签与表达式排版 */
  var FUNC_LATEX = {
    sin: '\\sin', cos: '\\cos', tan: '\\tan',
    asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan',
    sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
    log: '\\log', ln: '\\ln', exp: '\\exp'
  };

  var LABELS = {
    '+': '+', '-': '-', '*': '\\times', '/': '\\div', '^': 'x^{y}',
    '(': '(', ')': ')', '=': '=', '<': '<', '>': '>',
    '<=': '\\le', '>=': '\\ge', '!=': '\\ne',
    '!': '!', '%': '\\%', '.': '.', ',': ',',
    'pi': '\\pi', 'e': 'e', 'Ans': '\\mathrm{Ans}', 'ans': '\\mathrm{Ans}',
    'x': 'x', 'x2': 'x^{2}', 'x^2': 'x^{2}',
    'pm': '\\pm', 'sqrt': '\\sqrt{\\phantom{0}}', 'abs': '\\left|x\\right|',
    'equals': '=', 'trig': '\\text{三角}',
    'sin': '\\sin', 'cos': '\\cos', 'tan': '\\tan',
    'asin': '\\arcsin', 'acos': '\\arccos', 'atan': '\\arctan',
    'sinh': '\\sinh', 'cosh': '\\cosh', 'tanh': '\\tanh',
    'log': '\\log', 'ln': '\\ln', 'exp': '\\exp',
    'DEG': '\\mathrm{DEG}', 'RAD': '\\mathrm{RAD}'
  };

  /* 统一入口：任何按键 token → LaTeX 字符串 */
  function latexLabel(token, angleMode) {
    if (token === 'deg' || token === 'angle') {
      return '\\mathrm{' + (angleMode === 'RAD' ? 'RAD' : 'DEG') + '}';
    }
    var key = String(token);
    if (Object.prototype.hasOwnProperty.call(LABELS, key)) return LABELS[key];
    if (/^[0-9]+$/.test(key)) return key;
    if (/^[A-Za-z]+$/.test(key)) {
      if (key.length === 1) return key;
      return '\\mathrm{' + key + '}';
    }
    return '\\text{' + key + '}';
  }

  function relLatex(op) {
    if (op === '<=') return '\\le';
    if (op === '>=') return '\\ge';
    if (op === '!=') return '\\ne';
    return op;
  }

  /* 把指数部分单独排版 */
  function readExponent(s, i) {
    if (i >= s.length) return { tex: '', next: i };
    var ch = s.charAt(i);
    if (ch === '-') {
      var r0 = readExponent(s, i + 1);
      return { tex: '-' + r0.tex, next: r0.next };
    }
    if (ch === '+') return readExponent(s, i + 1);
    if (ch === '(') {
      var depth = 0, j = i;
      for (; j < s.length; j++) {
        if (s.charAt(j) === '(') depth++;
        else if (s.charAt(j) === ')') { depth--; if (depth === 0) break; }
      }
      var inner = s.slice(i + 1, j);
      return { tex: exprToLatex(inner), next: j < s.length ? j + 1 : j };
    }
    if (/[0-9.]/.test(ch)) {
      var k = i;
      while (k < s.length && /[0-9.]/.test(s.charAt(k))) k++;
      return { tex: s.slice(i, k), next: k };
    }
    if (/[A-Za-z]/.test(ch)) {
      var m = i;
      while (m < s.length && /[A-Za-z]/.test(s.charAt(m))) m++;
      return { tex: exprToLatex(s.slice(i, m)), next: m };
    }
    return { tex: '', next: i };
  }

  /* 容错排版：输入尚未完成时也能显示 */
  function exprToLatex(raw) {
    var s = normalizeMath(raw);
    if (!s) return '';
    var out = '';
    var stack = [];
    var barOpen = false;
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (/\s/.test(ch)) { i++; continue; }
      var two = s.substr(i, 2);
      if (two === '<=') { out += ' \\le '; i += 2; continue; }
      if (two === '>=') { out += ' \\ge '; i += 2; continue; }
      if (two === '!=') { out += ' \\ne '; i += 2; continue; }
      if (/[0-9.]/.test(ch)) {
        var j = i;
        while (j < s.length && /[0-9.]/.test(s.charAt(j))) j++;
        out += s.slice(i, j) + ' ';
        i = j; continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        var k = i;
        while (k < s.length && /[A-Za-z]/.test(s.charAt(k))) k++;
        var word = s.slice(i, k), lw = word.toLowerCase();
        if (lw === 'sqrt' || lw === 'abs') {
          var m = k;
          while (m < s.length && /\s/.test(s.charAt(m))) m++;
          if (s.charAt(m) === '(') {
            if (lw === 'sqrt') { out += '\\sqrt{'; stack.push('sqrt'); }
            else { out += '\\left|'; stack.push('abs'); }
            i = m + 1; continue;
          }
          out += lw === 'sqrt' ? '\\sqrt{}' : '\\left|x\\right|';
          i = k; continue;
        }
        if (FUNC_LATEX[lw]) out += FUNC_LATEX[lw] + ' ';
        else if (lw === 'pi') out += '\\pi ';
        else if (lw === 'ans') out += '\\mathrm{Ans} ';
        else if (lw === 'e') out += 'e ';
        else if (lw === 'x') out += 'x ';
        else out += '\\mathrm{' + word.replace(/[^A-Za-z0-9]/g, '') + '} ';
        i = k; continue;
      }
      if (ch === '(') { out += '\\left('; stack.push('paren'); i++; continue; }
      if (ch === ')') {
        var top = stack.length ? stack[stack.length - 1] : null;
        if (top === 'sqrt') { out += '}'; stack.pop(); }
        else if (top === 'abs') { out += '\\right|'; stack.pop(); }
        else if (top === 'paren') { out += '\\right)'; stack.pop(); }
        else out += '\\right)';
        i++; continue;
      }
      if (ch === '|') {
        if (!barOpen) { out += '\\left|'; barOpen = true; }
        else { out += '\\right|'; barOpen = false; }
        i++; continue;
      }
      if (ch === '*') { out += ' \\times '; i++; continue; }
      if (ch === '/') { out += ' \\div '; i++; continue; }
      if (ch === '+') { out += ' + '; i++; continue; }
      if (ch === '-') { out += ' - '; i++; continue; }
      if (ch === '=') { out += ' = '; i++; continue; }
      if (ch === '<') { out += ' < '; i++; continue; }
      if (ch === '>') { out += ' > '; i++; continue; }
      if (ch === '!') { out += '!'; i++; continue; }
      if (ch === '%') { out += '\\%'; i++; continue; }
      if (ch === '^') {
        i++;
        while (i < s.length && /\s/.test(s.charAt(i))) i++;
        var ex = readExponent(s, i);
        out += '^{' + ex.tex + '}';
        i = ex.next; continue;
      }
      if (ch === ',') { out += ','; i++; continue; }
      i++;
    }
    while (stack.length) {
      var t = stack.pop();
      if (t === 'paren') out += '\\right)';
      else if (t === 'abs') out += '\\right|';
      else if (t === 'sqrt') out += '}';
    }
    if (barOpen) out += '\\right|';
    return out.trim();
  }

  /* ====================================================================== 词法分析 / 语法分析 */
  var FUNC_NAMES = {
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1,
    sinh: 1, cosh: 1, tanh: 1, log: 1, ln: 1, exp: 1, sqrt: 1, abs: 1
  };

  function tokenize(src) {
    var s = normalizeMath(src);
    var tokens = [];
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        var j = i, dots = 0;
        while (j < s.length && /[0-9.]/.test(s.charAt(j))) {
          if (s.charAt(j) === '.') dots++;
          j++;
        }
        var raw = s.slice(i, j);
        if (dots > 1 || raw === '.') fail('数字格式不正确：“' + raw + '”');
        tokens.push({ type: 'num', value: parseFloat(raw), raw: raw });
        i = j; continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        var k = i;
        while (k < s.length && /[A-Za-z]/.test(s.charAt(k))) k++;
        var w = s.slice(i, k);
        tokens.push({ type: 'ident', value: w.toLowerCase(), raw: w });
        i = k; continue;
      }
      var two = s.substr(i, 2);
      if (two === '<=' || two === '>=' || two === '!=' || two === '==') {
        tokens.push({ type: 'op', value: two === '==' ? '=' : two, raw: two });
        i += 2; continue;
      }
      if ('+-*/^()!%|'.indexOf(ch) >= 0 || ch === '=' || ch === '<' || ch === '>') {
        tokens.push({ type: 'op', value: ch, raw: ch });
        i++; continue;
      }
      fail('不支持的符号“' + ch + '”');
    }
    return tokens;
  }

  function Parser(tokens) {
    this.tokens = tokens;
    this.i = 0;
  }
  Parser.prototype.peek = function () { return this.tokens[this.i] || null; };
  Parser.prototype.next = function () { return this.tokens[this.i++] || null; };
  Parser.prototype.isOp = function (v) {
    var t = this.peek();
    return !!(t && t.type === 'op' && t.value === v);
  };
  Parser.prototype.expectOp = function (v, msg) {
    if (!this.isOp(v)) fail(msg);
    this.i++;
  };
  Parser.prototype.parse = function () {
    if (!this.tokens.length) fail('请输入算式');
    var node = this.parseAddSub();
    if (this.i < this.tokens.length) {
      var t = this.tokens[this.i];
      fail('无法识别的符号“' + (t.raw || t.value) + '”，请检查运算符或括号是否完整');
    }
    return node;
  };
  Parser.prototype.startsPrimary = function (t) {
    if (!t) return false;
    if (t.type === 'num' || t.type === 'ident') return true;
    return t.type === 'op' && (t.value === '(' || t.value === '|');
  };
  Parser.prototype.parseAddSub = function () {
    var node = this.parseMulDiv();
    while (this.isOp('+') || this.isOp('-')) {
      var op = this.next().value;
      var right = this.parseMulDiv();
      node = { type: 'binary', op: op, left: node, right: right };
    }
    return node;
  };
  Parser.prototype.parseMulDiv = function () {
    var node = this.parseUnary();
    while (true) {
      var t = this.peek();
      if (!t) break;
      if (t.type === 'op' && (t.value === '*' || t.value === '/')) {
        this.next();
        var right = this.parseUnary();
        node = { type: 'binary', op: t.value, left: node, right: right };
      } else if (this.startsPrimary(t) && !(t.type === 'op' && t.value === '|')) {
        // 隐式乘法：2x、2sin(30)、2(3+4)、)( 等（| 视为绝对值闭合符，不在此处隐式相乘）
        var rhs = this.parseUnary();
        node = { type: 'binary', op: '*', left: node, right: rhs };
      } else break;
    }
    return node;
  };
  Parser.prototype.parseUnary = function () {
    if (this.isOp('-')) {
      this.next();
      return { type: 'unary', op: '-', arg: this.parseUnary() };
    }
    if (this.isOp('+')) {
      this.next();
      return this.parseUnary();
    }
    return this.parsePower();
  };
  Parser.prototype.parsePower = function () {
    var base = this.parsePostfix();
    if (this.isOp('^')) {
      this.next();
      var exp = this.parseUnary(); // 右结合，且允许 2^-3
      return { type: 'binary', op: '^', left: base, right: exp };
    }
    return base;
  };
  Parser.prototype.parsePostfix = function () {
    var node = this.parsePrimary();
    while (this.isOp('!') || this.isOp('%')) {
      var op = this.next().value;
      node = { type: op === '!' ? 'fact' : 'percent', arg: node };
    }
    return node;
  };
  Parser.prototype.parsePrimary = function () {
    var t = this.next();
    if (!t) fail('算式不完整，末尾还缺少数字或表达式');
    if (t.type === 'num') return { type: 'num', value: t.value };
    if (t.type === 'ident') {
      var name = t.value;
      if (FUNC_NAMES[name]) {
        if (!this.isOp('(')) {
          fail('函数 ' + t.raw + ' 后面需要括号，例如 ' + t.raw + '(30)');
        }
        this.next();
        if (this.isOp(')')) fail('函数 ' + t.raw + ' 的括号内不能为空');
        var arg = this.parseAddSub();
        this.expectOp(')', '函数 ' + t.raw + ' 缺少右括号');
        if (name === 'abs') return { type: 'abs', arg: arg };
        return { type: 'call', name: name, arg: arg, raw: t.raw };
      }
      if (name === 'pi') return { type: 'const', name: 'pi' };
      if (name === 'e') return { type: 'const', name: 'e' };
      if (name === 'ans') return { type: 'const', name: 'ans' };
      if (name === 'x') return { type: 'var', name: 'x' };
      fail('未知符号“' + t.raw + '”');
    }
    if (t.type === 'op' && t.value === '(') {
      if (this.isOp(')')) fail('括号内不能为空');
      var inner = this.parseAddSub();
      this.expectOp(')', '括号不匹配：缺少右括号');
      return inner;
    }
    if (t.type === 'op' && t.value === '|') {
      if (this.isOp('|')) fail('绝对值符号内不能为空');
      var ab = this.parseAddSub();
      this.expectOp('|', '绝对值符号不匹配：缺少第二个 |');
      return { type: 'abs', arg: ab };
    }
    if (t.type === 'op' && (t.value === ')' || t.value === '|')) {
      fail('括号或绝对值符号位置不正确');
    }
    fail('运算符“' + (t.raw || t.value) + '”位置不正确，前面缺少数字或表达式');
  };

  function parseExpression(src) {
    return new Parser(tokenize(src)).parse();
  }

  function hasVar(node) {
    if (!node) return false;
    if (node.type === 'var') return true;
    if (node.type === 'unary' || node.type === 'fact' || node.type === 'percent' || node.type === 'abs') {
      return hasVar(node.arg);
    }
    if (node.type === 'binary') return hasVar(node.left) || hasVar(node.right);
    if (node.type === 'call') return hasVar(node.arg);
    return false;
  }

  /* ====================================================================== 科学计算求值 */
  var SIN_DEG_TABLE = {
    0: 0, 30: 0.5, 45: Math.SQRT1_2, 60: Math.sqrt(3) / 2, 90: 1,
    120: Math.sqrt(3) / 2, 135: Math.SQRT1_2, 150: 0.5, 180: 0,
    210: -0.5, 225: -Math.SQRT1_2, 240: -Math.sqrt(3) / 2, 270: -1,
    300: -Math.sqrt(3) / 2, 315: -Math.SQRT1_2, 330: -0.5
  };

  function degKeyOf(d) {
    var k = Math.round(d);
    if (Math.abs(d - k) < 1e-9) return ((k % 360) + 360) % 360;
    return null;
  }
  function sinDeg(d) {
    var k = degKeyOf(d);
    if (k !== null && Object.prototype.hasOwnProperty.call(SIN_DEG_TABLE, k)) {
      return SIN_DEG_TABLE[k];
    }
    return Math.sin(d * Math.PI / 180);
  }
  function cosDeg(d) {
    var k = degKeyOf(d);
    if (k !== null) {
      var k2 = (k + 90) % 360;
      if (Object.prototype.hasOwnProperty.call(SIN_DEG_TABLE, k2)) return SIN_DEG_TABLE[k2];
    }
    return Math.cos(d * Math.PI / 180);
  }
  function tanDeg(d) {
    var k = degKeyOf(d);
    if (k !== null) {
      if (k % 180 === 90) fail('tan 在 ' + k + '° 处无定义');
      var s = sinDeg(d), c = cosDeg(d);
      if (Math.abs(c) < 1e-14) fail('tan 在该角度无定义');
      return s / c;
    }
    var c2 = Math.cos(d * Math.PI / 180);
    if (Math.abs(c2) < 1e-12) fail('tan 在该角度无定义');
    return Math.tan(d * Math.PI / 180);
  }
  /* 弧度制下，若角度恰好是 π/6、π/4、π/3 等特殊角的整数倍，用精确表避免 1e-16 误差 */
  function radSpecialDeg(x) {
    var t = x / Math.PI;
    var n = Math.round(t * 12);
    if (Math.abs(t * 12 - n) < 1e-9 && (n % 2 === 0 || n % 3 === 0)) {
      return ((n * 15) % 360 + 360) % 360;
    }
    return null;
  }
  function trig(name, x, angle) {
    if (angle === 'DEG') {
      if (name === 'sin') return sinDeg(x);
      if (name === 'cos') return cosDeg(x);
      return tanDeg(x);
    }
    var k = radSpecialDeg(x);
    if (name === 'sin') return k !== null ? sinDeg(k) : Math.sin(x);
    if (name === 'cos') return k !== null ? cosDeg(k) : Math.cos(x);
    if (k !== null) {
      if (k % 180 === 90) fail('tan 在该角度无定义');
      return sinDeg(k) / cosDeg(k);
    }
    var c = Math.cos(x);
    if (Math.abs(c) < 1e-12) fail('tan 在该角度无定义');
    return Math.tan(x);
  }

  function factorial(n) {
    if (Math.abs(n - Math.round(n)) > 1e-9 || n < 0) fail('阶乘只支持非负整数');
    n = Math.round(n);
    if (n > 170) fail('阶乘过大（最大支持 170!）');
    var r = 1;
    for (var i = 2; i <= n; i++) r *= i;
    return r;
  }

  function evalAst(node, env) {
    switch (node.type) {
      case 'num': return node.value;
      case 'const':
        if (node.name === 'pi') return Math.PI;
        if (node.name === 'e') return Math.E;
        if (node.name === 'ans') return env.ans || 0;
        fail('未知常数');
        break;
      case 'var':
        if (!env.allowVar || typeof env.x !== 'number') {
          fail('科学计算模式不支持变量 x，请切换到“方程求解”模式');
        }
        return env.x;
      case 'unary': {
        var v = evalAst(node.arg, env);
        return node.op === '-' ? -v : v;
      }
      case 'abs': return Math.abs(evalAst(node.arg, env));
      case 'fact': return factorial(evalAst(node.arg, env));
      case 'percent': return evalAst(node.arg, env) / 100;
      case 'binary': {
        var a = evalAst(node.left, env);
        var b = evalAst(node.right, env);
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (node.op === '/') {
          if (b === 0) fail('除数不能为 0');
          return a / b;
        }
        if (node.op === '^') {
          if (a === 0 && b < 0) fail('0 不能作负数次幂（除数不能为 0）');
          if (a < 0 && Math.abs(b - Math.round(b)) > 1e-12) {
            fail('负数的非整数次幂不是实数');
          }
          var p = Math.pow(a, b);
          if (!isFinite(p)) fail('结果超出可计算范围');
          return p;
        }
        fail('不支持的运算符“' + node.op + '”');
        break;
      }
      case 'call': {
        var x = evalAst(node.arg, env);
        var n = node.name;
        if (n === 'sin' || n === 'cos' || n === 'tan') return trig(n, x, env.angle);
        if (n === 'asin' || n === 'acos') {
          if (x < -1 - 1e-12 || x > 1 + 1e-12) fail(n + ' 的定义域是 [-1, 1]');
          x = Math.max(-1, Math.min(1, x));
          var ir = n === 'asin' ? Math.asin(x) : Math.acos(x);
          return env.angle === 'DEG' ? ir * 180 / Math.PI : ir;
        }
        if (n === 'atan') {
          var at = Math.atan(x);
          return env.angle === 'DEG' ? at * 180 / Math.PI : at;
        }
        if (n === 'sinh') return Math.sinh(x);
        if (n === 'cosh') return Math.cosh(x);
        if (n === 'tanh') return Math.tanh(x);
        if (n === 'ln') {
          if (x <= 0) fail('ln 的定义域是 x > 0');
          return Math.log(x);
        }
        if (n === 'log') {
          if (x <= 0) fail('log 的定义域是 x > 0');
          return Math.log(x) / Math.LN10;
        }
        if (n === 'exp') return Math.exp(x);
        if (n === 'sqrt') {
          if (x < -1e-12) fail('负数不能开平方（结果不是实数）');
          return Math.sqrt(Math.max(0, x));
        }
        if (n === 'abs') return Math.abs(x);
        fail('不支持的函数“' + n + '”');
        break;
      }
      default:
        fail('算式结构不正确');
    }
  }

  function evaluateScientific(input, opts) {
    opts = opts || {};
    var angle = opts.angle === 'RAD' ? 'RAD' : 'DEG';
    var ans = typeof opts.ans === 'number' && isFinite(opts.ans) ? opts.ans : 0;
    var text = normalizeMath(input);
    if (!text) fail('请输入算式');
    var ast = parseExpression(text);
    if (hasVar(ast)) fail('科学计算模式不支持变量 x，请切换到“方程求解”模式');
    var value = evalAst(ast, { angle: angle, ans: ans, allowVar: false });
    if (typeof value !== 'number' || !isFinite(value)) fail('结果超出可计算范围');
    value = cleanNumber(value);
    if (value === 0) value = 0;
    return { ok: true, value: value, tex: '= ' + numberToLatex(value), text: formatNumber(value) };
  }

  /* ====================================================================== 多项式工具 */
  function polyTrim(p) {
    var q = [];
    for (var i = 0; i < p.length; i++) {
      var v = cleanNumber(p[i]);
      if (Math.abs(v) < 1e-12) v = 0;
      q.push(v);
    }
    while (q.length > 1 && q[q.length - 1] === 0) q.pop();
    if (!q.length) q.push(0);
    return q;
  }
  function polyDeg(p) { p = polyTrim(p); return p.length - 1; }
  function polyIsZero(p) { p = polyTrim(p); return p.length === 1 && p[0] === 0; }
  function polyAdd(a, b) {
    var n = Math.max(a.length, b.length), r = [];
    for (var i = 0; i < n; i++) r.push((a[i] || 0) + (b[i] || 0));
    return polyTrim(r);
  }
  function polySub(a, b) {
    var n = Math.max(a.length, b.length), r = [];
    for (var i = 0; i < n; i++) r.push((a[i] || 0) - (b[i] || 0));
    return polyTrim(r);
  }
  function polyScale(a, k) {
    var r = [];
    for (var i = 0; i < a.length; i++) r.push(a[i] * k);
    return polyTrim(r);
  }
  function polyMul(a, b) {
    var r = [];
    var i, j;
    for (i = 0; i < a.length + b.length - 1; i++) r.push(0);
    for (i = 0; i < a.length; i++) {
      if (!a[i]) continue;
      for (j = 0; j < b.length; j++) r[i + j] += a[i] * b[j];
    }
    return polyTrim(r);
  }
  function polyPow(a, n) {
    var r = [1];
    for (var i = 0; i < n; i++) r = polyMul(r, a);
    return r;
  }
  function evalPoly(p, x) {
    var r = 0;
    for (var i = p.length - 1; i >= 0; i--) r = r * x + p[i];
    return r;
  }

  function constValue(node) {
    var v = evalAst(node, { angle: 'DEG', ans: 0, allowVar: false });
    if (typeof v !== 'number' || !isFinite(v)) fail('常数部分无法计算');
    return cleanNumber(v);
  }

  /* 把 AST 化为多项式（按 x 的升幂系数）；不是多项式则返回 null */
  function polyFromAst(node) {
    if (!hasVar(node)) return [constValue(node)];
    switch (node.type) {
      case 'var': return [0, 1];
      case 'unary': {
        var a = polyFromAst(node.arg);
        return a ? (node.op === '-' ? polyScale(a, -1) : a) : null;
      }
      case 'binary': {
        if (node.op === '+' || node.op === '-' || node.op === '*' || node.op === '/') {
          var l = polyFromAst(node.left);
          if (!l) return null;
          var r = polyFromAst(node.right);
          if (!r) return null;
          if (node.op === '+') return polyAdd(l, r);
          if (node.op === '-') return polySub(l, r);
          if (node.op === '*') return polyMul(l, r);
          if (r.length !== 1) return null;
          if (r[0] === 0) fail('除数不能为 0');
          return polyScale(l, 1 / r[0]);
        }
        if (node.op === '^') {
          var base = polyFromAst(node.left);
          if (!base) return null;
          var ex = polyFromAst(node.right);
          if (!ex || ex.length !== 1) return null;
          var e = ex[0];
          if (Math.abs(e - Math.round(e)) > 1e-9) return null;
          e = Math.round(e);
          if (base.length === 1) {
            if (base[0] === 0 && e < 0) fail('0 不能作负数次幂');
            var pv = Math.pow(base[0], e);
            if (!isFinite(pv)) fail('结果超出可计算范围');
            return polyTrim([pv]);
          }
          if (e < 0) return null;
          if (e > 12) return null;
          return polyPow(base, e);
        }
        return null;
      }
      case 'abs': return null;
      case 'call': return null;
      case 'fact': return null;
      case 'percent': {
        var pa = polyFromAst(node.arg);
        return pa ? polyScale(pa, 0.01) : null;
      }
      default: return null;
    }
  }

  /* 把 AST 化为有理式 num/den（num、den 为多项式）；不支持则返回 null */
  function ratFromAst(node) {
    var p = polyFromAst(node);
    if (p) return { num: p, den: [1] };
    if (node.type === 'unary') {
      var u = ratFromAst(node.arg);
      if (!u) return null;
      return { num: node.op === '-' ? polyScale(u.num, -1) : u.num, den: u.den };
    }
    if (node.type === 'binary' && (node.op === '+' || node.op === '-' || node.op === '*' || node.op === '/' || node.op === '^')) {
      if (node.op === '^') {
        var er = polyFromAst(node.right);
        if (!er || er.length !== 1) return null;
        var e = er[0];
        if (Math.abs(e - Math.round(e)) > 1e-9) return null;
        e = Math.round(e);
        if (e > 6 || e < -6) return null;
        var br = ratFromAst(node.left);
        if (!br) return null;
        var n = [1], d = [1];
        var times = Math.abs(e);
        for (var i = 0; i < times; i++) { n = polyMul(n, br.num); d = polyMul(d, br.den); }
        if (e < 0) { var tmp = n; n = d; d = tmp; }
        if (polyIsZero(d)) fail('除数不能为 0');
        return { num: n, den: d };
      }
      var L = ratFromAst(node.left);
      if (!L) return null;
      var R = ratFromAst(node.right);
      if (!R) return null;
      var num, den;
      if (node.op === '+') {
        num = polyAdd(polyMul(L.num, R.den), polyMul(R.num, L.den));
        den = polyMul(L.den, R.den);
      } else if (node.op === '-') {
        num = polySub(polyMul(L.num, R.den), polyMul(R.num, L.den));
        den = polyMul(L.den, R.den);
      } else if (node.op === '*') {
        num = polyMul(L.num, R.num);
        den = polyMul(L.den, R.den);
      } else { // '/'
        if (polyIsZero(R.num)) fail('除数不能为 0');
        num = polyMul(L.num, R.den);
        den = polyMul(L.den, R.num);
      }
      if (num.length > 13 || den.length > 13) return null;
      return { num: num, den: den };
    }
    return null;
  }

  function normalizeRat(rat) {
    var num = polyTrim(rat.num), den = polyTrim(rat.den);
    if (polyIsZero(den)) fail('分母不能为 0');
    if (den.length === 1) {
      return { num: polyScale(num, 1 / den[0]), den: [1] };
    }
    if (den[den.length - 1] < 0) {
      num = polyScale(num, -1);
      den = polyScale(den, -1);
    }
    return { num: num, den: den };
  }

  function polyToLatex(p) {
    p = polyTrim(p);
    if (polyIsZero(p)) return '0';
    var out = '';
    for (var i = p.length - 1; i >= 0; i--) {
      var c = p[i];
      if (c === 0) continue;
      var neg = c < 0;
      var ac = Math.abs(c);
      var body;
      if (i === 0) body = latexNumber(ac);
      else {
        var coef = '';
        if (ac !== 1) coef = latexNumber(ac);
        body = coef + (i === 1 ? 'x' : 'x^{' + i + '}');
      }
      if (!out) out = (neg ? '-' : '') + body;
      else out += (neg ? ' - ' : ' + ') + body;
    }
    return out || '0';
  }

  /* ====================================================================== 区间集合工具 */
  function numCmp(a, b) {
    if (a === b) return 0;
    if (a === -Infinity || b === Infinity) return -1;
    if (a === Infinity || b === -Infinity) return 1;
    var tol = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    var d = a - b;
    return d < -tol ? -1 : d > tol ? 1 : 0;
  }

  function boundaryTex(v) {
    if (v === Infinity) return '+\\infty';
    if (v === -Infinity) return '-\\infty';
    return latexNumber(v);
  }

  function mkIv(lo, hi, lc, hc, loTex, hiTex) {
    return {
      lo: lo, hi: hi, lc: !!lc, hc: !!hc,
      loTex: loTex != null ? loTex : boundaryTex(lo),
      hiTex: hiTex != null ? hiTex : boundaryTex(hi)
    };
  }
  function copyIv(iv) {
    return { lo: iv.lo, hi: iv.hi, lc: iv.lc, hc: iv.hc, loTex: iv.loTex, hiTex: iv.hiTex };
  }
  function validIv(iv) {
    var c = numCmp(iv.lo, iv.hi);
    return c < 0 || (c === 0 && iv.lc && iv.hc);
  }
  function mergeIntervals(list) {
    var arr = [];
    for (var i = 0; i < list.length; i++) if (validIv(list[i])) arr.push(copyIv(list[i]));
    arr.sort(function (a, b) {
      var c = numCmp(a.lo, b.lo);
      if (c) return c;
      c = numCmp(a.hi, b.hi);
      if (c) return c;
      return (b.lc ? 1 : 0) - (a.lc ? 1 : 0);
    });
    var res = [];
    for (var j = 0; j < arr.length; j++) {
      var iv = arr[j];
      if (!res.length) { res.push(iv); continue; }
      var last = res[res.length - 1];
      var c = numCmp(iv.lo, last.hi);
      var connects = c < 0 || (c === 0 && (last.hc || iv.lc));
      if (!connects) { res.push(iv); continue; }
      var ch = numCmp(iv.hi, last.hi);
      if (ch > 0) {
        last.hi = iv.hi; last.hiTex = iv.hiTex; last.hc = iv.hc;
      } else if (ch === 0) {
        last.hc = last.hc || iv.hc;
      }
    }
    return res;
  }
  function allSet() { return [mkIv(-Infinity, Infinity, false, false, '-\\infty', '+\\infty')]; }
  function pointSet(v, tex) { return [mkIv(v, v, true, true, tex, tex)]; }
  function rayLeft(v, closed, tex) { return [mkIv(-Infinity, v, false, closed, '-\\infty', tex)]; }
  function rayRight(v, closed, tex) { return [mkIv(v, Infinity, closed, false, tex, '+\\infty')]; }
  function betweenSet(lo, hi, lc, hc, loTex, hiTex) { return [mkIv(lo, hi, lc, hc, loTex, hiTex)]; }

  function complementPoints(points) {
    points = points.slice().sort(function (a, b) { return a.value - b.value; });
    var res = [];
    if (!points.length) return allSet();
    res.push(mkIv(-Infinity, points[0].value, false, false, '-\\infty', points[0].tex));
    for (var i = 1; i < points.length; i++) {
      res.push(mkIv(points[i - 1].value, points[i].value, false, false, points[i - 1].tex, points[i].tex));
    }
    var last = points[points.length - 1];
    res.push(mkIv(last.value, Infinity, false, false, last.tex, '+\\infty'));
    return mergeIntervals(res);
  }

  function unionSets(a, b) { return mergeIntervals(a.concat(b)); }

  function intersectSets(a, b) {
    var out = [];
    for (var i = 0; i < a.length; i++) {
      for (var j = 0; j < b.length; j++) {
        var x = a[i], y = b[j];
        var cl = numCmp(x.lo, y.lo);
        var lo, lc, loTex;
        if (cl > 0) { lo = x.lo; lc = x.lc; loTex = x.loTex; }
        else if (cl < 0) { lo = y.lo; lc = y.lc; loTex = y.loTex; }
        else { lo = x.lo; lc = x.lc && y.lc; loTex = x.loTex || y.loTex; }
        var ch = numCmp(x.hi, y.hi);
        var hi, hc, hiTex;
        if (ch < 0) { hi = x.hi; hc = x.hc; hiTex = x.hiTex; }
        else if (ch > 0) { hi = y.hi; hc = y.hc; hiTex = y.hiTex; }
        else { hi = x.hi; hc = x.hc && y.hc; hiTex = x.hiTex || y.hiTex; }
        var iv = mkIv(lo, hi, lc, hc, loTex, hiTex);
        if (validIv(iv)) out.push(iv);
      }
    }
    return mergeIntervals(out);
  }

  function intervalToTex(iv) {
    if (iv.lo === -Infinity && iv.hi === Infinity) return '(-\\infty,+\\infty)';
    var l = (iv.lo === -Infinity || !iv.lc) ? '(' : '[';
    var r = (iv.hi === Infinity || !iv.hc) ? ')' : ']';
    return l + iv.loTex + ',' + iv.hiTex + r;
  }
  function formatIntervalSet(set) {
    if (!set.length) return '\\varnothing';
    return set.map(intervalToTex).join(' \\cup ');
  }

  function solutionTextFromIntervals(set) {
    if (!set.length) return '\\varnothing';
    if (set.length === 1 && set[0].lo === -Infinity && set[0].hi === Infinity) return 'x \\in \\mathbb{R}';
    // 去掉有限个点后的全集，如 x ≠ 2 或 x ≠ 2 且 x ≠ 3
    if (set.length >= 2 && set[0].lo === -Infinity && set[set.length - 1].hi === Infinity) {
      var missing = [], ok = true;
      for (var i = 0; i < set.length - 1; i++) {
        var a = set[i], b = set[i + 1];
        if (a.hc || b.lc || numCmp(a.hi, b.lo) !== 0) { ok = false; break; }
        missing.push(a.hiTex);
      }
      if (ok && missing.length) {
        if (missing.length === 1) return 'x \\ne ' + missing[0];
        return 'x \\ne ' + missing.join(' \\text{ 且 } x \\ne ');
      }
    }
    var parts = [];
    for (var k = 0; k < set.length; k++) {
      var iv = set[k];
      if (iv.lo === -Infinity) {
        parts.push('x ' + (iv.hc ? '\\le' : '<') + ' ' + iv.hiTex);
      } else if (iv.hi === Infinity) {
        parts.push('x ' + (iv.lc ? '\\ge' : '>') + ' ' + iv.loTex);
      } else if (numCmp(iv.lo, iv.hi) === 0) {
        parts.push('x = ' + iv.loTex);
      } else {
        parts.push(iv.loTex + ' ' + (iv.lc ? '\\le' : '<') + ' x ' + (iv.hc ? '\\le' : '<') + ' ' + iv.hiTex);
      }
    }
    return parts.join(' \\text{ 或 } ');
  }

  function signNum(v, scale) {
    var tol = 1e-9 * Math.max(1, Math.abs(scale || 0));
    if (Math.abs(v) <= tol) return 0;
    return v > 0 ? 1 : -1;
  }

  function relHoldsSign(sign, op) {
    if (op === '<') return sign < 0;
    if (op === '<=') return sign <= 0;
    if (op === '>') return sign > 0;
    if (op === '>=') return sign >= 0;
    if (op === '!=') return sign !== 0;
    if (op === '=') return sign === 0;
    return false;
  }

  function relFlip(op) {
    if (op === '<') return '>';
    if (op === '>') return '<';
    if (op === '<=') return '>=';
    if (op === '>=') return '<=';
    return op;
  }

  /* 从临界点与符号函数构造不等式解集
     crits: [{value, tex, zero, excluded}]  */
  function buildFromSignChart(crits, evalSign, op) {
    crits = crits.slice().sort(function (a, b) { return a.value - b.value; });
    var merged = [];
    for (var i = 0; i < crits.length; i++) {
      var c = crits[i], last = merged[merged.length - 1];
      if (last && numCmp(last.value, c.value) === 0) {
        last.excluded = last.excluded || !!c.excluded;
        last.zero = last.zero || !!c.zero;
      } else {
        merged.push({
          value: c.value, tex: c.tex || latexNumber(c.value),
          zero: !!c.zero, excluded: !!c.excluded
        });
      }
    }
    var bounds = [-Infinity];
    for (var j = 0; j < merged.length; j++) bounds.push(merged[j].value);
    bounds.push(Infinity);
    var pieces = [];
    for (var k = 0; k < bounds.length - 1; k++) {
      var lo = bounds[k], hi = bounds[k + 1];
      var sample;
      if (lo === -Infinity && hi === Infinity) sample = 0;
      else if (lo === -Infinity) sample = hi - Math.max(1, Math.abs(hi)) * 0.75;
      else if (hi === Infinity) sample = lo + Math.max(1, Math.abs(lo)) * 0.75;
      else sample = lo + (hi - lo) * 0.5;
      var sgn = evalSign(sample);
      if (sgn === null || sgn === undefined || isNaN(sgn)) continue;
      sgn = sgn > 0 ? 1 : sgn < 0 ? -1 : 0;
      if (relHoldsSign(sgn, op)) {
        var loCrit = k > 0 ? merged[k - 1] : null;
        var hiCrit = k < merged.length ? merged[k] : null;
        pieces.push(mkIv(lo, hi, false, false,
          loCrit ? loCrit.tex : '-\\infty',
          hiCrit ? hiCrit.tex : '+\\infty'));
      }
    }
    if (op === '<=' || op === '>=') {
      for (var m = 0; m < merged.length; m++) {
        var q = merged[m];
        if (q.zero && !q.excluded) pieces.push(mkIv(q.value, q.value, true, true, q.tex, q.tex));
      }
    }
    return mergeIntervals(pieces);
  }

  /* ====================================================================== 方程 / 不等式求解 */
  function stripExactTex(tex) {
    return String(tex || '').replace(/^x_\{[^}]+\}(?:\s*=\s*x_\{[^}]+\})?\s*=\s*/, '');
  }

  function numToInputString(x) {
    x = cleanNumber(x);
    if (x === 0) return '0';
    var s = String(x);
    if (s.indexOf('e') >= 0) s = x.toFixed(12).replace(/\.?0+$/, '');
    return s;
  }

  /* 一次、二次多项式实根：返回 [{value, tex}]，按从小到大排序 */
  function polyRootsExact(poly) {
    var p = polyTrim(poly);
    var deg = p.length - 1;
    if (deg <= 0) return [];
    if (deg === 1) {
      var r = -p[0] / p[1];
      return [{ value: r, tex: latexNumber(r) }];
    }
    if (deg === 2) {
      var a = p[2], b = p[1], c = p[0];
      var D = b * b - 4 * a * c;
      var scale = Math.max(1, Math.abs(b * b), Math.abs(4 * a * c));
      var tol = 1e-9 * scale;
      if (D < -tol) return [];
      if (Math.abs(D) <= tol) {
        var rr = -b / (2 * a);
        return [{ value: rr, tex: latexNumber(rr) }];
      }
      var sd = Math.sqrt(D);
      var v1 = (-b - sd) / (2 * a);
      var v2 = (-b + sd) / (2 * a);
      if (v1 > v2) { var tmp = v1; v1 = v2; v2 = tmp; }
      var texs = null;
      if (global.ShixiangQeq && typeof global.ShixiangQeq.solve === 'function') {
        try {
          var sol = global.ShixiangQeq.solve(numToInputString(a), numToInputString(b), numToInputString(c), 8);
          if (sol && sol.ok && sol.roots && sol.roots.length === 2) {
            texs = sol.roots.map(function (it) { return stripExactTex(it.exactTex); });
          }
        } catch (e) { texs = null; }
      }
      return [
        { value: v1, tex: texs && texs[0] ? texs[0] : latexNumber(v1) },
        { value: v2, tex: texs && texs[1] ? texs[1] : latexNumber(v2) }
      ];
    }
    return [];
  }

  function makeSteps() {
    var arr = [];
    return {
      add: function (label, tex) { arr.push({ label: label, tex: tex }); },
      list: function () { return arr; }
    };
  }

  function resultFromEquationRoots(roots, badge, steps, note) {
    if (!roots.length) {
      return {
        ok: true, kind: 'equation', mainTex: '\\text{无解}', setTex: '\\varnothing',
        setLabel: '解集', badge: badge || '方程 · 无实数解', steps: steps, note: note || ''
      };
    }
    var main = roots.map(function (r) { return 'x = ' + r.tex; }).join(' \\text{ 或 } ');
    var set = '\\left\\{' + roots.map(function (r) { return r.tex; }).join(',\\;') + '\\right\\}';
    return {
      ok: true, kind: 'equation', mainTex: main, setTex: set, setLabel: '解集',
      badge: badge || '方程 · 实数解', steps: steps, note: note || '', roots: roots
    };
  }

  function resultFromSet(set, op, badge, steps, note) {
    var empty = !set.length;
    var all = set.length === 1 && set[0].lo === -Infinity && set[0].hi === Infinity;
    var main = empty ? '\\text{无解}' : all ? '\\text{恒成立}' : solutionTextFromIntervals(set);
    return {
      ok: true, kind: 'inequality', mainTex: main,
      setTex: empty ? '\\varnothing' : formatIntervalSet(set),
      setLabel: '区间', badge: badge || (empty ? '不等式 · 无解' : all ? '不等式 · 恒成立' : '不等式 · 解集'),
      steps: steps, note: note || '', intervals: set, empty: empty, all: all
    };
  }

  function constantResult(relOp, c, origTex) {
    var zero = Math.abs(c) <= 1e-12;
    var holds;
    if (relOp === '=') holds = zero;
    else if (relOp === '!=') holds = !zero;
    else {
      var sgn = zero ? 0 : (c > 0 ? 1 : -1);
      holds = relHoldsSign(sgn, relOp);
    }
    var steps = makeSteps();
    steps.add('原式', origTex);
    steps.add('化简', '0 ' + relLatex(relOp) + ' 0');
    steps.add('判断', holds ? '\\text{恒成立}' : '\\text{无解}');
    if (holds) {
      return {
        ok: true, kind: relOp === '=' ? 'equation' : 'inequality',
        mainTex: '\\text{恒成立}', setTex: '(-\\infty,+\\infty)',
        setLabel: relOp === '=' ? '解集' : '区间',
        badge: '恒成立', steps: steps.list(), all: true,
        note: '等式或不等式对任意实数 x 都成立。'
      };
    }
    return {
      ok: true, kind: relOp === '=' ? 'equation' : 'inequality',
      mainTex: '\\text{无解}', setTex: '\\varnothing',
      setLabel: relOp === '=' ? '解集' : '区间',
      badge: relOp === '=' ? '方程 · 无解' : '不等式 · 无解', steps: steps.list(), empty: true,
      note: '化简后得到不成立的关系式，因此无解。'
    };
  }

  /* ---------- 多项式方程 / 不等式（一次、二次） ---------- */
  function solvePolynomial(poly, relOp, origTex) {
    var P = polyTrim(poly);
    var deg = P.length - 1;

    if (deg === 0) return constantResult(relOp, P[0], origTex);

    if (deg >= 3) {
      return {
        ok: false,
        error: '暂不支持三次及以上的多项式方程或不等式。当前支持一元一次、一元二次、绝对值、简单分式，以及简单指数、对数形式。'
      };
    }

    /* ---------------- 一元一次 ---------------- */
    if (deg === 1) {
      var a = P[1], b = P[0];
      var r = -b / a;
      var rTex = latexNumber(r);
      var steps = makeSteps();
      steps.add('原式', origTex);
      steps.add('移项整理', polyToLatex(P) + ' ' + relLatex(relOp) + ' 0');

      if (relOp === '=') {
        steps.add('求解', 'x = ' + rTex);
        return resultFromEquationRoots([{ value: r, tex: rTex }], '一元一次方程 · 一个实根', steps.list());
      }
      if (relOp === '!=') {
        var setNe = complementPoints([{ value: r, tex: rTex }]);
        steps.add('求解', 'x \\ne ' + rTex);
        return resultFromSet(setNe, relOp, '一元一次不等式 · 解集', steps.list());
      }
      var op2 = a > 0 ? relOp : relFlip(relOp);
      var setL;
      if (op2 === '<') setL = rayLeft(r, false, rTex);
      else if (op2 === '<=') setL = rayLeft(r, true, rTex);
      else if (op2 === '>') setL = rayRight(r, false, rTex);
      else setL = rayRight(r, true, rTex);
      var line = 'x ' + relLatex(op2) + ' ' + rTex;
      if (a < 0) steps.add('系数化为 1', '\\text{两边同除以 }' + latexNumber(a) + '\\text{（负数），不等号方向改变：}' + line);
      else steps.add('系数化为 1', line);
      return resultFromSet(setL, relOp, '一元一次不等式 · 解集', steps.list());
    }

    /* ---------------- 一元二次 ---------------- */
    var qa = P[2], qb = P[1], qc = P[0];
    var D = qb * qb - 4 * qa * qc;
    var scale = Math.max(1, Math.abs(qb * qb), Math.abs(4 * qa * qc));
    var tol = 1e-9 * scale;
    var roots = [];
    if (D >= -tol) roots = polyRootsExact(P);
    var Dtex = latexNumber(D);
    var deltaStep = '\\Delta = b^{2} - 4ac = (' + latexNumber(qb) + ')^{2} - 4 \\cdot (' + latexNumber(qa) + ') \\cdot (' + latexNumber(qc) + ') = ' + Dtex;

    if (relOp === '=') {
      var eSteps = makeSteps();
      eSteps.add('原式', origTex);
      eSteps.add('确定系数', 'a = ' + latexNumber(qa) + ',\\quad b = ' + latexNumber(qb) + ',\\quad c = ' + latexNumber(qc));
      eSteps.add('判别式', deltaStep);
      if (D < -tol) {
        eSteps.add('结论', '\\Delta < 0\\text{，方程没有实数根}');
        return resultFromEquationRoots([], '一元二次方程 · 无实数根', eSteps.list(), '在实数范围内无解；若在复数范围内，则有一对共轭复根。');
      }
      if (roots.length === 1) {
        eSteps.add('求根', '\\Delta = 0\\text{，有两个相等的实数根 } x = -\\frac{b}{2a} = ' + roots[0].tex);
        return resultFromEquationRoots(roots, '一元二次方程 · 两个相等实根', eSteps.list());
      }
      eSteps.add('求根', 'x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}');
      eSteps.add('结论', 'x_1 = ' + roots[0].tex + ',\\quad x_2 = ' + roots[1].tex);
      return resultFromEquationRoots(roots, '一元二次方程 · 两个实根', eSteps.list());
    }

    var iSteps = makeSteps();
    iSteps.add('原式', origTex);
    iSteps.add('判别式', deltaStep);

    if (D < -tol) {
      var alwaysPos = qa > 0;
      iSteps.add('判断', '\\Delta < 0\\text{，二次函数图象与 } x \\text{ 轴无交点，且 } a ' + (alwaysPos ? '>' : '<') + ' 0\\text{，所以 } ' + polyToLatex(P) + (alwaysPos ? ' > 0' : ' < 0') + '\\text{ 恒成立}');
      var setNoRoot;
      if (relOp === '!=') setNoRoot = allSet();
      else if (relOp === '>' || relOp === '>=') setNoRoot = alwaysPos ? allSet() : [];
      else setNoRoot = alwaysPos ? [] : allSet();
      return resultFromSet(setNoRoot, relOp, alwaysPos ? '二次不等式 · 恒正' : '二次不等式 · 恒负', iSteps.list());
    }

    if (roots.length === 1) {
      var rr = roots[0];
      iSteps.add('求根', '\\Delta = 0\\text{，唯一实根 } x_0 = ' + rr.tex + '\\text{，且 } ' + polyToLatex(P) + ' = ' + latexNumber(qa) + '(x - ' + rr.tex + ')^{2}');
      var setD0;
      if (relOp === '!=') setD0 = complementPoints([rr]);
      else if (relOp === '>') setD0 = qa > 0 ? complementPoints([rr]) : [];
      else if (relOp === '>=') setD0 = qa > 0 ? allSet() : pointSet(rr.value, rr.tex);
      else if (relOp === '<') setD0 = qa > 0 ? [] : complementPoints([rr]);
      else setD0 = qa > 0 ? pointSet(rr.value, rr.tex) : allSet();
      return resultFromSet(setD0, relOp, '二次不等式 · 重根情形', iSteps.list());
    }

    var r1 = roots[0], r2 = roots[1];
    iSteps.add('求根', '\\Delta > 0\\text{，两根为 } x_1 = ' + r1.tex + ',\\quad x_2 = ' + r2.tex);
    iSteps.add('判断', 'a = ' + latexNumber(qa) + (qa > 0 ? ' > 0' : ' < 0') + '\\text{，抛物线开口向' + (qa > 0 ? '上' : '下') + '}');

    var setQ;
    if (relOp === '!=') {
      setQ = complementPoints([r1, r2]);
      iSteps.add('结论', 'x \\ne ' + r1.tex + ' \\text{ 且 } x \\ne ' + r2.tex);
    } else {
      var wantPositive = (relOp === '>' || relOp === '>=');
      var nonStrict = (relOp === '>=' || relOp === '<=');
      var outside = (wantPositive && qa > 0) || (!wantPositive && qa < 0);
      if (outside) {
        setQ = mergeIntervals([
          mkIv(-Infinity, r1.value, false, nonStrict, '-\\infty', r1.tex),
          mkIv(r2.value, Infinity, nonStrict, false, r2.tex, '+\\infty')
        ]);
      } else {
        setQ = [mkIv(r1.value, r2.value, nonStrict, nonStrict, r1.tex, r2.tex)];
      }
      iSteps.add('结论', solutionTextFromIntervals(setQ));
    }
    return resultFromSet(setQ, relOp, '一元二次不等式 · 解集', iSteps.list());
  }

  /* ---------- 绝对值 ax+b 型（单一绝对值） ---------- */
  /* 将 h(x) 写成 a·|inner(x)| + b；inner 为一次多项式。失败返回 null */
  function extractAbsAffine(node) {
    if (!hasVar(node)) {
      return { a: 0, b: constValue(node), inner: null };
    }
    if (node.type === 'abs') {
      if (hasVar(node.arg)) {
        var p = polyFromAst(node.arg);
        if (!p || polyDeg(p) !== 1) return null;
        return { a: 1, b: 0, inner: p };
      }
      return { a: 0, b: Math.abs(constValue(node.arg)), inner: null };
    }
    if (node.type === 'unary') {
      var u = extractAbsAffine(node.arg);
      if (!u) return null;
      return node.op === '-' ? { a: -u.a, b: -u.b, inner: u.inner } : u;
    }
    if (node.type === 'binary') {
      if (node.op === '+' || node.op === '-') {
        var L = extractAbsAffine(node.left);
        if (!L) return null;
        var R = extractAbsAffine(node.right);
        if (!R) return null;
        if (L.inner && R.inner) return null;
        return {
          a: L.a + (node.op === '+' ? R.a : -R.a),
          b: L.b + (node.op === '+' ? R.b : -R.b),
          inner: L.inner || R.inner
        };
      }
      if (node.op === '*') {
        var lm = extractAbsAffine(node.left);
        if (!lm) return null;
        var rm = extractAbsAffine(node.right);
        if (!rm) return null;
        if (lm.inner && rm.inner) return null;
        if (lm.inner) {
          if (Math.abs(rm.a) > 1e-12) return null;
          return { a: lm.a * rm.b, b: lm.b * rm.b, inner: lm.inner };
        }
        if (rm.inner) {
          if (Math.abs(lm.a) > 1e-12) return null;
          return { a: rm.a * lm.b, b: rm.b * lm.b, inner: rm.inner };
        }
        return { a: 0, b: lm.b * rm.b, inner: null };
      }
      if (node.op === '/') {
        var ln = extractAbsAffine(node.left);
        if (!ln) return null;
        var rn = extractAbsAffine(node.right);
        if (!rn || Math.abs(rn.a) > 1e-12) return null;
        if (rn.b === 0) fail('除数不能为 0');
        return { a: ln.a / rn.b, b: ln.b / rn.b, inner: ln.inner };
      }
      return null;
    }
    return null;
  }

  /* 一次式 p*x + q rel 0 的解集 */
  function linearSet(p, q, op) {
    if (Math.abs(p) < 1e-12) return relHoldsSign(signNum(q), op) ? allSet() : [];
    var r = -q / p;
    var tex = latexNumber(r);
    if (op === '=') return pointSet(r, tex);
    if (op === '!=') return complementPoints([{ value: r, tex: tex }]);
    var op2 = p > 0 ? op : relFlip(op);
    if (op2 === '<') return rayLeft(r, false, tex);
    if (op2 === '<=') return rayLeft(r, true, tex);
    if (op2 === '>') return rayRight(r, false, tex);
    return rayRight(r, true, tex);
  }

  function solveAbsForm(h, relOp, origTex) {
    var A = extractAbsAffine(h);
    if (!A || !A.inner) return null;
    var inner = polyTrim(A.inner);
    if (polyDeg(inner) !== 1) return null;
    var a = A.a, b = A.b;
    if (Math.abs(a) < 1e-12) return constantResult(relOp, b, origTex);

    var P = inner[1], Q = inner[0];
    var op2 = a > 0 ? relOp : relFlip(relOp);
    var C = -b / a;
    if (Math.abs(C) < 1e-12) C = 0;
    var innerTex = polyToLatex(inner);
    var absTex = '\\left|' + innerTex + '\\right|';
    var cTex = latexNumber(C);
    var steps = makeSteps();
    steps.add('原式', origTex);
    steps.add('整理', absTex + ' ' + relLatex(op2) + ' ' + cTex);

    var setFinal;
    var rootObjs = null;

    if (Math.abs(C) <= 1e-12) C = 0;

    if (C < -1e-12) {
      var nonneg = (op2 === '>' || op2 === '>=' || op2 === '!=');
      setFinal = nonneg ? allSet() : [];
      steps.add('分析', '\\text{绝对值非负，不可能小于负数；}|' + innerTex + '| \\ge 0 > ' + cTex);
    } else if (op2 === '=') {
      var sA = linearSet(P, Q - C, '=');
      var sB = linearSet(P, Q + C, '=');
      setFinal = unionSets(sA, sB);
      rootObjs = setFinal.map(function (iv) { return { value: iv.lo, tex: iv.loTex }; });
      steps.add('去绝对值', innerTex + ' = ' + cTex + ' \\quad\\text{或}\\quad ' + innerTex + ' = ' + latexNumber(-C));
    } else if (op2 === '<=' || op2 === '<') {
      var strict = op2 === '<';
      setFinal = intersectSets(
        linearSet(P, Q - C, strict ? '<' : '<='),
        linearSet(P, Q + C, strict ? '>' : '>=')
      );
      steps.add('去绝对值', '-' + cTex + ' ' + (strict ? '<' : '\\le') + ' ' + innerTex + ' ' + (strict ? '<' : '\\le') + ' ' + cTex);
    } else if (op2 === '>=' || op2 === '>') {
      var strict2 = op2 === '>';
      setFinal = unionSets(
        linearSet(P, Q + C, strict2 ? '<' : '<='),
        linearSet(P, Q - C, strict2 ? '>' : '>=')
      );
      steps.add('去绝对值', innerTex + ' ' + (strict2 ? '<' : '\\le') + ' ' + latexNumber(-C) + ' \\quad\\text{或}\\quad ' + innerTex + ' ' + (strict2 ? '>' : '\\ge') + ' ' + cTex);
    } else if (op2 === '!=') {
      setFinal = intersectSets(linearSet(P, Q - C, '!='), linearSet(P, Q + C, '!='));
      steps.add('去绝对值', innerTex + ' \\ne ' + cTex + ' \\quad\\text{且}\\quad ' + innerTex + ' \\ne ' + latexNumber(-C));
    } else {
      return null;
    }

    if (relOp === '=') {
      // 按原关系（a>0 时 op2='='；a<0 时 '=' 不变）给方程根
      var rootList = setFinal.map(function (iv) {
        return { value: iv.lo, tex: iv.loTex };
      }).sort(function (p1, p2) { return p1.value - p2.value; });
      if (C < -1e-12) {
        steps.add('结论', '\\text{绝对值非负，方程无解}');
      } else {
        steps.add('结论', rootList.map(function (r) { return 'x = ' + r.tex; }).join(' \\text{ 或 } '));
      }
      return resultFromEquationRoots(rootList, '绝对值方程 · 实数解', steps.list());
    }

    if (C < -1e-12) {
      steps.add('结论', setFinal.length ? '\\text{恒成立}' : '\\text{无解}');
    } else {
      steps.add('结论', solutionTextFromIntervals(setFinal));
    }
    return resultFromSet(setFinal, relOp, '绝对值不等式 · 解集', steps.list());
  }

  /* ---------- 分式方程 / 不等式（分子、分母均不超过二次） ---------- */
  function solveRational(rat, relOp, origTex) {
    rat = normalizeRat(rat);
    var N = rat.num, D = rat.den;
    if (polyDeg(D) === 0) return solvePolynomial(N, relOp, origTex);
    if (polyDeg(N) > 2 || polyDeg(D) > 2) {
      return { ok: false, error: '暂不支持分子或分母高于二次的分式方程/不等式。当前支持形如 1/x<1、(x-1)/(x+2)≥0 等简单分式。' };
    }

    var nRoots = polyRootsExact(N);
    var dRoots = polyRootsExact(D);
    var domainTex = 'x \\in \\mathbb{R}';
    if (dRoots.length) {
      domainTex = dRoots.map(function (r, i) { return (i ? 'x \\ne ' : 'x \\ne ') + r.tex; }).join(' \\text{ 且 } ');
    }
    var fracTex = '\\frac{' + polyToLatex(N) + '}{' + polyToLatex(D) + '}';

    /* 等式 */
    if (relOp === '=') {
      var steps = makeSteps();
      steps.add('原式', origTex);
      if (dRoots.length) steps.add('定义域', '\\text{分母不能为 } 0：' + domainTex);

      if (polyIsZero(N)) {
        var allowed = complementPoints(dRoots.map(function (r) { return { value: r.value, tex: r.tex }; }));
        var main = allowed.length === 1 && allowed[0].lo === -Infinity && allowed[0].hi === Infinity
          ? '\\text{恒成立}' : solutionTextFromIntervals(allowed);
        steps.add('化简', '\\text{分子为 } 0\\text{，只要分母不为 } 0\\text{ 等式就成立}');
        steps.add('结论', main);
        return {
          ok: true, kind: 'equation', mainTex: main, setTex: formatIntervalSet(allowed),
          setLabel: '解集', badge: '分式方程 · 恒成立（分母不为 0）', steps: steps.list(), intervals: allowed
        };
      }

      steps.add('去分母', fracTex + ' = 0 \\iff ' + polyToLatex(N) + ' = 0 \\;\\text{且}\\; ' + polyToLatex(D) + ' \\ne 0');
      var kept = [], discarded = [];
      for (var i = 0; i < nRoots.length; i++) {
        var root = nRoots[i];
        var dv = evalPoly(D, root.value);
        var dscale = 0, ax = Math.abs(root.value), pw = 1;
        for (var j = 0; j < D.length; j++) { dscale += Math.abs(D[j]) * pw; pw *= ax; }
        var isPole = Math.abs(dv) <= 1e-8 * Math.max(1, dscale);
        if (isPole) discarded.push(root); else kept.push(root);
      }
      if (discarded.length) {
        steps.add('检验', discarded.map(function (r) { return 'x = ' + r.tex; }).join(', ') + ' \\text{ 使分母为 } 0\\text{，舍去}');
      }
      if (!kept.length) steps.add('结论', '\\text{无解}');
      else steps.add('结论', kept.map(function (r) { return 'x = ' + r.tex; }).join(' \\text{ 或 } '));
      return resultFromEquationRoots(kept, '分式方程 · 实数解', steps.list(), discarded.length ? '已舍去使分母为 0 的增根。' : '');
    }

    /* 不等式（含 ≠） */
    var iSteps = makeSteps();
    iSteps.add('原式', origTex);
    iSteps.add('定义域', dRoots.length ? '\\text{分母不能为 } 0：' + domainTex : '\\text{分母恒不为 } 0，定义域为 } \\mathbb{R}');
    iSteps.add('移项通分', fracTex + ' ' + relLatex(relOp) + ' 0');

    var crits = [];
    nRoots.forEach(function (r) { crits.push({ value: r.value, tex: r.tex, zero: true, excluded: false }); });
    dRoots.forEach(function (r) { crits.push({ value: r.value, tex: r.tex, zero: false, excluded: true }); });

    function evalSign(x) {
      var nv = evalPoly(N, x), dv = evalPoly(D, x);
      var nScale = 0, dScale = 0, ax2 = Math.abs(x), pw2 = 1, k;
      for (k = 0; k < N.length; k++) { nScale += Math.abs(N[k]) * pw2; pw2 *= ax2; }
      pw2 = 1;
      for (k = 0; k < D.length; k++) { dScale += Math.abs(D[k]) * pw2; pw2 *= ax2; }
      if (Math.abs(dv) <= 1e-9 * Math.max(1, dScale)) return null;
      var sn = Math.abs(nv) <= 1e-9 * Math.max(1, nScale) ? 0 : (nv > 0 ? 1 : -1);
      var sd = dv > 0 ? 1 : -1;
      return sn * sd;
    }

    var setR = buildFromSignChart(crits, evalSign, relOp);
    var critText = [];
    var labels = [];
    if (nRoots.length) {
      critText.push('\\text{分子零点：}' + nRoots.map(function (r) { return 'x = ' + r.tex; }).join(', '));
    }
    if (dRoots.length) {
      critText.push('\\text{分母零点（不在定义域）：}' + dRoots.map(function (r) { return 'x = ' + r.tex; }).join(', '));
    }
    if (critText.length) crits.length = crits.length; // 保持可读
    var combinedCrit = crits.slice().sort(function (a, b) { return a.value - b.value; });
    if (combinedCrit.length) {
      iSteps.add('临界点', '\\text{分子、分母的零点依次为 } ' + combinedCrit.map(function (c) { return c.tex; }).join(',\\;'));
    } else {
      iSteps.add('符号', '\\text{分子、分母均无实根，分式符号恒定}');
    }
    iSteps.add('结论', setR.length ? solutionTextFromIntervals(setR) : '\\text{无解}');
    return resultFromSet(setR, relOp, '分式不等式 · 解集', iSteps.list());
  }

  /* ---------- 简单指数、对数方程 / 不等式 ---------- */
  var LOG_TEX = { ln: '\\ln', log: '\\log' };

  function matchExpNode(node) {
    if (!node) return null;
    if (node.type === 'binary' && node.op === '^') {
      if (!(node.right.type === 'var' && node.right.name === 'x')) return null;
      var base = constValue(node.left);
      if (!(base > 0) || Math.abs(base - 1) < 1e-12) return null;
      return { base: base, kind: 'pow' };
    }
    if (node.type === 'call' && node.name === 'exp') {
      if (node.arg.type === 'var' && node.arg.name === 'x') return { base: Math.E, kind: 'exp' };
    }
    return null;
  }

  function matchLogNode(node) {
    if (!node || node.type !== 'call') return null;
    if (node.name !== 'ln' && node.name !== 'log') return null;
    if (!hasVar(node.arg)) return null;
    var p = polyFromAst(node.arg);
    if (!p || polyDeg(p) !== 1) return null;
    return {
      base: node.name === 'ln' ? Math.E : 10,
      fn: node.name,
      argPoly: p, p: p[1], q: p[0]
    };
  }

  function logBaseTex(base) {
    if (base === Math.E) return '\\ln';
    if (base === 10) return '\\log';
    return '\\log_{' + latexNumber(base) + '}';
  }

  function expRootLatex(base, C, value) {
    if (Number.isInteger(cleanNumber(value))) return String(cleanNumber(value));
    var fr = rationalApprox(value, 1000, 1e-9);
    if (fr) return fracToLatex(fr.p, fr.q);
    if (base === Math.E) {
      if (Math.abs(C - 1) < 1e-12) return 'e';
      return 'e^{' + latexNumber(C) + '}';
    }
    return '\\log_{' + latexNumber(base) + '} ' + latexNumber(C);
  }

  function solveExpLog(left, right, relOp, origTex) {
    if (hasVar(right) && !hasVar(left)) {
      var tmp = left; left = right; right = tmp;
      relOp = relFlip(relOp);
    }
    if (hasVar(right)) return null;
    var C;
    try { C = constValue(right); } catch (e) { throw e; }

    var expMatch = matchExpNode(left);
    if (expMatch) {
      var a = expMatch.base;
      var steps = makeSteps();
      steps.add('原式', origTex);
      var baseT = a === Math.E ? 'e' : latexNumber(a);
      var mono = a > 1 ? '\\text{函数 } ' + baseT + '^{x} \\text{ 单调递增}' : '\\text{函数 } ' + baseT + '^{x} \\text{ 单调递减}';

      if (relOp === '=') {
        if (C <= 0) {
          steps.add('分析', baseT + '^{x} > 0\\text{，右边 } ' + latexNumber(C) + ' \\le 0\\text{，方程无解}');
          return resultFromEquationRoots([], '指数方程 · 无实数解', steps.list());
        }
        var r = Math.log(C) / Math.log(a);
        var rTex = expRootLatex(a, C, r);
        var isNice = Number.isInteger(cleanNumber(r));
        steps.add('两边取对数', 'x = \\log_{' + baseT + '} ' + latexNumber(C) + ' = \\frac{\\ln ' + latexNumber(C) + '}{\\ln ' + baseT + '}');
        steps.add('求解', 'x = ' + rTex + (isNice ? '' : ' \\approx ' + numberToLatex(r)));
        return resultFromEquationRoots([{ value: r, tex: rTex }], '指数方程 · 实数解', steps.list(),
          isNice ? '' : '近似值：x \\approx ' + numberToLatex(r));
      }

      if (C <= 0) {
        var truth = relOp === '>' || relOp === '>=' || relOp === '!=';
        steps.add('分析', baseT + '^{x} > 0 \\ge ' + latexNumber(C) + '\\text{，所以原不等式' + (truth ? '恒成立' : '无解'));
        return resultFromSet(truth ? allSet() : [], relOp, '指数不等式 · ' + (truth ? '恒成立' : '无解'), steps.list());
      }

      var rKey = Math.log(C) / Math.log(a);
      var keyTex = expRootLatex(a, C, rKey);
      var opKey = a > 1 ? relOp : relFlip(relOp);
      var setE;
      if (opKey === '!=') setE = complementPoints([{ value: rKey, tex: keyTex }]);
      else if (opKey === '<') setE = rayLeft(rKey, false, keyTex);
      else if (opKey === '<=') setE = rayLeft(rKey, true, keyTex);
      else if (opKey === '>') setE = rayRight(rKey, false, keyTex);
      else setE = rayRight(rKey, true, keyTex);
      steps.add('单调性', mono);
      steps.add('关键值', baseT + '^{x} = ' + latexNumber(C) + ' \\iff x = ' + keyTex + (Number.isInteger(cleanNumber(rKey)) ? '' : ' \\approx ' + numberToLatex(rKey)));
      if (a < 1) steps.add('转化', '\\text{底数 } 0 < ' + baseT + ' < 1\\text{，不等号方向改变：} x ' + relLatex(opKey) + ' ' + keyTex);
      else steps.add('转化', 'x ' + relLatex(opKey) + ' ' + keyTex);
      steps.add('结论', setE.length ? solutionTextFromIntervals(setE) : '\\text{无解}');
      return resultFromSet(setE, relOp, '指数不等式 · 解集', steps.list());
    }

    var logMatch = matchLogNode(left);
    if (logMatch) {
      var lb = logMatch.base;
      var lfn = logMatch.fn;
      var lp = logMatch.p, lq = logMatch.q;
      var argTex = polyToLatex(logMatch.argPoly);
      var logTex = '\\' + lfn + '\\left(' + argTex + '\\right)';
      var stepsL = makeSteps();
      stepsL.add('原式', origTex);

      var domainSet = linearSet(lp, lq, '>');
      stepsL.add('定义域', argTex + ' > 0 \\iff ' + solutionTextFromIntervals(domainSet));

      var T = Math.pow(lb, C);
      if (!(T > 0) || !isFinite(T)) fail('对数的常数项超出可计算范围');
      var targetTex = (lb === Math.E)
        ? (Math.abs(C) < 1e-12 ? '1' : Math.abs(C - 1) < 1e-12 ? 'e' : 'e^{' + latexNumber(C) + '}')
        : (latexNumber(T));

      if (relOp === '=') {
        var rootVal = (T - lq) / lp;
        var frRoot = rationalApprox(rootVal, 1000, 1e-9);
        var rootLatex;
        if (frRoot) rootLatex = fracToLatex(frRoot.p, frRoot.q);
        else if (lb === Math.E && Math.abs(lp - 1) < 1e-12 && Math.abs(lq) < 1e-12) {
          rootLatex = Math.abs(C - 1) < 1e-12 ? 'e' : Math.abs(C) < 1e-12 ? '1' : 'e^{' + latexNumber(C) + '}';
        } else if (lb === 10 && Math.abs(lp - 1) < 1e-12 && Math.abs(lq) < 1e-12) {
          rootLatex = latexNumber(T);
        } else {
          rootLatex = latexNumber(rootVal);
        }
        var nice = !!(frRoot && frRoot.q === 1) || rootLatex === 'e' || /^e\^/.test(rootLatex);
        var noteL = '';
        if (rootLatex === 'e' || /^e\^/.test(rootLatex)) noteL = 'e \\approx ' + numberToLatex(Math.E);
        else if (nice) noteL = '';
        else noteL = 'x \\approx ' + numberToLatex(rootVal);
        stepsL.add('去对数', logTex + ' = ' + latexNumber(C) + ' \\iff ' + argTex + ' = ' + targetTex);
        stepsL.add('求解', 'x = ' + rootLatex + (noteL && noteL.indexOf('\\approx') >= 0 ? ' \\approx ' + numberToLatex(rootVal) : ''));
        return resultFromEquationRoots([{ value: rootVal, tex: rootLatex }], (lfn === 'ln' ? '对数方程（自然对数）' : '对数方程（常用对数）'), stepsL.list(), noteL);
      }

      var opT = relOp; // ln / log 底数 e、10 均大于 1，单调递增
      var tempSet;
      if (opT === '=') tempSet = linearSet(lp, lq - T, '=');
      else if (opT === '!=') tempSet = linearSet(lp, lq - T, '!=');
      else if (opT === '<') tempSet = linearSet(lp, lq - T, '<');
      else if (opT === '<=') tempSet = linearSet(lp, lq - T, '<=');
      else if (opT === '>') tempSet = linearSet(lp, lq - T, '>');
      else tempSet = linearSet(lp, lq - T, '>=');
      var setL = intersectSets(tempSet, domainSet);
      stepsL.add('去对数', logTex + ' ' + relLatex(opT) + ' ' + latexNumber(C) + ' \\iff ' + argTex + ' ' + relLatex(opT) + ' ' + targetTex);
      stepsL.add('联立定义域', solutionTextFromIntervals(tempSet) + ' \\;\\text{且}\\; ' + solutionTextFromIntervals(domainSet));
      stepsL.add('结论', setL.length ? solutionTextFromIntervals(setL) : '\\text{无解}');
      return resultFromSet(setL, relOp, (lfn === 'ln' ? '对数不等式（自然对数）' : '对数不等式（常用对数）'), stepsL.list());
    }

    return null;
  }

  function solveRelation(rawInput) {
    var s = normalizeMath(rawInput);
    if (!s) return { ok: false, error: '请输入方程或不等式，例如 x^2-5x+6=0 或 2x+3>7' };
    // 只允许一个关系符
    var rels = [], i;
    for (i = 0; i < s.length; i++) {
      var two = s.substr(i, 2), ch = s.charAt(i);
      if (two === '<=' || two === '>=' || two === '!=') {
        rels.push({ pos: i, len: 2, op: two }); i++; continue;
      }
      if (ch === '=' || ch === '<' || ch === '>') {
        rels.push({ pos: i, len: 1, op: ch });
      }
    }
    if (!rels.length) return { ok: false, error: '请输入方程或不等式（需要包含 =、<、>、≤、≥ 或 ≠ 之一），例如 x^2-5x+6=0。' };
    if (rels.length > 1) return { ok: false, error: '关系符只能有一个，请检查输入是否重复写了 =、<、> 等符号。' };

    var rel = rels[0];
    var leftStr = s.slice(0, rel.pos).trim();
    var rightStr = s.slice(rel.pos + rel.len).trim();
    if (!leftStr) return { ok: false, error: '关系符左边缺少表达式。' };
    if (!rightStr) return { ok: false, error: '关系符右边缺少表达式。' };

    try {
      var left = parseExpression(leftStr);
      var right = parseExpression(rightStr);
      var op = rel.op;
      var origTex = exprToLatex(leftStr) + ' ' + relLatex(op) + ' ' + exprToLatex(rightStr);
      var h = { type: 'binary', op: '-', left: left, right: right };

      /* 不含 x 的常数关系 */
      if (!hasVar(h)) {
        var cv = evalAst(h, { angle: 'DEG', ans: 0, allowVar: false });
        if (typeof cv !== 'number' || !isFinite(cv)) fail('常数部分无法计算');
        return constantResult(op, cv, origTex);
      }

      /* 1) 多项式 / 分式 */
      var rat = ratFromAst(h);
      if (rat) {
        rat = normalizeRat(rat);
        if (polyDeg(rat.den) === 0) {
          var polyRes = solvePolynomial(rat.num, op, origTex);
          return polyRes;
        }
        return solveRational(rat, op, origTex);
      }

      /* 2) 单个绝对值 */
      if (containsAbs(h)) {
        var absRes = solveAbsForm(h, op, origTex);
        if (absRes) return absRes;
        return { ok: false, error: '暂不支持这种绝对值方程/不等式：目前支持形如 |ax+b| ≤ c 或可化为 a|ax+b|+d 的单一绝对值形式。' };
      }

      /* 3) 简单指数 / 对数 */
      var expRes = solveExpLog(left, right, op, origTex);
      if (expRes) return expRes;

      if (containsFunction(h, ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh'])) {
        return { ok: false, error: '暂不支持含未知数的三角函数或双曲函数方程/不等式，当前版本聚焦一元一次、二次、绝对值、简单分式及简单指数、对数形式。' };
      }
      return { ok: false, error: UNSUPPORTED_MSG };
    } catch (e) {
      if (e instanceof CalcError) return { ok: false, error: e.message };
      return { ok: false, error: '计算时出现错误：' + (e && e.message ? e.message : '未知错误') };
    }
  }

  function containsAbs(node) {
    if (!node) return false;
    if (node.type === 'abs') return true;
    if (node.type === 'unary' || node.type === 'fact' || node.type === 'percent') return containsAbs(node.arg);
    if (node.type === 'binary') return containsAbs(node.left) || containsAbs(node.right);
    if (node.type === 'call') return containsAbs(node.arg);
    return false;
  }
  function containsFunction(node, names) {
    if (!node) return false;
    if (node.type === 'call') {
      if (names.indexOf(node.name) >= 0) return true;
      return containsFunction(node.arg, names);
    }
    if (node.type === 'unary' || node.type === 'fact' || node.type === 'percent' || node.type === 'abs') {
      return containsFunction(node.arg, names);
    }
    if (node.type === 'binary') return containsFunction(node.left, names) || containsFunction(node.right, names);
    return false;
  }

  /* ====================================================================== 界面层 */
  var HIST_KEY = 'shixiang.supercalc.history.v1';
  var MAX_HISTORY = 16;

  var BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.2 5.5h9.3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9.2a2 2 0 0 1-1.5-.7L3.4 12.7a1.1 1.1 0 0 1 0-1.4l4.3-5.1a2 2 0 0 1 1.5-.7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M11.8 9.6l4.8 4.8M16.6 9.6l-4.8 4.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

  var SCI_ROWS = [
    ['(', ')', 'x2', 'sqrt', '^'],
    ['log', 'ln', 'exp', 'abs', '!'],
    ['pi', 'e', 'Ans', 'deg', 'back'],
    ['7', '8', '9', '/', '*'],
    ['4', '5', '6', '-', '+'],
    ['1', '2', '3', 'pm', 'equals'],
    ['0', '.', '%', 'clear']
  ];
  /* 收起的三角函数组只占一个键位；展开后追加两行显示全部 9 个函数 */
  var SCI_TRIG_OPEN_ROWS = [
    ['sin', 'cos', 'tan', 'asin', 'acos'],
    ['atan', 'sinh', 'cosh', 'tanh', '__trig']
  ];

  var EQ_ROWS = [
    ['x', 'x2', '(', ')', 'clear'],
    ['7', '8', '9', '/', 'back'],
    ['4', '5', '6', '*', '<'],
    ['1', '2', '3', '-', '>'],
    ['0', '.', 'abs', '+', '<='],
    ['=', '>=', '!=', '^', 'sqrt'],
    ['solve']
  ];

  var ARIA_LABELS = {
    sin: '正弦', cos: '余弦', tan: '正切',
    asin: '反正弦', acos: '反余弦', atan: '反正切',
    sinh: '双曲正弦', cosh: '双曲余弦', tanh: '双曲正切',
    log: '常用对数，以十为底', ln: '自然对数', exp: '指数函数，e 的幂',
    sqrt: '开平方根', abs: '绝对值', pi: '圆周率', e: '自然常数 e',
    Ans: '上一次的计算结果', deg: '切换角度制或弧度制', clear: '清除',
    back: '退格', pm: '正负号', equals: '等于并计算', solve: '求解',
    x: '变量 x', x2: '平方', '<': '小于', '>': '大于', '=': '等于',
    '<=': '小于等于', '>=': '大于等于', '!=': '不等于', '^': '乘方',
    '+': '加', '-': '减', '*': '乘', '/': '除', '(': '左括号', ')': '右括号',
    '!': '阶乘', '%': '百分号', '.': '小数点'
  };

  var SCI_EXAMPLES = [
    { input: 'sin(30)', tex: '\\sin(30)', aria: '正弦三十度' },
    { input: 'ln(e)', tex: '\\ln(e)', aria: '自然对数 e' },
    { input: '2^3', tex: '2^{3}', aria: '二的三次方' },
    { input: '5!', tex: '5!', aria: '五的阶乘' },
    { input: 'sqrt(2)', tex: '\\sqrt{2}', aria: '根号二' }
  ];

  var EQ_EXAMPLES = [
    { input: 'x^2-5x+6=0', tex: 'x^{2}-5x+6=0', aria: '一元二次方程' },
    { input: '2x+3>7', tex: '2x+3>7', aria: '一元一次不等式' },
    { input: 'abs(x-1)<=2', tex: '\\left|x-1\\right|\\le 2', aria: '绝对值不等式' },
    { input: '1/x<1', tex: '\\dfrac{1}{x}<1', aria: '分式不等式' },
    { input: '2^x=8', tex: '2^{x}=8', aria: '指数方程' },
    { input: 'ln(x)=1', tex: '\\ln(x)=1', aria: '对数方程' }
  ];

  var SCI_GUIDE_HTML =
    '<ul class="sc-tips">' +
      '<li><b>基础运算</b>：数字、小数点、括号、四则运算、乘方、阶乘、百分号与正负号。</li>' +
      '<li><b>函数与常数</b>：三角函数与反三角、双曲函数、自然对数、常用对数、指数函数、开方、绝对值，以及 <span class="sc-inline-tex" data-tex="\\pi"></span>、<span class="sc-inline-tex" data-tex="e"></span> 和 <span class="sc-inline-tex" data-tex="\\mathrm{Ans}"></span>。</li>' +
      '<li><b>三角函数分组</b>：正弦、余弦、正切、反正弦、反余弦、反正切与双曲函数收在同一个可折叠分组里；点击按键区右下角的「三角」展开全部 9 个函数，再点「收起」恢复紧凑布局，切换键带高亮与箭头提示。</li>' +
      '<li><b>角度制 / 弧度制</b>：点击屏幕右上角的 <span class="sc-inline-tex" data-tex="\\mathrm{DEG}"></span> / <span class="sc-inline-tex" data-tex="\\mathrm{RAD}"></span> 切换；三角函数与反三角函数按当前模式计算。</li>' +
      '<li><b>电脑键盘</b>：直接输入数字与 <span class="sc-inline-tex" data-tex="+"></span>、<span class="sc-inline-tex" data-tex="-"></span>、<span class="sc-inline-tex" data-tex="\\times"></span>、<span class="sc-inline-tex" data-tex="\\div"></span> 等运算符，以及括号、乘方与阶乘符号；按 <span class="sc-inline-tex" data-tex="\\mathrm{Enter}"></span> 计算，退格键删除，<span class="sc-inline-tex" data-tex="\\mathrm{Esc}"></span> 清空。</li>' +
    '</ul>' +
    '<div class="sc-key-hint">试试：<span class="sc-inline-tex" data-tex="\\sin(30)=0.5"></span><span class="sc-inline-tex" data-tex="\\ln(e)=1"></span><span class="sc-inline-tex" data-tex="5!=120"></span></div>';

  var EQ_GUIDE_HTML =
    '<ul class="sc-tips">' +
      '<li><b>支持范围</b>：一元一次、一元二次方程与不等式；单一绝对值（如 <span class="sc-inline-tex" data-tex="\\left|x-1\\right|\\le 2"></span>）；简单分式（如 <span class="sc-inline-tex" data-tex="\\dfrac{1}{x}<1"></span>）；简单指数与对数（如 <span class="sc-inline-tex" data-tex="2^{x}=8"></span>、<span class="sc-inline-tex" data-tex="\\ln(x)=1"></span>）。</li>' +
      '<li><b>关系符</b>：<span class="sc-inline-tex" data-tex="=,\\;<,\\;>,\\;\\le,\\;\\ge,\\;\\ne"></span>；变量固定为 <span class="sc-inline-tex" data-tex="x"></span>，每个式子只写一个关系符。</li>' +
      '<li><b>结果展示</b>：等式给出 <span class="sc-inline-tex" data-tex="x=\\cdots"></span> 或“无解 / 恒成立”；不等式同时给出解集与区间表示，并附简要步骤。</li>' +
      '<li><b>电脑键盘</b>：直接输入数字、字母 <span class="sc-inline-tex" data-tex="x"></span> 与符号，按 <span class="sc-inline-tex" data-tex="\\mathrm{Enter}"></span> 求解；也可用屏幕按键。</li>' +
    '</ul>';

  function renderKatex(el, tex, displayMode) {
    if (!el) return;
    el.innerHTML = '';
    if (!tex) return;
    var k = global.katex;
    if (k && typeof k.render === 'function') {
      try {
        k.render(tex, el, {
          throwOnError: false,
          displayMode: !!displayMode,
          strict: 'ignore',
          trust: false
        });
        return;
      } catch (e) { /* fall through to plain fallback */ }
    }
    el.textContent = String(tex)
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}]/g, '');
  }

  function makeHistoryStore() {
    var list = [];
    try {
      var raw = global.localStorage && global.localStorage.getItem(HIST_KEY + global.__hgsScope);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Object.prototype.toString.call(arr) === '[object Array]') {
          for (var i = 0; i < arr.length && list.length < MAX_HISTORY; i++) {
            var x = arr[i];
            if (x && (x.mode === 'sci' || x.mode === 'eq') && typeof x.input === 'string' && typeof x.resultTex === 'string') {
              list.push({
                mode: x.mode, input: x.input, resultTex: x.resultTex,
                subTex: typeof x.subTex === 'string' ? x.subTex : '', ts: Number(x.ts) || 0
              });
            }
          }
        }
      }
    } catch (e) { list = []; }
    return list;
  }

  function saveHistory(list) {
    try {
      if (global.localStorage) global.localStorage.setItem(HIST_KEY + global.__hgsScope, JSON.stringify(list.slice(0, MAX_HISTORY)));
    } catch (e) { /* 忽略隐私模式下的存储失败 */ }
  }

  function tokenToInsert(token, mode) {
    if (token === 'x2') return mode === 'eq' ? 'x^2' : '^2';
    if (token === 'sqrt' || token === 'abs' || token === 'exp') return token + '(';
    if (token === 'sin' || token === 'cos' || token === 'tan' || token === 'asin' || token === 'acos' || token === 'atan' || token === 'sinh' || token === 'cosh' || token === 'tanh' || token === 'log' || token === 'ln') {
      return token + '(';
    }
    if (token === 'pi' || token === 'e' || token === 'Ans' || token === 'x') return token;
    return token;
  }

  function removeLastToken(s) {
    if (!s) return '';
    if (/(<=|>=|!=)$/.test(s)) return s.slice(0, -2);
    var m = s.match(/(asin|acos|atan|sinh|cosh|tanh|sin|cos|tan|sqrt|abs|exp|log|ln)\($/);
    if (m) return s.slice(0, -m[0].length);
    return s.slice(0, -1);
  }

  function countOpenParens(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      if (s.charAt(i) === '(') n++;
      else if (s.charAt(i) === ')') n--;
    }
    return n;
  }

  function mount(container) {
    if (!container) return;
    container.innerHTML = [
      '<div class="sc-root" id="scRoot">',
        '<div class="sc-head">',
          '<div class="sc-crumb"><a href="#/">首页</a><span>/</span><span>超级计算器</span></div>',
          '<div class="sc-eyebrow">SUPER CALCULATOR</div>',
          '<h1 class="sc-title">超级计算器</h1>',
          '<p class="sc-sub">科学计算与方程、不等式求解合二为一。所有按键均由 LaTeX 实时排版，表达式由本地安全解析器计算，不执行任何输入代码。</p>',
          '<div class="sc-modes" role="tablist" aria-label="计算模式">',
            '<button type="button" class="sc-mode-btn" data-mode="sci" role="tab" aria-selected="true">科学计算</button>',
            '<button type="button" class="sc-mode-btn" data-mode="eq" role="tab" aria-selected="false">方程求解</button>',
          '</div>',
        '</div>',
        '<div class="sc-grid">',
          '<section class="sc-card sc-calc-card" aria-label="超级计算器">',
            '<div class="sc-display">',
              '<div class="sc-display-top">',
                '<span class="sc-mode-tag" id="scModeTag">科学计算</span>',
                '<span class="sc-display-tools" id="scTools"></span>',
              '</div>',
              '<div class="sc-expr" id="scExpr" aria-live="polite"></div>',
              '<div class="sc-out" id="scOut" aria-live="polite"></div>',
            '</div>',
            '<div class="sc-examples" id="scExamples" aria-label="示例"></div>',
            '<div class="sc-keys" id="scKeys"></div>',
          '</section>',
          '<aside class="sc-side">',
            '<section class="sc-card sc-panel">',
              '<div class="sc-panel-head"><h2 class="sc-panel-title" id="scStepsTitle">使用提示</h2></div>',
              '<div id="scSteps"></div>',
            '</section>',
            '<section class="sc-card sc-panel sc-hist-panel">',
              '<div class="sc-panel-head"><h2 class="sc-panel-title">历史记录</h2><button type="button" class="sc-text-btn" id="scClearHist">清空记录</button></div>',
              '<div id="scHistory"></div>',
            '</section>',
          '</aside>',
        '</div>',
        '<p class="sc-footnote">表达式由本地安全解析器计算，不执行输入代码；历史记录保存在当前浏览器中。</p>',
      '</div>'
    ].join('');

    var root = container.querySelector('#scRoot');
    var elModeTag = container.querySelector('#scModeTag');
    var elTools = container.querySelector('#scTools');
    var elExpr = container.querySelector('#scExpr');
    var elOut = container.querySelector('#scOut');
    var elExamples = container.querySelector('#scExamples');
    var elKeys = container.querySelector('#scKeys');
    var elStepsTitle = container.querySelector('#scStepsTitle');
    var elSteps = container.querySelector('#scSteps');
    var elHistory = container.querySelector('#scHistory');
    var btnsMode = Array.prototype.slice.call(container.querySelectorAll('.sc-mode-btn'));

    var state = {
      mode: 'sci',
      angle: 'DEG',
      ans: 0,
      trigOpen: false,
      history: makeHistoryStore(),
      sci: { input: '', result: null, error: '' },
      eq: { input: '', result: null, error: '' }
    };

    function cur() { return state[state.mode]; }

    function keySpec(token) {
      var cls = 'fn', span = '', plain = '', icon = false;
      if (/^[0-9]$/.test(token) || token === '.') cls = 'num';
      else if (token === '+' || token === '-' || token === '*' || token === '/' || token === '^' || token === '%' || token === '!') cls = 'op';
      else if (token === '=' || token === '<' || token === '>' || token === '<=' || token === '>=' || token === '!=') cls = 'rel';
      else if (token === 'x') cls = 'var';
      else if (token === 'x2') cls = 'var';
      else if (token === 'pi' || token === 'e' || token === 'Ans') cls = 'const';
      else if (token === 'clear') { cls = 'clear'; plain = '清除'; }
      else if (token === 'solve') { cls = 'solve'; plain = '求解'; span = 'span-5'; }
      else if (token === 'back') { cls = 'util'; icon = true; }
      else if (token === 'deg') cls = 'angle';
      else if (token === 'pm') cls = 'fn';
      else if (token === 'equals') { cls = 'eq'; }
      return { token: token, cls: cls, span: span, plain: plain, icon: icon };
    }

    function buildKey(token) {
      var sp = keySpec(token);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sc-key sc-key--' + sp.cls + (sp.span ? ' ' + sp.span : '');
      btn.setAttribute('data-token', token);
      btn.setAttribute('aria-label', ARIA_LABELS[token] || token);
      if (sp.icon) {
        btn.innerHTML = BACK_ICON;
        btn.title = '退格';
        return btn;
      }
      if (sp.plain) {
        btn.textContent = sp.plain;
        return btn;
      }
      var holder = document.createElement('span');
      holder.className = 'sc-key-math';
      renderKatex(holder, latexLabel(token, state.angle), false);
      btn.appendChild(holder);
      if (token === 'deg') btn.title = '切换角度制 / 弧度制';
      return btn;
    }

    function renderModeTabs() {
      btnsMode.forEach(function (b) {
        var on = b.getAttribute('data-mode') === state.mode;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.classList.toggle('is-on', on);
      });
    }

    function renderTools() {
      elTools.innerHTML = '';
      if (state.mode === 'sci') {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sc-angle-chip';
        btn.setAttribute('data-angle-toggle', '1');
        btn.setAttribute('aria-label', '切换角度制或弧度制，当前为' + (state.angle === 'DEG' ? '角度制' : '弧度制'));
        btn.title = '切换角度制 / 弧度制';
        var math = document.createElement('span');
        math.className = 'sc-angle-math';
        renderKatex(math, latexLabel('deg', state.angle), false);
        btn.appendChild(math);
        var name = document.createElement('span');
        name.className = 'sc-angle-name';
        name.textContent = state.angle === 'DEG' ? '角度制' : '弧度制';
        btn.appendChild(name);
        elTools.appendChild(btn);
      } else {
        var tag = document.createElement('span');
        tag.className = 'sc-eq-chip';
        tag.textContent = '方程 / 不等式';
        elTools.appendChild(tag);
      }
    }

    function renderExpression() {
      var s = cur();
      elExpr.innerHTML = '';
      if (!s.input) {
        var ph = document.createElement('span');
        ph.className = 'sc-expr-empty';
        ph.textContent = state.mode === 'sci' ? '输入算式后按等号计算' : '输入方程或不等式后按求解';
        elExpr.appendChild(ph);
        return;
      }
      var holder = document.createElement('span');
      holder.className = 'sc-expr-math';
      renderKatex(holder, exprToLatex(s.input), false);
      elExpr.appendChild(holder);
      elExpr.scrollLeft = elExpr.scrollWidth;
      setTimeout(function () { if (elExpr.isConnected) elExpr.scrollLeft = elExpr.scrollWidth; }, 0);
    }

    function appendMathLine(parent, cls, tex, displayMode) {
      var el = document.createElement('span');
      el.className = cls;
      renderKatex(el, tex, !!displayMode);
      parent.appendChild(el);
      return el;
    }

    function renderOutput() {
      var s = cur();
      elOut.innerHTML = '';
      if (s.error) {
        var err = document.createElement('div');
        err.className = 'sc-out-error';
        err.textContent = s.error;
        elOut.appendChild(err);
        return;
      }
      if (!s.result) {
        var ph = document.createElement('div');
        ph.className = 'sc-out-placeholder';
        ph.textContent = state.mode === 'sci' ? '结果显示在这里' : '解集与区间显示在这里';
        elOut.appendChild(ph);
        return;
      }
      if (state.mode === 'sci') {
        var row = document.createElement('div');
        row.className = 'sc-out-main';
        var lab = document.createElement('span');
        lab.className = 'sc-out-label';
        lab.textContent = '结果';
        row.appendChild(lab);
        appendMathLine(row, 'sc-out-math', s.result.tex, false);
        elOut.appendChild(row);
        return;
      }
      var r = s.result;
      var top = document.createElement('div');
      top.className = 'sc-eq-result-top';
      var badge = document.createElement('span');
      badge.className = 'sc-badge';
      badge.textContent = r.badge || '解集';
      top.appendChild(badge);
      elOut.appendChild(top);
      var mainRow = document.createElement('div');
      mainRow.className = 'sc-out-main sc-out-main--eq';
      appendMathLine(mainRow, 'sc-out-math sc-out-math--eq', r.mainTex, false);
      elOut.appendChild(mainRow);
      var sub = document.createElement('div');
      sub.className = 'sc-out-sub';
      var subLab = document.createElement('span');
      subLab.className = 'sc-sub-label';
      subLab.textContent = r.setLabel || '区间';
      sub.appendChild(subLab);
      appendMathLine(sub, 'sc-sub-math', r.setTex, false);
      elOut.appendChild(sub);
      if (r.note) {
        var note = document.createElement('div');
        note.className = 'sc-out-note';
        appendMathLine(note, 'sc-note-math', r.note, false);
        elOut.appendChild(note);
      }
    }

    function renderExamples() {
      elExamples.innerHTML = '';
      var lab = document.createElement('span');
      lab.className = 'sc-ex-label';
      lab.textContent = '示例';
      elExamples.appendChild(lab);
      var list = state.mode === 'sci' ? SCI_EXAMPLES : EQ_EXAMPLES;
      list.forEach(function (ex, idx) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'sc-chip';
        b.setAttribute('data-example', String(idx));
        b.setAttribute('aria-label', '示例：' + ex.aria);
        renderKatex(b, ex.tex, false);
        elExamples.appendChild(b);
      });
    }

    function sciRows() {
      if (state.trigOpen) {
        return SCI_TRIG_OPEN_ROWS.concat(SCI_ROWS);
      }
      var rows = SCI_ROWS.map(function (r) { return r.slice(); });
      rows[rows.length - 1].push('__trig');
      return rows;
    }

    function buildTrigToggle() {
      var open = !!state.trigOpen;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sc-key sc-key--trig' + (open ? ' is-open' : '');
      btn.setAttribute('data-trig-toggle', '1');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      var tip = open ? '收起三角函数按键（正弦、余弦、正切、反三角与双曲函数）' : '展开三角函数按键（正弦、余弦、正切、反三角与双曲函数）';
      btn.setAttribute('aria-label', tip);
      btn.title = tip;
      var text = document.createElement('span');
      text.className = 'sc-trig-toggle-text';
      text.textContent = open ? '收起' : '三角';
      btn.appendChild(text);
      var ico = document.createElement('span');
      ico.className = 'sc-trig-toggle-ico';
      ico.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.5 9l6.5 6.5L18.5 9" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      btn.appendChild(ico);
      return btn;
    }

    function renderKeys() {
      elKeys.innerHTML = '';
      var rows = state.mode === 'sci' ? sciRows() : EQ_ROWS;
      for (var r = 0; r < rows.length; r++) {
        for (var c = 0; c < rows[r].length; c++) {
          var tk = rows[r][c];
          elKeys.appendChild(tk === '__trig' ? buildTrigToggle() : buildKey(tk));
        }
      }
    }

    function toggleTrig() {
      if (state.mode !== 'sci') return;
      state.trigOpen = !state.trigOpen;
      renderKeys();
      var nb = elKeys.querySelector('[data-trig-toggle]');
      if (nb && typeof nb.focus === 'function') nb.focus();
    }

    function renderGuide(html) {
      elSteps.innerHTML = html;
      var nodes = elSteps.querySelectorAll('[data-tex]');
      for (var i = 0; i < nodes.length; i++) {
        renderKatex(nodes[i], nodes[i].getAttribute('data-tex'), false);
      }
    }

    function renderSteps() {
      var s = cur();
      if (state.mode === 'eq' && s.result && s.result.steps && s.result.steps.length) {
        elStepsTitle.textContent = '解题步骤';
        elSteps.innerHTML = '';
        var ol = document.createElement('ol');
        ol.className = 'sc-steps';
        s.result.steps.forEach(function (st, i) {
          var li = document.createElement('li');
          li.className = 'sc-step';
          var head = document.createElement('div');
          head.className = 'sc-step-label';
          head.textContent = st.label;
          li.appendChild(head);
          var body = document.createElement('div');
          body.className = 'sc-step-math';
          renderKatex(body, st.tex, true);
          li.appendChild(body);
          ol.appendChild(li);
        });
        elSteps.appendChild(ol);
        return;
      }
      elStepsTitle.textContent = state.mode === 'eq' ? '解题步骤' : '使用提示';
      if (state.mode === 'eq') {
        var lead = '';
        if (s.error) lead = '<p class="sc-panel-lead">暂时没有得到解集，可以对照下面的支持范围调整输入。</p>';
        renderGuide(lead + EQ_GUIDE_HTML);
      } else {
        renderGuide(SCI_GUIDE_HTML);
      }
    }

    function renderHistory() {
      elHistory.innerHTML = '';
      if (!state.history.length) {
        var empty = document.createElement('div');
        empty.className = 'sc-empty';
        empty.textContent = '还没有记录。完成一次计算或求解后，会自动保存在这里，点击即可重新载入。';
        elHistory.appendChild(empty);
        return;
      }
      state.history.forEach(function (item, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sc-hist-item';
        btn.setAttribute('data-hist-idx', String(idx));
        btn.setAttribute('aria-label', '载入历史记录');

        var top = document.createElement('span');
        top.className = 'sc-hist-top';
        var tag = document.createElement('span');
        tag.className = 'sc-hist-tag sc-hist-tag--' + item.mode;
        tag.textContent = item.mode === 'sci' ? '科学' : '方程';
        top.appendChild(tag);
        var input = document.createElement('span');
        input.className = 'sc-hist-input';
        renderKatex(input, exprToLatex(item.input), false);
        top.appendChild(input);
        var arrow = document.createElement('span');
        arrow.className = 'sc-hist-arrow';
        arrow.textContent = '→';
        top.appendChild(arrow);
        btn.appendChild(top);

        var out = document.createElement('span');
        out.className = 'sc-hist-out';
        renderKatex(out, item.resultTex, false);
        btn.appendChild(out);

        if (item.mode === 'eq' && item.subTex) {
          var sub = document.createElement('span');
          sub.className = 'sc-hist-sub';
          renderKatex(sub, item.subTex, false);
          btn.appendChild(sub);
        }
        elHistory.appendChild(btn);
      });
    }

    function flashKey(token) {
      if (!elKeys) return;
      var btns = elKeys.querySelectorAll('.sc-key');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute('data-token') === token) {
          (function (b) {
            b.classList.add('is-down');
            setTimeout(function () { b.classList.remove('is-down'); }, 95);
          })(btns[i]);
          break;
        }
      }
    }

    function addHistory(item) {
      if (!item || !item.input) return;
      item.ts = Date.now();
      if (state.history.length && state.history[0].mode === item.mode && state.history[0].input === item.input) {
        state.history.shift();
      }
      state.history.unshift(item);
      if (state.history.length > MAX_HISTORY) state.history = state.history.slice(0, MAX_HISTORY);
      saveHistory(state.history);
    }

    function renderAfterEdit() {
      renderExpression();
      renderOutput();
      renderSteps();
    }

    function renderAll() {
      renderModeTabs();
      elModeTag.textContent = state.mode === 'sci' ? '科学计算' : '方程求解';
      renderTools();
      renderExpression();
      renderOutput();
      renderExamples();
      renderKeys();
      renderSteps();
      renderHistory();
    }

    function insertText(text) {
      var s = cur();
      var curStr = s.input || '';
      if (!curStr) {
        if (/^(<=|>=|!=|=|<|>|\+|\*|\/|\^|\)|!|%)$/.test(text)) return;
      }
      if (state.mode === 'eq' && /^(<=|>=|!=|=|<|>)$/.test(text)) {
        if (!curStr) return;
        if (/(<=|>=|!=|=|<|>)/.test(curStr)) return;
        if (/[+\-*/^(]$/.test(curStr)) return;
      }
      if (/^(\+|\*|\/|\^)$/.test(text)) {
        if (!curStr) return;
        if (/[+\-*/^(]$/.test(curStr)) return;
        if (/(<=|>=|!=|=|<|>)$/.test(curStr)) return;
      }
      if (text === '%' || text === '!') {
        if (!curStr) return;
        if (/[+\-*/^(<>=!]$/.test(curStr)) return;
      }
      if (text === ')') {
        if (countOpenParens(curStr) <= 0) return;
      }
      if (text === '.') {
        var m = curStr.match(/[0-9.]+$/);
        if (m && m[0].indexOf('.') >= 0) return;
      }
      s.input = curStr + text;
      s.result = null;
      s.error = '';
      renderAfterEdit();
    }

    function doBackspace() {
      var s = cur();
      if (!s.input) return;
      s.input = removeLastToken(s.input);
      s.result = null;
      s.error = '';
      renderAfterEdit();
    }

    function doClear() {
      var s = cur();
      s.input = '';
      s.result = null;
      s.error = '';
      renderAfterEdit();
    }

    function toggleSign() {
      if (state.mode !== 'sci') return;
      var s = cur();
      if (!s.input) return;
      if (s.input.charAt(0) === '-') s.input = s.input.slice(1);
      else s.input = '-' + s.input;
      s.result = null;
      s.error = '';
      renderAfterEdit();
    }

    function evaluateSci() {
      var s = cur();
      var inp = (s.input || '').trim();
      if (!inp) {
        s.result = null;
        s.error = '请先输入算式，例如 1+2 或 sin(30)。';
        renderOutput();
        return;
      }
      try {
        var r = evaluateScientific(inp, { angle: state.angle, ans: state.ans });
        s.result = r;
        s.error = '';
        state.ans = r.value;
        addHistory({ mode: 'sci', input: inp, resultTex: r.tex, subTex: '' });
      } catch (e) {
        s.result = null;
        s.error = e instanceof CalcError ? e.message : '计算出错，请检查算式是否完整。';
      }
      renderExpression();
      renderOutput();
      renderSteps();
      renderHistory();
    }

    function solveEq() {
      var s = cur();
      var inp = (s.input || '').trim();
      if (!inp) {
        s.result = null;
        s.error = '请输入方程或不等式，例如 x^2-5x+6=0 或 2x+3>7。';
        renderOutput();
        return;
      }
      var r = solveRelation(inp);
      if (!r.ok) {
        s.result = null;
        s.error = r.error || '暂时无法求解，请检查输入。';
      } else {
        s.result = r;
        s.error = '';
        addHistory({ mode: 'eq', input: inp, resultTex: r.mainTex, subTex: r.setTex });
      }
      renderExpression();
      renderOutput();
      renderSteps();
      renderHistory();
    }

    function toggleAngle() {
      state.angle = state.angle === 'DEG' ? 'RAD' : 'DEG';
      renderTools();
      renderKeys();
    }

    function switchMode(mode) {
      if (mode !== 'sci' && mode !== 'eq') return;
      if (state.mode === mode) return;
      state.mode = mode;
      renderAll();
    }

    function handleToken(token) {
      if (token === 'clear') { doClear(); return; }
      if (token === 'back') { doBackspace(); return; }
      if (token === 'deg') { toggleAngle(); return; }
      if (token === 'pm') { toggleSign(); return; }
      if (token === 'equals') { evaluateSci(); return; }
      if (token === 'solve') { solveEq(); return; }
      if (token === 'x2' && state.mode === 'eq') {
        /* 方程模式：点击 x² 插入完整 x²；若末尾已是 x 则只补 ^2，避免出现 xx^2 */
        var curEq = (cur().input || '');
        insertText(/x$/.test(curEq) ? '^2' : 'x^2');
        return;
      }
      insertText(tokenToInsert(token, state.mode));
    }

    /* ---------- 事件绑定 ---------- */
    btnsMode.forEach(function (b) {
      b.addEventListener('click', function () { switchMode(b.getAttribute('data-mode')); });
    });

    elTools.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-angle-toggle]')) toggleAngle();
    });

    elKeys.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sc-key') : null;
      if (!b) return;
      if (b.hasAttribute('data-trig-toggle')) { toggleTrig(); return; }
      handleToken(b.getAttribute('data-token'));
    });

    elExamples.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sc-chip') : null;
      if (!b) return;
      var idx = parseInt(b.getAttribute('data-example'), 10);
      var list = state.mode === 'sci' ? SCI_EXAMPLES : EQ_EXAMPLES;
      var ex = list[idx];
      if (!ex) return;
      var s = cur();
      s.input = ex.input;
      s.result = null;
      s.error = '';
      renderExpression();
      if (state.mode === 'sci') evaluateSci(); else solveEq();
    });

    elHistory.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sc-hist-item') : null;
      if (!b) return;
      var idx = parseInt(b.getAttribute('data-hist-idx'), 10);
      var item = state.history[idx];
      if (!item) return;
      state.mode = item.mode;
      var s = cur();
      s.input = item.input;
      s.result = null;
      s.error = '';
      renderAll();
      if (state.mode === 'sci') evaluateSci(); else solveEq();
    });

    container.querySelector('#scClearHist').addEventListener('click', function () {
      state.history = [];
      saveHistory(state.history);
      renderHistory();
    });

    function onKeyDown(e) {
      if (!root.isConnected) {
        document.removeEventListener('keydown', onKeyDown);
        if (global.__supercalcKeyHandler === onKeyDown) global.__supercalcKeyHandler = null;
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      /* 焦点在三角函数分组切换键上时，让浏览器用 Enter/Space 原生激活它 */
      if (t && t.closest && t.closest('[data-trig-toggle]') && (e.key === 'Enter' || e.key === ' ')) return;
      var help = document.getElementById('helpOverlay');
      if (help && !help.hidden) return;
      var k = e.key;

      if (k === 'Backspace') { e.preventDefault(); flashKey('back'); doBackspace(); return; }
      if (k === 'Escape' || k === 'Delete') { e.preventDefault(); flashKey('clear'); doClear(); return; }

      if (state.mode === 'sci') {
        if (k === 'Enter' || k === '=') { e.preventDefault(); flashKey('equals'); evaluateSci(); return; }
        if (/^[0-9]$/.test(k)) { e.preventDefault(); flashKey(k); insertText(k); return; }
        if (k === '.' || k === '+' || k === '-' || k === '*' || k === '/' || k === '^' || k === '(' || k === ')' || k === '!' || k === '%') {
          e.preventDefault(); flashKey(k); insertText(k); return;
        }
        if (k === '|') { e.preventDefault(); insertText('|'); return; }
        return;
      }

      if (k === 'Enter') { e.preventDefault(); flashKey('solve'); solveEq(); return; }
      if (/^[0-9]$/.test(k)) { e.preventDefault(); flashKey(k); insertText(k); return; }
      if (k === 'x' || k === 'X') { e.preventDefault(); flashKey('x'); insertText('x'); return; }
      if (k === '.' || k === '+' || k === '-' || k === '*' || k === '/' || k === '^' || k === '(' || k === ')' || k === '=' || k === '<' || k === '>' || k === '!') {
        e.preventDefault(); flashKey(k); insertText(k); return;
      }
      if (k === '|') { e.preventDefault(); insertText('|'); return; }
    }

    if (global.__supercalcKeyHandler) {
      document.removeEventListener('keydown', global.__supercalcKeyHandler);
    }
    global.__supercalcKeyHandler = onKeyDown;
    document.addEventListener('keydown', onKeyDown);

    renderAll();
  }

  /* ====================================================================== 导出（供界面与测试使用） */
  var api = {
    CalcError: CalcError,
    normalizeMath: normalizeMath,
    cleanNumber: cleanNumber,
    formatNumber: formatNumber,
    numberToLatex: numberToLatex,
    latexNumber: latexNumber,
    latexLabel: latexLabel,
    exprToLatex: exprToLatex,
    evaluateScientific: evaluateScientific,
    solveRelation: solveRelation,
    mount: mount,
    // 供测试检查
    _parse: parseExpression,
    _evalAst: evalAst
  };

  global.SuperCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
