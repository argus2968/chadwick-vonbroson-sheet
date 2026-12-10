<script lang="ts">
  // The dashboard: your side of the table. The place behind a torn edge, foes and friends as paper tags,
  // your sheet, your hand, the dice. Every picture comes from a small fixed kit; every word and number is live.
  import { onMount } from 'svelte';
  import { dash } from './state.svelte';
  import { init, begin, pick, drop, playPicked, endTurn, undo, restart, cardById, layer, referee } from './game';
  import { elementOf } from './elements';
  import CardFace from './CardFace.svelte';
  import type { CardView, FigureView, Tab, TargetInfo } from '../game/types';
  import { HERO } from '../game/setup';
  import { sound } from '../app/audio';

  let canvas: HTMLCanvasElement;
  let w = $state(window.innerWidth), h = $state(window.innerHeight);
  const v = $derived(dash.view);
  let tab = $state<Tab>('ready');
  const TABS: { id: Tab; label: string }[] = [{ id: 'ready', label: 'Ready' }, { id: 'attacks', label: 'Attacks' }, { id: 'spells', label: 'Spells' }, { id: 'bonus', label: 'Bonus' }, { id: 'reactions', label: 'Reactions' }, { id: 'moves', label: 'Moves' }];
  const hand = $derived(v ? v.cards.filter((c) => c.tabs.includes(tab)) : []);
  const picked = $derived(cardById(dash.picked));
  const targeting = $derived(!!picked && picked.enabled && picked.needsTarget);
  const figs = $derived(v ? Object.values(v.figures) : []);
  const foes = $derived(figs.filter((f) => f.side === 'hostile'));
  const allies = $derived(figs.filter((f) => f.side === 'party' && !f.isHero));
  const info = (id: string): TargetInfo | null => (targeting && picked ? picked.targets[id] ?? null : null);
  const mine = $derived(!!v && v.phase === 'player');
  const over = $derived(!!v && (v.phase === 'victory' || v.phase === 'defeat'));

  const CW = 164, CH = 246;
  const handW = $derived(Math.max(520, w - 372 - 40));
  const step = $derived(Math.min(CW + 14, (handW - CW) / Math.max(1, hand.length - 1)));
  const handLeft = $derived(372 + Math.max(0, (Math.min(handW, w - 372 - 372) - (CW + step * Math.max(0, hand.length - 1))) / 2));
  const rot = (i: number, n: number) => (n <= 1 ? 0 : ((i / (n - 1)) * 2 - 1) * 4.2);

  function clickTag(id: string) {
    if (!targeting) return;
    const t = info(id);
    if (!t?.legal) { sound.play('ui.deny'); dash.hint = t?.reason ?? 'Not a target for this'; return; }
    playPicked(id);
  }
  const odds = (t: TargetInfo) => (t.dc ? `DC ${t.dc}` : t.odds != null ? `${t.odds}%` : t.oddsRange ? `${t.oddsRange[0]}–${t.oddsRange[1]}%` : t.toHit != null ? `${t.toHit >= 0 ? '+' : ''}${t.toHit}` : '');
  const oddsNote = (t: TargetInfo) => (t.dc ? `${t.saveAbility ?? ''} save` : t.odds != null || t.oddsRange ? 'to hit' : 'to hit · AC unknown');
  const status = (f: FigureView) => (f.reveal === 0 ? '' : f.dead ? 'Out of the fight' : f.down ? 'Down' : f.tier === 'healthy' ? 'Unhurt' : f.tier === 'hurt' ? 'Hurt' : f.tier === 'bloodied' ? 'Bloodied' : f.tier === 'critical' ? 'Barely standing' : '');
  const acText = (f: FigureView) => (f.ac != null ? `AC ${f.ac}` : f.acRange ? `AC ${f.acRange[0]}–${f.acRange[1]}` : 'AC ?');
  const chips = (f: FigureView) => [...f.conditions.map((c) => c[0].toUpperCase() + c.slice(1)), f.concentration ? `Holding ${f.concentration}` : '', f.dodging ? 'Dodging' : ''].filter(Boolean).slice(0, 2);
  function tilt(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement; const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(nx * 13).toFixed(1)}deg`); el.style.setProperty('--rx', `${(-ny * 9).toFixed(1)}deg`); el.style.setProperty('--sx', `${((nx + 0.5) * 100).toFixed(0)}%`);
  }
  function untilt(e: PointerEvent) { const el = e.currentTarget as HTMLElement; el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); }
  function onKey(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if (k === 'escape') { drop(); return; }
    if (!v || !dash.started) return;
    if (k === 'n') endTurn();
    if (k === 'z') undo();
    if (k === 'enter' && picked && !picked.needsTarget && !picked.options) playPicked();
    const hot = v.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready'));
    if (hot) { tab = 'ready'; pick(hot.id); }
  }
  let px = $state(0), py = $state(0);
  function onMove(e: PointerEvent) { px = (e.clientX / w) * 2 - 1; py = (e.clientY / h) * 2 - 1; }
  function onResize() { w = window.innerWidth; h = window.innerHeight; layer?.resize(w, h); }
  let fuse = $state(1);
  $effect(() => {
    if (!dash.reaction) return;
    let raf = 0; const tick = () => { fuse = Math.max(0, (dash.reactionEnds - performance.now()) / dash.reactionTotal); raf = requestAnimationFrame(tick); }; tick();
    return () => cancelAnimationFrame(raf);
  });
  // a blow lands: the slip it is written on jumps. Done on the element itself so nothing is rebuilt.
  const HIT: Keyframe[] = [{ transform: 'translate(9px,-3px) rotate(2.4deg) scale(1.03)', filter: 'brightness(2.3) contrast(1.4)' }, { transform: 'translate(-5px,2px) rotate(-1.2deg)', filter: 'brightness(1)', offset: 0.4 }, { transform: 'none', filter: 'brightness(1)' }];
  const DODGE: Keyframe[] = [{ transform: 'none' }, { transform: 'translateX(20px) rotate(3.5deg)', offset: 0.3 }, { transform: 'none' }];
  function pulse(node: HTMLElement, p: { hit?: number; dodge?: number }) {
    let last = p;
    return { update(q: { hit?: number; dodge?: number }) {
      if (q.hit && q.hit !== last.hit) node.animate(HIT, { duration: 380, easing: 'cubic-bezier(.3,.6,.3,1)' });
      if (q.dodge && q.dodge !== last.dodge) node.animate(DODGE, { duration: 420, easing: 'cubic-bezier(.3,.6,.3,1)' });
      last = q;
    } };
  }
  let worldEl = $state<HTMLElement | null>(null);
  $effect(() => { const n = dash.shake; if (n && worldEl) worldEl.animate([{ transform: 'translate(7px,-5px) rotate(.25deg)' }, { transform: 'translate(-6px,4px) rotate(-.2deg)', offset: 0.3 }, { transform: 'translate(3px,-2px)', offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,.7,.3,1)' }); });
  let lastTurn = '';
  $effect(() => { const key = v ? `${v.round}:${v.activeId}` : ''; if (key !== lastTurn) { lastTurn = key; if (v?.activeId === HERO) tab = 'ready'; } });

  onMount(() => {
    void init(canvas).then(onResize);
    window.addEventListener('resize', onResize); window.addEventListener('keydown', onKey); window.addEventListener('pointermove', onMove);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', onMove); };
  });
</script>

<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <filter id="rag" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.038" numOctaves="2" seed="4" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G" /></filter>
  <filter id="rag2" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="9" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G" /></filter>
</svg>

{#snippet tag(f: FigureView, small: boolean)}
  {@const t = info(f.id)}
  {@const el = f.id}
  <button class="tag" class:small class:foe={f.side === 'hostile'} class:unknown={f.reveal === 0} class:dead={f.dead} class:down={f.down} class:legal={t?.legal} class:no={targeting && !t?.legal} class:acting={dash.acting === f.id}
    data-tag={f.id} style:--tilt="{((f.name.length * 7) % 9 - 4) * 0.55}deg"
    onmouseenter={() => { dash.hoverTarget = f.id; if (t?.legal) sound.play('ui.hover'); }} onmouseleave={() => { if (dash.hoverTarget === f.id) dash.hoverTarget = null; }} onclick={() => clickTag(f.id)}>
      <span class="slip" use:pulse={{ hit: dash.struck[el], dodge: dash.dodged[el] }}>
        <i class="pin"></i>
        {#if f.reveal === 0}
          <span class="f who">Something up there</span><span class="lab st">Unseen</span>
        {:else}
          <span class="f who">{f.name}</span>
          <span class="lab st">{status(f)}{f.side === 'hostile' && !f.dead ? ` · ${acText(f)}` : ''}</span>
          {#if !f.dead}<span class="bar"><span style:width="{Math.max(0, f.hpFrac) * 100}%" class:low={f.hpFrac <= 0.5}></span></span>{/if}
          {#each chips(f) as c}<span class="lab cond">{c}</span>{/each}
        {/if}
        {#each dash.marks.filter((m) => m.target === f.id) as m (m.id)}<i class="mk {m.el}" style:left="{m.x * 100}%" style:top="{m.y * 100}%" style:--rot="{m.rot}deg" style:--s={m.size}></i>{/each}
      </span>
    {#if t?.legal}
      <span class="odds" class:show={dash.hoverTarget === f.id}>
        <b class="a">{odds(t)}</b><i class="lab">{oddsNote(t)}</i>
        {#if dash.hoverTarget === f.id}
          {#if t.dice > 1}<em class="sm">{t.dice} dice, keep the {t.mode === 'disadvantage' ? 'lowest' : 'highest'}</em>{/if}
          {#if t.sneak}<em class="sm" class:dim={!t.sneak.eligible}>{t.sneak.eligible ? `Sneak Attack +${t.sneak.dice}d6` : 'No Sneak Attack'}</em>{/if}
          {#if t.needsMove}<em class="sm">You {t.needsMove} first</em>{/if}
          {#each t.reactions as r}<em class="sm dim">{r}</em>{/each}
        {/if}
      </span>
    {/if}
    {#if dash.chip[f.id]}{#key dash.chip[f.id].n}<span class="chip a" class:bad={dash.chip[f.id].bad}>{dash.chip[f.id].text}</span>{/key}{/if}
    {#each dash.pops.filter((p) => p.target === f.id) as p (p.id)}<span class="pop {p.kind}" style:--tone={p.tone}><b class="a">{p.text}</b>{#if p.sub}<i class="sm">{p.sub}</i>{/if}</span>{/each}
  </button>
{/snippet}

<div class="root" style:--px={px} style:--py={py}>
    <div class="world" bind:this={worldEl}>
      <!-- the place, behind a torn edge -->
      <div class="place">
        <div class="bg"></div>
        <div class="glow g1"></div><div class="glow g2"></div><div class="glow g3"></div>
        <div class="vig"></div>
        {#if v && dash.started}
          <div class="where"><span class="lab">Round {v.round}{v.isPlayerTurn ? ' · your turn' : v.activeId && v.figures[v.activeId] ? ` · ${v.figures[v.activeId].short} is acting` : ''}</span><span class="f">{v.place}</span></div>
          <div class="foes">{#each foes as f (f.id)}{@render tag(f, false)}{/each}</div>
          <div class="allies">{#each allies as f (f.id)}{@render tag(f, true)}{/each}</div>
          {#if v.narration}{#key v.narration}<div class="nar f">{v.narration}</div>{/key}{/if}
        {/if}
      </div>

      <!-- your side of the table -->
      <div class="table">
        <svg class="tear" viewBox="0 0 1440 26" preserveAspectRatio="none"><path class="sh" d="M0 26V12l22-5 26 6 34-8 30 7 38-6 26 5 44-8 32 9 34-6 48 5 24-7 40 8 34-5 30 6 44-9 28 8 38-5 34 6 26-8 42 6 32-3 36 8 30-9 40 6 34-5 28 8 44-6 26 5 38-8 32 9 34-6 30 5 42-8 26 6 34-3 38 6 28-8 32 6 40-5 24 6 34-8 40 8V26Z" /><path class="pp" d="M0 22V10l22-5 26 6 34-8 30 7 38-6 26 5 44-8 32 9 34-6 48 5 24-7 40 8 34-5 30 6 44-9 28 8 38-5 34 6 26-8 42 6 32-3 36 8 30-9 40 6 34-5 28 8 44-6 26 5 38-8 32 9 34-6 30 5 42-8 26 6 34-3 38 6 28-8 32 6 40-5 24 6 34-8 40 8V22l-40-7-34 7-24-5-40 4-32-5-28 7-38-5-34 3-26-5-42 7-30-4-34 5-32-8-38 7-26-4-44 5-28-7-34 4-40-5-30 8-36-7-32 3-42-5-26 7-34-5-38 4-28-7-44 8-30-5-34 4-40-7-24 6-48-4-34 5-32-8-44 7-26-4-38 5-30-6-34 7-26-5-22 4Z" /></svg>

        {#if v && dash.started}
          {@const hero = v.hero}
          <!-- the sheet: a slip of paper with the live numbers on it -->
          <button class="sheet" data-tag={HERO} class:hurt={hero.hp <= hero.maxHp / 2} class:legal={info(HERO)?.legal} onclick={() => clickTag(HERO)}>
              <span class="paper" use:pulse={{ hit: dash.struck[HERO], dodge: dash.dodged[HERO] }}>
                <span class="f nm">{hero.name}</span>
                <span class="nums">
                  <span class="n"><b class="f">{hero.hp}</b><i class="lab">of {hero.maxHp} hit points</i></span>
                  <span class="n ac"><b class="f">{hero.ac}</b><i class="lab">armour class</i></span>
                </span>
                <span class="ink"><span style:width="{(hero.hp / hero.maxHp) * 100}%"></span></span>
                <span class="states">{#each hero.states.slice(0, 3) as s}<em class="f">{s.label}</em>{/each}{#if hero.concentration}<em class="f">Holding {hero.concentration}</em>{/if}</span>
                <span class="pools">{#each hero.pools.slice(0, 5) as p}<span class="lab">{p.name} {#each Array(p.max) as _, i}<i class:spent={i >= p.cur}></i>{/each}</span>{/each}</span>
                {#each dash.marks.filter((m) => m.target === HERO) as m (m.id)}<i class="mk {m.el}" style:left="{m.x * 100}%" style:top="{m.y * 100}%" style:--rot="{m.rot}deg" style:--s={m.size * 1.3}></i>{/each}
              </span>
            {#each dash.pops.filter((p) => p.target === HERO) as p (p.id)}<span class="pop {p.kind}" style:--tone={p.tone}><b class="a">{p.text}</b>{#if p.sub}<i class="sm">{p.sub}</i>{/if}</span>{/each}
          </button>
          <div class="btns">
            {#if v.phase === 'deathsave'}
              <button class="end" onclick={() => referee.rollDeathSave()}><span class="lab">Roll death save</span></button>
            {:else}
              <button class="end" class:ready={hero.economy.action && mine} disabled={!mine} onclick={endTurn}><span class="lab">End turn</span></button>
              <button class="undo" disabled={!v.canUndo} onclick={undo}><span class="lab">Undo</span></button>
            {/if}
          </div>

          <!-- what you can still spend -->
          <div class="econ" class:off={!v.isPlayerTurn}>
            <span class="tk" class:spent={hero.economy.action}><img alt="" src="./kit/tok_seal.webp" draggable="false" /><i class="lab">Action</i></span>
            <span class="tk" class:spent={hero.economy.bonus}><img alt="" src="./kit/tok_tri.webp" draggable="false" /><i class="lab">Bonus</i></span>
            <span class="tk" class:spent={hero.economy.reaction}><img alt="" src="./kit/tok_gem.webp" draggable="false" /><i class="lab">Reaction</i></span>
            <span class="mv"><b class="f">{hero.move.walk}</b><i class="lab">ft to move</i></span>
            <span class="tabs">{#each TABS as t}{@const n = v.cards.filter((c) => c.tabs.includes(t.id)).length}{#if n}<button class="lab" class:on={tab === t.id} onclick={() => { tab = t.id; drop(); sound.play('ui.tab'); }}>{t.label}</button>{/if}{/each}</span>
          </div>

          <!-- the hand -->
          <div class="hand" class:away={!v.isPlayerTurn || over}>
            {#each hand as c, i (c.id)}
              {@const e = elementOf(c)}
              <button class="card" class:off={!c.enabled} class:gone={dash.picked === c.id} style:left="{handLeft + i * step}px" style:--rot="{rot(i, hand.length)}deg" style:--dy="{Math.abs(rot(i, hand.length)) * 2.4}px" style:--i={i} style:z-index={10 + i}
                onpointermove={tilt} onpointerleave={untilt} onmouseenter={() => sound.play('ui.hover')} onclick={() => pick(c.id)}>
                <CardFace el={e.el} hue={e.hue} name={c.name} big={c.big} small={c.small} note={c.note} cost={c.cost} />
                <span class="sheen"></span>
                {#if !c.enabled}<span class="tie"><i></i><em class="lab">{c.disabledReason}</em></span>{/if}
                {#if c.hotkey && tab === 'ready'}<span class="lab key">{c.hotkey}</span>{/if}
              </button>
            {/each}
          </div>

          <!-- the card you are holding -->
          {#if picked}
            {@const e = elementOf(picked)}
            <div class="lift" style:left="{Math.min(w - 560, Math.max(372, handLeft + Math.max(0, hand.findIndex((c) => c.id === picked.id)) * step - 30))}px">
              <div class="lcard" data-lifted><CardFace el={e.el} hue={e.hue} name={picked.name} big={picked.big} small={picked.small} note={picked.note} cost={picked.cost} /></div>
              <div class="note">
                {#each picked.detail.slice(0, 4) as d}<span class="f">{d}</span>{/each}
                {#if !picked.enabled}<span class="sm why">{picked.disabledReason}</span>
                {:else if picked.needsTarget}<span class="lab go">Choose who</span>
                {:else if picked.options}<span class="opts">{#each picked.options as o}<button class="lab" onclick={() => playPicked(null, o)}>{o}</button>{/each}</span>
                {:else}<button class="lab play" onclick={() => playPicked()}>Play</button>{/if}
                <button class="lab back" onclick={drop}>Put it back</button>
              </div>
            </div>
          {/if}

          <!-- where the dice land -->
          <div class="tray" data-tray>
            {#if dash.readout}{#key dash.readout.id}
              <div class="read" class:bad={dash.readout.bad} class:crit={dash.readout.crit}>
                <span class="lab">{dash.readout.label}</span><b class="f">{dash.readout.total}</b><i class="sm">{dash.readout.detail}</i>{#if dash.readout.outcome}<em class="f">{dash.readout.outcome}</em>{/if}
              </div>
            {/key}{/if}
          </div>

          <!-- the log, on paper tape -->
          <div class="tape">{#each v.log.slice(-4) as l (l.id)}<span class="ln"><b class="lab">{l.who}</b><i class="f">{l.text}</i></span>{/each}</div>
          {#if dash.hint}<div class="hint sm">{dash.hint}</div>{/if}
        {/if}
      </div>
    </div>

  <!-- a played card dies by its own element -->
  {#each dash.dying as d (d.id)}
    <div class="dy el-{d.el}" style="left:{d.x}px;top:{d.y}px;width:{d.w}px;height:{d.h}px;--dx:{d.dx}px;--dy:{d.dy}px">
      {#if d.el === 'steel' || d.el === 'lightning'}
        <div class="half a"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <div class="half b"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <i class="slash"></i>
      {:else if d.el === 'cold'}
        {#each [0, 1, 2, 3, 4] as k}<div class="shard s{k}"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>{/each}
        <i class="frost"></i>
      {:else if d.el === 'fire' || d.el === 'acid'}
        <div class="burn"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <i class="ember" style:--hue="{d.el === 'acid' ? 70 : d.hue}deg"></i>
      {:else if d.el === 'psychic'}
        {#each ['r', 'b', 'm'] as k}<div class="ghost {k}"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>{/each}
      {:else if d.el === 'thunder'}
        <div class="boom"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <div class="boom echo"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <i class="ring"></i><i class="ring r2"></i>
      {:else}
        <div class="fold"><CardFace el={d.el} hue={d.hue} name={d.name} big={d.big} small={d.small} note={d.note} cost={d.cost} /></div>
        <i class="glint"></i>
      {/if}
    </div>
  {/each}

  <canvas class="dice" bind:this={canvas}></canvas>

  {#if dash.banner}{#key dash.banner.id}<div class="banner {dash.banner.kind}"><span class="f">{dash.banner.text}</span>{#if dash.banner.sub}<i class="lab">{dash.banner.sub}</i>{/if}</div>{/key}{/if}

  {#if dash.reaction}
    {@const r = dash.reaction}
    <div class="veil"></div>
    <div class="strip">
      <span class="lab hd">Reaction · time holds</span>
      <span class="f ttl">{r.title}</span><span class="sm sub">{r.line}</span>
      <div class="ropts">
        {#each r.options as o}
          <button class="ropt" disabled={!o.enabled} onclick={() => dash.answerReaction(o.id)}>
            <span class="rc"><CardFace el="ward" name={o.name} big={o.big} note={o.cost} cost="reaction" /></span>
            <span class="f rn">{o.note}</span>
          </button>
        {/each}
        <button class="pass" onclick={() => dash.answerReaction('pass')}><span class="f">Take the hit</span><i class="sm">Keep your reaction for later</i></button>
      </div>
      <span class="fuse"><span style:width="{fuse * 100}%"></span><i style:left="{fuse * 100}%"></i></span>
    </div>
  {/if}
  {#if dash.choice}
    {@const c = dash.choice}
    <div class="choice">
      <span class="f ttl">{c.title}</span><span class="sm sub">{c.line}</span>
      <div class="copts">{#each c.options as o}<button onclick={() => dash.answerChoice(o.id)}><span class="f">{o.label}</span><i class="sm">{o.note}</i></button>{/each}</div>
    </div>
  {/if}

  {#if over && v}
    <div class="endcard"><span class="lab">The fight is over</span><span class="f">{v.stats.rounds} rounds · {v.stats.dealt} damage dealt · {v.stats.taken} taken</span><button class="end" onclick={restart}><span class="lab">Play it again</span></button></div>
  {/if}

  {#if !dash.started}
    <div class="title">
      <div class="tp">
        <span class="lab">A proof of the look · one dashboard · no characters</span>
        <h1 class="f">The Gilded Anchor</h1>
        {#if dash.loaded}<button class="end" onclick={begin}><span class="lab">Take your seat</span></button><i class="sm">Sound starts when you click.</i>
        {:else if dash.loadError}<i class="sm">{dash.loadError}</i>{:else}<i class="sm">Laying out the table…</i>{/if}
      </div>
    </div>
  {/if}
  <div class="grain"></div>
</div>

<style>
  @property --r { syntax: '<percentage>'; inherits: true; initial-value: 0%; }
  .root { position: fixed; inset: 0; overflow: hidden; background: #0c0709; --ph: 40vh; --ink: #1b1114; --cream: #efe6d2; }
  .world { position: absolute; inset: 0; }
  .grain { position: absolute; inset: 0; pointer-events: none; background: url('../../public/art/tooth.png') 0 0 / 256px 256px; mix-blend-mode: soft-light; opacity: .35; z-index: 200; }
  canvas.dice { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 95; }

  /* ---------- the place */
  .place { position: absolute; left: 0; right: 0; top: 0; height: calc(var(--ph) + 26px); overflow: hidden; }
  .bg { position: absolute; inset: -3% -3%; background: url('../../public/art/bg/tavern.jpg') 50% 30% / cover; transform: translate(calc(var(--px) * -9px), calc(var(--py) * -5px)) scale(1.03); transition: transform .5s cubic-bezier(.2,.8,.2,1); animation: drift 26s ease-in-out infinite alternate; }
  .glow { position: absolute; width: 22vw; height: 22vw; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,170,80,.34), rgba(255,140,60,0)); mix-blend-mode: screen; animation: flick 3.1s ease-in-out infinite; pointer-events: none; }
  .g1 { left: 2%; top: -8%; } .g2 { left: 44%; top: -10%; animation-delay: -1.2s; width: 16vw; height: 16vw; } .g3 { right: 20%; top: -6%; animation-delay: -2.1s; width: 14vw; height: 14vw; }
  .vig { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(12,7,9,.55), rgba(12,7,9,.12) 30%, rgba(12,7,9,.18) 62%, rgba(12,7,9,.72)); }
  .where { position: absolute; left: 38px; top: 26px; display: flex; flex-direction: column; gap: 5px; text-shadow: 0 1px 10px rgba(0,0,0,.9); }
  .where .lab { color: #e2c184; } .where .f { font-size: 22px; font-weight: 600; }
  .foes { position: absolute; left: 0; right: 0; top: 108px; display: flex; justify-content: center; gap: 34px; }
  .allies { position: absolute; left: 38px; bottom: 44px; display: flex; gap: 16px; }
  .nar { position: absolute; right: 44px; bottom: 46px; max-width: 420px; text-align: right; font-size: 17px; font-style: italic; line-height: 1.35; text-shadow: 0 1px 10px #000, 0 0 24px #000; animation: rise .45s both; }

  /* ---------- a tag: a figure with no picture. A slip of paper, a name, a state */
  .tag { position: relative; width: 236px; text-align: left; transform: rotate(var(--tilt)); transition: transform .25s cubic-bezier(.2,.9,.25,1.3), filter .2s; cursor: default; }
  .tag.small { width: 168px; }
  .slip { position: relative; display: flex; flex-direction: column; gap: 5px; padding: 20px 20px 16px 22px; color: var(--ink); background: #e9dfc8 url('../../public/kit/paper.webp') 50% 50% / 240% 240%; filter: drop-shadow(0 10px 12px rgba(0,0,0,.55));
    clip-path: polygon(0 4%, 6% 0, 17% 3%, 30% 0, 44% 2%, 60% 0, 76% 3%, 90% 0, 100% 4%, 98.5% 22%, 100% 44%, 98.6% 66%, 100% 86%, 97% 100%, 84% 97%, 68% 100%, 52% 97%, 36% 100%, 20% 97.5%, 6% 100%, 0 95%, 1.6% 74%, 0 52%, 1.8% 30%); }
  .small .slip { padding: 15px 14px 12px 16px; gap: 3px; }
  .pin { position: absolute; left: 50%; top: 5px; width: 9px; height: 9px; margin-left: -4px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #f3dba6, #a07a35 65%, #5a421a); box-shadow: 0 2px 3px rgba(0,0,0,.5); }
  .who { font-size: 19px; font-weight: 600; font-style: italic; line-height: 1.1; } .small .who { font-size: 15.5px; }
  .st { font-size: 9.5px !important; color: #5f5048; }
  .bar { height: 6px; background: rgba(27,17,20,.16); border-radius: 3px 1px 4px 2px; overflow: hidden; } .bar span { display: block; height: 100%; background: var(--ink); border-radius: 3px 2px 4px 1px; transition: width .5s cubic-bezier(.2,.8,.2,1), background .3s; } .bar span.low { background: #a8202c; }
  .cond { font-size: 8.5px !important; color: #1f7a6f; }
  .tag.foe .slip { box-shadow: inset 4px 0 0 #a8202c; }
  .tag.unknown .slip { background: #1d161b; color: #b8aa95; } .tag.unknown .st { color: #8a7d70; }
  .tag.acting { transform: rotate(var(--tilt)) translateY(-8px) scale(1.04); } .tag.acting .slip { filter: drop-shadow(0 0 0 rgba(0,0,0,0)) drop-shadow(0 14px 16px rgba(0,0,0,.6)) drop-shadow(0 0 14px rgba(226,193,132,.55)); }
  .tag.legal { cursor: pointer; } .tag.legal .slip { outline: 2px solid #e2c184; outline-offset: -3px; }
  .tag.legal:hover { transform: rotate(0deg) translateY(-6px) scale(1.06); z-index: 5; }
  .tag.no { filter: saturate(.5) brightness(.62); cursor: not-allowed; }
  .tag.dead .slip { clip-path: polygon(0 4%, 30% 0, 60% 0, 100% 4%, 100% 44%, 72% 52%, 55% 40%, 38% 58%, 20% 44%, 0 56%); filter: grayscale(1) brightness(.6) drop-shadow(0 6px 8px rgba(0,0,0,.5)); padding-bottom: 46px; } .tag.dead .who { text-decoration: line-through; }
  .odds { position: absolute; left: 14px; top: calc(100% - 6px); display: flex; flex-direction: column; gap: 2px; padding: 6px 12px 8px; background: rgba(12,7,9,.86); border-left: 2px solid #e2c184; color: #efe6d2; white-space: nowrap; z-index: 6; animation: rise .2s both; }
  .odds b { font-size: 26px; font-weight: 700; line-height: 1; } .odds.show b { font-size: 38px; } .odds .lab { font-size: 9px !important; color: #e2c184; font-style: normal; } .odds em { font-style: normal; color: #efe6d2; } .odds em.dim { color: #9a8d7d; }
  .chip { position: absolute; right: 10px; top: -12px; padding: 3px 9px; background: #120b0e; color: #efe6d2; font-size: 15px; font-weight: 700; border: 1px solid rgba(226,193,132,.7); animation: chip 1.5s both; } .chip.bad { color: #b8aa95; border-color: rgba(184,170,149,.5); }
  .pop { position: absolute; left: 50%; top: -6px; transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center; white-space: nowrap; pointer-events: none; z-index: 30; text-shadow: 0 2px 10px #000, 0 0 26px #000; animation: slam 1.6s cubic-bezier(.2,.8,.2,1) both; }
  .pop b { font-size: 46px; font-weight: 700; line-height: 1; color: var(--tone); } .pop i { font-style: normal; color: #efe6d2; }
  .pop.crit b { font-size: 68px; color: #fff3df; } .pop.word b, .pop.miss b { font-family: var(--serif); font-style: italic; font-weight: 600; font-size: 22px; font-stretch: normal; } .pop.heal b { color: #e2c184; }

  /* what a blow leaves on the paper */
  .mk { position: absolute; width: calc(44px * var(--s, 1)); height: calc(44px * var(--s, 1)); margin: calc(-22px * var(--s, 1)) 0 0 calc(-22px * var(--s, 1)); pointer-events: none; transform: rotate(var(--rot)); }
  .mk.fire { filter: url(#rag2); border-radius: 50%; background: radial-gradient(circle, #120806 0 30%, #2a1208 40%, #6a2c0c 50%, rgba(120,60,20,.55) 62%, rgba(120,60,20,0) 74%); animation: char 2.2s both; }
  .mk.fire::after { content: ''; position: absolute; inset: 22%; border-radius: 50%; box-shadow: 0 0 0 2px #ff8a2a, 0 0 12px 4px rgba(255,130,40,.8); animation: emberout 1.9s both; }
  .mk.steel { height: 2px; width: calc(40px * var(--s, 1)); margin: -1px 0 0 calc(-20px * var(--s, 1)); background: #150c0f; box-shadow: 0 -1.5px 0 rgba(255,250,240,.9), 0 2px 3px rgba(0,0,0,.3); border-radius: 2px; transform: rotate(calc(-38deg + var(--rot) * .08)); animation: cutin .16s both; }
  .mk.thunder { border-radius: 50%; border: 1.5px solid rgba(27,17,20,.55); box-shadow: 0 0 0 7px rgba(27,17,20,.0), inset 0 0 0 6px rgba(27,17,20,.0); outline: 1px solid rgba(27,17,20,.3); outline-offset: 7px; animation: ringin .5s both; }
  .mk.lightning { width: calc(70px * var(--s, 1)); height: 3px; margin-left: calc(-35px * var(--s, 1)); background: linear-gradient(90deg, #1a1020, #2a1a3a); clip-path: polygon(0 0, 22% 100%, 40% 0, 58% 100%, 76% 0, 100% 100%, 76% 60%, 58% 100%, 40% 40%, 22% 100%); height: calc(22px * var(--s, 1)); animation: cutin .12s both; }
  .mk.psychic { border-radius: 50%; box-shadow: -5px 0 0 -1px rgba(200,60,220,.55), 5px 0 0 -1px rgba(60,200,230,.55); animation: ringin .5s both; }
  .mk.cold { filter: url(#rag2); border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.95) 0 20%, rgba(210,235,255,.8) 45%, rgba(190,225,255,0) 72%); mix-blend-mode: screen; animation: char 1.2s both; }
  .mk.acid { filter: url(#rag2); border-radius: 50%; background: radial-gradient(circle at 35% 40%, #17120a 0 16%, #9fd42a 20%, rgba(150,200,40,0) 30%), radial-gradient(circle at 68% 62%, #17120a 0 12%, #9fd42a 16%, rgba(150,200,40,0) 26%), radial-gradient(circle at 50% 20%, #17120a 0 8%, #9fd42a 12%, rgba(150,200,40,0) 20%); animation: char 1.6s both; }
  .mk.ward, .mk.plain { border-radius: 50%; border: 1.5px solid rgba(27,17,20,.4); animation: ringin .4s both; }

  /* ---------- the table */
  .table { position: absolute; left: 0; right: 0; top: var(--ph); bottom: 0; background: #1a0f0e url('../../public/kit/table.jpg') 50% 0 / cover; }
  .table::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 85% at 50% 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,.5)); }
  .tear { position: absolute; left: -1%; right: -1%; top: -22px; width: 102%; height: 30px; z-index: 3; filter: url(#rag2); } .tear .pp { fill: #e9dfc8; } .tear .sh { fill: rgba(0,0,0,.55); filter: blur(3px); }

  .sheet { position: absolute; left: 34px; top: 34px; width: 300px; z-index: 6; transform: rotate(-1.6deg); transition: transform .3s cubic-bezier(.2,.9,.25,1.2); cursor: default; }
  .sheet.legal { cursor: pointer; } .sheet.legal .paper { outline: 2px solid #e2c184; outline-offset: -8px; }
  .paper { position: relative; display: flex; flex-direction: column; gap: 9px; aspect-ratio: 4 / 4.55; padding: 44px 40px 30px 44px; color: var(--ink); background: url('../../public/kit/paper.webp') 50% 50% / 100% 100% no-repeat; filter: drop-shadow(0 16px 18px rgba(0,0,0,.6)); }
  .paper .nm { font-size: 22px; font-weight: 600; line-height: 1.1; }
  .nums { display: flex; gap: 22px; align-items: flex-end; margin-top: 2px; }
  .n { display: flex; flex-direction: column; } .n b { font-size: 66px; font-weight: 600; font-style: italic; line-height: .86; letter-spacing: -.03em; } .n.ac b { font-size: 46px; color: #3a2a2c; } .n .lab { font-size: 8.5px !important; color: #6b5a50; margin-top: 6px; font-style: normal; }
  .sheet.hurt .n:first-child b { color: #a8202c; }
  .ink { height: 8px; margin-top: 2px; background: rgba(27,17,20,.14); border-radius: 4px 2px 5px 2px; overflow: hidden; } .ink span { display: block; height: 100%; background: linear-gradient(90deg, #1b1114, #3a2226); border-radius: 4px 3px 5px 2px; transition: width .6s cubic-bezier(.2,.8,.2,1); } .sheet.hurt .ink span { background: #a8202c; }
  .states { display: flex; flex-wrap: wrap; gap: 2px 12px; min-height: 18px; } .states em { font-size: 13.5px; color: #3a2a2c; }
  .pools { display: flex; flex-wrap: wrap; gap: 5px 12px; margin-top: auto; } .pools .lab { font-size: 8.5px !important; color: #5f5048; display: flex; align-items: center; gap: 3px; }
  .pools i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink); } .pools i.spent { background: transparent; box-shadow: inset 0 0 0 1px rgba(27,17,20,.5); }
  .btns { position: absolute; left: 44px; bottom: 30px; display: flex; gap: 10px; z-index: 7; }
  .end { height: 46px; padding: 0 26px; display: inline-flex; align-items: center; justify-content: center; color: #1b1114; background: linear-gradient(180deg, #ecd096, #c89f55 55%, #a8843f); box-shadow: 0 3px 0 #6b5123, 0 10px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.5); border-radius: 3px; transition: transform .1s, filter .2s, opacity .2s; }
  .end .lab { color: #1b1114; font-weight: 700; } .end:hover:not(:disabled) { filter: brightness(1.08); } .end:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 0 0 #6b5123, 0 4px 8px rgba(0,0,0,.5); }
  .end:disabled { opacity: .38; filter: saturate(.4); } .end.ready { animation: ready 1.6s ease-in-out infinite; }
  .undo { height: 46px; padding: 0 18px; color: #efe6d2; border: 1px solid rgba(239,230,210,.35); border-radius: 3px; background: rgba(0,0,0,.3); } .undo:disabled { opacity: .3; }

  .econ { position: absolute; left: 372px; right: 44px; top: 34px; display: flex; align-items: center; gap: 22px; z-index: 5; transition: opacity .3s; text-shadow: 0 1px 8px rgba(0,0,0,.9); } .econ.off { opacity: .45; }
  .tk { display: flex; align-items: center; gap: 8px; } .tk img { width: 34px; height: 34px; object-fit: contain; filter: drop-shadow(0 4px 5px rgba(0,0,0,.6)); transition: transform .5s cubic-bezier(.3,1.5,.4,1), filter .4s; }
  .tk.spent img { transform: rotateY(180deg) scale(.82); filter: grayscale(1) brightness(.4) drop-shadow(0 2px 3px rgba(0,0,0,.6)); } .tk.spent .lab { opacity: .45; }
  .mv { display: flex; align-items: baseline; gap: 6px; white-space: nowrap; } .mv b { font-size: 24px; font-weight: 600; font-style: italic; }
  .tabs { margin-left: auto; display: flex; gap: 16px; } .tabs button { color: #b8aa95; padding-bottom: 3px; border-bottom: 1px solid transparent; transition: color .15s; } .tabs button:hover { color: #e2c184; } .tabs button.on { color: #efe6d2; border-bottom-color: #d0a85c; }

  .hand { position: absolute; left: 0; right: 0; bottom: 30px; height: 252px; z-index: 8; transition: transform .5s cubic-bezier(.2,.85,.25,1), opacity .3s; pointer-events: none; }
  .hand.away { transform: translateY(150px); opacity: .7; }
  .card { position: absolute; bottom: calc(0px - var(--dy)); width: 164px; height: 246px; padding: 0; border-radius: 9px; background: #e9dfc8; box-shadow: 0 0 0 4px #e9dfc8, 0 14px 24px rgba(0,0,0,.6); transform: rotate(var(--rot)); transform-origin: 50% 110%; pointer-events: auto;
    transition: transform .2s cubic-bezier(.2,.9,.25,1.25), box-shadow .2s, opacity .2s, filter .2s; animation: deal .5s calc(var(--i) * 55ms) cubic-bezier(.2,.9,.25,1.15) both; }
  .card:hover { transform: perspective(800px) rotate(0deg) translateY(-30px) scale(1.07) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); box-shadow: 0 0 0 4px #f3ead6, 0 28px 40px rgba(0,0,0,.7); z-index: 60 !important; transition: transform .12s ease-out, box-shadow .2s; }
  .card.gone { opacity: .1; pointer-events: none; }
  .card.off { filter: saturate(.35) brightness(.62); }
  .sheen { position: absolute; inset: 0; border-radius: 7px; pointer-events: none; opacity: 0; transition: opacity .25s; mix-blend-mode: screen; background: linear-gradient(105deg, rgba(255,255,255,0) calc(var(--sx, 50%) - 26%), rgba(255,244,220,.36) var(--sx, 50%), rgba(255,255,255,0) calc(var(--sx, 50%) + 26%)); }
  .card:hover .sheen { opacity: 1; }
  .tie { position: absolute; inset: 0; pointer-events: none; } .tie i { position: absolute; left: -5px; right: -5px; top: 58%; height: 3px; background: linear-gradient(180deg, #d8c9a0, #8f7a4a); box-shadow: 0 2px 3px rgba(0,0,0,.6); transform: rotate(-4deg); }
  .tie em { position: absolute; left: 10px; right: 10px; top: calc(58% + 10px); padding: 5px 7px; background: #e9dfc8; color: #1b1114; font-size: 8px !important; font-style: normal; line-height: 1.3; text-align: center; transform: rotate(-2deg); box-shadow: 0 3px 5px rgba(0,0,0,.5); }
  .key { position: absolute; right: -4px; top: -10px; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; background: #120b0e; color: #e2c184; font-size: 9.5px !important; border: 1px solid rgba(226,193,132,.6); }

  .lift { position: absolute; bottom: 206px; z-index: 70; display: flex; align-items: flex-end; gap: 16px; animation: lift .3s cubic-bezier(.2,.9,.25,1.25) both; }
  .lcard { position: relative; width: 214px; height: 321px; border-radius: 10px; box-shadow: 0 0 0 5px #f3ead6, 0 34px 50px rgba(0,0,0,.75); transform: rotate(-2deg); }
  .note { display: flex; flex-direction: column; gap: 7px; align-items: flex-start; width: 250px; padding: 16px 18px 14px; margin-bottom: 14px; color: var(--ink); background: #e9dfc8 url('../../public/kit/paper.webp') 30% 40% / 300% 300%; transform: rotate(1.4deg); filter: drop-shadow(0 14px 16px rgba(0,0,0,.6)); clip-path: polygon(0 3%, 12% 0, 30% 2%, 52% 0, 74% 3%, 100% 0, 98.6% 30%, 100% 62%, 98% 100%, 76% 97%, 50% 100%, 26% 97.5%, 0 100%, 1.6% 60%, 0 30%); }
  .note .f { font-size: 14.5px; line-height: 1.28; } .note .go { color: #a8202c; margin-top: 4px; } .note .why { color: #a8202c; }
  .note .play, .opts button { padding: 9px 16px; color: #f3ead6; background: var(--ink); border-radius: 2px; margin-top: 4px; } .opts { display: flex; flex-wrap: wrap; gap: 6px; }
  .note .back { color: #6b5a50; font-size: 9.5px !important; margin-top: 2px; text-decoration: underline; text-underline-offset: 3px; }

  .tray { position: absolute; left: 50%; top: 84px; width: 300px; height: 170px; margin-left: 40px; z-index: 4; }
  .tray::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(closest-side, rgba(0,0,0,.34), rgba(0,0,0,0)); }
  .read { position: absolute; left: 50%; bottom: calc(100% - 34px); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; white-space: nowrap; text-shadow: 0 2px 12px #000, 0 0 30px #000; animation: stamp .3s cubic-bezier(.2,1.5,.3,1) both; z-index: 96; }
  .read .lab { color: #e2c184; } .read b { font-size: 78px; font-weight: 600; font-style: italic; line-height: .9; } .read i { font-style: normal; color: #cbbfa8; } .read em { font-size: 26px; font-weight: 600; color: #e2c184; }
  .read.bad em { color: #b8aa95; } .read.crit b, .read.crit em { color: #fff3df; }
  .tape { position: absolute; right: 30px; bottom: 300px; width: 300px; display: flex; flex-direction: column; gap: 0; z-index: 5; transform: rotate(.8deg); filter: drop-shadow(0 10px 12px rgba(0,0,0,.55)); }
  .ln { display: flex; gap: 8px; align-items: baseline; padding: 6px 14px; background: #e9dfc8; color: var(--ink); border-bottom: 1px dashed rgba(27,17,20,.22); animation: print .35s both; }
  .ln:first-child { clip-path: polygon(0 30%, 8% 0, 22% 26%, 40% 4%, 60% 28%, 78% 0, 92% 24%, 100% 6%, 100% 100%, 0 100%); padding-top: 12px; opacity: .72; } .ln:nth-child(2) { opacity: .86; }
  .ln b { font-size: 8.5px !important; color: #a8202c; flex: none; width: 58px; } .ln i { font-size: 13px; font-style: normal; line-height: 1.25; }
  .hint { position: absolute; left: 372px; bottom: 292px; color: #e2c184; z-index: 9; text-shadow: 0 1px 8px #000; }

  /* ---------- a played card dies by its own element */
  .dy { position: fixed; z-index: 90; pointer-events: none; animation: dymove .62s cubic-bezier(.3,0,.3,1) both; }
  .dy > div { position: absolute; inset: 0; border-radius: 10px; }
  .burn { filter: url(#rag); -webkit-mask-image: radial-gradient(circle at 10% 98%, transparent var(--r), #000 calc(var(--r) + 2%)); mask-image: radial-gradient(circle at 10% 98%, transparent var(--r), #000 calc(var(--r) + 2%)); animation: burn .66s cubic-bezier(.35,0,.75,.6) forwards; }
  .ember { position: absolute; inset: 0; filter: url(#rag) hue-rotate(var(--hue, 0deg)); border-radius: 10px; -webkit-mask-image: linear-gradient(#000, #000); background: radial-gradient(circle at 10% 98%, rgba(0,0,0,0) calc(var(--r) - 9%), #1a0a05 calc(var(--r) - 5%), #ff6a14 calc(var(--r) - 1%), #ffd98a calc(var(--r) + 1%), rgba(255,120,30,.5) calc(var(--r) + 3%), rgba(255,120,30,0) calc(var(--r) + 8%)); animation: burn .66s cubic-bezier(.35,0,.75,.6) forwards; mix-blend-mode: normal; }
  .el-acid .burn { -webkit-mask-image: radial-gradient(circle at 30% 30%, transparent calc(var(--r) * .55), #000 calc(var(--r) * .55 + 2%)), radial-gradient(circle at 72% 58%, transparent calc(var(--r) * .6), #000 calc(var(--r) * .6 + 2%)), radial-gradient(circle at 34% 82%, transparent calc(var(--r) * .5), #000 calc(var(--r) * .5 + 2%)); -webkit-mask-composite: source-in; mask-composite: intersect; }
  .el-acid .ember { background: radial-gradient(circle at 30% 30%, rgba(0,0,0,0) calc(var(--r) * .55 - 4%), #c8f03a calc(var(--r) * .55), rgba(160,220,40,0) calc(var(--r) * .55 + 5%)), radial-gradient(circle at 72% 58%, rgba(0,0,0,0) calc(var(--r) * .6 - 4%), #c8f03a calc(var(--r) * .6), rgba(160,220,40,0) calc(var(--r) * .6 + 5%)), radial-gradient(circle at 34% 82%, rgba(0,0,0,0) calc(var(--r) * .5 - 4%), #c8f03a calc(var(--r) * .5), rgba(160,220,40,0) calc(var(--r) * .5 + 5%)); filter: url(#rag); }
  .half.a { clip-path: polygon(0 0, 100% 0, 100% 34%, 0 78%); animation: cutA .5s .13s cubic-bezier(.4,0,.9,.5) forwards; }
  .half.b { clip-path: polygon(0 78%, 100% 34%, 100% 100%, 0 100%); animation: cutB .5s .13s cubic-bezier(.4,0,.9,.5) forwards; }
  .slash { position: absolute; left: -22%; right: -22%; top: 56%; height: 3px; background: linear-gradient(90deg, rgba(255,255,255,0), #fff 18%, #fff 82%, rgba(255,255,255,0)); box-shadow: 0 0 16px 4px rgba(255,236,210,.85); transform: rotate(-33.4deg) scaleX(0); animation: slash .34s cubic-bezier(.2,.9,.3,1) forwards; }
  .el-lightning .slash { box-shadow: 0 0 22px 7px rgba(170,200,255,.95); height: 4px; }
  .shard { animation: shard .5s .16s cubic-bezier(.3,0,.8,.5) forwards; }
  .s0 { clip-path: polygon(0 0, 55% 0, 38% 42%, 0 30%); --tx: -50px; --ty: -46px; --tr: -24deg; } .s1 { clip-path: polygon(55% 0, 100% 0, 100% 38%, 38% 42%); --tx: 54px; --ty: -52px; --tr: 20deg; }
  .s2 { clip-path: polygon(0 30%, 38% 42%, 30% 100%, 0 100%); --tx: -58px; --ty: 40px; --tr: -16deg; } .s3 { clip-path: polygon(38% 42%, 100% 38%, 100% 74%, 62% 100%, 30% 100%); --tx: 26px; --ty: 62px; --tr: 14deg; } .s4 { clip-path: polygon(100% 74%, 100% 100%, 62% 100%); --tx: 64px; --ty: 70px; --tr: 30deg; }
  .frost { position: absolute; inset: 0; border-radius: 10px; background: radial-gradient(circle at 50% 60%, rgba(255,255,255,.95), rgba(190,225,255,.6) 50%, rgba(190,225,255,0) 75%); animation: frost .4s both; }
  .ghost { mix-blend-mode: screen; } .ghost.r { animation: gR .6s steps(7) forwards; filter: hue-rotate(60deg); } .ghost.b { animation: gB .6s steps(7) forwards; filter: hue-rotate(-70deg); } .ghost.m { mix-blend-mode: normal; animation: gM .6s steps(6) forwards; }
  .boom { animation: boom .6s cubic-bezier(.3,0,.5,1) forwards; } .boom.echo { opacity: .5; mix-blend-mode: screen; animation: echo .6s cubic-bezier(.3,0,.5,1) forwards; }
  .ring { position: absolute; left: 50%; top: 55%; width: 40px; height: 40px; margin: -20px; border-radius: 50%; border: 3px solid rgba(220,235,255,.95); animation: ring .55s .12s cubic-bezier(.1,.7,.3,1) both; } .ring.r2 { animation-delay: .24s; border-width: 2px; }
  .fold { transform-origin: 50% 100%; animation: fold .55s cubic-bezier(.4,0,.7,.4) forwards; }
  .glint { position: absolute; inset: 0; border-radius: 10px; background: linear-gradient(110deg, rgba(255,255,255,0) 30%, rgba(255,236,190,.85) 50%, rgba(255,255,255,0) 70%); background-size: 260% 100%; mix-blend-mode: screen; animation: glint .5s both; }

  /* ---------- words across the screen, prompts, title */
  .banner { position: absolute; left: 0; right: 0; top: calc(var(--ph) * .5); transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 10px; pointer-events: none; z-index: 120; text-shadow: 0 4px 40px rgba(0,0,0,.95), 0 2px 8px #000; }
  .banner .f { font-style: italic; font-weight: 600; letter-spacing: -.02em; line-height: .9; white-space: nowrap; } .banner .lab { color: #e2c184; }
  .banner.place .f { font-size: clamp(60px, 9vw, 140px); animation: slide 2.3s cubic-bezier(.16,.84,.3,1) both; } .banner.place .lab { animation: fade 2.3s both; }
  .banner.round .f { font-size: clamp(34px, 4.2vw, 64px); animation: slide 1s cubic-bezier(.16,.84,.3,1) both; }
  .banner.turn .f { font-size: clamp(44px, 5.6vw, 88px); color: #e2c184; animation: snap 1.1s cubic-bezier(.2,.9,.2,1) both; }
  .banner.crit .f { font-size: clamp(90px, 14vw, 220px); color: #fff3df; animation: critin 1.3s cubic-bezier(.12,.9,.2,1) both; }
  .banner.victory .f { font-size: clamp(56px, 8vw, 128px); color: #e2c184; animation: settle 4.2s cubic-bezier(.16,.84,.3,1) both; } .banner.victory .lab { animation: fade 4.2s both; }
  .veil { position: absolute; inset: 0; background: rgba(10,6,8,.62); z-index: 100; animation: fadein .2s both; }
  .strip { position: absolute; left: 0; right: 0; top: 24%; z-index: 110; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 30px 40px 26px; color: var(--ink); background: #e9dfc8 url('../../public/kit/paper.webp') 50% 50% / 60% 420%; transform: rotate(-1.2deg); animation: tearin .34s cubic-bezier(.2,1.1,.3,1) both;
    clip-path: polygon(0 7%, 6% 3%, 14% 8%, 24% 2%, 36% 6%, 48% 1%, 60% 6%, 72% 2%, 84% 7%, 94% 3%, 100% 8%, 100% 92%, 92% 97%, 82% 93%, 70% 98%, 58% 94%, 46% 99%, 34% 94%, 22% 98%, 10% 94%, 0 97%); }
  .strip .hd { color: #a8202c; } .strip .ttl { font-size: 30px; font-weight: 600; font-style: italic; } .strip .sub { color: #5f5048; }
  .ropts { display: flex; gap: 20px; margin-top: 14px; align-items: stretch; }
  .ropt { display: flex; flex-direction: column; gap: 8px; width: 150px; transition: transform .15s; } .ropt:hover:not(:disabled) { transform: translateY(-6px) rotate(-1deg); } .ropt:disabled { opacity: .4; }
  .rc { position: relative; display: block; width: 150px; height: 190px; border-radius: 8px; box-shadow: 0 0 0 4px #f3ead6, 0 12px 18px rgba(0,0,0,.45); } .rn { font-size: 12.5px; line-height: 1.25; color: var(--ink); }
  .pass { width: 170px; display: flex; flex-direction: column; justify-content: center; gap: 6px; padding: 14px; border: 1.5px dashed rgba(27,17,20,.5); border-radius: 6px; color: var(--ink); } .pass .f { font-size: 18px; font-weight: 600; font-style: italic; } .pass i { font-style: normal; color: #5f5048; } .pass:hover { background: rgba(27,17,20,.06); }
  .fuse { position: relative; width: 46%; height: 3px; margin-top: 18px; background: rgba(27,17,20,.2); } .fuse span { display: block; height: 3px; background: var(--ink); } .fuse i { position: absolute; top: -4px; width: 11px; height: 11px; margin-left: -5px; border-radius: 50%; background: radial-gradient(#ffd27a, #e2471c 60%, rgba(226,71,28,0)); box-shadow: 0 0 14px 4px rgba(255,140,60,.7); }
  .choice { position: absolute; left: 50%; top: calc(var(--ph) + 40px); transform: translateX(-50%) rotate(-.8deg); z-index: 110; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 20px 28px; color: var(--ink); background: #e9dfc8; filter: drop-shadow(0 16px 20px rgba(0,0,0,.6)); animation: tearin .3s both; }
  .choice .ttl { font-size: 26px; font-weight: 600; font-style: italic; } .choice .sub { color: #5f5048; } .copts { display: flex; gap: 10px; margin-top: 10px; }
  .copts button { display: flex; flex-direction: column; gap: 3px; padding: 10px 14px; border: 1px solid rgba(27,17,20,.45); color: var(--ink); } .copts button:hover { background: rgba(27,17,20,.07); } .copts .f { font-size: 17px; font-weight: 600; } .copts i { font-style: normal; color: #5f5048; }
  .endcard { position: absolute; left: 50%; top: calc(var(--ph) + 60px); transform: translateX(-50%); z-index: 115; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 24px 34px; color: var(--ink); background: #e9dfc8; filter: drop-shadow(0 16px 20px rgba(0,0,0,.6)); animation: tearin .4s 2.2s both; } .endcard .lab { color: #a8202c; } .endcard .f { font-size: 18px; font-style: italic; }
  .title { position: absolute; inset: 0; z-index: 150; display: grid; place-items: center; background: rgba(10,6,8,.55); }
  .tp { display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 54px 70px 46px; color: var(--ink); background: url('../../public/kit/paper.webp') 50% 50% / 100% 100% no-repeat; filter: drop-shadow(0 30px 40px rgba(0,0,0,.7)); transform: rotate(-1deg); min-width: 520px; }
  .tp .lab { color: #a8202c; } .tp .end .lab, .endcard .end .lab { color: #1b1114; } .tp h1 { margin: 0; font-size: 62px; font-weight: 600; font-style: italic; letter-spacing: -.02em; } .tp i { font-style: normal; color: #5f5048; }

  @keyframes drift { from { background-position: 46% 28%; } to { background-position: 54% 34%; } }
  @keyframes flick { 0%, 100% { opacity: .75; } 40% { opacity: 1; } 55% { opacity: .62; } 70% { opacity: .95; } }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
  @keyframes chip { 0% { opacity: 0; transform: translateY(8px) scale(.8); } 10% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; transform: translateY(-8px); } }
  @keyframes slam { 0% { opacity: 0; transform: translate(-50%, -100%) scale(2.2) rotate(-6deg); } 9% { opacity: 1; transform: translate(-50%, -100%) scale(.92) rotate(2deg); } 18% { transform: translate(-50%, -100%) scale(1.05); } 26% { transform: translate(-50%, -100%) scale(1); } 80% { opacity: 1; transform: translate(-50%, -116%); } 100% { opacity: 0; transform: translate(-50%, -150%); } }
  @keyframes char { from { opacity: 0; transform: rotate(var(--rot)) scale(.3); } 30% { opacity: 1; } to { opacity: 1; transform: rotate(var(--rot)) scale(1); } }
  @keyframes emberout { 0% { opacity: 1; } 70% { opacity: .8; } 100% { opacity: 0; } }
  @keyframes cutin { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
  @keyframes ringin { from { opacity: 0; transform: rotate(var(--rot)) scale(.2); } to { opacity: 1; transform: rotate(var(--rot)) scale(1); } }
  @keyframes ready { 50% { box-shadow: 0 3px 0 #6b5123, 0 0 0 5px rgba(226,193,132,.22), 0 10px 20px rgba(226,160,80,.45), inset 0 1px 0 rgba(255,255,255,.5); } }
  @keyframes deal { from { opacity: 0; transform: translateY(120px) rotate(calc(var(--rot) * 3)); } }
  @keyframes lift { from { opacity: 0; transform: translateY(70px) scale(.8); } }
  @keyframes stamp { from { opacity: 0; transform: translateX(-50%) scale(1.6); } }
  @keyframes print { from { opacity: 0; transform: translateY(14px); } }
  @keyframes dymove { to { transform: translate(var(--dx), var(--dy)); } }
  @keyframes burn { from { --r: 0%; } to { --r: 165%; } }
  @keyframes cutA { to { transform: translate(-34px, -46px) rotate(-11deg); opacity: 0; } }
  @keyframes cutB { to { transform: translate(38px, 74px) rotate(14deg); opacity: 0; } }
  @keyframes slash { 0% { transform: rotate(-33.4deg) scaleX(0); opacity: 1; } 55% { transform: rotate(-33.4deg) scaleX(1); opacity: 1; } 100% { transform: rotate(-33.4deg) scaleX(1); opacity: 0; } }
  @keyframes shard { to { transform: translate(var(--tx), var(--ty)) rotate(var(--tr)); opacity: 0; } }
  @keyframes frost { 0% { opacity: 0; } 35% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes gR { 0% { transform: none; opacity: .9; } 30% { transform: translate(-14px, 3px); } 60% { transform: translate(-30px, -6px); clip-path: inset(12% 0 40% 0); } 100% { transform: translate(-52px, 8px); clip-path: inset(60% 0 22% 0); opacity: 0; } }
  @keyframes gB { 0% { transform: none; opacity: .9; } 30% { transform: translate(14px, -3px); } 60% { transform: translate(32px, 6px); clip-path: inset(44% 0 10% 0); } 100% { transform: translate(56px, -8px); clip-path: inset(8% 0 70% 0); opacity: 0; } }
  @keyframes gM { 0% { opacity: 1; } 50% { opacity: .8; clip-path: inset(0 0 0 0); } 75% { clip-path: inset(30% 0 30% 0); opacity: .6; } 100% { clip-path: inset(50% 0 50% 0); opacity: 0; } }
  @keyframes boom { 0% { transform: translate(0, 0); } 8% { transform: translate(-7px, 4px); } 16% { transform: translate(8px, -5px); } 24% { transform: translate(-8px, -3px); } 32% { transform: translate(6px, 6px); } 40% { transform: translate(0, 0) scale(1); opacity: 1; } 100% { transform: scale(1.5); opacity: 0; filter: blur(6px); } }
  @keyframes echo { 0%, 40% { transform: translate(9px, 6px); opacity: .5; } 100% { transform: translate(30px, 20px) scale(1.7); opacity: 0; } }
  @keyframes ring { from { transform: scale(.3); opacity: 1; } to { transform: scale(11); opacity: 0; } }
  @keyframes fold { to { transform: perspective(600px) rotateX(82deg) translateY(-50px); opacity: 0; } }
  @keyframes glint { from { background-position: 120% 0; opacity: 1; } to { background-position: -40% 0; opacity: 0; } }
  @keyframes slide { 0% { opacity: 0; transform: translateX(9vw) skewX(-6deg); filter: blur(6px); } 18% { opacity: 1; transform: translateX(1.5vw); filter: blur(0); } 78% { opacity: 1; transform: translateX(-1.5vw); } 100% { opacity: 0; transform: translateX(-7vw) skewX(4deg); filter: blur(5px); } }
  @keyframes snap { 0% { opacity: 0; transform: scale(1.5); } 14% { opacity: 1; transform: scale(.96); } 24% { transform: scale(1); } 76% { opacity: 1; } 100% { opacity: 0; transform: scale(1.04); } }
  @keyframes critin { 0% { opacity: 0; transform: translateX(-40vw) skewX(-14deg) scale(1.15); } 14% { opacity: 1; transform: translateX(-1vw) skewX(-8deg) scale(1); } 70% { opacity: 1; transform: translateX(1.5vw) skewX(-8deg); } 100% { opacity: 0; transform: translateX(44vw) skewX(-14deg) scale(1.1); } }
  @keyframes settle { 0% { opacity: 0; transform: translateY(26px) scale(1.06); filter: blur(8px); } 14% { opacity: 1; transform: none; filter: blur(0); } 86% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes fade { 0%, 12% { opacity: 0; } 28%, 78% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes fadein { from { opacity: 0; } }
  @keyframes tearin { from { opacity: 0; transform: translateY(26px) rotate(-3deg) scale(.96); } }
</style>
