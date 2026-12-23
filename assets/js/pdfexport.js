/* ======================================================================
   鹤光拾星 · 试卷 PDF 导出引擎（window.ShixiangPDF）
   ----------------------------------------------------------------------
   解决的问题：手机浏览器（尤其微信 / QQ 内置浏览器、部分 iOS 浏览器）
   对 window.print() 不响应或不允许「另存为 PDF」，点了导出没有反应。
   这里改为在浏览器本地直接生成 PDF 文件：

     1. 把组卷生成的 A4 卷面 HTML 按纸张（A4，上下 16mm、左右 15mm
        页边距，与 style.css 的 @media print 一致）分页装进一页页
        .pdf-page；整块放得进下一页就整块挪走，单道题/单条解析超过
        一整页时才按段落拆到下一页。
     2. 用 html2canvas 把每一页离屏渲染成 2 倍像素的位图（≈192dpi）。
     3. 用 jsPDF 把每页位图嵌入 A4 PDF，合并成一个可下载的 PDF 文件。

   依赖库（html2canvas 1.4.1、jsPDF 2.5.1）随站点放在 assets/vendor，
   首次导出时才按需加载，不拖慢首屏。
   ====================================================================== */
(function () {
  'use strict';

  var VENDOR = 'assets/vendor/';
  var STYLE_ID = 'shixiang-pdf-style';

  /* A4 纸张与页边距（毫米） */
  var PAGE = { w: 210, h: 297, padTop: 16, padBottom: 16, padX: 15 };

  /* 导出时的卷面样式：
     - 页容器固定为 A4 整页，白底，无阴影，超出裁切；
     - 选项改成纸质卷面的「A.」样式（与打印样式一致），并固定两列，
       不随手机小屏变成单列，保证各设备导出的纸面一致；
     - 「答案 / 解析」标签在导出时改为正文行内标签（见 inlineAnswerTags），
       这样整条解析可以按段落自然跨页，不会把标签孤零零留在上一页；
     - KaTeX 的 MathML 隐藏层不参与绘制。 */
  var CSS = [
    '.shx-pdf-host{position:fixed!important;left:0!important;top:0!important;width:210mm!important;z-index:300!important;background:#fff;pointer-events:none;}',
    '.shx-pdf-host .pdf-page{position:relative!important;width:210mm!important;height:297mm!important;min-height:0!important;max-width:none!important;margin:0!important;box-sizing:border-box!important;padding:16mm 15mm!important;overflow:hidden!important;background:#fff!important;box-shadow:none!important;border:0!important;}',
    '.shx-pdf-host .print-sheet .opts-grid{grid-template-columns:1fr 1fr!important;gap:9px 14px!important;}',
    '.shx-pdf-host .print-sheet .opts-grid.cols-1{grid-template-columns:1fr!important;}',
    '.shx-pdf-host .print-sheet .opt{background:transparent!important;border:0!important;padding:2px 0!important;}',
    '.shx-pdf-host .print-sheet .opt-label{background:transparent!important;border:0!important;border-radius:0!important;width:auto!important;height:auto!important;flex:0 0 auto!important;font-family:var(--font-exam)!important;font-size:inherit!important;font-weight:700!important;color:var(--exam-ink)!important;margin-top:0!important;}',
    '.shx-pdf-host .print-sheet .opt-label::after{content:".";}',
    '.shx-pdf-host .print-sheet .p-ans,.shx-pdf-host .print-sheet .p-sol{display:block!important;gap:0!important;margin:4px 0 0!important;}',
    '.shx-pdf-host .print-sheet .p-ans-body{width:auto!important;min-width:0!important;}',
    '.shx-pdf-host .print-sheet .pdf-inline-tag{font-weight:700;color:#b5532a;margin-right:.25em;}',
    '.shx-pdf-host .print-sheet .p-missing{display:inline!important;}',
    '.shx-pdf-host .katex-mathml{display:none!important;}'
  ].join('\n');

  /* 截屏时从克隆文档里剔除与卷面无关的重界面元素，减少绘制开销 */
  var IGNORE_SEL = '#overlayRoot,#pdfBusy,.site-header,.site-footer,.mobile-tabbar,#helpOverlay,#toastRoot,#pickBar,.skip-link';

  var libsPromise = null;

  function hasHtml2Canvas() { return typeof window.html2canvas === 'function'; }
  function getJsPDF() { return window.jspdf && window.jspdf.jsPDF ? window.jspdf.jsPDF : null; }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('无法加载导出组件：' + src));
      };
      document.head.appendChild(s);
    });
  }

  function ensureLibs(onProgress) {
    if (hasHtml2Canvas() && getJsPDF()) return Promise.resolve();
    if (libsPromise) return libsPromise;
    libsPromise = Promise.resolve().then(function () {
      if (onProgress) onProgress({ phase: 'lib', text: '正在加载 PDF 引擎…' });
      var chain = Promise.resolve();
      if (!hasHtml2Canvas()) chain = chain.then(function () { return loadScript(VENDOR + 'html2canvas/html2canvas.min.js'); });
      if (!getJsPDF()) chain = chain.then(function () { return loadScript(VENDOR + 'jspdf/jspdf.umd.min.js'); });
      return chain.then(function () {
        if (!hasHtml2Canvas() || !getJsPDF()) throw new Error('PDF 引擎未能正确初始化');
      });
    }).catch(function (err) {
      libsPromise = null;
      throw err;
    });
    return libsPromise;
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () { setTimeout(resolve, 0); });
    });
  }

  function waitFonts() {
    if (document.fonts && document.fonts.ready) {
      return document.fonts.ready.then(function () {}, function () {});
    }
    return Promise.resolve();
  }

  /* 分页前先把卷面里所有题图解码进缓存，避免图片的 loading="lazy"
     在分页测量时高度还是 0，排完才加载导致错位。 */
  function preloadSheetImages(sheetHTML) {
    var urls = [];
    String(sheetHTML || '').replace(/<img\b[^>]*?\bsrc="([^"]+)"/g, function (m, src) {
      if (urls.indexOf(src) === -1) urls.push(src);
      return m;
    });
    if (!urls.length) return Promise.resolve();
    return Promise.all(urls.map(function (u) {
      return new Promise(function (resolve) {
        var im = new Image();
        var done = function () {
          if (im.decode) im.decode().then(resolve, resolve); else resolve();
        };
        im.onload = done;
        im.onerror = resolve;
        im.src = u;
        setTimeout(resolve, 15000);
      });
    }));
  }

  /* 让导出副本里的题图保持立即加载 */
  function waitImages(root) {
    var imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
    if (!imgs.length) return Promise.resolve();
    var jobs = imgs.map(function (im) {
      try { im.loading = 'eager'; } catch (e) {}
      im.removeAttribute('loading');
      try { im.decoding = 'sync'; } catch (e) {}
      if (im.complete && im.naturalWidth > 0) return Promise.resolve();
      return new Promise(function (resolve) {
        var done = function () { resolve(); };
        im.addEventListener('load', done, { once: true });
        im.addEventListener('error', done, { once: true });
        setTimeout(done, 15000);
      });
    });
    return Promise.all(jobs);
  }

  /* ------------------------------ 分页 ------------------------------ */

  /* 把「答案 / 解析」的左侧竖排标签改成紧跟正文的行内标签，
     使整条内容能按段落自由跨页（见文件头说明）。 */
  function inlineAnswerTags(root) {
    var rows = root.querySelectorAll('.p-ans, .p-sol');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var tag = null;
      for (var c = row.firstElementChild; c; c = c.nextElementSibling) {
        if (c.classList && c.classList.contains('p-tag')) { tag = c; break; }
      }
      if (!tag) continue;
      var label = (tag.textContent || '').trim();
      row.removeChild(tag);
      var sp = document.createElement('span');
      sp.className = 'pdf-inline-tag';
      sp.textContent = label;
      var body = row.querySelector('.p-ans-body');
      if (body) {
        var firstP = body.querySelector('p');
        if (firstP) firstP.insertBefore(sp, firstP.firstChild);
        else body.insertBefore(sp, body.firstChild);
      } else {
        row.insertBefore(sp, row.firstChild);
      }
    }
  }

  function newPage(ctx) {
    var page = document.createElement('div');
    page.className = 'pdf-page print-sheet' + (ctx.extraClass ? ' ' + ctx.extraClass : '');
    ctx.host.appendChild(page);
    ctx.pages.push(page);
    return page;
  }

  function contentLimit(page) {
    var rect = page.getBoundingClientRect();
    var cs = getComputedStyle(page);
    var pb = parseFloat(cs.paddingBottom) || 0;
    return rect.bottom - pb;
  }

  /* 最后一块内容的底边（含下外边距）越过版心底线即视为溢出（留 1px 容差） */
  function overflows(page) {
    var last = page.lastElementChild;
    if (!last) return false;
    var lcs = getComputedStyle(last);
    var mb = parseFloat(lcs.marginBottom) || 0;
    return last.getBoundingClientRect().bottom + mb - contentLimit(page) > 1;
  }

  /* 有实际内容的子节点数（忽略只含空白的文本节点） */
  function meaningfulCount(el) {
    var n = 0;
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 || (c.nodeType === 3 && /\S/.test(c.nodeValue))) n++;
    }
    return n;
  }

  /* 这一块整块放进一张空白页放得下吗？ */
  function fitsOnFreshPage(el, ctx) {
    var probe = document.createElement('div');
    probe.className = 'pdf-page print-sheet' + (ctx.extraClass ? ' ' + ctx.extraClass : '');
    probe.style.visibility = 'hidden';
    ctx.host.appendChild(probe);
    probe.appendChild(el.cloneNode(true));
    var fits = !overflows(probe);
    ctx.host.removeChild(probe);
    return fits;
  }

  /* 尾部空壳（拆分后没有内容的克隆外壳）清理掉；若整页因此变空也移除该页 */
  function finishFlow(ctx, page, shell) {
    if (shell && shell.parentNode === page && meaningfulCount(shell) === 0) {
      page.removeChild(shell);
    }
    if (page && !page.firstElementChild) {
      var idx = ctx.pages.indexOf(page);
      if (idx >= 0) ctx.pages.splice(idx, 1);
      if (page.parentNode) page.parentNode.removeChild(page);
      return ctx.pages.length ? ctx.pages[ctx.pages.length - 1] : null;
    }
    return page;
  }

  /* 允许按「段落 / 子块」拆开的块级容器：
     题干正文、答案解析正文、整道解答题或整条答案。 */
  function canSplit(el) {
    if (!el || el.nodeType !== 1 || !el.matches) return false;
    /* 答案 / 题目的外层壳：透传进它唯一的正文子块继续拆 */
    if (el.matches('.p-a, .p-q, .p-ans, .p-sol')) return !!el.firstElementChild;
    if (el.matches('.p-ans-body, .rich-text, .p-body')) {
      var n = 0;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) n++;
      return n >= 2;
    }
    return false;
  }

  function isAnswerBlock(el) {
    return !!(el && el.classList && (el.classList.contains('p-a') || el.classList.contains('p-sol') || el.classList.contains('p-ans')));
  }

  /* 当前页在这块内容开始的位置还剩多少高度（CSS px） */
  function spaceAt(page, el) {
    return contentLimit(page) - el.getBoundingClientRect().top;
  }

  /* 判断溢出的块 el 是否应该「就地拆着排」而不是整块挪到下一页：
     - 已经在续排模式（flowMode）里：直接拆；
     - 自己单独就超过一整页：必须拆；
     - 答案 / 解析：只要本页剩余空间够放两三行（>=150px）就从这里接着排，
       像答案书一样连续流排；剩余太少才整块换页；
     - 其他大块（题干）：本页还剩很多（>=45%）且这块本身也很大（>=35%）时
       就地拆，避免标题下面大片空白。 */
  function shouldFlowHere(el, page, ctx, flowMode) {
    if (!canSplit(el)) return false;
    if (flowMode) return true;
    if (!fitsOnFreshPage(el, ctx)) return true;
    var rect = el.getBoundingClientRect();
    var space = contentLimit(page) - rect.top;
    if (isAnswerBlock(el) && space >= 150) return true;
    if (space >= ctx.contentH * 0.45 && rect.height >= ctx.contentH * 0.35) return true;
    return false;
  }

  /* 把元素 el 的内容流式排进页面（从 startPage 的剩余空间接着排）。
     flowMode=false：块尽量整块换页，只有自己超过一整页才拆；
     flowMode=true ：长答案续排中，允许在段落 / 子块边界跨页。 */
  function flowElement(el, ctx, startPage, flowMode) {
    var page = startPage || newPage(ctx);
    var shell = el.cloneNode(false);
    page.appendChild(shell);
    if (overflows(page) && page.children.length > 1) {
      page.removeChild(shell);
      page = newPage(ctx);
      page.appendChild(shell);
    }
    var kids = Array.prototype.slice.call(el.childNodes);

    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.nodeType === 8) continue; // 注释
      if (k.nodeType === 3 && !/\S/.test(k.nodeValue)) { shell.appendChild(k); continue; }
      shell.appendChild(k);
      if (!overflows(page)) continue;

      /* 先看能不能就地拆：k 自己超过一整页，或正处在长答案续排中 */
      var allowSplit = shouldFlowHere(k, page, ctx, flowMode);
      if (allowSplit) {
        shell.removeChild(k);
        if (meaningfulCount(shell) === 0 && shell.parentNode === page) page.removeChild(shell);
        page = flowElement(k, ctx, page, true);
        /* 父级剩余兄弟：在 k 拆完的页尾另开一个父壳继续 */
        shell = el.cloneNode(false);
        page.appendChild(shell);
        if (overflows(page) && page.children.length > 1) {
          page.removeChild(shell);
          page = newPage(ctx);
          page.appendChild(shell);
        }
        continue;
      }

      if (meaningfulCount(shell) > 1) {
        /* 壳里已有别的内容：把 k 整体挪到新页的新壳 */
        shell.removeChild(k);
        page = newPage(ctx);
        shell = el.cloneNode(false);
        page.appendChild(shell);
        shell.appendChild(k);
        if (overflows(page) && canSplit(k)) {
          /* k 单独在新页仍放不下：继续拆 */
          shell.removeChild(k);
          if (meaningfulCount(shell) === 0 && shell.parentNode === page) page.removeChild(shell);
          page = flowElement(k, ctx, page, true);
          shell = el.cloneNode(false);
          page.appendChild(shell);
        }
        continue;
      }

      /* 壳里只有 k：若本页此前已有别的内容，把整个壳挪到新页再排 */
      if (page.children.length > 1) {
        page.removeChild(shell);
        page = newPage(ctx);
        page.appendChild(shell);
        if (!overflows(page)) continue;
        if (canSplit(k)) {
          shell.removeChild(k);
          if (meaningfulCount(shell) === 0 && shell.parentNode === page) page.removeChild(shell);
          page = flowElement(k, ctx, page, true);
          shell = el.cloneNode(false);
          page.appendChild(shell);
        }
        continue;
      }
      /* 单个叶子节点（单个段落）超过整页且无法再拆：留在原页（极端情况才略被裁切） */
    }
    return finishFlow(ctx, page, shell);
  }

  /* 各卷面独立分页，参考答案与解析从新的一页开始。 */
  function paginate(sheetHTML, host) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(sheetHTML || '').trim();
    var sheets = Array.prototype.slice.call(tpl.content.querySelectorAll('.print-sheet'));
    if (!sheets.length) throw new Error('卷面内容为空，无法导出');
    var pages = [];
    sheets.forEach(function (sheet) {
      pages = pages.concat(paginateSheet(sheet, host));
    });
    return pages;
  }

  function paginateSheet(src, host) {
    inlineAnswerTags(src);

    var extra = Array.prototype.slice.call(src.classList).filter(function (c) { return c !== 'print-sheet'; }).join(' ');
    var ctx = { host: host, pages: [], extraClass: extra, contentH: 0 };
    var cur = newPage(ctx);
    var cs0 = getComputedStyle(cur);
    ctx.contentH = cur.clientHeight - (parseFloat(cs0.paddingTop) || 0) - (parseFloat(cs0.paddingBottom) || 0);
    var blocks = Array.prototype.slice.call(src.children);

    for (var i = 0; i < blocks.length; i++) {
      var blk = blocks[i];
      cur.appendChild(blk);
      if (!overflows(cur)) continue;
      var flowHere = shouldFlowHere(blk, cur, ctx, false);
      cur.removeChild(blk);

      var splittable = canSplit(blk);
      if (flowHere) {
        /* 这一整块超过一页，或是长答案 / 大块题干：从当前页剩余空间开始续排 */
        cur = flowElement(blk, ctx, cur, true);
      } else {
        /* 整块挪到新页（当前页已有内容时才换页） */
        if (cur.firstElementChild) cur = newPage(ctx);
        cur.appendChild(blk);
        if (overflows(cur) && splittable) {
          cur.removeChild(blk);
          cur = flowElement(blk, ctx, cur, true);
        }
      }
    }
    if (!ctx.pages.length) newPage(ctx);
    return ctx.pages;
  }

  /* ------------------------------ 导出 ------------------------------ */

  /**
   * 把一份卷面 HTML 导出为 PDF。
   * @param {Object} opts
   * @param {string} opts.sheetHTML  含一个或多个 .print-sheet 的卷面 HTML
   * @param {string} [opts.filename] 建议文件名
   * @param {Function} [opts.onProgress] 进度回调 {phase, text, done, total}
   * @param {number} [opts.scale=2]  每页位图倍率（2 ≈ 192dpi）
   * @returns {Promise<{blob: Blob, filename: string, pages: number, previews: string[]}>}
   */
  function exportSheet(opts) {
    opts = opts || {};
    var sheetHTML = opts.sheetHTML;
    var filename = opts.filename || '试卷.pdf';
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var scale = opts.scale || 2;

    if (!sheetHTML) return Promise.reject(new Error('没有可导出的卷面内容'));

    var host = null;
    return ensureLibs(onProgress).then(function () {
      return waitFonts();
    }).then(function () {
      return preloadSheetImages(sheetHTML);
    }).then(function () {
      ensureStyle();
      host = document.createElement('div');
      host.className = 'shx-pdf-host';
      host.setAttribute('aria-hidden', 'true');
      document.body.appendChild(host);

      onProgress({ phase: 'layout', text: '正在分页排版…' });
      return nextFrame().then(function () {
        var pages = paginate(sheetHTML, host);
        return waitImages(host).then(function () { return pages; });
      });
    }).then(function (pages) {
      return nextFrame().then(function () {
        var total = pages.length;
        var h2c = window.html2canvas;
        var previews = [];
        var chain = Promise.resolve();

        pages.forEach(function (page, i) {
          chain = chain.then(function () {
            onProgress({ phase: 'render', text: '正在渲染第 ' + (i + 1) + ' / ' + total + ' 页…', done: i + 1, total: total });
            /* 只把当前页留在文档里：其余页先摘下，截图时克隆体更小 */
            pages.forEach(function (pg, j) {
              if (j !== i && pg.parentNode) pg.parentNode.removeChild(pg);
            });
            if (!page.parentNode) host.appendChild(page);
            return nextFrame().then(function () {
              return h2c(page, {
                scale: scale,
                backgroundColor: '#ffffff',
                useCORS: true,
                logging: false,
                imageTimeout: 20000,
                removeContainer: true,
                scrollX: 0,
                scrollY: 0,
                windowWidth: 1024,
                windowHeight: Math.max(1024, Math.ceil(page.offsetHeight) + 60),
                width: Math.ceil(page.offsetWidth),
                height: Math.ceil(page.offsetHeight),
                ignoreElements: function (el) {
                  return !!(el && el.matches && el.matches(IGNORE_SEL));
                }
              });
            }).then(function (canvas) {
              previews.push(canvas.toDataURL('image/jpeg', 0.92));
              try { canvas.width = 0; canvas.height = 0; } catch (e) {}
            });
          });
        });

        return chain.then(function () {
          onProgress({ phase: 'assemble', text: '正在合并 PDF 文件…' });
          return nextFrame();
        }).then(function () {
          var JsPDF = getJsPDF();
          var pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
          previews.forEach(function (src, i) {
            if (i > 0) pdf.addPage('a4', 'portrait');
            pdf.addImage(src, 'JPEG', 0, 0, PAGE.w, PAGE.h, undefined, 'FAST');
          });
          var blob = pdf.output('blob');
          return { blob: blob, filename: filename, pages: total, previews: previews };
        });
      });
    }).then(function (result) {
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = null;
      return result;
    }, function (err) {
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = null;
      throw err;
    });
  }

  window.ShixiangPDF = {
    exportSheet: exportSheet,
    ensureLibs: ensureLibs,
    page: PAGE
  };
})();
