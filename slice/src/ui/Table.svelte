<script lang="ts">
  // Your side of the table. It sits low while you watch, rises on your turn,
  // and pulls all the way up when you want the whole sheet.
  import { ui } from '../app/store.svelte';
  import { pick, drop, playPicked, endTurn, undo, rollCheck, say, cardById, referee } from '../app/game';
  import { sound } from '../app/audio';
  import type { CardView, Tab } from '../game/types';

  let { tableH, mode, w }: { tableH: number; mode: string; w: number } = $props();
  const v = $derived(ui.view!);
  const hero = $derived(v.hero);
  const TABS: { id: Tab; label: string }[] = [{ id: 'ready', label: 'Ready' }, { id: 'attacks', label: 'Attacks' }, { id: 'spells', label: 'Spells' }, { id: 'bonus', label: 'Bonus' }, { id: 'reactions', label: 'Reactions' }, { id: 'items', label: 'Items' }, { id: 'moves', label: 'Moves' }];
  const count = (t: Tab) => v.cards.filter((c) => c.tabs.includes(t)).length;
  const hand = $derived(v.cards.filter((c) => c.tabs.includes(ui.tab)));
  const armed = $derived(v.cards.filter((c) => c.cost === 'reaction'));
  const picked = $derived(cardById(ui.picked));
  const pickedIndex = $derived(picked ? hand.findIndex((c) => c.id === picked.id) : -1);
  const handW = $derived(Math.max(420, w - 316 - 250));
  const CW = 138, CH = 206;
  const stepPx = $derived(Math.min(124, (handW - CW - (ui.tab === 'ready' ? 140 : 0)) / Math.max(1, hand.length - 1)));
  const rot = (i: number, n: number) => (n <= 1 ? 0 : ((i / (n - 1)) * 2 - 1) * 3.2);
  const colour = (c: CardView) => (c.cost === 'action' ? 'var(--red)' : c.cost === 'bonus' ? 'var(--brass)' : c.cost === 'reaction' ? 'var(--teal)' : 'var(--cream)');
  const topSkills = $derived([...hero.skills].sort((a, b) => b.bonus - a.bonus).slice(0, 4));
  const sg = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
  let sayText = $state('');
  let sayEl = $state<HTMLInputElement | null>(null);
  $effect(() => { if (ui.saying && sayEl) sayEl.focus(); });
  function setTab(t: Tab) { if (ui.tab === t) return; ui.tab = t; drop(); sound.play('ui.tab'); }
  function toggleSheet() { ui.sheetOpen = !ui.sheetOpen; sound.play(ui.sheetOpen ? 'ui.open' : 'ui.close'); }
  function submitSay() { const t = sayText.trim(); if (!t) { ui.saying = false; return; } say(t); sayText = ''; ui.saying = false; }
  const liftLeft = $derived(Math.max(300, Math.min(w - 250 - 190, 316 + Math.max(0, pickedIndex) * stepPx - 19)));
  const targetName = $derived(ui.hoverTarget && v.figures[ui.hoverTarget] ? (v.figures[ui.hoverTarget].isHero ? 'yourself' : v.figures[ui.hoverTarget].short) : '');
  // drag a card out of the hand and let go on a target (a plain click still lifts it)
  let press: { id: string; x: number; y: number; moved: boolean } | null = null;
  let dragged = false;
  function cardDown(e: PointerEvent, c: CardView) {
    if (e.button !== 0 || !c.enabled || v.phase !== 'player') return;
    press = { id: c.id, x: e.clientX, y: e.clientY, moved: false };
    window.addEventListener('pointermove', cardMove); window.addEventListener('pointerup', cardUp, { once: true });
  }
  function cardMove(e: PointerEvent) {
    if (!press) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) { press.moved = true; dragged = true; if (ui.picked !== press.id) pick(press.id); }
    if (press.moved) { const last = ui.drag; ui.drag = { x: e.clientX, y: e.clientY, vx: last ? (e.clientX - last.x) * 0.4 + last.vx * 0.6 : 0 }; }
  }
  function cardUp() {
    window.removeEventListener('pointermove', cardMove);
    const p = press, d = ui.drag; press = null; ui.drag = null;
    setTimeout(() => { dragged = false; }, 0);
    if (!p?.moved || !d) return;
    const c = cardById(ui.picked); if (!c) return;
    if (c.needsTarget) { const t = ui.hoverTarget; if (t && c.targets[t]?.legal) playPicked(t); else if (d.y > ui.tableTop + 30) drop(); }
    else if (d.y > ui.tableTop + 30) drop();
    else if (!c.options) playPicked();
  }
  function cardClick(c: CardView) { if (dragged) return; pick(c.id); }
  // a card in the hand leans toward the pointer, and a sheen slides across it
  function tilt(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement; const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(nx * 14).toFixed(1)}deg`); el.style.setProperty('--rx', `${(-ny * 10).toFixed(1)}deg`); el.style.setProperty('--sx', `${((nx + 0.5) * 100).toFixed(0)}%`);
  }
  function untilt(e: PointerEvent) { const el = e.currentTarget as HTMLElement; el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); }
  const SHEET_TABS = ['sheet', 'spells', 'inventory', 'features', 'journal'] as const;
</script>

<div class="table" style:height="{tableH}px" class:low={mode === 'low'} class:turn={mode === 'turn'} class:sheet={mode === 'sheet'}>
  <div class="glow"><img alt="" src="./art/bg/{v.heroZone.includes('balcony') ? 'balcony' : 'tavern'}_s.jpg" draggable="false" /></div>
  <svg class="edge" viewBox="0 0 1440 16" preserveAspectRatio="none"><path d="M0 16V7l18-3 22 4 30-5 26 5 34-4 22 3 40-5 28 6 30-4 44 3 20-4 36 5 30-3 26 4 40-6 24 5 34-3 30 4 22-5 38 4 28-2 32 5 26-6 36 4 30-3 24 5 40-4 22 3 34-5 28 6 30-4 26 3 38-5 22 4 30-2 34 4 24-5 28 4 36-3 20 4 30-5 36 5V16Z" /></svg>
  <button class="handle" aria-label="Pull the table up or down" onclick={toggleSheet}><i></i></button>

  <!-- who you are -->
  <div class="id">
    <div class="paper" class:hurt={hero.hp <= hero.maxHp / 2}>
    <span class="f name">{hero.name}</span>
    <div class="hpac">
      <span class="a hp" class:hurt={hero.hp <= hero.maxHp / 2}>{hero.hp}</span><span class="a max">/ {hero.maxHp}</span><span class="lab">HP</span>
      {#if hero.tempHp}<span class="a temp">+{hero.tempHp}</span>{/if}
      <svg class="sh" width="18" height="21" viewBox="0 0 18 21"><path d="M9 1 16.5 3.6V10c0 4.6-3.2 8-7.5 9.800C4.700 18 1.500 14.600 1.500 10V3.600Z" fill="none" stroke="var(--brass)" stroke-width="1.3" /></svg>
      <span class="a ac">{hero.ac}</span><span class="lab">AC</span>
    </div>
    <span class="hpbar"><span style:width="{(hero.hp / hero.maxHp) * 100}%" class:hurt={hero.hp <= hero.maxHp / 2}></span></span>
    <div class="states">
      {#each hero.states.slice(0, 4) as s}<span class="sm st {s.tone}"><i></i>{s.label}</span>{/each}
      {#if hero.concentration}<span class="sm st info"><i></i>Holding {hero.concentration}</span>{/if}
    </div>
    {#if mode !== 'low'}
      <div class="pools">
        {#each hero.pools.slice(0, 5) as p}
          <span class="sm pool" title="{p.name}: {p.cur} of {p.max}">{p.name}&nbsp;{#each Array(p.max) as _, i}<i class={p.shape} class:spent={i >= p.cur}></i>{/each}</span>
        {/each}
      </div>
    {/if}
    </div>
    {#if mode === 'turn'}
      <div class="btns">
        {#if v.phase === 'deathsave'}
          <button class="end big" onclick={() => referee.rollDeathSave()}><span class="lab">Roll death save</span></button>
        {:else}
          <button class="end" class:ready={hero.economy.action && v.phase === 'player'} disabled={v.phase !== 'player'} onclick={endTurn}><span class="lab">End turn</span><span class="lab k">N</span></button>
          <button class="undo" disabled={!v.canUndo} onclick={undo} title="Take back your last action"><span class="lab">Undo</span><span class="lab k">Z</span></button>
        {/if}
      </div>
    {/if}
  </div>

  {#if mode === 'turn'}
    <!-- what you have left this turn -->
    <div class="econ">
      <span class="sm e" class:spent={hero.economy.action}><i class="dot r"></i>Action</span>
      <span class="sm e" class:spent={hero.economy.bonus}><i class="tri"></i>Bonus</span>
      <span class="sm e" class:spent={hero.economy.reaction}><i class="dia t"></i>Reaction</span>
      <span class="sm e" class:spent={hero.move.walk <= 0}>Move <b>{hero.move.walk} ft</b></span>
      {#if hero.move.fly}<span class="sm e dimmed">can fly</span>{/if}
    </div>
    <div class="tabs">
      {#each TABS as t}
        <button class="sm tab" class:on={ui.tab === t.id} onclick={() => setTab(t.id)}>{t.label} <span>{count(t.id)}</span></button>
      {/each}
    </div>
    <div class="hand" style:width="{handW}px">
      {#each hand as c, i (c.id)}
        {@const isPicked = ui.picked === c.id}
        <button class="card" class:off={!c.enabled} class:gone={isPicked} style:left="{i * stepPx}px" style:--rot="{rot(i, hand.length)}deg" style:--dy="{Math.abs(rot(i, hand.length)) * 2.2}px" style:z-index={10 + i}
          onmouseenter={() => { ui.hoverCard = c.id; sound.play('ui.hover'); }} onmouseleave={() => { if (ui.hoverCard === c.id) ui.hoverCard = null; }} onpointerdown={(e) => cardDown(e, c)} onpointermove={tilt} onpointerleave={untilt} onclick={() => cardClick(c)} title={c.enabled ? '' : c.disabledReason}>
          <span class="in">
            <img alt="" src="./art/card/{c.art === 'opportunity' ? 'booming' : c.art}.webp" draggable="false" />
            <span class="shade"></span><span class="bar" style:background={colour(c)}></span>
            <span class="txt">
              {#if c.big}<span class="a big">{c.big}<span class="lab">{c.small}</span></span>{/if}
              <span class="f nm">{c.name}</span>
              <span class="lab note">{c.note}</span>
            </span>
            {#if c.hotkey && ui.tab === 'ready'}<span class="lab key">{c.hotkey}</span>{/if}
            {#if c.uses}<span class="lab uses">{c.uses.cur} {c.uses.label}</span>{/if}
          </span>
        </button>
      {/each}
      {#if ui.tab === 'ready'}
        <div class="saycard" style:left="{Math.max(0, hand.length - 1) * stepPx + CW + 16}px">
          {#if ui.saying}
            <input bind:this={sayEl} bind:value={sayText} class="f" placeholder="I swing from the chandelier…" maxlength="120" onkeydown={(e) => { if (e.key === 'Enter') submitSay(); if (e.key === 'Escape') { ui.saying = false; } }} onblur={() => { if (!sayText.trim()) ui.saying = false; }} />
            <button class="lab go" onclick={submitSay}>Say it</button>
          {:else}
            <button class="open" disabled={v.phase !== 'player'} onclick={() => { ui.saying = true; drop(); sound.play('ui.open'); }}>
              <span class="f">Say what you do…</span><span class="lab">The DM calls the roll</span>
            </button>
          {/if}
        </div>
      {/if}
      {#if !hand.length}<span class="f empty">Nothing here right now.</span>{/if}
    </div>

    <!-- the card you are holding -->
    {#if picked}
      <div class="lift" class:drag={!!ui.drag} style:left="{ui.drag ? ui.drag.x - 95 : liftLeft}px" style:bottom="{ui.drag ? Math.max(0, tableH + ui.tableTop - ui.drag.y - 34) : tableH + 6}px" style:--tilt="{ui.drag ? Math.max(-14, Math.min(14, ui.drag.vx * 0.9)) : 0}deg">
        <div class="lcard" class:off={!picked.enabled}>
          <span class="in">
            <img alt="" src="./art/card/{picked.art === 'opportunity' ? 'booming' : picked.art}.webp" draggable="false" />
            <span class="shade"></span><span class="shade2"></span><span class="bar" style:background={colour(picked)}></span>
            <span class="txt">
              {#if picked.big}<span class="a big">{picked.big}<span class="lab">{picked.small}</span></span>{/if}
              <span class="f nm">{picked.name}</span>
            </span>
            <span class="detail">
              <span class="lab" style:color="var(--brass)">{picked.note}</span>
              {#each picked.detail as d}<span class="f d">{d}</span>{/each}
              {#if !picked.enabled}
                <span class="sm why">{picked.disabledReason}</span>
              {:else if picked.needsTarget}
                <span class="sm vs">{targetName ? `on ${targetName}` : 'Choose who'}</span>
              {:else if picked.options}
                <span class="optrow">{#each picked.options as o}<button class="lab optb" onclick={() => playPicked(null, o)}>{o}</button>{/each}</span>
              {:else}
                <button class="lab playb" onclick={() => playPicked()}>Play<span class="k">Enter</span></button>
              {/if}
            </span>
          </span>
        </div>
        <button class="lab back" onclick={drop}>Put it back<span class="k">Esc</span></button>
      </div>
    {/if}
  {/if}

  {#if mode === 'low'}
    <div class="armed">
      <span class="lab hd">{v.phase === 'victory' || v.phase === 'defeat' ? 'The fight is over' : 'Not your turn · armed if triggered'}</span>
      <div class="arow">
        {#each armed as c (c.id)}
          {@const live = !hero.economy.reaction && !/No charges|spent/.test(c.disabledReason)}
          <div class="acard" class:off={!live} title={c.disabledReason}>
            <img alt="" src="./art/card/{c.art === 'opportunity' ? 'booming' : c.art}.webp" draggable="false" />
            <span class="shade"></span><span class="bar"></span>
            <span class="txt">{#if c.big}<span class="a big">{c.big}<span class="lab">{c.small}</span></span>{/if}<span class="f nm">{c.name}</span><span class="lab note">{c.note.replace('Reaction · ', '')}</span></span>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  {#if mode !== 'sheet'}
    <!-- roll from here: any check or save, any time -->
    <div class="rolls" class:wide={mode === 'low'}>
      <span class="lab hd">Roll from here</span>
      <div class="abil">
        {#each hero.abilities as a}
          <div>
            <span class="lab k">{a.key}</span>
            <button class="a mod" onclick={() => rollCheck('ability', a.key)} title="{a.key} check">{sg(a.mod)}</button>
            <button class="sm sv" class:prof={a.proficient} onclick={() => rollCheck('save', a.key)} title="{a.key} saving throw">save {sg(a.save)}</button>
          </div>
        {/each}
      </div>
      {#if mode === 'turn'}
        <div class="skills">
          {#each topSkills as s}
            <button class="sk" onclick={() => rollCheck('skill', s.key)}><i></i><span class="f">{s.name}</span><span class="dots"></span><span class="a">{sg(s.bonus)}</span></button>
          {/each}
        </div>
      {/if}
      <button class="sm link" onclick={toggleSheet}>Pull up the full sheet</button>
    </div>
  {/if}

  {#if mode === 'sheet'}
    <div class="sheetwrap">
      <div class="stabs">
        {#each SHEET_TABS as t}<button class="sm tab" class:on={ui.sheetTab === t} onclick={() => { ui.sheetTab = t; sound.play('ui.tab'); }}>{t[0].toUpperCase() + t.slice(1)}</button>{/each}
        <button class="lab lower" onclick={toggleSheet}>Lower the table<span class="k">C</span></button>
      </div>
      <div class="scontent">
        {#if ui.sheetTab === 'sheet'}
          <div class="col">
            <span class="sm cl">{hero.classLine}</span>
            <span class="lab sec">Abilities</span>
            <div class="abil big">
              {#each hero.abilities as a}
                <div><span class="lab k">{a.key}</span><button class="a mod" onclick={() => rollCheck('ability', a.key)}>{sg(a.mod)}</button><button class="sm sv" class:prof={a.proficient} onclick={() => rollCheck('save', a.key)}>save {sg(a.save)}</button></div>
              {/each}
            </div>
            <span class="lab sec">Passives and magic</span>
            {#each [['Passive Perception', hero.passives.perception], ['Passive Insight', hero.passives.insight], ['Passive Investigation', hero.passives.investigation], ['Spell save DC', hero.spellDc], ['Spell attack', sg(hero.spellAttack)], ['Initiative', sg(hero.initiative)]] as [k, val]}
              <div class="kv"><span class="f">{k}</span><span class="dots"></span><span class="a">{val}</span></div>
            {/each}
          </div>
          <div class="col wide2">
            <span class="lab sec">Skills · click to roll</span>
            <div class="sgrid">
              {#each hero.skills as s}
                <button class="sk" onclick={() => rollCheck('skill', s.key)}><i class:hollow={s.rank === 0} class:dbl={s.rank >= 2}></i><span class="f">{s.name}</span><span class="dots"></span><span class="a">{sg(s.bonus)}</span></button>
              {/each}
            </div>
          </div>
          <div class="col">
            <span class="lab sec">Pools</span>
            {#each hero.pools as p}<div class="kv"><span class="f">{p.name}</span><span class="dots"></span><span class="pips">{#each Array(p.max) as _, i}<i class={p.shape} class:spent={i >= p.cur}></i>{/each}</span></div>{/each}
            <span class="lab sec">Senses and defences</span>
            <span class="f para">{[hero.speedText, ...hero.senses].join(' · ')}</span>
            <span class="f para">{hero.resistances.join(' · ') || 'No resistances'}</span>
          </div>
        {:else if ui.sheetTab === 'spells'}
          <div class="list">
            {#each hero.spells as s}
              <div class="li"><span class="lab lv">{s.level === 0 ? 'Cantrip' : `Level ${s.level}`}</span><span class="f t">{s.name}</span><span class="sm m">{s.meta}</span><span class="f d">{s.detail}</span>{#if s.sources.length}<span class="sm src">{s.sources.join(' · ')}</span>{/if}</div>
            {/each}
          </div>
        {:else if ui.sheetTab === 'inventory'}
          <div class="list two">
            {#each hero.items as it}
              <div class="li"><span class="f t">{it.name}{it.qty > 1 ? ` × ${it.qty}` : ''}</span>{#if it.note}<span class="f d">{it.note}</span>{/if}{#if it.usable}<span class="sm src">In the Items tab of your hand</span>{/if}</div>
            {/each}
            {#if hero.coins}<div class="li"><span class="f t">Coins</span><span class="f d">{hero.coins}</span></div>{/if}
          </div>
        {:else if ui.sheetTab === 'features'}
          <div class="list two">
            {#each hero.features as g}
              <div class="grp"><span class="lab sec">{g.group}</span>{#each g.items as f}<div class="li"><span class="f t">{f.name}</span>{#if f.text}<span class="f d">{f.text}</span>{/if}</div>{/each}</div>
            {/each}
          </div>
        {:else}
          <div class="list two">
            <div class="grp"><span class="lab sec">Who you are</span>
              <div class="li"><span class="f t">{hero.identity.race} · {hero.identity.background}</span><span class="f d">{hero.identity.alignment} · {hero.identity.details}</span></div>
              {#each hero.identity.roleplay as r}<div class="li"><span class="f d">{r}</span></div>{/each}
            </div>
            <div class="grp"><span class="lab sec">Tonight so far</span>
              {#each v.log.slice(-9).reverse() as l}<div class="li"><span class="f d"><b>{l.who}</b> {l.text}</span></div>{/each}
            </div>
          </div>
        {/if}
      </div>
      <div class="reach">
        <span class="lab hd">Your hand stays in reach</span>
        <div class="rrow">
          {#each v.cards.filter((c) => c.tabs.includes('ready')) as c (c.id)}
            <button class="rc" class:off={!c.enabled} onclick={() => { ui.sheetOpen = false; ui.tab = 'ready'; pick(c.id); }} title={c.disabledReason}><span class="f">{c.name}</span>{#if c.big}<span class="a">{c.big}</span>{/if}</button>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .table { position: absolute; left: 0; right: 0; bottom: 0; z-index: 35; transition: height .55s cubic-bezier(.2,.85,.25,1); }
  .glow { position: absolute; inset: 0; overflow: hidden; background: #0e080a; }
  .glow img { position: absolute; left: -6%; top: -30%; width: 112%; height: 190%; transform: scaleY(-1); filter: blur(30px) brightness(.5) saturate(1.2); opacity: .62; }
  .glow::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(14,8,10,.48), rgba(14,8,10,.84) 62%, rgba(10,6,8,.96)); }
  .edge { position: absolute; left: 0; right: 0; top: -14px; width: 100%; height: 16px; fill: #150c10; filter: drop-shadow(0 -1.5px 0 rgba(217,205,178,.42)); }
  .handle { position: absolute; left: 50%; top: 4px; width: 120px; height: 24px; margin-left: -60px; display: grid; place-items: center; z-index: 5; }
  .handle i { width: 68px; height: 3px; border-radius: 2px; background: rgba(239,230,210,.45); transition: background .15s, width .15s; } .handle:hover i { background: var(--brass); width: 84px; }
  .k { opacity: .55; margin-left: 10px; }

  .id { position: absolute; left: 40px; top: 30px; width: 240px; display: flex; flex-direction: column; }
  .name { font-size: 21px; font-weight: 600; line-height: 1.2; }
  .hpac { display: flex; align-items: baseline; gap: 8px; margin-top: 4px; }
  .hp { font-size: 48px; font-weight: 700; line-height: 1; transition: color .3s; } .hp.hurt { color: var(--red); } .max { font-size: 19px; font-weight: 500; color: var(--mute); } .hpac .lab { color: var(--mute); }
  .temp { font-size: 17px; color: var(--teal); font-weight: 700; } .sh { align-self: center; margin-left: 12px; } .ac { font-size: 30px; font-weight: 700; line-height: 1; }
  .hpbar { width: 236px; height: 4px; background: rgba(239,230,210,.2); margin-top: 7px; } .hpbar span { display: block; height: 4px; background: var(--cream); transition: width .5s cubic-bezier(.2,.8,.2,1), background .3s; } .hpbar span.hurt { background: var(--red); }
  .states { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 10px; min-height: 16px; }
  .st { display: flex; align-items: center; gap: 6px; } .st i { width: 7px; height: 7px; transform: rotate(45deg); background: var(--teal); } .st.info i { background: var(--brass); } .st.bad i { background: var(--red); } .st.bad { color: var(--red); }
  .pools { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 9px; } .pool { display: flex; align-items: center; gap: 3px; color: var(--mute); }
  i.dot, i.diamond { display: inline-block; width: 7px; height: 7px; background: var(--cream); } i.dot { border-radius: 50%; } i.diamond { transform: rotate(45deg) scale(.86); } i.spent { background: transparent; box-shadow: inset 0 0 0 1px rgba(239,230,210,.45); }
  .btns { display: flex; gap: 8px; margin-top: 16px; }
  .end, .undo { height: 44px; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(208,168,92,.8); transition: background .15s, opacity .2s, transform .12s; }
  .end { flex: 1; } .undo { width: 84px; border-color: rgba(239,230,210,.3); } .end.big { background: rgba(226,83,91,.2); border-color: var(--red); }
  .end:hover:not(:disabled), .undo:hover:not(:disabled) { background: rgba(208,168,92,.16); } .end:active:not(:disabled) { transform: scale(.98); } .end:disabled, .undo:disabled { opacity: .35; }

  .econ { position: absolute; left: 316px; top: 32px; display: flex; gap: 20px; align-items: center; }
  .e { display: flex; align-items: center; gap: 6px; transition: opacity .3s; } .e.spent { opacity: .38; text-decoration: line-through; text-decoration-color: rgba(239,230,210,.7); } .e.dimmed { color: var(--mute); }
  i.r { width: 9px; height: 9px; border-radius: 50%; background: var(--red); } i.tri { width: 0; height: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-bottom: 9px solid var(--brass); } i.dia { width: 8px; height: 8px; transform: rotate(45deg); } i.t { background: var(--teal); }
  .tabs { position: absolute; left: 316px; top: 62px; display: flex; gap: 22px; align-items: baseline; }
  .tab { color: var(--cream); padding-bottom: 3px; border-bottom: 1px solid transparent; transition: color .15s, border-color .15s; } .tab span { color: var(--mute); } .tab:hover { color: var(--gold); } .tab.on { font-weight: 600; border-bottom-color: var(--brass); }

  .hand { position: absolute; left: 316px; top: 104px; height: 240px; }
  .card { position: absolute; top: var(--dy); width: 138px; height: 206px; padding: 4px; border-radius: 6px; background: var(--paper); box-shadow: 0 10px 22px rgba(0,0,0,.55); transform: rotate(var(--rot)); transform-origin: 50% 100%; transition: transform .2s cubic-bezier(.2,.9,.25,1.2), box-shadow .2s, opacity .2s, filter .2s; animation: deal .45s cubic-bezier(.2,.9,.25,1.15) both; }
  .card:hover { transform: rotate(0deg) translateY(-22px) scale(1.06); box-shadow: 0 22px 36px rgba(0,0,0,.65); z-index: 60 !important; }
  .card:active { transform: rotate(0deg) translateY(-14px) scale(1.02); }
  .card.off { filter: saturate(.3) brightness(.6); } .card.off:hover { transform: rotate(0deg) translateY(-10px); }
  .card.gone { opacity: .12; pointer-events: none; }
  .in { position: relative; display: block; width: 100%; height: 100%; border-radius: 3px; overflow: hidden; background: #150d10; }
  .in img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(12,7,9,.84), rgba(12,7,9,.34) 38%, rgba(12,7,9,0) 56%); }
  .shade2 { position: absolute; left: 0; right: 0; bottom: 0; height: 62%; background: linear-gradient(0deg, rgba(12,7,9,.95) 62%, rgba(12,7,9,0)); }
  .bar { position: absolute; left: 0; right: 0; top: 0; height: 5px; }
  .txt { position: absolute; left: 11px; right: 8px; top: 14px; display: flex; flex-direction: column; gap: 5px; text-shadow: 0 1px 8px rgba(8,5,6,.9); }
  .big { font-size: 30px; font-weight: 700; line-height: 1; white-space: nowrap; } .big .lab { font-size: 10px; margin-left: 6px; letter-spacing: .12em; }
  .nm { font-size: 15px; font-weight: 600; line-height: 1.15; } .note { font-size: 9.5px !important; letter-spacing: .1em !important; line-height: 1.35 !important; opacity: .85; }
  .key { position: absolute; right: 9px; bottom: 8px; font-size: 10px !important; opacity: .7; } .uses { position: absolute; left: 11px; bottom: 8px; font-size: 9px !important; color: var(--gold); }
  .empty { position: absolute; left: 0; top: 60px; font-style: italic; color: var(--mute); }
  .saycard { position: absolute; top: 12px; width: 130px; height: 196px; border: 1px dashed rgba(208,168,92,.75); border-radius: 6px; transform: rotate(4deg); transform-origin: 50% 100%; background: rgba(239,230,210,.04); transition: transform .2s, background .2s, width .25s; }
  .saycard:hover, .saycard:focus-within { transform: rotate(0) translateY(-8px); background: rgba(239,230,210,.08); } .saycard:focus-within { width: 250px; z-index: 70; background: rgba(18,11,14,.96); }
  .saycard .open { width: 100%; height: 100%; padding: 14px 12px; display: flex; flex-direction: column; gap: 8px; } .saycard .open:disabled { opacity: .4; }
  .saycard .open .f { font-size: 15px; font-weight: 600; font-style: italic; line-height: 1.2; } .saycard .open .lab { font-size: 9.5px !important; color: var(--brass); letter-spacing: .1em !important; }
  .saycard input { width: calc(100% - 24px); margin: 14px 12px 0; background: none; border: 0; border-bottom: 1px solid var(--brass); color: var(--cream); font-size: 15px; font-style: italic; padding: 4px 0; outline: none; user-select: text; -webkit-user-select: text; }
  .saycard .go { margin: 12px; color: var(--brass); }

  .lift.drag { pointer-events: none; animation: none; transition: none; } .lift.drag .lcard { transform: scale(.5) rotate(var(--tilt)); transform-origin: 50% 100%; transition: transform .12s; box-shadow: 0 30px 50px rgba(0,0,0,.6); } .lift.drag .back, .lift.drag .detail { opacity: 0; }
  .lift { position: absolute; z-index: 50; display: flex; flex-direction: column-reverse; align-items: center; gap: 8px; animation: lift .28s cubic-bezier(.2,.9,.25,1.25) both; }
  .lcard { width: 176px; height: 262px; padding: 4px; border-radius: 6px; background: var(--paper); box-shadow: 0 24px 44px rgba(0,0,0,.7); transform: rotate(-2deg); } .lcard.off { filter: saturate(.4) brightness(.75); }
  .lcard .big { font-size: 34px; } .lcard .nm { font-size: 16px; }
  .detail { position: absolute; left: 13px; right: 10px; bottom: 12px; display: flex; flex-direction: column; gap: 5px; }
  .detail .lab { font-size: 10px !important; } .detail .d { font-size: 13px; line-height: 1.32; } .detail .vs { color: var(--gold); border-top: 1px solid rgba(239,230,210,.25); padding-top: 5px; margin-top: 2px; } .detail .why { color: var(--red); border-top: 1px solid rgba(239,230,210,.25); padding-top: 5px; }
  .playb, .optb { height: 30px; padding: 0 12px; border: 1px solid var(--brass); display: inline-flex; align-items: center; color: var(--cream); transition: background .15s; margin-top: 2px; } .playb:hover, .optb:hover { background: rgba(208,168,92,.28); }
  .optrow { display: flex; flex-wrap: wrap; gap: 5px; } .optb { padding: 0 8px; font-size: 10px !important; }
  .back { color: var(--mute); text-shadow: 0 1px 6px #000; } .back:hover { color: var(--cream); }

  .armed { position: absolute; left: 318px; top: 34px; } .hd { color: var(--brass); }
  .arow { display: flex; gap: 12px; margin-top: 12px; }
  .acard { position: relative; width: 164px; height: 150px; padding: 0; border-radius: 6px; overflow: hidden; outline: 4px solid var(--paper); outline-offset: -4px; background: #150d10; box-shadow: 0 10px 22px rgba(0,0,0,.55); transition: filter .3s, transform .2s; } .acard:hover { transform: translateY(-10px); }
  .acard img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .acard .bar { background: var(--teal); top: 4px; left: 4px; right: 4px; } .acard .txt { top: 18px; left: 14px; } .acard .big { font-size: 26px; } .acard.off { filter: saturate(.2) brightness(.5); }

  .rolls { position: absolute; right: 30px; top: 32px; width: 196px; } .rolls.wide { width: 372px; top: 34px; }
  .abil { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px 10px; margin-top: 10px; } .wide .abil { grid-template-columns: repeat(6, 1fr); }
  .abil div { display: flex; flex-direction: column; align-items: flex-start; } .abil .k { font-size: 9.5px !important; color: var(--mute); margin: 0; opacity: 1; }
  .mod { font-size: 23px; font-weight: 700; line-height: 1.05; transition: color .12s, transform .12s; } .mod:hover { color: var(--gold); transform: translateY(-2px); }
  .sv { font-size: 11px; color: var(--mute); transition: color .12s; } .sv.prof { color: var(--brass); } .sv:hover { color: var(--cream); }
  .skills { margin-top: 12px; display: flex; flex-direction: column; gap: 4px; }
  .sk { display: flex; align-items: center; gap: 7px; width: 100%; transition: color .12s, transform .12s; } .sk:hover { color: var(--gold); transform: translateX(3px); }
  .sk i { width: 6px; height: 6px; flex: none; transform: rotate(45deg); background: var(--brass); } .sk i.hollow { background: none; box-shadow: inset 0 0 0 1px rgba(239,230,210,.5); } .sk i.dbl { box-shadow: 0 0 0 2px #150c10, 0 0 0 3px var(--brass); }
  .sk .f { font-size: 13.5px; } .sk .a { font-size: 14px; font-weight: 700; } .dots { flex: 1; border-bottom: 1px dotted rgba(239,230,210,.3); transform: translateY(-3px); }
  .link { margin-top: 11px; font-size: 12px; color: var(--brass); border-bottom: 1px solid rgba(208,168,92,.5); padding-bottom: 2px; } .link:hover { color: var(--gold); }

  .sheetwrap { position: absolute; left: 300px; right: 30px; top: 30px; bottom: 16px; display: flex; flex-direction: column; animation: sheetin .4s .15s both; }
  .stabs { display: flex; gap: 24px; align-items: baseline; border-bottom: 1px solid rgba(239,230,210,.2); padding-bottom: 8px; } .lower { margin-left: auto; color: var(--mute); } .lower:hover { color: var(--cream); }
  .scontent { flex: 1; overflow-y: auto; display: flex; gap: 44px; padding: 16px 8px 8px 0; min-height: 0; }
  .col { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 6px; } .col.wide2 { flex: 1.5; }
  .cl { color: var(--mute); } .sec { color: var(--red); margin-top: 10px; padding-bottom: 5px; border-bottom: 1px solid rgba(239,230,210,.16); display: block; }
  .abil.big .mod { font-size: 30px; }
  .kv { display: flex; align-items: center; gap: 8px; } .kv .f { font-size: 14px; } .kv .a { font-size: 15px; font-weight: 700; } .pips { display: flex; gap: 3px; }
  .sgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 30px; margin-top: 4px; }
  .para { font-size: 13.5px; color: var(--mute); line-height: 1.4; }
  .list { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 34px; align-content: start; } .list.two { grid-template-columns: repeat(2, 1fr); }
  .li { display: flex; flex-direction: column; gap: 2px; padding-bottom: 8px; border-bottom: 1px solid rgba(239,230,210,.1); } .li .t { font-size: 15px; font-weight: 600; } .li .d { font-size: 13px; color: var(--mute); line-height: 1.38; } .li .m { color: var(--brass); font-size: 11.5px; } .li .src { color: var(--teal); font-size: 11px; } .lv { font-size: 9px !important; color: var(--mute); }
  .grp { display: flex; flex-direction: column; gap: 8px; }
  .reach { border-top: 1px solid rgba(239,230,210,.16); padding-top: 10px; } .rrow { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .rc { height: 34px; padding: 0 12px; display: flex; align-items: center; gap: 10px; border: 1px solid rgba(239,230,210,.75); border-radius: 4px; transition: background .15s; } .rc:hover { background: rgba(239,230,210,.1); } .rc.off { opacity: .45; } .rc .f { font-size: 14px; font-weight: 600; } .rc .a { font-size: 15px; font-weight: 700; }

  @keyframes deal { from { opacity: 0; transform: translateY(70px) rotate(calc(var(--rot) * 2.5)); } }
  @keyframes lift { from { opacity: 0; transform: translateY(90px) scale(.8) rotate(5deg); } }
  @keyframes sheetin { from { opacity: 0; transform: translateY(14px); } }

  /* ---- the table as a thing: dark walnut boards, your own slip of paper, tokens you spend, a brass plate to end the turn */
  .glow { background: #150c0d url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1100' height='360'%3E%3Cfilter id='w' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.004 0.09' numOctaves='4' seed='11'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.34 0 0 0 0 0.17 0 0 0 0 0.13 1.5 0.6 0 0 -0.62'/%3E%3C/filter%3E%3Cfilter id='k' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0015 0.5' numOctaves='2' seed='3'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.02 0 0 0 0 0.01 0 0 0 0 0.01 0 1.6 0 0 -0.55'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' fill='%23180d0e'/%3E%3Crect width='100%25' height='100%25' filter='url(%23w)'/%3E%3Crect width='100%25' height='100%25' filter='url(%23k)'/%3E%3C/svg%3E") 0 0 / 1100px 360px; }
  .glow::before { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(180deg, rgba(0,0,0,0) 0 126px, rgba(0,0,0,.55) 126px 128px, rgba(255,214,170,.05) 128px 129px); }
  .glow img { opacity: .5; mix-blend-mode: screen; filter: blur(34px) brightness(.55) saturate(1.25); }
  .glow::after { background: linear-gradient(180deg, rgba(14,8,10,.18), rgba(14,8,10,.5) 55%, rgba(8,5,6,.82)), radial-gradient(120% 90% at 50% 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,.5)); }

  .paper { position: relative; margin: -14px -16px 0 -18px; padding: 14px 16px 16px 18px; background: #e9dfc8 url('../../public/art/tooth.png') 0 0 / 220px 220px; background-blend-mode: multiply; color: #1b1114; transform: rotate(-1.3deg); transform-origin: 20% 0;
    clip-path: polygon(0 1.5%, 5% 0, 14% 2%, 27% 0, 41% 1.5%, 58% 0, 73% 2%, 88% 0, 100% 1.5%, 99% 16%, 100% 34%, 98.6% 52%, 100% 70%, 99% 86%, 100% 100%, 86% 98.5%, 70% 100%, 52% 98.2%, 36% 100%, 20% 98.6%, 8% 100%, 0 98.5%, 1.2% 80%, 0 60%, 1.4% 40%, 0 20%);
    transition: transform .5s cubic-bezier(.2,.9,.25,1.2); }
  .id { filter: drop-shadow(0 10px 14px rgba(0,0,0,.55)); }
  .paper::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(130% 100% at 0% 0%, rgba(255,255,255,.14), rgba(0,0,0,0) 45%), linear-gradient(180deg, rgba(0,0,0,0) 70%, rgba(60,30,20,.16)); }
  .paper.hurt::before { content: ''; position: absolute; right: -10px; bottom: -14px; width: 120px; height: 90px; pointer-events: none; background: radial-gradient(closest-side, rgba(150,22,34,.5), rgba(150,22,34,.22) 55%, rgba(150,22,34,0)); filter: blur(1.5px); }
  .paper .name { color: #1b1114; } .paper .hp { color: #1b1114; } .paper .hp.hurt { color: #a8202c; } .paper .ac { color: #1b1114; }
  .paper .max, .paper .hpac .lab, .paper .pool { color: #6b5a50; } .paper .temp { color: #1f7a6f; }
  .paper .sh path { stroke: #8a6a2f; }
  .paper .hpbar { background: rgba(27,17,20,.16); } .paper .hpbar span { background: #1b1114; } .paper .hpbar span.hurt { background: #a8202c; }
  .paper .st { color: #2a1b1e; } .paper .st i { background: #1f7a6f; } .paper .st.info i { background: #8a6a2f; } .paper .st.bad, .paper .st.bad i { color: #a8202c; } .paper .st.bad i { background: #a8202c; }
  .paper i.dot, .paper i.diamond { background: #1b1114; } .paper i.spent { background: transparent; box-shadow: inset 0 0 0 1px rgba(27,17,20,.5); }
  .btns { margin-top: 20px; }
  .end { border: 0; color: #1b1114; background: linear-gradient(180deg, #ecd096, #c89f55 55%, #a8843f); box-shadow: 0 3px 0 #6b5123, 0 10px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.5); border-radius: 3px; }
  .end .lab { color: #1b1114; font-weight: 700; } .end .k { opacity: .6; }
  .end:hover:not(:disabled) { background: linear-gradient(180deg, #f6dfab, #d5ad62 55%, #b28d46); }
  .end:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 0 0 #6b5123, 0 4px 8px rgba(0,0,0,.5); }
  .end:disabled { opacity: .4; filter: saturate(.4); }
  .end.ready { animation: endready 1.6s ease-in-out infinite; }
  .undo { border-radius: 3px; background: rgba(0,0,0,.25); }
  @keyframes endready { 50% { box-shadow: 0 3px 0 #6b5123, 0 0 0 5px rgba(226,193,132,.22), 0 10px 20px rgba(226,160,80,.45), inset 0 1px 0 rgba(255,255,255,.5); } }

  /* what you can still spend: three tokens that turn over when used */
  .econ { gap: 22px; top: 28px; } .e { gap: 8px; }
  .econ i.r, .econ i.tri, .econ i.dia { width: 15px; height: 15px; border: 0; transition: transform .45s cubic-bezier(.3,1.4,.4,1), filter .45s; box-shadow: 0 2px 3px rgba(0,0,0,.6); }
  .econ i.r { border-radius: 50%; background: radial-gradient(circle at 34% 30%, #ff9a8f, #c22a38 55%, #6e121c); box-shadow: 0 2px 3px rgba(0,0,0,.6), inset 0 0 0 2px rgba(255,255,255,.12); }
  .econ i.tri { background: linear-gradient(160deg, #f3dba6, #b98f48 60%, #7b5c26); clip-path: polygon(50% 4%, 98% 94%, 2% 94%); box-shadow: none; filter: drop-shadow(0 2px 2px rgba(0,0,0,.6)); }
  .econ i.dia { background: linear-gradient(160deg, #a9e6dc, #3f9c90 60%, #1f5d55); transform: rotate(45deg) scale(.82); }
  .e.spent { opacity: .5; text-decoration: none; }
  .e.spent i.r, .e.spent i.tri { transform: rotateY(180deg) scale(.86); filter: grayscale(1) brightness(.42); }
  .e.spent i.dia { transform: rotate(45deg) rotateY(180deg) scale(.7); filter: grayscale(1) brightness(.42); }

  /* cards lean toward the pointer and catch the light */
  .card:hover { transform: perspective(700px) rotate(0deg) translateY(-24px) scale(1.07) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transition: transform .12s ease-out, box-shadow .2s; }
  .card .in::after { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .25s; background: linear-gradient(105deg, rgba(255,255,255,0) calc(var(--sx, 50%) - 28%), rgba(255,244,220,.34) var(--sx, 50%), rgba(255,255,255,0) calc(var(--sx, 50%) + 28%)); mix-blend-mode: screen; }
  .card:hover .in::after { opacity: 1; }
</style>
