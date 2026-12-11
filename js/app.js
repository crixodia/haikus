/* app.js — Interfaz del comprobador. */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const ta = $('#haiku');
  const TARGET = [5, 7, 5];
  const overrides = new Map(); // texto del verso -> { índiceFrontera: bool }
  let current = []; // último análisis métrico

  // Cada ejemplo enseña una capacidad distinta; la nota bajo el poema lo dice.
  const EXAMPLES = [
    { text: 'Hojas de otoño\ncubren el viejo banco.\nNadie se sienta.', muestra: 'sinalefa «de‿o» y giro final con «Nadie»' },
    { text: 'Nieve en el techo.\nEn casa, la tetera\nhierve sin prisa.', muestra: 'contradicción frío / calor: «Nieve» frente a «hierve»' },
    { text: 'Brotes de almendro.\nEl búho aún no duerme\nsobre la hiedra.', muestra: 'hiatos «bú-ho», «a-ún» y sinalefa evitada ante «hie»' },
    { text: 'Calor de agosto —\nen la ventana, inmóvil,\nuna cigarra.', muestra: 'corte con raya y sinalefa tras coma' },
    { text: 'Süave brisa\nagita el cerezo en flor.\nCae un pétalo.', muestra: 'diéresis poética: «sü-a-ve» cuenta tres sílabas' },
    { text: 'Mi alma está triste,\nrecordaba la nieve\nsobre las rosas.', muestra: 'cumple 5·7·5, pero con abstracciones y pasado' },
    { text: 'Sol de verano\nquema las piedras del río\nuna cigarra canta', muestra: 'versos con sílabas de más' }
  ];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mode = () => document.querySelector('input[name=mode]:checked').value;
  const countOf = (r) => (mode() === 'metrico' ? r.metricCount : r.count);

  /* ---------- Métrica ---------- */

  function pieceHtml(p) {
    const nuc = p.kind ? `<span class="dip" title="${p.kind}">${esc(p.nuc)}</span>` : esc(p.nuc);
    const inner = esc(p.pre) + nuc + esc(p.post);
    return p.stressed ? `<b class="ton">${inner}</b>` : inner;
  }

  function verseHtml(r, i) {
    const target = TARGET[i];
    const n = countOf(r);
    const extra = i >= TARGET.length;
    const ok = !extra && n === target;
    let html = '';
    r.groups.forEach((g, gi) => {
      if (gi > 0) {
        const prev = r.groups[gi - 1][r.groups[gi - 1].length - 1];
        const first = g[0];
        if (first.word === prev.word) {
          html += first.hiatusBefore ? '<span class="sep hiato" title="hiato">|</span>' : '<span class="sep">-</span>';
        } else {
          const bd = r.boundaries[first.word - 1];
          html += bd && bd.candidate
            ? `<button type="button" class="lig off" data-line="${i}" data-b="${bd.index}" data-on="0" title="Sinalefa sin aplicar${bd.reason ? ' (' + esc(bd.reason) + ')' : ''}. Clic para aplicarla.">‿</button>`
            : '<span class="gap"></span>';
        }
      }
      html += '<span class="syl">';
      g.forEach((p, pi) => {
        if (pi > 0) {
          const bd = r.boundaries[p.word - 1];
          html += `<button type="button" class="lig on" data-line="${i}" data-b="${bd.index}" data-on="1" title="Sinalefa. Clic para deshacerla.">‿</button>`;
        }
        html += pieceHtml(p);
      });
      html += '</span>';
    });

    const notes = [];
    if (mode() === 'metrico' && r.finalType) {
      const adj = { aguda: '+1', llana: '±0', esdrújula: '−1' }[r.finalType];
      notes.push(`Final ${r.finalType} («${esc(r.finalWord)}»): ${r.count} ${adj} = ${r.metricCount}`);
    }
    r.warnings.forEach((w) => notes.push(esc(w)));

    const status = extra ? 'sobra' : ok ? 'ok' : 'bad';
    const badge = extra ? 'Verso de más' : ok ? '✓ Correcto' : n < target ? `Faltan ${target - n}` : `Sobran ${n - target}`;
    return `<article class="verse ${status}">
      <header><span class="vn">Verso ${i + 1}</span>
        <span class="count"><b>${n}</b>${extra ? '' : ' / ' + target}</span>
        <span class="badge">${badge}</span></header>
      <div class="sylls">${html || '<em class="muted">vacío</em>'}</div>
      ${notes.length ? `<p class="note">${notes.join('<br>')}</p>` : ''}
    </article>`;
  }

  function missingHtml(i) {
    return `<article class="verse missing"><header><span class="vn">Verso ${i + 1}</span>
      <span class="count">— / ${TARGET[i]}</span><span class="badge">Falta</span></header>
      <div class="sylls"><em class="muted">Escribe el verso ${i + 1}.</em></div></article>`;
  }

  function renderSummary(lines) {
    const el = $('#summary');
    if (!lines.length) { el.innerHTML = '<p class="muted">Escribe tu haiku: tres versos de 5, 7 y 5 sílabas.</p>'; el.className = 'summary'; return; }
    const counts = lines.map(countOf);
    const threeOk = lines.length === 3;
    const metricOk = threeOk && counts.every((c, i) => c === TARGET[i]);
    const cells = [0, 1, 2].map((i) => {
      const c = counts[i];
      const cls = c === undefined ? 'miss' : c === TARGET[i] ? 'ok' : 'bad';
      return `<span class="n ${cls}">${c === undefined ? '·' : c}</span>`;
    }).join('<span class="dot">·</span>');
    // Los fallos de cada verso ya se ven en su tarjeta: aquí sólo el veredicto.
    const verdict = metricOk ? 'Cumple la forma 5·7·5'
      : !threeOk ? `Tiene ${lines.length} verso${lines.length === 1 ? '' : 's'}; un haiku tiene 3`
        : 'Aún no cumple la forma 5·7·5';
    el.className = 'summary ' + (metricOk ? 'ok' : 'bad');
    el.innerHTML = `<div class="pattern">${cells}</div><p class="verdict">${verdict}</p>`;
  }

  /* ---------- Lectura poética ---------- */

  const ICON = { ok: '✓', warn: '!', bad: '✗', info: 'i' };
  const LABEL = { ok: 'Cumple', warn: 'Revisar', bad: 'No cumple' };

  function cardHtml(c, extra) {
    const seasons = (c.seasons || []).map((s) =>
      `<p class="chips"><span class="season s-${esc(s.season.replace(/\s/g, '-'))}">${esc(s.season)}</span> ${s.words.map((w) => (s.pistas || []).includes(w) ? `<span class="chip pista" title="Pista de estación: sugiere, pero no fija la estación">${esc(w)}</span>` : `<span class="chip">${esc(w)}</span>`).join(' ')}</p>`).join('');
    // Sólo se detalla lo que hay que revisar; lo que cumple queda resumido en el veredicto.
    const items = c.items.filter((it) => it.status !== 'ok').map((it) => `<li class="it-${it.status}"><span class="ic" aria-hidden="true">${ICON[it.status]}</span>${esc(it.text)}</li>`).join('');
    return `<article class="card st-${c.status}${extra ? ' extra' : ''}">
      <header><h3>${esc(c.title)}</h3><span class="st">${LABEL[c.status]}</span></header>
      <p class="card-verdict">${esc(c.verdict)}</p>
      ${seasons}
      ${items ? `<ul class="items">${items}</ul>` : ''}
    </article>`;
  }

  /* ---------- Guardar en la galería ---------- */

  // Sólo se ofrece si el haiku cumple todo (mismo criterio que aplica el servidor).
  const btnGuardar = $('#guardar'), msgGuardar = $('#guardar-msg');
  const conServidor = /^https?:$/.test(location.protocol);

  // Cloudflare Turnstile: si el servidor publica una clave, cada guardado lleva un token anti-bots.
  const metaTs = document.querySelector('meta[name="turnstile-sitekey"]');
  const sitekey = metaTs ? metaTs.content : '';
  let tsCarga = null, tsWidget = null, tsEspera = null;

  function cargarTurnstile() {
    if (!tsCarga) {
      tsCarga = new Promise((ok, mal) => {
        window.alCargarTurnstile = ok;
        const sc = document.createElement('script');
        sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=alCargarTurnstile';
        sc.async = true;
        sc.onerror = () => { tsCarga = null; mal(new Error('No se pudo cargar Turnstile')); };
        document.head.appendChild(sc);
      });
    }
    return tsCarga;
  }

  async function tokenTurnstile() {
    if (!sitekey) return undefined;
    await cargarTurnstile();
    return new Promise((ok, mal) => {
      tsEspera = { ok, mal };
      if (tsWidget === null) {
        tsWidget = window.turnstile.render('#turnstile', {
          sitekey, action: 'guardar', execution: 'execute', appearance: 'interaction-only', language: 'es',
          callback: (t) => tsEspera && tsEspera.ok(t),
          'error-callback': () => tsEspera && tsEspera.mal(new Error('Turnstile')),
          'timeout-callback': () => tsEspera && tsEspera.mal(new Error('Turnstile'))
        });
      } else {
        window.turnstile.reset(tsWidget);
      }
      window.turnstile.execute(tsWidget);
    });
  }

  function syncGuardar() {
    const ok = conServidor && Evaluar.evaluar(ta.value).ok;
    btnGuardar.hidden = !ok;
    msgGuardar.innerHTML = '';
    if (ok && sitekey) cargarTurnstile().catch(() => {});
  }

  btnGuardar.addEventListener('click', async () => {
    btnGuardar.disabled = true;
    let turnstile;
    try {
      msgGuardar.textContent = sitekey ? 'Comprobando que eres una persona…' : '';
      turnstile = await tokenTurnstile();
    } catch (e) {
      msgGuardar.textContent = 'No se pudo completar la verificación anti-bots. Inténtalo de nuevo.';
      btnGuardar.disabled = false;
      return;
    }
    try {
      msgGuardar.textContent = '';
      const res = await fetch('/api/haikus', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: ta.value, turnstile })
      });
      const body = await res.json();
      if (res.status === 201) msgGuardar.innerHTML = 'Guardado. <a href="galeria.html">Ver la galería</a>';
      else if (res.status === 409) msgGuardar.innerHTML = 'Ya estaba en la galería. <a href="galeria.html">Verla</a>';
      else msgGuardar.textContent = body.fallos ? body.fallos.join(' · ') : (body.error || 'No se pudo guardar.');
      if (res.status === 201 || res.status === 409) btnGuardar.hidden = true;
    } catch (e) {
      msgGuardar.textContent = 'La galería necesita el servidor: ejecuta «node server.js».';
    } finally {
      btnGuardar.disabled = false;
    }
  });

  function renderPoetica(lines) {
    const r = Poetica.analyze(lines.map((l) => l.text));
    Tema.aplicar(r ? r.criteria[0].season : null);
    const pill = $('#poetica-score');
    if (!r) {
      $('#poetica').innerHTML = '<p class="muted">Aparecerá al escribir.</p>';
      pill.textContent = ''; pill.className = 'score-pill';
      return;
    }
    const { ok, total } = r.score;
    pill.textContent = `${ok}/${total}`;
    pill.title = `${ok} de ${total} rasgos del haiku`;
    pill.className = 'score-pill ' + (ok === total ? 'ok' : ok >= 3 ? 'mid' : 'bad');
    const extraNotes = r.extra.items.some((it) => it.status !== 'ok');
    $('#poetica').innerHTML = r.criteria.map((c) => cardHtml(c)).join('') + (extraNotes ? cardHtml(r.extra, true) : '');
  }

  /* ---------- Render ---------- */

  function render() {
    current = Silabas.analyzeHaiku(ta.value, (l) => overrides.get(l));
    let html = current.map(verseHtml).join('');
    for (let i = current.length; i < 3; i++) html += missingHtml(i);
    $('#verses').innerHTML = html;
    renderSummary(current);
    renderPoetica(current);
    syncGuardar();
  }

  let t = null;
  ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 120); });
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', render));

  $('#verses').addEventListener('click', (e) => {
    const btn = e.target.closest('button.lig');
    if (!btn) return;
    const line = current[+btn.dataset.line];
    const o = Object.assign({}, overrides.get(line.text));
    o[btn.dataset.b] = btn.dataset.on !== '1';
    overrides.set(line.text, o);
    render();
  });

  // Ejemplos discretos: un enlace que rota entre ellos y una nota con lo que enseña cada uno.
  let exIndex = 0;
  const exHint = $('#ex-hint');
  function syncHint() {
    const ex = EXAMPLES[exIndex];
    const showing = ta.value.trim() === ex.text;
    exHint.textContent = showing ? `Ejemplo ${exIndex + 1}/${EXAMPLES.length}: ${ex.muestra}` : '';
  }
  function loadExample(i) {
    exIndex = (i + EXAMPLES.length) % EXAMPLES.length;
    ta.value = EXAMPLES[exIndex].text;
    overrides.clear();
    render();
    syncHint();
  }
  $('#ex-next').addEventListener('click', () => loadExample(exIndex + 1));
  ta.addEventListener('input', syncHint);

  Tema.ambiente();
  // ?texto=… abre un haiku concreto (lo usa la galería); si no, el primer ejemplo.
  const dado = new URLSearchParams(location.search).get('texto');
  if (dado) { ta.value = dado; render(); syncHint(); } else loadExample(0);
})();
