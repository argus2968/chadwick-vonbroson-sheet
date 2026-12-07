// A short way to send several pointer steps to the hands driver (127.0.0.1:5261) and print what
// answered each one in a few lines. Headless; changes no source file.
//   node scripts/checks/proof/hands-do.mjs "click 905 279" "hover 92 880" "click 470 547 name=05-hit" "type 23" "key Escape"
// Options after the coordinates are passed through as query pairs (name=, wait=, early=1, dbl=1).
const base = 'http://127.0.0.1:5261';
const cut = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
for (const step of process.argv.slice(2)) {
  const [act, ...rest] = step.trim().split(/\s+/);
  let url;
  if (act === 'click' || act === 'hover') {
    const [x, y, ...opts] = rest;
    url = `${base}/${act}?x=${x}&y=${y}${opts.map((o) => '&' + o).join('')}`;
  } else if (act === 'drag') {
    const [x1, y1, x2, y2, ...opts] = rest;
    url = `${base}/drag?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}${opts.map((o) => '&' + o).join('')}`;
  } else if (act === 'type') url = `${base}/type?text=${encodeURIComponent(rest.join(' '))}`;
  else if (act === 'key') url = `${base}/key?k=${encodeURIComponent(rest[0])}`;
  else if (act === 'wheel') url = `${base}/wheel?dy=${rest[0]}`;
  else if (act === 'look') url = `${base}/look?${rest.join('&')}`;
  else if (act === 'faces') {
    const r = await fetch(`${base}/faces`, { method: 'POST', body: rest.join(' ') });
    console.log(`faces ${rest.join(' ')} -> ${r.status}`);
    continue;
  } else {
    console.log(`? ${step}`);
    continue;
  }
  const r = await (await fetch(url, { method: 'POST' })).json();
  if (r.error) {
    console.log(`${step}\n  ERROR ${r.error}`);
    continue;
  }
  const hit = r.hit?.control ?? r.hit?.under;
  const px = (d) => (d ? `${d.px}${d.box ? ` in ${d.box[2]}x${d.box[3]}@${d.box[0]},${d.box[1]}` : ''}` : '-');
  const wait = Object.keys(r).find((k) => /^at\d+ms$/.test(k) && k !== 'at150ms' && k !== 'at450ms');
  console.log(`\n== ${step}`);
  if (hit) console.log(`  on: <${hit.tag}.${cut(hit.cls ?? '', 30)}> "${cut(hit.label ?? '', 110)}"${hit.disabled ? ' [disabled]' : ''} cursor=${hit.cursor}${r.hit?.control ? '' : ' (no control)'}`);
  if (act === 'click') console.log(`  moved ${r.moved}px · idle ${r.idleNoise} · 150ms ${px(r.at150ms)} · 450ms ${px(r.at450ms)} · end ${px(r[wait])}`);
  if (act === 'hover') console.log(`  moved ${r.moved}px · change ${px(r.change)}`);
  if (act === 'drag') console.log(`  held ${px(r.whileHeld)} · dropped ${px(r.afterDrop)} · over <${r.over?.control?.cls ?? r.over?.under?.cls ?? ''}>`);
  const t = r.text ?? r.text2;
  if (t?.added?.length) console.log(`  + ${cut(t.added.join(' | '), 900)}`);
  if (t?.removed?.length) console.log(`  - ${cut(t.removed.join(' | '), 500)}`);
  if (r.stage) console.log(`  stage: ${r.stage.beat} "${r.stage.title}" total=${r.stage.total} verdict=${r.stage.verdict} dice=[${(r.stage.dice ?? []).join(',')}] tokens=${Object.entries(r.stage.tokens ?? {}).map(([k, v]) => k[0] + ':' + v).join(' ')} phase=${r.stage.phase} focus=${r.stage.focus}`);
  if (r.errors?.length) console.log(`  ERRORS ${r.errors.join(' | ')}`);
  if (r.totals) console.log(`  totals: ${r.totals.clicks} clicks, ${r.totals.keys} keys, ${r.totals.travel}px`);
  if (r.frame) console.log(`  frame: ${r.frame}`);
}
