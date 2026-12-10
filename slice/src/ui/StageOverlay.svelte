<script lang="ts">
  // Everything written over the painting: names, the hairline on what you may
  // choose, odds, the numbers that float up, and the pinned scrap for places
  // that are not in the shot.
  import { ui } from '../app/store.svelte';
  import { stage, cardById, playPicked } from '../app/game';
  import { sound } from '../app/audio';
  import { figUrl, tierFilter } from './figart';
  import type { FigureView, TargetInfo } from '../game/types';

  let { w, h }: { w: number; h: number } = $props();
  const v = $derived(ui.view!);
  const card = $derived(cardById(ui.picked));
  const figs = $derived(Object.values(v.figures));
  const here = $derived(figs.filter((f) => f.zoneId === v.heroZone && !f.dead).sort((a, b) => Number(b.isHero) - Number(a.isHero)));
  const awayZones = $derived(v.zones.filter((z) => !z.here && figs.some((f) => f.zoneId === z.id && !f.dead)).map((z) => ({ z, figs: figs.filter((f) => f.zoneId === z.id && !f.dead) })));
  const targeting = $derived(!!card && card.enabled && card.needsTarget);
  const info = (id: string): TargetInfo | null => (targeting && card ? card.targets[id] ?? null : null);
  const hovered = $derived(ui.hoverTarget && targeting ? info(ui.hoverTarget) : null);
  const soleTarget = $derived.by(() => { if (!targeting || !card) return null; const legal = Object.values(card.targets).filter((t) => t.legal); return legal.length === 1 ? legal[0] : null; });
  const shown = $derived(hovered?.legal ? hovered : soleTarget);

  type Box = { x: number; y: number; w: number; h: number; fx: number; fy: number; hx: number; hy: number; cx: number; cy: number; vis: boolean };
  let boxes = $state.raw<Record<string, Box>>({});
  let handPt = $state.raw({ x: 0, y: 0 });
  let scrapEls: Record<string, HTMLElement> = {};

  $effect(() => {
    let raf = 0;
    const tick = () => {
      const next: Record<string, Box> = {};
      for (const [id] of stage.figs) {
        const b = stage.screenBox(id); if (!b) continue;
        const f = stage.screenHome(id), hd = stage.screenPoint(id, 'top'), c = stage.screenPoint(id, 'chest');
        next[id] = { ...b, fx: f.x, fy: f.y, hx: hd.x, hy: hd.y, cx: c.x, cy: c.y, vis: stage.visible(id) };
      }
      boxes = next;
      handPt = stage.screenPoint('chadwick', 'hand');
      for (const [id, el] of Object.entries(scrapEls)) { if (!el || !el.isConnected) continue; const r = el.getBoundingClientRect(); ui.anchors[id] = { x: r.left + r.width / 2, y: r.top + r.height * 0.45 }; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });

  // the hairline draws itself around what the card in your hand can reach
  $effect(() => {
    const hov = ui.hoverTarget;
    for (const f of figs) {
      const t = info(f.id);
      stage.outline(f.id, t?.legal ? (hov === f.id ? 1 : 0.5) : 0, f.side === 'party' ? '#7fd8c8' : '#e2c184');
    }
  });

  function enter(id: string) { if (ui.hoverTarget !== id) { ui.hoverTarget = id; if (info(id)?.legal) sound.play('ui.hover'); } }
  function leave(id: string) { if (ui.hoverTarget === id) ui.hoverTarget = null; }
  function click(id: string) {
    if (!targeting) return;
    const t = info(id);
    if (!t?.legal) { sound.play('ui.deny'); ui.hint = t?.reason ?? 'Not a target for this'; return; }
    playPicked(id);
  }
  const tierWord = (f: FigureView) => (f.reveal === 0 ? 'Unknown' : f.tier === 'healthy' ? 'Unhurt' : f.tier === 'hurt' ? 'Hurt' : f.tier === 'bloodied' ? 'Bloodied' : f.tier === 'critical' ? 'Barely standing' : f.tier === 'down' ? 'Down' : '');
  const acWord = (f: FigureView) => (f.ac != null ? `AC ${f.ac}` : f.acRange ? `AC ${f.acRange[0]}–${f.acRange[1]}` : 'AC ?');
  const oddsText = (t: TargetInfo) => (t.dc ? `DC ${t.dc}` : t.odds != null ? `${t.odds}%` : t.oddsRange ? `${t.oddsRange[0]}–${t.oddsRange[1]}%` : t.toHit != null ? `${t.toHit >= 0 ? '+' : ''}${t.toHit}` : '');
  const oddsSmall = (t: TargetInfo) => (t.dc ? `${t.saveAbility ?? ''} save` : t.odds != null || t.oddsRange ? 'to hit' : 'to hit · AC unknown');
  const chips = (f: FigureView) => [...f.conditions.map((c) => c[0].toUpperCase() + c.slice(1)), ...f.effects.filter((e) => !/restrained/i.test(e)), f.concentration ? `Holding ${f.concentration}` : '', f.stealth ? 'Hidden' : '', f.dodging ? 'Dodging' : ''].filter(Boolean).slice(0, 3);
</script>

<!-- who is where: plates at the feet, and a place to click -->
{#each here as f (f.id)}
  {@const b = boxes[f.id]}
  {#if b && b.vis}
    {@const t = info(f.id)}
    {@const big = f.isHero && v.isPlayerTurn}
    <button class="hit" class:legal={t?.legal} class:no={targeting && !t?.legal} aria-label={f.name}
      style:left="{b.x + b.w * 0.16}px" style:top="{b.y + b.h * 0.04}px" style:width="{b.w * 0.68}px" style:height="{Math.min(b.h * 0.94, ui.tableTop - b.y - 4)}px"
      onmouseenter={() => enter(f.id)} onmouseleave={() => leave(f.id)} onclick={() => click(f.id)}></button>
    {#if !big}
      <div class="plate shadow" class:hush={!!ui.choice || ui.sheetOpen} class:foe={f.side === 'hostile'} class:tgt={shown?.id === f.id} style:left="{b.fx}px" style:top="{b.fy + 6 < ui.tableTop - 130 ? ui.tableTop - 54 : Math.min(b.fy + 6, ui.tableTop - 54)}px">
        {#if shown?.id === f.id}<span class="lab tag"><i></i>Target</span>{/if}
        <span class="f nm">{f.reveal === 0 ? 'Something in the dark' : f.isHero ? 'You' : f.side === 'hostile' ? f.name : f.short}</span>
        {#if f.side === 'hostile'}
          <span class="f st">{tierWord(f)} · <em>{acWord(f)}</em></span>
        {:else if f.hp}
          <span class="bar"><span style:width="{f.hpFrac * 100}%" class:low={f.hpFrac <= 0.5}></span></span>
        {/if}
        {#if chips(f).length}<span class="lab chips">{chips(f).join(' · ')}</span>{/if}
      </div>
    {/if}
    {#if t?.legal && shown?.id !== f.id}
      <div class="chip shadow" style:left="{b.hx}px" style:top="{Math.max(146, b.hy - 30)}px"><span class="a">{oddsText(t)}</span></div>
    {/if}
  {/if}
{/each}

<!-- the stage answers the card you are holding -->
{#if shown && boxes[shown.id]?.vis}
  {@const b = boxes[shown.id]}
  {@const right = b.hx < w * 0.72}
  <svg class="lines" width={w} height={h} viewBox="0 0 {w} {h}">
    {#if card && (card.kind === 'melee' || card.kind === 'ranged' || card.kind === 'save')}
      {@const from = ui.drag ?? handPt}
      <path class="reach" d="M{from.x} {from.y} Q{(from.x + b.cx) / 2} {Math.min(from.y, b.cy) - (ui.drag ? 40 : 110)} {b.cx} {b.cy}" />
      <path class="dia" d="M{b.cx} {b.cy - 7} l7 7 -7 7 -7 -7Z" />
    {/if}
    <path class="brk" d="M{b.x + b.w * 0.12} {b.y + 26}V{b.y}H{b.x + b.w * 0.12 + 26} M{b.x + b.w * 0.88 - 26} {b.y}H{b.x + b.w * 0.88}V{b.y + 26}" />
  </svg>
  <div class="odds shadow" class:left={!right} style:left="{right ? b.x + b.w * 0.86 : b.x + b.w * 0.14}px" style:top="{Math.max(150, b.y + 4)}px">
    <span class="a big">{oddsText(shown)}<span class="lab">{oddsSmall(shown)}</span></span>
    {#if shown.dice > 1}<span class="sm ln good"><i class="d g"></i>{shown.dice} dice, keep the {shown.mode === 'disadvantage' ? 'lowest' : 'highest'}</span>{#if shown.advantage.length}<span class="sm why">{shown.advantage[shown.advantage.length - 1]}</span>{/if}{/if}
    {#if shown.mode === 'disadvantage' && shown.dice <= 1}<span class="sm ln bad"><i class="d r"></i>Disadvantage</span>{#if shown.disadvantage.length}<span class="sm why">{shown.disadvantage[shown.disadvantage.length - 1]}</span>{/if}{/if}
    {#if shown.sneak}<span class="sm ln" class:good={shown.sneak.eligible} class:dim={!shown.sneak.eligible}><i class="d g"></i>{shown.sneak.eligible ? `Sneak Attack +${shown.sneak.dice}d6` : 'No Sneak Attack'}</span><span class="sm why">{shown.sneak.reason}</span>{/if}
    {#if shown.needsMove}<span class="sm ln"><i class="d"></i>You {shown.needsMove} first</span>{/if}
    {#each shown.reactions as r}<span class="sm ln"><i class="d t"></i>{r}</span>{/each}
    {#if shown.cover}<span class="sm ln dim"><i class="d"></i>{shown.cover}</span>{/if}
  </div>
{/if}

<!-- places that are not in the shot: a torn scrap pinned to the corner -->
<div class="scraps">
  {#each awayZones as az (az.z.id)}
    <div class="scrap" class:many={az.figs.length > 2} class:hitit={az.figs.some((f) => ui.scrapHit?.id === f.id)}>
      <i class="pin"></i>
      <div class="row">
        {#each az.figs as f (f.id)}
          {@const t = info(f.id)}
          {#key ui.scrapHit?.id === f.id ? ui.scrapHit?.n : 0}
            <button class="mini" class:legal={t?.legal} class:no={targeting && !t?.legal} class:struck={ui.scrapHit?.id === f.id} bind:this={scrapEls[f.id]}
              onmouseenter={() => enter(f.id)} onmouseleave={() => leave(f.id)} onclick={() => click(f.id)}>
              <img alt="" src={figUrl(f.art)} style:filter={tierFilter(f.reveal, ui.settings.art === 'ink')} draggable="false" />
              <span class="f">{f.reveal === 0 ? 'Something is up there' : f.short}</span>
              {#if f.reveal > 0}<span class="lab">{tierWord(f)} · {acWord(f)}</span>{/if}
              {#if t?.legal}<span class="a pct">{oddsText(t)}</span>{/if}
            </button>
          {/key}
        {/each}
      </div>
      <span class="lab zn">{az.z.name} · {az.z.note}</span>
    </div>
  {/each}
</div>

<!-- numbers and words that float up off the stage -->
{#each ui.popups as p (p.id)}
  <div class="pop {p.kind}" class:big={p.big} style:left="{p.x}px" style:top="{p.y}px" style:--tone={p.tone}>
    <span class="a n">{p.text}</span>
    {#if p.sub}<span class="sm s">{p.sub}</span>{/if}
  </div>
{/each}

<!-- what the dice said -->
{#if ui.readout}
  {@const r = ui.readout}
  {#key r.id}
    <div class="read shadow" class:small={r.small} class:crit={r.outcome === 'Critical'} class:miss={r.outcome === 'Miss' || r.outcome === 'Failed' || r.outcome === 'Natural 1' || r.outcome === 'Still a miss'} style:left="{r.x}px" style:top="{r.y}px">
      <span class="lab l">{r.small ? `${r.who} · ` : ''}{r.label}</span>
      <span class="a tot">{r.total}</span>
      <span class="sm det">{r.detail}{r.versus ? ` · ${r.versus}` : ''}</span>
      {#if r.outcome}<span class="f o">{r.outcome}</span>{/if}
    </div>
  {/key}
{/if}

{#if v.narration}
  {#key v.narration}
    <div class="nar f shadow" style:top="{ui.tableTop - 62}px" class:mine={v.isPlayerTurn}>{v.narration}</div>
  {/key}
{/if}
{#if ui.hint}
  <div class="hint sm shadow" style:top="{ui.tableTop - 30}px">{ui.hint}</div>
{/if}
{#if ui.showMatch && ui.matchLine}
  <div class="match sm" style:top="{ui.tableTop - 96}px">Matchmaker: {ui.matchLine}</div>
{/if}

<style>
  .hit { position: absolute; z-index: 20; cursor: default; outline: none !important; }
  .hit.legal { cursor: pointer; } .hit.no { cursor: not-allowed; }
  .plate { position: absolute; z-index: 21; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none; white-space: nowrap; transition: opacity .2s; }
  .plate.hush { opacity: 0; }
  .plate .nm { font-size: 14px; font-weight: 600; color: var(--cream); } .plate.foe .nm { font-size: 15.5px; } .plate.tgt .nm { font-size: 20px; }
  .plate .st { font-size: 12.5px; color: var(--mute); } .plate .st em { font-style: italic; }
  .plate .tag { display: flex; align-items: center; gap: 7px; color: var(--brass); } .plate .tag i { width: 7px; height: 7px; background: var(--brass); transform: rotate(45deg); }
  .plate .bar { width: 60px; height: 3px; background: rgba(239,230,210,.25); margin-top: 2px; } .plate .bar span { display: block; height: 3px; background: var(--cream); transition: width .5s cubic-bezier(.2,.8,.2,1); } .plate .bar span.low { background: var(--red); }
  .plate .chips { font-size: 9px !important; color: var(--teal); }
  .chip { position: absolute; z-index: 22; transform: translateX(-50%); pointer-events: none; padding: 2px 8px; border: 1px solid rgba(226,193,132,.7); background: rgba(12,7,9,.6); animation: popin .2s both; }
  .chip .a { font-size: 17px; font-weight: 700; color: var(--cream); }
  .lines { position: absolute; left: 0; top: 0; z-index: 19; pointer-events: none; }
  .reach { fill: none; stroke: var(--gold); stroke-width: 1.4; stroke-dasharray: 2 7; stroke-linecap: round; animation: march .6s linear infinite; }
  .dia { fill: var(--gold); } .brk { fill: none; stroke: var(--gold); stroke-width: 1.5; stroke-dasharray: 120; animation: draw .3s both; }
  .odds { position: absolute; z-index: 23; display: flex; flex-direction: column; gap: 3px; pointer-events: none; animation: popin .18s both; max-width: 250px; }
  .odds.left { transform: translateX(-100%); align-items: flex-end; text-align: right; }
  .odds .big { font-size: 46px; font-weight: 700; line-height: .95; color: var(--cream); } .odds .big .lab { font-size: 11px; margin-left: 8px; color: var(--cream); }
  .odds .ln { display: flex; align-items: center; gap: 7px; color: var(--cream); white-space: nowrap; margin-top: 3px; } .odds .why { font-size: 11.5px; color: var(--mute); padding-left: 14px; white-space: nowrap; } .odds.left .why { padding-left: 0; padding-right: 0; }
  .odds::before { content: ''; position: absolute; inset: -14px -26px; background: radial-gradient(closest-side, rgba(10,6,8,.62), rgba(10,6,8,0)); z-index: -1; }
  .odds .good { color: var(--gold); } .odds .bad { color: var(--red); } .odds .dim { color: var(--mute); }
  .d { width: 7px; height: 7px; flex: none; background: var(--cream); transform: rotate(45deg) translateY(-1px); } .d.g { background: var(--brass); } .d.t { background: var(--teal); } .d.r { background: var(--red); }

  .scraps { position: absolute; right: 30px; top: 62px; z-index: 24; display: flex; flex-direction: column; gap: 14px; align-items: flex-end; }
  .scrap { position: relative; padding: 12px 14px 10px; background: #17131a; transform: rotate(2.4deg); filter: drop-shadow(0 10px 16px rgba(0,0,0,.6)); outline: 1.5px solid #d9cdb2; outline-offset: -1.5px;
    clip-path: polygon(0 2%, 7% 0, 15% 3%, 26% 0, 38% 2%, 50% 0, 63% 3%, 75% 0, 88% 2%, 100% 0, 98% 12%, 100% 28%, 98% 44%, 100% 60%, 98% 78%, 100% 100%, 86% 98%, 72% 100%, 58% 97%, 44% 100%, 30% 98%, 16% 100%, 0 98%, 2% 80%, 0 62%, 2% 44%, 0 26%, 2% 12%); animation: pinned .5s cubic-bezier(.2,1.4,.3,1) both; }
  .scrap.hitit { animation: jolt .4s both; }
  .pin { position: absolute; left: 50%; top: -3px; width: 9px; height: 9px; margin-left: -4px; border-radius: 50%; background: var(--brass); }
  .row { display: flex; gap: 10px; }
  .mini { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 118px; padding: 2px 4px; border: 1px solid transparent; transition: border-color .15s, transform .15s; }
  .scrap.many .mini { min-width: 88px; } .scrap.many .mini img { height: 76px; } .scrap.many .row { gap: 4px; }
  .mini img { height: 92px; width: auto; pointer-events: none; transition: filter 1s; }
  .mini .f { font-size: 12.5px; font-style: italic; color: var(--cream); } .mini .lab { font-size: 8.5px !important; color: var(--mute); }
  .mini.legal { border-color: rgba(226,193,132,.7); cursor: pointer; } .mini.legal:hover { transform: scale(1.05); border-color: var(--gold); } .mini.no { opacity: .55; cursor: not-allowed; }
  .mini.struck img { animation: struck .45s both; }
  .mini .pct { position: absolute; right: 2px; top: 2px; font-size: 16px; font-weight: 700; color: var(--cream); }
  .zn { display: block; margin-top: 6px; text-align: center; font-size: 9px !important; color: var(--brass); }

  .pop { position: absolute; z-index: 40; transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center; gap: 1px; pointer-events: none; white-space: nowrap; animation: floatup 1.5s cubic-bezier(.2,.8,.2,1) both; text-shadow: 0 2px 10px rgba(8,4,6,1), 0 0 26px rgba(8,4,6,.9); }
  .pop .n { font-size: 26px; font-weight: 700; color: var(--tone); line-height: 1; } .pop.big .n { font-size: 54px; } .pop.crit .n { font-size: 78px; color: #fff3df; }
  .pop.word .n, .pop.learn .n, .pop.miss .n { font-family: var(--serif); font-style: italic; font-weight: 600; font-size: 22px; font-stretch: normal; }
  .pop.word.big .n { font-size: 42px; }
  .pop.miss .n { font-size: 26px; opacity: .9; } .pop.heal .n { color: var(--gold); }
  .pop .s { font-size: 12.5px; color: var(--cream); opacity: .92; }
  .pop.damage, .pop.crit { animation-name: slam; animation-duration: 1.65s; } .pop.crit { animation-duration: 2s; }

  .read { position: absolute; z-index: 41; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 1px; pointer-events: none; white-space: nowrap; animation: popin .16s both; }
  .read .l { color: var(--brass); } .read .tot { font-size: 64px; font-weight: 700; line-height: .95; color: var(--cream); } .read .det { color: var(--mute); }
  .read .o { font-size: 24px; font-style: italic; font-weight: 600; color: var(--gold); } .read.miss .o { color: var(--mute); } .read.crit .o { color: #fff3df; font-size: 30px; }
  .read.small .tot { font-size: 30px; } .read.small .o { font-size: 15px; } .read.small .l { font-size: 9.5px !important; } .read.small .det { font-size: 11px; }
  .nar { position: absolute; left: 40px; z-index: 25; max-width: 420px; font-size: 16px; line-height: 1.35; font-style: italic; color: var(--cream); pointer-events: none; animation: nar .5s both; }
  .nar:not(.mine) { left: 50%; transform: translateX(-50%); text-align: center; max-width: 620px; }
  .hint { position: absolute; left: 50%; z-index: 26; transform: translateX(-50%); color: var(--gold); pointer-events: none; animation: popin .2s both; }
  .match { position: absolute; left: 40px; z-index: 26; color: var(--teal); font-size: 11px; max-width: 70vw; pointer-events: none; text-shadow: 0 1px 6px #000; }

  @keyframes popin { from { opacity: 0; transform: translateX(-50%) translateY(8px) scale(.92); } }
  @keyframes floatup { 0% { opacity: 0; transform: translate(-50%, -70%) scale(.8); } 12% { opacity: 1; transform: translate(-50%, -100%) scale(1.06); } 22% { transform: translate(-50%, -104%) scale(1); } 78% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -160%); } }
  @keyframes slam { 0% { opacity: 0; transform: translate(-50%, -100%) scale(2.2) rotate(-6deg); } 9% { opacity: 1; transform: translate(-50%, -100%) scale(.92) rotate(2deg); } 16% { transform: translate(-50%, -100%) scale(1.05) rotate(-1deg); } 24% { transform: translate(-50%, -100%) scale(1) rotate(0); } 80% { opacity: 1; transform: translate(-50%, -118%); } 100% { opacity: 0; transform: translate(-50%, -150%); } }
  @keyframes march { to { stroke-dashoffset: -9; } }
  @keyframes draw { from { stroke-dashoffset: 120; } to { stroke-dashoffset: 0; } }
  @keyframes pinned { from { opacity: 0; transform: rotate(-8deg) translateY(-30px) scale(.8); } }
  @keyframes jolt { 20% { transform: rotate(4deg) translate(5px, -3px); } 45% { transform: rotate(1deg) translate(-4px, 2px); } }
  @keyframes struck { 0% { filter: brightness(4) contrast(2) grayscale(1); transform: translateX(8px); } 100% { transform: none; } }
  @keyframes nar { from { opacity: 0; transform: translateY(6px); } }
  .nar:not(.mine) { animation-name: narc; }
  @keyframes narc { from { opacity: 0; transform: translateX(-50%) translateY(6px); } }
</style>
