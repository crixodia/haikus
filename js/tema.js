/* tema.js — Tema por estación (paleta, sello y ambiente animado), común a todas las páginas. */
(function (root) {
  'use strict';

  const TEMAS = {
    primavera: { slug: 'primavera', glyph: '春' },
    verano: { slug: 'verano', glyph: '夏' },
    'otoño': { slug: 'otono', glyph: '秋' },
    invierno: { slug: 'invierno', glyph: '冬' },
    'año nuevo': { slug: 'ano-nuevo', glyph: '新' }
  };

  /** Aplica el tema de una estación («otoño», «invierno»…) o el neutro si no hay ninguna. */
  function aplicar(estacion) {
    const t = TEMAS[estacion];
    const hanko = document.getElementById('hanko');
    if (t) document.body.dataset.season = t.slug;
    else delete document.body.dataset.season;
    if (hanko) hanko.textContent = t ? t.glyph : '句';
  }

  const slug = (estacion) => (TEMAS[estacion] ? TEMAS[estacion].slug : 'neutro');

  // Partículas del ambiente (pétalos, luciérnagas, hojas, nieve o destellos según el tema).
  function ambiente() {
    const box = document.getElementById('ambiente');
    if (!box || box.childElementCount) return;
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 22; i++) {
      const p = document.createElement('span');
      p.className = 'p';
      p.style.cssText = [
        `--x:${rnd(-5, 100).toFixed(1)}vw`, `--y:${rnd(15, 95).toFixed(1)}vh`,
        `--s:${rnd(9, 18).toFixed(1)}px`, `--d:${rnd(11, 22).toFixed(1)}s`,
        `--delay:${(-rnd(0, 22)).toFixed(1)}s`, `--dx:${rnd(-14, 14).toFixed(1)}vw`,
        `--rot:${Math.round(rnd(-540, 540))}deg`
      ].join(';');
      box.appendChild(p);
    }
  }

  root.Tema = { aplicar, ambiente, slug };
})(window);
