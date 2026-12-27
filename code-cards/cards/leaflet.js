// Draws the maps of the leaflet cards (engines.R). Kaleido calls Plotly.toImage(); here that name stands for the real Leaflet with R's own binding.
// What differs from a browser: no tiles are fetched. Behind a tile layer stands a plain drawing of the land (world.json, Natural Earth, public domain),
// in the colours of its provider. Then the finger does what the card says (touch), and the map is given back as a small picture and as facts.
(function () {
  const num = n => String(Math.round(n * 10) / 10 || 0), nums = s => s.replace(/-?\d*\.?\d+(e-?\d+)?/g, n => num(+n)), esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, '&#39;');
  const css = s => { const e = document.createElement('style'); e.textContent = s; document.head.appendChild(e); };
  css(window.CARD_CSS + '.leaflet-container{font:15px sans-serif!important;background:#dddddd}.leaflet-control-attribution{font-size:12px!important}.leaflet-popup-content{margin:9px 12px!important;line-height:1.3!important}.leaflet-tooltip[style*="font-size: 10px"]{font-size:15px!important}.leaflet-tooltip{padding:3px 6px}.info{padding:6px 8px;font:15px sans-serif!important;line-height:20px!important;background:rgba(255,255,255,.92);border-radius:5px}.legend{color:#454b52}.legend svg text{fill:#454b52}.legend svg line{stroke:#454b52}.legend i{width:18px;height:18px;float:left;margin-right:8px}.leaflet-control-layers label{line-height:22px}.leaflet-marker-icon.leaflet-div-icon{font-size:15px}.marker-cluster{font:15px sans-serif!important}');
  // land, sea and border of a provider: never a pure grey, because the app turns those round in the dark theme
  const looks = [[/dark/i, ['#33383d', '#14171a', '#565d64']], [/imagery|satellite/i, ['#4d6b45', '#1d3b5a', '#7d9673']], [/positron|light_|carto|toner/i, ['#f8f7f3', '#d3dadf', '#c9c5cd']], [/topo/i, ['#dfe8c8', '#a3cbe6', '#a98f78']], [/./, ['#f3efe6', '#abd3df', '#c2a8be']]];
  const Tile = L.TileLayer; Tile.include({
    getEvents: () => ({}),
    onAdd: function (map) {
      const c = looks.find(x => x[0].test(this._url + (this.options.variant || '')))[1], o = this.options.opacity === undefined ? 1 : this.options.opacity, pane = this.options.pane, r = L.svg({ pane, padding: 0 });
      const st = x => Object.assign({ renderer: r, pane, interactive: false, opacity: o, fillOpacity: o }, x), far = [-360, 0, 360];
      this.drawn = L.layerGroup([L.rectangle([[-85.05, -540], [85.05, 540]], st({ stroke: false, fillColor: c[1] }))].concat(far.map(d => L.polygon(window.CARD_WORLD.map(p => p.map(k => k.map(q => [q[1], q[0] + d]))), st({ weight: 0.7, color: c[2], fillColor: c[0], smoothFactor: 1.5 })))));
      // A tile layer has nothing to show outside its own zoom levels.
      this.look = () => { const z = map.getZoom(), on = !(z > this.options.maxZoom || z < this.options.minZoom); if (on) { map.addLayer(this.drawn); this.drawn.eachLayer(l => l.bringToBack && 0); } else map.removeLayer(this.drawn); };
      map.on('zoomend', this.look); map.whenReady(this.look);
    },
    onRemove: function (map) { map.off('zoomend', this.look); map.removeLayer(this.drawn); map._removeZoomLimit(this); }, redraw: function () { return this; }, setZIndex: function () { return this; }, _updateZIndex: function () {}
  });
  L.Icon.include({ _createImg: (src, e) => e || document.createElement('img') });      // the pin is drawn below, nothing is fetched
  L.Map.mergeOptions({ zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, inertia: false });

  /** What is on the page as SVG: boxes, texts, and the pictures that Leaflet draws itself. */
  function picture(el, w, h) {
    const o = el.getBoundingClientRect(), defs = []; let grads = 0; const colour = c => { const m = /^rgba?\((\d+), ?(\d+), ?(\d+)(?:, ?([\d.]+))?/.exec(c); return m ? ['#' + m.slice(1, 4).map(x => (+x).toString(16).padStart(2, '0')).join(''), m[4] === undefined ? 1 : +m[4]] : [c, 1]; };
    const paint = (k, c, more) => { const [x, a] = colour(c); return ' ' + k + "='" + x + "'" + (a * (more === undefined ? 1 : more) < 1 ? ' ' + k + "-opacity='" + Math.round(a * (more === undefined ? 1 : more) * 100) / 100 + "'" : ''); };
    const box = r => [r.left - o.left, r.top - o.top, r.width, r.height].map(num), out = r => r.right <= o.left || r.bottom <= o.top || r.left >= o.right || r.top >= o.bottom || !r.width && !r.height;
    const rect = (b, more) => "<rect x='" + b[0] + "' y='" + b[1] + "' width='" + b[2] + "' height='" + b[3] + "'" + more + '/>';
    const pin = (r, c) => { const b = box(r), s = r.height / 41; return "<g transform='translate(" + b[0] + ' ' + b[1] + ")" + (s === 1 ? '' : ' scale(' + Math.round(s * 100) / 100 + ')') + "'><path d='M12.5 40.5C10 30 1 21 1 12.5a11.5 11.5 0 0 1 23 0C24 21 15 30 12.5 40.5Z' fill='" + c + "' stroke='#ffffff'/><circle cx='12.5' cy='12.5' r='4.5' fill='#ffffff'/></g>"; };
    function drawn(svg) {                                                      // an <svg> of Leaflet or of a legend
      const r = svg.getBoundingClientRect(), v = svg.viewBox.baseVal, vb = svg.hasAttribute('viewBox'), dx = r.left - o.left - (vb ? v.x : 0), dy = r.top - o.top - (vb ? v.y : 0); let s = '';
      const walk = n => {
        if (n.nodeType !== 1) return ''; const st = getComputedStyle(n), tag = n.tagName; if (st.display === 'none' || tag === 'defs' || tag === 'linearGradient') return ''; if (tag === 'g' || tag === 'svg') { const i = [...n.childNodes].map(walk).join(''), t = n.getAttribute('transform'); return t && i ? "<g transform='" + nums(t) + "'>" + i + '</g>' : i; }
        if (tag === 'text') { let x = (+n.getAttribute('x') || 0) + (+n.getAttribute('dx') || 0), y = (+n.getAttribute('y') || 0) + (/middle|central/.test(st.dominantBaseline) || n.getAttribute('dy') ? 5 : 0); return "<text x='" + num(x) + "' y='" + num(y) + "'" + (st.textAnchor === 'start' ? '' : " text-anchor='" + st.textAnchor + "'") + (parseFloat(st.fontSize) === 15 ? '' : " font-size='" + num(parseFloat(st.fontSize)) + "'") + '>' + esc(n.textContent) + '</text>'; }
        let a = ''; for (const k of ['d', 'x', 'y', 'width', 'height', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r']) if (n.hasAttribute(k)) a += ' ' + k + "='" + nums(n.getAttribute(k)) + "'"; if (tag === 'path' && !/\d.*\d/.test(n.getAttribute('d') || '')) return '';
        const g = /url\("?#([^")]+)/.exec(st.fill), way = g && document.getElementById(g[1]);
        if (way) { grads++; defs.push("<linearGradient id='g" + grads + "' x1='" + (way.getAttribute('x1') || 0) + "' x2='" + (way.getAttribute('x2') || 0) + "' y1='" + (way.getAttribute('y1') || 0) + "' y2='" + (way.getAttribute('y2') || 1) + "'>" + [...way.querySelectorAll('stop')].map(q => "<stop offset='" + q.getAttribute('offset') + "' stop-color='" + colour(getComputedStyle(q).stopColor)[0] + "'/>").join('') + '</linearGradient>'); a += " fill='url(#g" + grads + ")'"; }
        else if (st.fill === 'none' || tag === 'line') a += " fill='none'"; else a += paint('fill', st.fill, +st.fillOpacity * +st.opacity);
        if (st.stroke !== 'none' && parseFloat(st.strokeWidth) > 0) a += paint('stroke', st.stroke, +st.strokeOpacity * +st.opacity) + (parseFloat(st.strokeWidth) === 1 ? '' : " stroke-width='" + num(parseFloat(st.strokeWidth)) + "'") + (st.strokeDasharray !== 'none' ? " stroke-dasharray='" + st.strokeDasharray.replace(/px/g, '') + "'" : '');
        return '<' + tag + a + '/>';
      };
      s = [...svg.childNodes].map(walk).join('');
      if (svg.closest('.leaflet-tile-pane')) { let last = ''; s = s.replace(/<path d='([^']*)'([^>]*)\/>/g, (x, d, more) => { d = d.replace(/-?[\d.]+/g, q => String(Math.round(+q))).replace(/L/g, ' L').split(/(?=M)/).map(q => q.replace(/ L(\S+ \S+|\S+)(?= L|z|$)/g, (y, v, i, all) => all.slice(0, i).endsWith(v) ? '' : y).replace(/ L/g, 'L')).filter(q => (q.match(/L/g) || []).length > 2).join(''); const same = more === last; last = more; return !d ? (last = same ? last : '', '') : (same ? '\u0001' : "<path d='" + '\u0002' + more + '\u0003') + d + '\u0004'; }); s = s.replace(/<path d='\u0002([^\u0003]*)\u0003([^<]*)/g, (x, more, d) => "<path d='" + d.replace(/[\u0001\u0004]/g, '') + "'" + more + '/>'); } return s ? "<g transform='translate(" + num(dx) + ' ' + num(dy) + ")'>" + s + '</g>' : '';
    }
    function text(n, st) {                                                      // each line of a text where the browser has put it
      const r = document.createRange(), t = n.data, lines = []; for (let i = 0; i < t.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects()[0]; if (!b || !b.width) continue; const l = lines[lines.length - 1]; if (l && Math.abs(l.b.top - b.top) < 3) l.t += t[i]; else lines.push({ b, t: t[i] }); }
      return lines.filter(l => l.t.trim()).map(l => { const s = parseFloat(st.fontSize), lead = /^\s*/.exec(l.t)[0].length; return "<text x='" + num(l.b.left - o.left + lead * s * .25) + "' y='" + num(l.b.top - o.top + l.b.height / 2 + s * .35) + "'" + (s === 15 ? '' : " font-size='" + num(s) + "'") + (+st.fontWeight >= 600 ? " font-weight='bold'" : '') + (/italic/.test(st.fontStyle) ? " font-style='italic'" : '') + paint('fill', st.color) + '>' + esc(l.t.trim()) + '</text>'; }).join('');
    }
    function walk(n, st0) {
      if (n.nodeType === 3) return text(n, st0); if (n.nodeType !== 1) return ''; const st = getComputedStyle(n), r = n.getBoundingClientRect(), k = ' ' + (n.getAttribute('class') || '') + ' '; if (st.display === 'none' || st.visibility === 'hidden') return '';
      if (n.tagName === 'svg') return drawn(n); const kids = () => [...n.childNodes].map(c => [c, c.nodeType === 1 ? parseInt(getComputedStyle(c).zIndex) || 0 : 0]).sort((a, b) => a[1] - b[1]).map(c => walk(c[0], st)).join('');
      if (/ leaflet-marker-shadow | leaflet-popup-close-button | awesome-marker-shadow /.test(k)) return '';
      if (/ awesome-marker /.test(k)) return out(r) ? '' : pin(r, ({ red: '#d33d2a', darkred: '#a13336', orange: '#f69730', green: '#71af26', darkgreen: '#728224', blue: '#38a9dc', darkblue: '#00649f', purple: '#d051b8', darkpurple: '#5b396b', cadetblue: '#436978', gray: '#575757', black: '#303030' })[(/awesome-marker-icon-(\w+)/.exec(k) || [])[1]] || '#d33d2a');
      if (n.tagName === 'IMG') return / leaflet-marker-icon /.test(k) && !out(r) ? pin(r, '#2a81cb') : '';
      if (n.tagName === 'INPUT') { const b = box(r).map(Number), x = b[0] + b[2] / 2, y = b[1] + b[3] / 2; return n.type === 'radio' ? "<circle cx='" + num(x) + "' cy='" + num(y) + "' r='6' fill='#ffffff' stroke='#5b6470'/>" + (n.checked ? "<circle cx='" + num(x) + "' cy='" + num(y) + "' r='3.5' fill='#1a66d0'/>" : '') : n.type === 'checkbox' ? rect([num(x - 6), num(y - 6), 12, 12], " rx='2' fill='" + (n.checked ? '#1a66d0' : '#ffffff') + "' stroke='" + (n.checked ? '#1a66d0' : '#5b6470') + "'") + (n.checked ? "<path d='M" + num(x - 3.5) + ' ' + num(y) + 'l2.5 3 4.5-6' + "' fill='none' stroke='#ffffff' stroke-width='2'/>" : '') : ''; }
      if (/ leaflet-popup-tip-container /.test(k)) { const b = box(r).map(Number), x = b[0] + b[2] / 2; return "<path d='M" + num(x - 10) + ' ' + num(b[1] - 1) + 'l10 11 10-11Z' + "' fill='#ffffff'/>"; }
      const seen = colour(st.backgroundColor)[1] > 0, edge = parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none' && colour(st.borderTopColor)[1] > 0, round = Math.min(parseFloat(st.borderTopLeftRadius) || 0, 40); let s = '';
      if (n !== el && r.width && r.height && !out(r) && (seen || edge) && !/ leaflet-interactive leaflet-zoom| leaflet-tooltip-pane /.test(k + '!')) s += rect(box(r), (round ? " rx='" + num(/%/.test(st.borderTopLeftRadius) ? r.width / 2 : Math.min(round, r.height / 2)) + "'" : '') + (seen ? paint('fill', st.backgroundColor, +st.opacity) : " fill='none'") + (edge ? paint('stroke', st.borderTopColor) + (parseFloat(st.borderTopWidth) > 1 ? " stroke-width='" + num(parseFloat(st.borderTopWidth)) + "'" : '') : / leaflet-popup-content-wrapper | info | leaflet-control-layers /.test(k) ? " stroke='#8a929c'" : ''));
      if (/ leaflet-control-layers-toggle /.test(k)) { const b = box(r).map(Number), x = b[0] + b[2] / 2, y = b[1] + b[3] / 2; return s + "<path d='M" + num(x) + ' ' + num(y - 11) + "l12 6.5-12 6.5-12-6.5Zm-12 11 12 6.5 12-6.5m-24 4.5 12 6.5 12-6.5' fill='none' stroke='#454b52' stroke-width='2'/>"; }
      const grad = /linear-gradient\((.*)\)$/.exec(st.backgroundImage);                 // the colours of a legend for numbers
      if (grad) { grads++; const stops = grad[1].match(/rgba?\([^)]*\)( [\d.]+%)?/g) || []; defs.push("<linearGradient id='g" + grads + "' x1='0' x2='0' y1='0' y2='1'>" + stops.map((q, i) => "<stop offset='" + (/%/.test(q) ? num(parseFloat(/([\d.]+)%/.exec(q)[1])) : num(100 * i / (stops.length - 1))) + "%' stop-color='" + colour(q)[0] + "'/>").join('') + '</linearGradient>'); s += rect(box(r), " fill='url(#g" + grads + ")'" + (+st.opacity < 1 ? " fill-opacity='" + st.opacity + "'" : '')); }
      const inner = kids(); return s + (+st.opacity < 1 && inner && !seen ? "<g opacity='" + st.opacity + "'>" + inner + '</g>' : inner);
    }
    const back = colour(getComputedStyle(el).backgroundColor)[0], body = walk(el);
    // In the dark theme the app turns the greys of a chart round. A map has to stay as it is there, or its legend is dark on dark: so no colour here is a pure grey.
    return ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + w + ' ' + h + "'>" + (defs.length ? '<defs>' + defs.join('') + '</defs>' : '') + "<g font-family='sans-serif' font-size='15' style='white-space:pre'>" + rect([0, 0, w, h], " fill='" + (back === '#dddddd' ? '#d9dcdf' : back) + "'") + body + "</g></svg>").replace(/#([0-9a-f]{2})\1\1/gi, (x, v) => '#' + v + v + (v === '00' ? '01' : (parseInt(v, 16) - 1).toString(16).padStart(2, '0')));
  }

  const words = (el, s) => [...el.querySelectorAll(s)].map(x => ([...x.childNodes].length && x.querySelector('svg') ? [...x.querySelectorAll('strong, text')].map(t => t.textContent).join(' ') : x.innerText || x.textContent).replace(/\s+/g, ' ').trim());
  window.Plotly = { version: '2.0.0', toImage: async function (fig, opts) {
    const w = opts.width, h = opts.height, el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0;width:' + w + 'px;height:' + h + 'px'; document.body.appendChild(el); let map;
    try {
      const p = fig.layout.map, said = [], err = console.error, warn = console.warn; console.error = console.warn = (...a) => said.push(a.map(x => x && x.message || String(x)).join(' '));
      for (const e of p.evals || []) { const path = String(e).split('.'); let q = p.x; while (path.length > 1) q = q[path.shift()]; q[path[0]] = window.eval('(' + q[path[0]] + ')'); }
      const one = window.CARD_WIDGET.factory(el, w, h); one.renderValue(p.x); map = one.getMap(); for (const c of (p.jsHooks || {}).render || []) window.eval('(' + (c.code || c) + ')').call(map, el, p.x, c.data);
      const marks = () => [...el.querySelectorAll('.leaflet-marker-pane > *')], shapes = () => { const a = []; map.eachLayer(l => { if (l instanceof L.Path && l.options.pane !== 'tilePane' && l.options.interactive !== false) a.push(l); }); return a.sort((x, y) => x._leaflet_id - y._leaflet_id); };
      const points = () => { const a = []; map.eachLayer(l => { if (l instanceof L.Marker) a.push(l); }); return a.sort((x, y) => x._leaflet_id - y._leaflet_id); };
      const layer = i => points().concat(shapes())[i], mid = l => l.getLatLng ? l.getLatLng() : l.getBounds().getCenter();
      for (const t of fig.layout.touch || []) {
        if (t.zoom !== undefined && map._loaded) map.setZoom(t.zoom);
        if (t.click !== undefined) { const l = layer(t.click); if (l) l.fire('click', { latlng: mid(l), layer: l }, true); }
        if (t.hover !== undefined) { const l = layer(t.hover); if (l) l.fire('mouseover', { target: l, latlng: mid(l), layer: l, layerPoint: map.latLngToLayerPoint(mid(l)), containerPoint: map.latLngToContainerPoint(mid(l)) }, true); }
        if (t.open) { const c = el.querySelector('.leaflet-control-layers'); if (c) c.classList.add('leaflet-control-layers-expanded'); }
        if (t.tap !== undefined) { const c = [...el.querySelectorAll('.leaflet-control-layers label')].find(x => x.innerText.trim() === t.tap); if (c) c.querySelector('input').click(); }
      }
      await new Promise(r => setTimeout(r, 320)); console.error = err; console.warn = warn;
      const c = map.getCenter(), z = map.getZoom(), o = el.getBoundingClientRect(), b = map.getBounds(), rd = x => Math.round(x * 100) / 100, inside = r => r.right > o.left && r.left < o.right && r.bottom > o.top && r.top < o.bottom, clusters = marks().filter(m => /marker-cluster/.test(m.className) && inside(m.getBoundingClientRect()));
      const facts = {
        zoom: z, lat: rd(c.lat), lng: rd(c.lng), least: map.getMinZoom(), most: map.getMaxZoom(), markers: points().filter(l => !(l.getAllChildMarkers)).length, seen: marks().filter(m => !/marker-cluster/.test(m.className) && inside(m.getBoundingClientRect())).length, clusters: clusters.map(m => m.innerText.trim()),
        shapes: shapes().map(l => ({ type: l instanceof L.Circle ? 'circle' : l instanceof L.CircleMarker ? 'dot' : l instanceof L.Polygon ? 'polygon' : 'line', colour: l.options.color, fill: l.options.fillColor || l.options.color, opacity: l.options.fillOpacity, pixels: l._radius === undefined ? 0 : Math.round(l._radius * 10) / 10, seen: b.intersects(l.getBounds ? l.getBounds() : L.latLngBounds([l.getLatLng(), l.getLatLng()])) })),
        tiles: (() => { let k = 0; map.eachLayer(l => { if (l instanceof Tile && map.hasLayer(l.drawn)) k++; }); return k; })(), popups: words(el, '.leaflet-popup-content'), labels: words(el, '.leaflet-tooltip'), legend: words(el, '.legend, .info'), boxes: [...el.querySelectorAll('.leaflet-control-layers label')].map(x => ({ name: x.innerText.trim(), on: x.querySelector('input').checked, type: x.querySelector('input').type })), controls: words(el, '.leaflet-control'), credits: words(el, '.leaflet-control-attribution').join(' '), said
      };
      return 'data:image/svg+xml,' + encodeURIComponent(JSON.stringify({ svg: picture(el, w, h), facts }));
    } finally { try { if (map) map.remove(); } catch (e) { /* the picture is made already */ } el.remove(); }
  } };
})();
