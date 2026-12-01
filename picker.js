/* PERISEI · buscador de estación. Se escribe parte del nombre, la ciudad, el departamento o el código OACI
   y sale una lista corta (máx. 6) de los aeródromos del AIP: nunca una lista de 46.
   Uso: PERISEI_PICK(input, ({code, name}) => …). Al elegir deja input.dataset.oaci; si se edita el texto, se borra. */
(() => {
  const DEPT = {                                   // ayuda de búsqueda (departamento / ciudad cercana); no se muestra
    SKAR: 'quindio', SKAS: 'putumayo', SKBG: 'santander', SKBO: 'cundinamarca', SKBQ: 'atlantico', SKBS: 'choco', SKBU: 'valle del cauca', SKCC: 'norte de santander',
    SKCG: 'bolivar', SKCL: 'valle del cauca', SKCO: 'narino', SKCZ: 'sucre', SKEJ: 'santander', SKFL: 'caqueta', SKGI: 'cundinamarca tolima', SKGO: 'valle del cauca',
    SKGP: 'cauca', SKGY: 'cundinamarca bogota', SKIB: 'tolima', SKIP: 'narino', SKLC: 'antioquia uraba', SKLT: 'amazonas', SKMD: 'antioquia', SKMR: 'cordoba',
    SKMU: 'vaupes', SKMZ: 'caldas', SKNV: 'huila', SKPC: 'vichada', SKPD: 'guainia', SKPE: 'risaralda', SKPP: 'cauca', SKPS: 'narino', SKPV: 'san andres providencia',
    SKQU: 'tolima', SKRG: 'antioquia medellin', SKRH: 'la guajira', SKSA: 'arauca', SKSJ: 'guaviare', SKSM: 'magdalena', SKSP: 'san andres', SKTM: 'arauca',
    SKUC: 'arauca', SKUI: 'choco', SKVP: 'cesar', SKVV: 'meta', SKYP: 'casanare'
  };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let listP = null;
  // Con tiempo límite (20 s) y sin guardar el fallo: si la carga falla o se cuelga, la lista queda vacía ahora y el siguiente intento vuelve a pedirla.
  const load = () => listP || (listP = (async () => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    let j = null;
    try { const r = await fetch('data/aerodromes.json', { signal: ctl.signal }); j = r.ok ? await r.json() : null; } catch { j = null; } finally { clearTimeout(t); }
    if (!j) listP = null;
    return Object.values((j && j.aerodromes) || {}).map(a => ({ code: a.code, name: a.name, n: norm(a.code + ' ' + a.name + ' ' + (DEPT[a.code] || '')), nm: norm(a.name) }));
  })());
  const search = (list, q) => {
    const t = norm(q).split(/\s+/).filter(Boolean); if (!t.length) return [];
    const sc = a => (a.code.toLowerCase().startsWith(t[0]) ? 0 : a.nm.startsWith(t[0]) ? 1 : a.nm.split(/[\s-]+/).some(w => w.startsWith(t[0])) ? 2 : 3);
    return list.filter(a => t.every(w => a.n.includes(w))).sort((a, b) => sc(a) - sc(b) || a.name.localeCompare(b.name)).slice(0, 6);
  };
  const css = document.createElement('style');
  css.textContent = '.pk{position:fixed;z-index:300;margin:0;padding:4px;list-style:none;background:#fff;color:#111;border:1px solid #bbb;border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.35);font:14px/1.3 system-ui,sans-serif;max-height:260px;overflow:auto}'
    + '.pk li{padding:8px 10px;border-radius:7px;cursor:pointer;display:flex;gap:10px;align-items:baseline}.pk li b{font:600 13px ui-monospace,monospace;flex:none;color:#b45309}.pk li.on,.pk li:hover{background:#ffe9d6}.pk .none{cursor:default;color:#666}.pk .none:hover{background:transparent}';
  document.head.appendChild(css);

  window.PERISEI_PICK = (input, onPick) => {
    let ul = null, idx = 0, res = [];
    const close = () => { if (ul) { ul.remove(); ul = null; } };
    const place = () => { const r = input.getBoundingClientRect(), w = Math.max(r.width, 260); ul.style.left = Math.min(r.left, innerWidth - w - 8) + 'px'; ul.style.top = r.bottom + 4 + 'px'; ul.style.width = w + 'px'; };
    const pick = a => { input.value = `${a.code} · ${a.name}`; input.dataset.oaci = a.code; close(); input.dispatchEvent(new Event('change', { bubbles: true })); if (onPick) onPick(a); };
    const paint = () => {
      if (!ul) { ul = document.createElement('ul'); ul.className = 'pk'; ul.setAttribute('role', 'listbox'); document.body.appendChild(ul); }
      ul.innerHTML = res.length ? res.map((a, i) => `<li role="option" data-i="${i}" class="${i === idx ? 'on' : ''}"><b>${a.code}</b><span></span></li>`).join('') : '<li class="none">Sin resultados. Pruebe con la ciudad o el código.</li>';
      res.forEach((a, i) => { ul.children[i].lastChild.textContent = a.name; });
      ul.onmousedown = e => { e.preventDefault(); const li = e.target.closest('li[data-i]'); if (li) pick(res[+li.dataset.i]); };
      place();
    };
    input.addEventListener('focus', load, { once: true });                 // precarga la lista para que la primera búsqueda sea inmediata
    input.addEventListener('input', async () => {
      delete input.dataset.oaci;
      if (!input.value.trim()) return close();
      const list = await load(); res = search(list, input.value); idx = 0; paint();
    });
    input.addEventListener('keydown', e => {
      if (!ul || !res.length) return;
      if (e.key === 'ArrowDown') { idx = (idx + 1) % res.length; paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { idx = (idx - 1 + res.length) % res.length; paint(); e.preventDefault(); }
      else if (e.key === 'Enter') { pick(res[idx]); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    addEventListener('resize', () => ul && place());
    addEventListener('scroll', () => ul && place(), true);
  };
  window.PERISEI_AERO = load;                       // lista cargada (promesa) para quien necesite nombre por código
})();
