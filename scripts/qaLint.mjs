/** The words lint of the hands-on harnesses (playQa.regress*.mjs). */
/** Words the player cannot read: off the window, cut by their box, or under another HUD piece. */
export const makeLint = (page, note) => tag => page.evaluate(() => {
    const res = [], vis = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) < 0.1) return false; } return true; };
    for (const e of document.querySelectorAll('button, h1, h2, h3, span, p, div, label, a, summary, td, th, li')) {
      const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); if (!own.length || !vis(e) || e.closest('details:not([open])')?.querySelector('summary')?.contains(e) === false) continue;
      const rg = document.createRange(); rg.selectNodeContents(own[0]); const r = rg.getClientRects()[0] ?? rg.getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue;
      const words = own.map(n => n.textContent.trim()).join(' ').slice(0, 60), cs = getComputedStyle(e);
      // inside a scrolling box the rest is reached by scrolling: only judge what shows
      let cut = false; for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(c.overflowY + c.overflowX)) { const b = p.getBoundingClientRect(); if (r.bottom > b.bottom + 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.left < b.left - 1) { cut = true; if (/hidden|clip/.test(c.overflowX) && !/auto|scroll/.test(c.overflowX + c.overflowY) && r.right > b.right + 3 && cs.textOverflow !== 'ellipsis' && c.textOverflow !== 'ellipsis' && r.top >= b.top - 1 && r.bottom <= b.bottom + 1) res.push('CUTX ' + words); } } }
      if (cut) continue;
      if (r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2 || r.top < -2) { res.push('OFFSCREEN ' + words); continue; }
      if (cs.pointerEvents === 'none') continue;
      const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (h && !e.contains(h) && !h.contains(e) && h.tagName !== 'CANVAS') { const own2 = (h.closest('[data-testid],[data-drawer]')?.getAttribute('data-testid') ?? h.tagName) + ':' + (h.innerText ?? '').slice(0, 30).replace(/\n/g, ' '); res.push(`COVERED "${words}" by ${own2}`); }
    }
    return [...new Set(res)].slice(0, 12);
  }).then(r => { if (r.length) note(`LINT ${tag}: ` + r.join(' || ')); return r; });
