// Added to plotly.js for the pictures of the plotly cards (engines.R). Kaleido, plotly's own exporter, calls toImage() and takes what it gives.
// Here it draws the chart, puts a finger on the points that the card names (layout.meta.touch), and gives back a small picture and what plotly has made of the code.
(function () {
  const P = window.Plotly, plain = s => String(s == null ? '' : s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]*>/g, '').trim(), num = s => s.replace(/-?\d*\.?\d+(e-?\d+)?/g, n => String(Math.round(n * 10) / 10 || 0));
  // Every colour as #rrggbb, so that the picture and the answers can be compared.
  const hex = c => { const m = /^rgba?\((\d+), ?(\d+), ?(\d+)/.exec(c); return m ? '#' + m.slice(1, 4).map(x => (+x).toString(16).padStart(2, '0')).join('') : c; };
  /** The picture with only what is seen: no classes, no empty groups, one decimal, what the browser does by itself left out. */
  function small(svg, ids) {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), hover = n => n.closest('.hoverlayer');
    const at = (n, k) => n.style.getPropertyValue(k) || n.getAttribute(k) || '';
    function walk(n) {
      if (n.nodeType === 3) return esc(n.data); if (n.nodeType !== 1) return '';
      const tag = n.tagName; if (tag === 'defs' || tag === 'clipPath' || /legendtoggle|scrollbar|\bdrag/.test(n.getAttribute('class') || '') || at(n, 'display') === 'none' || at(n, 'opacity') === '0') return '';
      let a = ''; const put = (k, v) => { if (v !== '') a += ' ' + k + "='" + v + "'"; }, move = num(n.getAttribute('transform') || '').replace(/translate\(0, ?0\)|rotate\(0[^)]*\)|scale\(1\)/g, '').trim();
      const clip = /#([^")]+)/.exec(at(n, 'clip-path')), cut = clip && [...svg.querySelectorAll('clipPath')].find(c => c.id === clip[1]);
      if (cut && tag === 'g' && !/legend/.test(clip[1])) { let i = ids.findIndex(x => x[0] === clip[1]); if (i < 0) i = ids.push([clip[1], num(cut.innerHTML.replace(/"/g, "'").replace(/ class='[^']*'/g, '').replace(/><\/\w+>/g, '/>'))]) - 1; put('clip-path', 'url(#p' + (i + 1) + ')'); }
      put('transform', move); if (at(n, 'opacity') && at(n, 'opacity') !== '1') put('opacity', at(n, 'opacity'));
      if (tag === 'g' || tag === 'svg') { const inner = [...n.childNodes].map(walk).join(''); return !inner ? '' : a ? '<g' + a + '>' + inner + '</g>' : inner; }
      if (tag === 'tspan') { put('x', num(n.getAttribute('x') || '')); put('y', num(n.getAttribute('y') || '')); put('dy', n.getAttribute('dy') || ''); if (/bold/.test(at(n, 'font-weight'))) put('font-weight', 'bold'); return (a ? '<tspan' + a + '>' : '') + [...n.childNodes].map(walk).join('') + (a ? '</tspan>' : ''); }
      for (const k of ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'd']) put(k, num(n.getAttribute(k) || ''));
      if (/^text$/.test(tag)) {
        const t = [...n.childNodes].map(walk).join(''), size = at(n, 'font-size'); if (!t) return '';
        put('text-anchor', n.getAttribute('text-anchor') === 'start' ? '' : n.getAttribute('text-anchor') || ''); if (size && size !== '15px') put('font-size', size); if (/bold/.test(at(n, 'font-weight'))) put('font-weight', 'bold');
        const f = hover(n) ? '#111111' : hex(at(n, 'fill')); if (f !== '#444444') put('fill', f); return '<text' + a + '>' + t + '</text>';
      }
      if (!/^(path|rect|circle)$/.test(tag) || tag === 'path' && !/[^M0-9., -]/.test(n.getAttribute('d') || '')) return '';
      let fill = hex(at(n, 'fill')); const grad = /url\("?#([^")]+)/.exec(fill), way = grad && [...svg.querySelectorAll('linearGradient')].find(g => g.id === grad[1]);
      if (grad && !way) return ''; if (way) { ids.push(['', way]); fill = 'url(#p' + ids.length + ')'; }
      const fo = at(n, 'fill-opacity') || '1', line = hex(at(n, 'stroke')), so = at(n, 'stroke-opacity') || '1', w = parseFloat(at(n, 'stroke-width') || '1');
      const filled = fill !== 'none' && fo !== '0', lined = line && line !== 'none' && so !== '0' && w > 0; if (!filled && !lined || tag === 'rect' && (!+n.getAttribute('width') || !lined && fill === '#ffffff')) return '';
      if (!filled) put('fill', 'none'); else { put('fill', fill); if (fo !== '1') put('fill-opacity', fo); }
      if (lined) { put('stroke', line); if (w !== 1) put('stroke-width', w); if (so !== '1') put('stroke-opacity', so); const dash = at(n, 'stroke-dasharray').replace(/px/g, ''); if (dash && dash !== 'none') put('stroke-dasharray', dash); }
      // A dark colour of a scale, such as the first one of viridis, would not be seen on the dark theme: a thin grey edge. Greys need none, the app turns them round itself.
      else if (/^#[0-9a-f]{6}$/.test(fill) && !/^#(..)\1\1$/.test(fill) && Math.max(...fill.match(/[0-9a-f]{2}/g).map((x, i) => parseInt(x, 16) * [.5, 1, .35][i])) < 64) { put('stroke', '#999999'); put('stroke-width', 1.2); }
      return '<' + tag + a + '/>';
    }
    const body = walk(svg);
    return "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + svg.getAttribute('width') + ' ' + svg.getAttribute('height') + "'>" + ids.map((x, i) => x[0] ? "<clipPath id='p" + (i + 1) + "'>" + x[1] + '</clipPath>' : "<linearGradient id='p" + (i + 1) + "' x1='0' x2='0' y1='1' y2='0'>" + [...x[1].querySelectorAll('stop')].map(s => "<stop offset='" + num(String(100 * parseFloat(s.getAttribute('offset')) / (/%/.test(s.getAttribute('offset')) ? 100 : 1))) + "%' stop-color='" + hex(s.getAttribute('stop-color')) + "'/>").join('') + '</linearGradient>').join('') + "<g font-family='sans-serif' font-size='15' fill='#444444' style='white-space:pre'>" + body + '</g></svg>';
  }
  window.Plotly = Object.assign({}, P, { toImage: async function (fig, opts) {
    const gd = document.createElement('div'); gd.style.cssText = 'position:absolute;left:0;top:0'; document.body.appendChild(gd);
    try {
      const touch = ((fig.layout || {}).meta || {}).touch || []; await P.newPlot(gd, fig.data, Object.assign({}, fig.layout, { width: opts.width, height: opts.height, autosize: false }));
      const at = touch.find(h => h.x !== undefined); if (at) P.Fx.hover(gd, { xval: at.x }, 'xy');
      const on = touch.filter(h => h.x === undefined).filter(h => gd.calcdata[h[0]] && gd.calcdata[h[0]][h[1]] && gd._fullData[h[0]].visible === true); if (on.length) P.Fx.hover(gd, on.map(h => ({ curveNumber: h[0], pointNumber: h[1] })), gd._fullLayout._subplots.cartesian);
      const L = gd._fullLayout, texts = (sel, from) => [...(from || gd).querySelectorAll(sel)].map(t => plain(t.getAttribute('data-unformatted') || t.textContent)).filter(Boolean), axes = {};
      for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k)) { const t = plain((L[k].title || {}).text); axes[k] = { range: [].concat(L[k].range || []), type: L[k].type, title: /^Click to enter/.test(t) ? '' : t, ticks: texts('.' + L[k]._id + 'tick text') }; }
      const facts = {
        traces: gd._fullData.map((t, i) => { const c = gd.calcdata[i] || [], b = c[0] || {}, l = gd.querySelectorAll('.trace' + t.uid + ' .js-line'); return { type: t.type, mode: t.mode || '', name: t.name || '', visible: String(t.visible), size: c.filter(p => p.mrc).map(p => Math.round(20 * p.mrc) / 10), points: c.filter(p => p.x !== undefined && p.x !== false && !p.placeholder).length, colour: (c => typeof c === 'string' ? hex(c) : '')((t.type === 'scatter' && !/markers/.test(t.mode) ? t.line || {} : t.marker || {}).color), pieces: l.length ? [...l].map(x => (x.getAttribute('d').match(/M[^M]*[LHVCQS]/g) || []).length).reduce((a, b) => a + b) : 0, x: [].concat(Array.from(t.x || [])), y: [].concat(Array.from(t.y || [])), bars: c.filter(p => p.s).length, ends: c.filter(p => p.s).map(p => p.b + p.s), box: b.med === undefined ? [] : [b.min, b.q1, b.med, b.q3, b.max] }; }),
        axes, legend: L.showlegend ? texts('.infolayer .legendtext') : [], colourbar: !!gd.querySelector('.cbaxis, .colorbar'), hover: [...gd.querySelectorAll('.hoverlayer .hovertext')].map(g => texts('text', g).join(' | ')), unified: texts('.hoverlayer .legendtext'), title: plain((L.title || {}).text), texts: texts('.main-svg text')
      };
      if (/^Click to enter/.test(facts.title)) facts.title = '';
      const full = new DOMParser().parseFromString(P.Snapshot.toSVG(gd, 'svg'), 'image/svg+xml').documentElement, top = gd.querySelector('.hoverlayer'); if (top) full.appendChild(top.cloneNode(true)); document.body.appendChild(full);
      const svg = small(full, []); full.remove();
      return 'data:image/svg+xml,' + encodeURIComponent(JSON.stringify({ svg, facts }));
    } finally { P.purge(gd); gd.remove(); }
  } });
})();
