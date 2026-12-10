<script lang="ts">
  // The whole screen is one lit scene. This file only lays a few big words over it, where the scene says they belong.
  import { onMount } from 'svelte';
  import { dash } from '../poc/state.svelte';
  import { init, begin, pick, drop, target, playPicked, endTurn, undo, restart, cardById, table } from './game';
  import type { TargetInfo, FigureView } from '../game/types';
  import { HERO } from '../game/setup';
  import { sound } from '../app/audio';

  let canvas: HTMLCanvasElement;
  let tick = $state(0);
  let now = $state(performance.now());
  let hoverCard = $state<string | null>(null);
  let look = $state('paint'); let turning = $state(false);
  async function changeLook() { if (turning || !table) return; turning = true; sound.play('paint'); const next = look === 'paint' ? 'print' : 'paint'; await new Promise((r) => setTimeout(r, 260)); await table.setLook(next); look = next; setTimeout(() => { turning = false; }, 120); }
  const v = $derived(dash.view);
  const picked = $derived(cardById(dash.picked));
  const targeting = $derived(!!picked && picked.enabled && picked.needsTarget);
  const over = $derived(!!v && (v.phase === 'victory' || v.phase === 'defeat'));
  const hovered = $derived(dash.hoverTarget && v ? v.figures[dash.hoverTarget] ?? null : null);
  const info = $derived<TargetInfo | null>(targeting && picked && dash.hoverTarget ? picked.targets[dash.hoverTarget] ?? null : null);
  const acting = $derived(v && dash.started && !v.isPlayerTurn && v.activeId && !over ? v.figures[v.activeId] ?? null : null);

  const odds = (t: TargetInfo) => (t.dc ? `DC ${t.dc}` : t.odds != null ? `${t.odds}%` : t.oddsRange ? `${t.oddsRange[0]}–${t.oddsRange[1]}%` : t.toHit != null ? `${t.toHit >= 0 ? '+' : ''}${t.toHit}` : '');
  const oddsNote = (t: TargetInfo) => (t.dc ? `${t.saveAbility ?? ''} save` : t.odds != null || t.oddsRange ? 'to hit' : 'to hit, armour unknown');
  const status = (f: FigureView) => (f.reveal === 0 ? 'Not yet seen' : f.dead ? 'Out of the fight' : f.down ? 'Down' : f.tier === 'healthy' ? 'Unhurt' : f.tier === 'hurt' ? 'Hurt' : f.tier === 'bloodied' ? 'Bloodied' : f.tier === 'critical' ? 'Barely standing' : '');
  const acText = (f: FigureView) => (f.ac != null ? `armour ${f.ac}` : f.acRange ? `armour ${f.acRange[0]} to ${f.acRange[1]}` : 'armour unknown');
  const at = (kind: 'fig' | 'cloth' | 'dice' | 'card' | 'offer', id: string, _t: number) => table?.screenOf(kind, id) ?? { x: -999, y: -999 };

  function onKey(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if (k === 'escape') { drop(); return; }
    if (!v || !dash.started) { if (k === 'enter' && dash.loaded) begin(); return; }
    if (k === 'n') endTurn();
    if (k === 'z') undo();
    if (k === 'enter' && picked && !picked.needsTarget && !picked.options) playPicked();
    const hot = v.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready'));
    if (hot) pick(hot.id);
  }

  onMount(() => {
    let alive = true;
    void init(canvas).then(() => {
      if (!table) return;
      table.hooks = {
        pickCard: (id) => { const c = cardById(id); if (dash.picked === id && c && c.enabled && !c.needsTarget && !c.options) playPicked(); else pick(id); },
        target: (id) => target(id),
        endTurn: () => endTurn(),
        undo: () => undo(),
        hover: (kind, id) => { hoverCard = kind === 'card' ? id : null; const f = kind === 'fig' ? id : null; if (f !== dash.hoverTarget) { dash.hoverTarget = f; if (f && cardById(dash.picked)?.targets[f]?.legal) sound.play('ui.hover'); } if (kind === 'card') sound.play('ui.hover', { gain: 0.5 }); },
        nothing: () => drop(),
        offer: (id) => { table?.takeOffer(id); if (dash.reaction) dash.answerReaction(id); else if (dash.choice) dash.answerChoice(id); },
      };
    });
    const loop = () => { if (!alive) return; tick++; if (dash.reaction) now = performance.now(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const rs = () => table?.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', rs);
    return () => { alive = false; window.removeEventListener('resize', rs); table?.dispose(); };
  });
  $effect(() => {
    const r = dash.reaction, c = dash.choice; void dash.loaded; if (!table) return;
    if (r) table.setOffer(r.options.map((o) => ({ id: o.id, name: o.name, big: o.big, el: 'ward' as const, enabled: o.enabled })));
    else if (c) table.setOffer(c.options.map((o) => ({ id: o.id, name: o.label, big: '', el: o.tone === 'good' ? ('ward' as const) : ('plain' as const), enabled: true })));
    else table.setOffer(null);
  });
  $effect(() => { const view = dash.view, p = dash.picked; void dash.hoverTarget; void dash.loaded; if (view && table) table.setView(view, p); });
</script>

<svelte:window onkeydown={onKey} />

<div class="root" class:held={!!dash.reaction} class:print={look === 'print'}>
  <canvas bind:this={canvas} onpointermove={(e) => table?.pointerMove(e.clientX, e.clientY)} onclick={() => { if (dash.started) table?.click(); }}></canvas>
  <div class="vig"></div>

  {#if dash.started && !over}<button class="look" onclick={changeLook}>{look === 'paint' ? 'Same table, printed' : 'Same table, painted'}</button>{/if}
  <div class="turn" class:on={turning}></div>

  {#if dash.loadError}<div class="cover"><p class="say">{dash.loadError}</p></div>{/if}

  {#if v && dash.started}
    {#if acting}<p class="whose">{acting.reveal === 0 ? 'Someone unseen acts' : `${acting.short}${/s$/i.test(acting.short) ? '’' : '’s'} turn`}</p>{/if}

    <!-- what you would be doing to whoever is under the pointer -->
    {#if hovered && !hovered.isHero && !dash.flying}
      {@const p = at('fig', hovered.id, tick)}
      <div class="call" style:left="{p.x}px" style:top="{p.y}px">
        {#if info?.legal}
          <b>{odds(info)}</b><i>{oddsNote(info)}</i>
          {#if info.dice > 1}<span>{info.dice} dice, keep the {info.mode === 'disadvantage' ? 'lowest' : 'highest'}</span>{/if}
          {#if info.sneak}<span class:dim={!info.sneak.eligible}>{info.sneak.eligible ? `Sneak Attack, ${info.sneak.dice}d6 more` : 'No Sneak Attack'}</span>{/if}
          {#if info.needsMove}<span>You {info.needsMove} first</span>{/if}
          {#each info.reactions as r}<span class="dim">{r}</span>{/each}
        {:else if info && !info.legal}
          <i class="no">{info.reason ?? 'Not a target for this'}</i>
        {:else}
          <i>{status(hovered)}</i>{#if hovered.reveal > 0 && !hovered.dead}<span>{acText(hovered)}</span>{/if}
          {#each hovered.conditions.slice(0, 3) as c}<span>{c}</span>{/each}
          {#if hovered.concentration}<span>holding {hovered.concentration}</span>{/if}
        {/if}
      </div>
    {/if}

    <!-- numbers that fly off whatever was struck -->
    {#each dash.pops as p (p.id)}
      {@const s = at('cloth', p.target, tick)}
      <div class="pop {p.kind}" class:me={p.target === HERO} style:left="{s.x}px" style:top="{s.y}px" style:--tone={p.tone}><b>{p.text}</b>{#if p.sub}<i>{p.sub}</i>{/if}</div>
    {/each}

    <!-- the roll, read out beside the dice -->
    {#if dash.readout}
      {@const r = dash.readout}{@const s = at('dice', '', tick)}
      {#key r.id}<div class="read" class:bad={r.bad} class:crit={r.crit} style:left="{s.x}px" style:top="{s.y}px"><i>{r.label}</i><b>{r.total}</b>{#if r.outcome}<em>{r.outcome}</em>{/if}<span>{r.detail}</span></div>{/key}
    {/if}

    <!-- the card in your hand, in words -->
    {#if picked && !dash.flying && !(info && hovered)}
      <div class="note">
        {#each picked.detail.slice(0, 4) as d}<p>{d}</p>{/each}
        {#if !picked.enabled}<p class="warn">{picked.disabledReason}</p>
        {:else if picked.options}<div class="opts">{#each picked.options as o}<button onclick={() => playPicked(null, o)}>{o}</button>{/each}</div>
        {:else if picked.needsTarget}<p class="do">Choose a banner</p>
        {:else}<button class="use" onclick={() => playPicked()}>Use it</button>{/if}
      </div>
    {/if}
    {#if dash.hint}<p class="hint">{dash.hint}</p>{/if}

    {#if dash.banner}{#key dash.banner.id}<div class="title {dash.banner.kind}"><b>{dash.banner.text}</b>{#if dash.banner.sub}<i>{dash.banner.sub}</i>{/if}</div>{/key}{/if}

    {#if dash.reaction}
      {@const r = dash.reaction}
      <div class="ask"><h2>{r.title}</h2><p>{r.line}</p></div>
      {#each r.options as o (o.id)}{@const s2 = at('offer', o.id, tick)}<p class="cap" class:off={!o.enabled} style:left="{s2.x}px" style:top="{s2.y}px">{o.verdict || o.note}</p>{/each}
      <div class="pass"><button onclick={() => dash.answerReaction('pass')}>Take the hit</button><div class="timer"><span style:width="{Math.max(0, (dash.reactionEnds - now) / dash.reactionTotal) * 100}%"></span></div></div>
    {/if}
    {#if dash.choice}
      {@const c = dash.choice}
      <div class="ask"><h2>{c.title}</h2><p>{c.line}</p></div>
      {#each c.options as o (o.id)}{@const s2 = at('offer', o.id, tick)}<p class="cap" style:left="{s2.x}px" style:top="{s2.y}px">{o.note}</p>{/each}
    {/if}

    {#if v.canUndo && v.phase === 'player' && !picked}<button class="undo" onclick={() => undo()}>Take that back</button>{/if}

    {#if over}
      <div class="end">
        <h1>{v.phase === 'victory' ? 'The Anchor is yours' : 'The room goes dark'}</h1>
        <p>{v.stats.rounds} rounds. {v.stats.dealt} dealt, {v.stats.taken} taken{v.stats.crits ? `, ${v.stats.crits} critical` : ''}.</p>
        <button onclick={() => restart()}>Again</button>
      </div>
    {/if}
  {/if}

  {#if !dash.started && !dash.loadError}
    <div class="cover" class:ready={dash.loaded}>
      <h1>The Gilded Anchor</h1>
      <p class="say">One fight at one table. Every card, banner and die is drawn from the same small kit.</p>
      {#if dash.loaded}<button onclick={() => begin()}>Sit down</button>{:else}<p class="say dimmer">Setting the table</p>{/if}
    </div>
  {/if}
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #07040a; color: #efe6d2; font-family: var(--serif); user-select: none; -webkit-user-select: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .vig { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 95% at 50% 46%, transparent 52%, rgba(5,2,6,.62) 100%); transition: background .3s; }
  .held .vig { background: radial-gradient(90% 70% at 50% 50%, transparent 30%, rgba(5,2,6,.8) 100%); }
  b, i, em, h1, h2, p, span, button { font-family: var(--serif); }
  button { cursor: pointer; border: 0; background: none; color: inherit; padding: 0; }
  .ink { text-shadow: 0 2px 0 rgba(0,0,0,.55), 0 0 22px rgba(0,0,0,.8); }

  .whose { position: absolute; left: 50%; top: 26px; transform: translateX(-50%); margin: 0; font-size: 24px; font-style: italic; font-weight: 500; color: #e2c184; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 24px #000; animation: rise .35s both; pointer-events: none; }

  .call { position: absolute; transform: translate(-50%, 0); display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none; text-align: center; white-space: nowrap; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 20px #000, 0 0 40px #000; animation: rise .18s both; }
  .call b { font-size: 68px; line-height: .9; font-weight: 700; font-style: italic; color: #fff4dc; }
  .call i { font-size: 22px; font-weight: 500; color: #e2c184; }
  .call i.no { color: #e2535b; font-size: 24px; }
  .call span { font-size: 19px; font-weight: 500; color: #efe6d2; } .call span.dim { color: #a2937f; }

  .pop { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; pointer-events: none; white-space: nowrap; text-align: center; animation: pop 1.7s cubic-bezier(.16,.84,.3,1) both; z-index: 5; }
  .pop b { font-size: 112px; line-height: .85; font-weight: 800; font-style: italic; color: var(--tone); -webkit-text-stroke: 2px rgba(10,4,6,.85); paint-order: stroke fill; text-shadow: 0 5px 0 rgba(10,4,6,.8), 0 0 44px color-mix(in srgb, var(--tone) 60%, transparent); letter-spacing: -.02em; }
  .pop i { margin-top: 6px; font-size: 24px; font-weight: 600; color: #efe6d2; text-shadow: 0 2px 0 rgba(0,0,0,.8), 0 0 18px #000; }
  .pop.word b, .pop.miss b, .pop.heal b { font-size: 54px; -webkit-text-stroke: 1.5px rgba(10,4,6,.85); }
  .pop.miss b { color: #cfc4b0; font-weight: 500; }
  .pop.crit b { font-size: 150px; }
  .pop.me { transform: translate(-20%, -50%); }
  @keyframes pop { 0% { opacity: 0; scale: 2.1; translate: 0 10px; } 9% { opacity: 1; scale: .94; } 16% { scale: 1.04; } 22% { scale: 1; } 78% { opacity: 1; translate: 0 -26px; } 100% { opacity: 0; translate: 0 -60px; } }

  .read { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; pointer-events: none; white-space: nowrap; text-shadow: 0 3px 0 rgba(0,0,0,.7), 0 0 30px #000; animation: readin .32s cubic-bezier(.2,1.4,.4,1) both; }
  .read i { font-size: 22px; color: #e2c184; font-weight: 500; }
  .read b { font-size: 128px; line-height: .86; font-weight: 800; font-style: italic; color: #fff4dc; -webkit-text-stroke: 2px rgba(10,4,6,.8); paint-order: stroke fill; }
  .read em { font-size: 40px; line-height: 1; font-weight: 700; color: #e2c184; } .read.bad em { color: #b8aa95; font-weight: 500; } .read.bad b { color: #c9bda8; } .read.crit b, .read.crit em { color: #ffd27a; }
  .read span { margin-top: 4px; font-size: 20px; color: #d8cbb4; }
  @keyframes readin { from { opacity: 0; scale: 1.5; } to { opacity: 1; scale: 1; } }

  .note { position: absolute; left: 38.5%; top: 46%; width: min(420px, 28vw); pointer-events: none; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 26px #000, 0 0 50px #000; animation: rise .3s both; }
  .note h2 { margin: 0 0 10px; font-size: 44px; line-height: .98; font-style: italic; font-weight: 700; color: #fff4dc; }
  .note p { margin: 0 0 6px; font-size: 23px; line-height: 1.28; font-weight: 500; color: #f3ead6; }
  .note .do { margin-top: 14px; font-size: 32px; font-style: italic; font-weight: 600; color: #e2c184; }
  .note .warn { color: #e2535b; font-style: italic; }
  .note button, .cover button, .end button { pointer-events: auto; margin-top: 14px; padding: 10px 30px 12px; font-size: 28px; font-style: italic; font-weight: 700; color: #1a0c0c; background: #e2c184; border-radius: 3px 14px 4px 12px; box-shadow: 0 4px 0 #6a4a14, 0 10px 30px rgba(0,0,0,.6); transition: translate .12s, box-shadow .12s, background .12s; }
  .note button:hover, .cover button:hover, .end button:hover { background: #ffe0a0; translate: 0 -2px; box-shadow: 0 6px 0 #6a4a14, 0 14px 34px rgba(0,0,0,.6); }
  .note button:active, .cover button:active, .end button:active { translate: 0 3px; box-shadow: 0 1px 0 #6a4a14; }
  .opts { display: flex; flex-wrap: wrap; gap: 10px; } .opts button { margin-top: 8px; font-size: 24px; padding: 8px 20px 10px; }
  .hint { position: absolute; left: 50%; bottom: 40%; transform: translateX(-50%); margin: 0; font-size: 26px; font-style: italic; color: #e2535b; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 24px #000; pointer-events: none; animation: rise .2s both; }

  .title { position: absolute; left: 0; right: 0; top: 30%; display: flex; flex-direction: column; align-items: center; pointer-events: none; text-align: center; z-index: 6; }
  .title b { font-size: clamp(64px, 9vw, 150px); line-height: .9; font-weight: 800; font-style: italic; color: #fff4dc; letter-spacing: -.02em; -webkit-text-stroke: 2px rgba(10,4,6,.7); paint-order: stroke fill; text-shadow: 0 6px 0 rgba(10,4,6,.75), 0 0 70px rgba(0,0,0,.9); animation: slam 1.2s cubic-bezier(.16,.84,.3,1) both; }
  .title i { margin-top: 10px; font-size: 28px; color: #e2c184; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 24px #000; animation: fade 2.4s both; }
  .title.place b { animation-duration: 2.4s; color: #e2c184; } .title.round b { font-size: clamp(48px, 6vw, 96px); animation-duration: 1s; }
  .title.crit b { color: #ffd27a; animation-duration: 1.3s; } .title.victory b { color: #e2c184; animation-duration: 4.2s; }
  @keyframes slam { 0% { opacity: 0; scale: 1.6; filter: blur(8px); } 14% { opacity: 1; scale: .97; filter: blur(0); } 22% { scale: 1; } 78% { opacity: 1; scale: 1.03; } 100% { opacity: 0; scale: 1.08; } }
  @keyframes fade { 0%, 100% { opacity: 0; } 20%, 80% { opacity: 1; } }
  @keyframes rise { from { opacity: 0; translate: 0 10px; } to { opacity: 1; translate: 0 0; } }

  .ask { position: absolute; left: 0; right: 0; top: 6%; display: flex; flex-direction: column; align-items: center; text-align: center; z-index: 8; pointer-events: none; animation: rise .22s both; text-shadow: 0 3px 0 rgba(0,0,0,.7), 0 0 30px #000, 0 0 60px #000; }
  .ask h2 { margin: 0; font-size: clamp(40px, 4.8vw, 80px); line-height: 1; font-style: italic; font-weight: 800; color: #fff4dc; -webkit-text-stroke: 1.5px rgba(10,4,6,.6); paint-order: stroke fill; }
  .ask p { margin: 12px 0 0; font-size: 27px; color: #e2c184; }
  .cap { position: absolute; transform: translate(-50%, 0); width: 250px; margin: 0; text-align: center; font-size: 21px; line-height: 1.25; font-style: italic; font-weight: 500; color: #f3ead6; text-shadow: 0 2px 0 rgba(0,0,0,.8), 0 0 18px #000, 0 0 36px #000; pointer-events: none; z-index: 8; } .cap.off { color: #9a8d7d; }
  .pass { position: absolute; left: 0; right: 0; bottom: 5%; display: flex; flex-direction: column; align-items: center; gap: 14px; z-index: 8; }
  .pass button { font-size: 32px; font-style: italic; font-weight: 700; color: #e2c184; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 24px #000; border-bottom: 2px solid rgba(226,193,132,.6); padding: 0 6px 2px; } .pass button:hover { color: #fff4dc; border-color: #fff4dc; }
  .timer { width: min(520px, 50vw); height: 5px; background: rgba(239,230,210,.16); border-radius: 3px; overflow: hidden; } .timer span { display: block; height: 100%; background: #8fe0d2; }

  .undo { position: absolute; left: 28px; bottom: 22px; font-size: 21px; font-style: italic; color: #cbbd9c; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 18px #000; border-bottom: 1px solid rgba(203,189,156,.5); } .undo:hover { color: #fff4dc; }

  .look { position: absolute; right: 28px; bottom: 22px; font-size: 21px; font-style: italic; color: #cbbd9c; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 18px #000; border-bottom: 1px solid rgba(203,189,156,.5); z-index: 9; } .look:hover { color: #fff4dc; }
  .turn { position: absolute; inset: 0; background: #f4ecd8; opacity: 0; pointer-events: none; transition: opacity .24s ease-in; z-index: 30; } .turn.on { opacity: 1; transition: opacity .2s ease-out; }
  /* the printed look: the words are lettered, not painted */
  .print b, .print i, .print em, .print h1, .print h2, .print p, .print span, .print button { font-family: 'Archivo', 'Arial Narrow', sans-serif; font-stretch: 68%; }
  .print .pop b, .print .read b, .print .call b, .print .title b, .print .ask h2, .print .cover h1, .print .end h1 { font-weight: 900; color: #ffe24a; -webkit-text-stroke: 5px #0a0508; text-shadow: 6px 6px 0 #e6007e, -3px -3px 0 #00b7eb; letter-spacing: 0; }
  .print .pop b { color: var(--tone); filter: saturate(1.6) brightness(1.1); }
  .print .pop i, .print .read i, .print .read em, .print .read span, .print .call i, .print .call span, .print .note p, .print .ask p, .print .cap, .print .whose, .print .title i, .print .hint { font-weight: 800; font-style: italic; color: #fff; -webkit-text-stroke: 3px #0a0508; paint-order: stroke fill; text-shadow: 3px 3px 0 #0a0508; }
  .print .read em, .print .note .do, .print .whose { color: #ffe24a; }
  .print .vig { background: radial-gradient(120% 95% at 50% 46%, transparent 62%, rgba(10,5,8,.4) 100%); }
  .cover, .end { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; z-index: 20; background: radial-gradient(90% 80% at 50% 45%, rgba(7,4,10,.18), rgba(7,4,10,.82)); }
  .cover h1, .end h1 { margin: 0; font-size: clamp(64px, 9.5vw, 168px); line-height: .9; font-style: italic; font-weight: 800; color: #e2c184; letter-spacing: -.025em; -webkit-text-stroke: 2px rgba(10,4,6,.6); paint-order: stroke fill; text-shadow: 0 7px 0 rgba(10,4,6,.8), 0 0 90px rgba(226,160,80,.35); }
  .say, .end p { margin: 22px 0 10px; max-width: 30em; font-size: 24px; line-height: 1.35; color: #efe6d2; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 24px #000; } .dimmer { color: #a2937f; font-style: italic; }
  .end { animation: endin 1.4s 1.2s both; } @keyframes endin { from { opacity: 0; } to { opacity: 1; } }
</style>
