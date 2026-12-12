<script lang="ts">
  // The words that lie over the painting while something is happening: whose turn it is, the odds on whoever you are aiming
  // at, the number that flies off whatever was struck, the roll read out beside the dice, and what you are offered when it
  // is someone else's turn. Every one of them is paper or ink: nothing here is a panel.
  import type { CardView, Face, FigureView, GameView, Stage, TargetInfo } from '@table/stage';
  import type { Table } from '../state/table.svelte';

  let { v, table, stage, tick, picked, drawn = false, onend, onundo, onplay, onoption, onsay, onanswer }: {
    v: GameView; table: Table; stage: Stage; tick: number; picked: CardView | null; drawn?: boolean;
    onend: () => void; onundo: () => void; onplay: () => void; onoption: (o: string) => void; onsay: (t: string) => void;
    onanswer: (kind: 'reaction' | 'choice' | 'roll', promptId: string, optionId: string) => void;
  } = $props();
  let said = $state('');
  // how long an offer stays open is the host's business; the burning line only shows it
  let fuse = $state({ id: '', ends: 0, total: 1 }); let now = $state(0);
  $effect(() => { const r = v.reaction; if (r && r.promptId !== fuse.id) fuse = { id: r.promptId, ends: performance.now() + (r.msLeft ?? 0), total: Math.max(1, r.msLeft ?? 1) }; });
  $effect(() => { void tick; if (v.reaction) now = performance.now(); });

  const me = $derived(v.hero.id);
  const fighting = $derived(v.order.length > 0 && v.phase !== 'scene' && v.phase !== 'title');
  const over = $derived(v.phase === 'victory' || v.phase === 'defeat');
  const targeting = $derived(!!picked && picked.enabled && picked.needsTarget);
  const hovered = $derived(table.hover ? v.figures[table.hover] ?? null : null);
  const info = $derived<TargetInfo | null>(targeting && picked && table.hover ? picked.targets[table.hover] ?? null : null);
  const acting = $derived(!v.isPlayerTurn && v.activeId && !over ? v.figures[v.activeId] ?? null : null);
  const odds = (t: TargetInfo) => (t.dc ? `DC ${t.dc}` : t.odds != null ? `${t.odds}%` : t.oddsRange ? `${t.oddsRange[0]}–${t.oddsRange[1]}%` : t.toHit != null ? `${t.toHit >= 0 ? '+' : ''}${t.toHit}` : '');
  const oddsNote = (t: TargetInfo) => (t.dc ? `${t.saveAbility ?? ''} save` : t.odds != null || t.oddsRange ? 'to hit' : 'to hit, armour unknown');
  const status = (f: FigureView) => (f.reveal === 0 ? 'Not yet seen' : f.out === 'dead' ? 'Out of the fight' : f.out === 'fled' ? 'Gone' : f.out === 'yielded' ? 'Has given up' : f.down ? 'Down' : f.tier === 'unhurt' ? 'Unhurt' : f.tier === 'bruised' ? 'Hurt' : f.tier === 'bloodied' ? 'Bloodied' : f.tier === 'critical' ? 'Barely standing' : '');
  const who = (id: string) => { const f = v.figures[id]; return !f ? '' : f.isHero ? 'You' : f.reveal === 0 ? '?' : f.short; };
  // where a creature card is in the window. Your own card may be behind your sheet: then it is the sheet that is struck.
  const at = (id: string, _t: number) => stage.figures.screenOf(id) ?? (id === me ? { x: Math.min(250, window.innerWidth*0.2), top: window.innerHeight - 250, y: window.innerHeight - 200 } : { x: -999, top: -999, y: -999 });
  const rest = (_t: number) => stage.dice.restAt();
  const PAINT: Record<Face, string> = { steel: '#c9d6e8', fire: '#ff7a2a', cold: '#8fd0ff', lightning: '#ffe066', thunder: '#7f9bff', psychic: '#e05cff', acid: '#b6f03a', poison: '#7fc24a', necrotic: '#8a6ab8', radiant: '#ffd76a', force: '#9a8cff', healing: '#5fd68a', ward: '#4fd8c4', plain: '#e2c184' };
  const paint = $derived(picked ? PAINT[picked.face] ?? '#e2c184' : '#e2c184');
  function say(e: SubmitEvent) { e.preventDefault(); const t = said.trim(); if (!t) return; said = ''; onsay(t); }
</script>


<div class="fight" class:drawn style:--paint={paint}>
  <!-- the order of the fight, as paper tabs -->
  {#if fighting && !over}
    <ol class="order">
      {#each v.order as id (id)}{@const f = v.figures[id]}{#if f && !f.out}<li class:on={v.activeId === id} class:foe={f.side === 'hostile'} class:me={f.isHero}>{who(id)}</li>{/if}{/each}
    </ol>
    <p class="whose">{#if v.isPlayerTurn && v.phase === 'player'}Round {v.round}. Your turn.{:else if acting}Round {v.round}. {acting.reveal === 0 ? 'Someone unseen acts.' : `${acting.short} acts.`}{/if}</p>
  {/if}

  <!-- what you would be doing to whoever is under the pointer -->
  {#if hovered && !hovered.isHero && !table.flying && !over}
    {@const p = at(hovered.id, tick)}
    <div class="chit" style:left="{p.x}px" style:top="{p.top}px">
      {#if info?.legal}
        <b>{odds(info)}</b><i>{oddsNote(info)}</i>
        {#if info.dice > 1}<span>{info.dice} dice, keep the {info.mode === 'disadvantage' ? 'lowest' : 'highest'}</span>{/if}
        {#if info.sneak}<span class:dim={!info.sneak.eligible}>{info.sneak.eligible ? `Sneak Attack, ${info.sneak.dice}d6 more` : 'No Sneak Attack'}</span>{/if}
        {#if info.needsMove}<span>You {info.needsMove} first</span>{/if}
        {#each info.reactions as r}<span class="dim">{r}</span>{/each}
      {:else if info && !info.legal}
        <i class="no">{info.reason ?? 'Not a target for this'}</i>
      {:else}
        <i>{status(hovered)}</i>
      {/if}
    </div>
  {/if}

  <!-- numbers that fly off whatever was struck -->
  {#each table.pops as p (p.id)}
    {@const s = at(p.target, tick)}
    <div class="pop {p.kind}" class:me={p.target === me} style:left="{s.x}px" style:top="{s.top}px" style:--tone={p.tone}><b>{p.text}</b>{#if p.sub}<i>{p.sub}</i>{/if}</div>
  {/each}

  <!-- the roll, read out under the dice in the order it happens: the die, what you add, what that makes, what it means -->
  {#if table.read}
    {@const r = table.read}{@const s = rest(tick)}{@const parts = r.detail.split('|').filter((x) => x && !x.startsWith('against'))}{@const vs = r.detail.split('|').find((x) => x.startsWith('against'))}
    {#key r.id}<div class="read" class:bad={r.bad} class:crit={r.crit} style:left="{s.x}px" style:top="{s.y}px">
      <i class="what">{r.label}</i>
      <div class="sum">{#each parts as part, i}<span class="part" style:animation-delay="{i*0.26}s">{part}</span>{/each}<b style:animation-delay="{parts.length*0.26}s">{parts.length > 1 ? '= ' : ''}{r.total}</b>{#if r.outcome}<em style:animation-delay="{parts.length*0.26 + 0.34}s">{r.outcome}</em>{/if}</div>
      {#if vs}<span class="vs" style:animation-delay="{parts.length*0.26 + 0.2}s">{vs}</span>{/if}
    </div>{/key}
  {/if}

  <!-- the card in your hand, in words -->
  {#if picked && !table.flying && v.phase === 'player'}
    <div class="note">
      <h3>{picked.name}</h3>
      {#each picked.detail.slice(0, 4) as d}<p>{d}</p>{/each}
      {#if !picked.enabled}<p class="warn">{picked.disabledReason}</p>
      {:else if picked.options}<div class="opts">{#each picked.options as o}<button onclick={() => onoption(o)}>{o}</button>{/each}</div>
      {:else if picked.needsTarget}<p class="do">Choose who.</p>
      {:else}<button class="go" onclick={onplay}>Do it</button>{/if}
    </div>
  {/if}
  {#if table.hint}<p class="hintline">{table.hint}</p>{/if}

  <!-- your turn: say something that is not on a card, take the last thing back, or let the turn go -->
  {#if v.isPlayerTurn && v.phase === 'player' && !table.flying}
    <div class="side">
      <button class="end" onclick={onend}>End turn</button>
      {#if v.canUndo}<button class="undo" onclick={onundo}>Take that back</button>{/if}
    </div>
    {#if !picked}<form class="say" onsubmit={say}><input bind:value={said} placeholder="Say what you do…" autocomplete="off" spellcheck="false" /></form>{/if}
  {/if}

  <!-- someone else's turn, and you are offered a way in. The drawing is rubbed back to bare paper where the question is written. -->
  {#if v.reaction || v.choice || v.pendingRoll}<div class="bare"></div>{/if}
  {#if v.reaction}
    {@const r = v.reaction}
    <div class="offer">
      <h2>{r.title}</h2><p>{r.line}</p>
      <div class="slips">
        {#each r.options as o}<button class="slip" disabled={!o.enabled} onclick={() => onanswer('reaction', r.promptId, o.id)}><b>{o.big}</b><strong>{o.name}</strong><i>{o.enabled ? o.verdict : o.note}</i><small>{o.cost}</small></button>{/each}
        <button class="slip pass" onclick={() => onanswer('reaction', r.promptId, 'pass')}><strong>Let it land</strong><i>Keep your reaction</i></button>
      </div>
      {#if r.msLeft != null}<div class="fuse"><span style:width="{Math.max(0, (fuse.ends - now)/fuse.total)*100}%"></span></div>{/if}
    </div>
  {:else if v.choice}
    {@const c = v.choice}
    <div class="offer">
      <h2>{c.title}</h2><p>{c.line}</p>
      <div class="slips">{#each c.options as o}<button class="slip" class:pass={o.tone !== 'good'} onclick={() => onanswer('choice', c.promptId, o.id)}><strong>{o.label}</strong><i>{o.note}</i></button>{/each}</div>
    </div>
  {:else if v.pendingRoll}
    {@const q = v.pendingRoll}
    <div class="offer">
      <h2>{q.title}</h2><p>{q.line || q.reason}</p>
      <div class="slips"><button class="slip" onclick={() => onanswer('roll', q.promptId, '')}><b>d20</b><strong>{q.label}</strong><i>{q.dc != null ? `${q.dc} or higher` : 'Roll and see'}</i></button></div>
    </div>
  {/if}

  <!-- the big words -->
  {#if table.banner}{#key table.banner.id}<div class="banner {table.banner.kind}"><b>{table.banner.text}</b></div>{/key}{/if}

  {#if over}
    <div class="endcard">
      <p>{v.phase === 'victory' ? `${v.stats.rounds} ${v.stats.rounds === 1 ? 'round' : 'rounds'}. ${v.stats.dealt} dealt, ${v.stats.taken} taken${v.stats.crits ? `, ${v.stats.crits} ${v.stats.crits === 1 ? 'critical' : 'criticals'}` : ''}.` : 'It ends here, this time.'}</p>
      <button onclick={() => window.location.reload()}>Again</button>
    </div>
  {/if}
</div>

<style>
  .fight { position: absolute; inset: 0; pointer-events: none; font-family: var(--serif); color: #f6efdc; z-index: 4; }
  .fight button, .fight form { pointer-events: auto; }
  /* the order of the fight is lettering on the picture, not a row of boxes */
  .order { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); display: flex; gap: 26px; margin: 0; padding: 0; list-style: none; align-items: baseline; }
  .order li { font-size: 21px; font-style: italic; font-weight: 600; opacity: .62; white-space: nowrap; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 16px rgba(0,0,0,.85); padding-bottom: 3px; border-bottom: 3px solid #2f7fd6; transition: font-size .3s cubic-bezier(.2,.9,.25,1.3), opacity .3s; }
  .order li.foe { border-bottom-color: #c0182a; } .order li.me { border-bottom-color: #e2c184; }
  .order li.on { opacity: 1; font-size: 36px; font-weight: 700; border-bottom-width: 5px; }
  .whose { position: absolute; top: 70px; left: 0; right: 0; margin: 0; text-align: center; font-style: italic; font-size: 20px; text-shadow: 0 2px 0 rgba(0,0,0,.55), 0 0 18px rgba(0,0,0,.8); }
  /* while the room is a pen drawing, the lettering on it is ink */
  .fight.drawn { color: #1b1114; }
  .fight.drawn .order li, .fight.drawn .whose, .fight.drawn .offer h2, .fight.drawn .offer p { text-shadow: none; }

  .chit { position: absolute; transform: translate(-50%, -100%) translateY(-12px) rotate(-1.5deg); padding: 9px 16px 10px; background: linear-gradient(#f8f0dd, #e6dabf); color: #1b1114; border-radius: 3px 5px 4px 6px; box-shadow: 0 10px 22px rgba(10,4,8,.55); display: flex; flex-direction: column; align-items: center; gap: 1px; white-space: nowrap; animation: chit .18s cubic-bezier(.2,.9,.25,1.3) both; }
  .chit b { font-size: 46px; line-height: .95; font-style: italic; font-weight: 700; letter-spacing: -.03em; }
  .chit i { font-size: 16px; } .chit i.no { font-size: 18px; color: #7a1420; max-width: 240px; white-space: normal; text-align: center; }
  .chit span { font-size: 15px; font-weight: 600; } .chit span.dim { font-weight: 400; color: #5a4a44; font-style: italic; }
  @keyframes chit { from { opacity: 0; transform: translate(-50%, -100%) translateY(0) rotate(2deg) scale(.9); } }

  .pop { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; white-space: nowrap; animation: pop 1.7s cubic-bezier(.15,.8,.3,1) both; }
  .pop b { font-family: 'Archivo', sans-serif; font-stretch: 62%; font-weight: 900; font-size: 104px; line-height: .82; letter-spacing: -.02em; color: var(--tone); -webkit-text-stroke: 5px #fff4dc; paint-order: stroke fill; text-shadow: 0 6px 0 #1b1114, 0 0 34px rgba(0,0,0,.9); }
  .pop i { margin-top: 6px; font-size: 19px; font-weight: 600; color: #fff4dc; text-shadow: 0 2px 0 #1b1114, 0 0 12px #000; }
  .pop.word b, .pop.miss b { font-family: var(--serif); font-stretch: normal; font-style: italic; font-weight: 700; font-size: 44px; -webkit-text-stroke: 0; text-shadow: 0 3px 0 #1b1114, 0 0 18px #000; }
  .pop i { background: rgba(20,8,12,.55); padding: 1px 10px 3px; border-radius: 3px; }
  .pop.crit b { font-size: 132px; } .pop.me b { font-size: 80px; }
  @keyframes pop { 0% { opacity: 0; transform: translate(-50%, 0) scale(.4) rotate(-6deg); } 12% { opacity: 1; transform: translate(-50%, -70%) scale(1.18) rotate(2deg); } 22% { transform: translate(-50%, -62%) scale(1) rotate(0); } 78% { opacity: 1; transform: translate(-50%, -86%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -120%) scale(.96); } }

  .read { position: absolute; transform: translate(-50%, 0); margin-top: clamp(84px, 13vh, 150px); display: flex; flex-direction: column; align-items: center; white-space: nowrap; text-shadow: 0 3px 0 rgba(10,4,8,.85), 0 0 26px rgba(0,0,0,.95); }
  .read .what { font-size: 24px; font-style: italic; opacity: .95; }
  .sum { display: flex; align-items: baseline; gap: 18px; }
  .sum .part { font-size: clamp(34px, 3.6vw, 50px); font-style: italic; font-weight: 600; animation: part .3s cubic-bezier(.2,.9,.25,1.3) both; }
  .sum b { font-family: 'Archivo', sans-serif; font-stretch: 62%; font-weight: 900; font-size: clamp(84px, 9vw, 128px); line-height: .9; animation: total .34s cubic-bezier(.2,.9,.25,1.4) both; }
  .sum em { font-size: clamp(40px, 4.2vw, 58px); font-weight: 700; color: #ffd98a; margin-left: 8px; animation: stamp .3s cubic-bezier(.2,.9,.25,1.5) both; }
  .read.bad em { color: #cfc4b0; } .read.crit em, .read.crit .sum b { color: #ffcf5a; }
  .read .vs { font-size: 20px; opacity: 0; animation: part .3s both; animation-fill-mode: both; }
  @keyframes part { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
  @keyframes total { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
  @keyframes stamp { from { opacity: 0; transform: scale(1.8) rotate(-8deg); } to { opacity: 1; transform: rotate(-3deg); } }

  .note { position: absolute; left: 26px; bottom: 196px; width: min(340px, 27vw); padding: 14px 18px 16px; background: linear-gradient(#f8f0dd, #e6dabf); color: #1b1114; border-radius: 3px 6px 4px 7px; box-shadow: 0 14px 30px rgba(10,4,8,.6); transform: rotate(-.6deg); pointer-events: auto; animation: chit .2s both; border-top: 6px solid var(--paint); }
  .note h3 { margin: 0 0 4px; font-size: 26px; font-style: italic; letter-spacing: -.01em; }
  .note p { margin: 3px 0; font-size: 16.5px; line-height: 1.28; } .note .warn { color: #8a1420; font-weight: 700; } .note .do { font-style: italic; font-weight: 700; margin-top: 8px; }
  .note .go, .opts button { margin-top: 9px; padding: 7px 18px 8px; font: italic 700 20px var(--serif); color: #f6efdc; background: #1b1114; border: 0; border-radius: 3px; cursor: pointer; }
  .opts { display: flex; gap: 8px; flex-wrap: wrap; }
  .hintline { position: absolute; left: 0; right: 0; bottom: 312px; margin: 0; text-align: center; font-size: 21px; font-style: italic; text-shadow: 0 2px 0 #000, 0 0 16px #000; }

  .side { position: absolute; right: 0; top: 44%; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
  .end { padding: 12px 26px 14px 30px; font: italic 700 27px var(--serif); color: #1b1114; background: linear-gradient(#f8f0dd, #e2d5b8); border: 0; border-radius: 4px 0 0 7px; box-shadow: 0 10px 24px rgba(10,4,8,.6); cursor: pointer; transition: transform .2s cubic-bezier(.2,.9,.25,1.3); border-left: 7px solid #e2c184; }
  .end:hover { transform: translateX(-8px); }
  .undo { padding: 6px 20px 8px; font: italic 500 18px var(--serif); color: #f6efdc; background: rgba(20,10,14,.55); border: 0; border-radius: 4px 0 0 4px; cursor: pointer; }
  .say { position: absolute; left: 0; right: 0; top: 104px; display: flex; justify-content: center; }
  .say input { width: min(420px, 100%); padding: 4px 6px 6px; font: italic 500 20px var(--serif); color: #f6efdc; background: transparent; border: 0; border-bottom: 2px dashed rgba(246,239,220,.5); outline: none; text-align: center; text-shadow: 0 2px 0 #000; }
  .say input::placeholder { color: rgba(246,239,220,.62); } .say input:focus { border-bottom-style: solid; border-bottom-color: #f6efdc; }

  .bare { position: absolute; inset: 0; background: radial-gradient(58% 46% at 50% 38%, rgba(238,229,206,.95), rgba(238,229,206,.86) 52%, rgba(238,229,206,0) 100%); animation: bare .5s .25s both; }
  @keyframes bare { from { opacity: 0; } }
  .offer { position: absolute; left: 50%; top: 20%; transform: translateX(-50%); text-align: center; animation: offer .3s cubic-bezier(.2,.9,.25,1.2) both; }
  .offer h2 { margin: 0; font-size: clamp(34px, 3.6vw, 58px); font-style: italic; letter-spacing: -.02em; text-shadow: 0 3px 0 rgba(10,4,8,.8), 0 0 26px #000; }
  .offer p { margin: 4px 0 18px; font-size: 22px; text-shadow: 0 2px 0 #000, 0 0 16px #000; }
  .slips { display: flex; gap: 16px; justify-content: center; }
  .slip { width: 196px; min-height: 150px; padding: 14px 14px 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; text-align: left; color: #1b1114; background: linear-gradient(#f8f0dd, #e6dabf); border: 0; border-top: 7px solid #4fd8c4; border-radius: 3px 6px 5px 7px; box-shadow: 0 16px 34px rgba(10,4,8,.65); cursor: pointer; font-family: var(--serif); transition: transform .2s cubic-bezier(.2,.9,.25,1.3); }
  .slip:nth-child(odd) { transform: rotate(-1.6deg); } .slip:nth-child(even) { transform: rotate(1.2deg); }
  .slip:hover:not(:disabled) { transform: translateY(-10px) scale(1.05); }
  .slip:disabled { filter: saturate(.3) brightness(.75); cursor: default; }
  .slip.pass { border-top-color: #8a7a6a; }
  .slip b { font-size: 42px; line-height: 1; font-style: italic; letter-spacing: -.03em; } .slip strong { font-size: 22px; line-height: 1.05; } .slip i { font-size: 16px; line-height: 1.2; } .slip small { margin-top: auto; font-size: 14px; color: #5a4a44; }
  .fuse { margin: 18px auto 0; width: 420px; height: 5px; background: rgba(246,239,220,.22); border-radius: 3px; overflow: hidden; } .fuse span { display: block; height: 100%; background: linear-gradient(90deg, #ff7a1e, #ffe0a0); box-shadow: 0 0 12px #ff7a1e; }
  @keyframes offer { from { opacity: 0; transform: translateX(-50%) translateY(18px); } }

  .banner { position: absolute; left: 0; right: 0; top: 30%; text-align: center; animation: banner 1.3s cubic-bezier(.15,.8,.3,1) both; }
  .banner b { display: block; font-family: 'Archivo', sans-serif; font-stretch: 62%; font-weight: 900; font-size: clamp(90px, 13vw, 230px); line-height: .84; letter-spacing: -.02em; color: #f9f0dc; text-shadow: 0 6px 0 rgba(10,4,8,.75), 0 0 60px rgba(10,4,8,.7); text-transform: uppercase; }
  .banner.turn b { font-size: clamp(70px, 9vw, 160px); color: #ffe4a6; } .banner.crit b { color: #ffcf5a; } .banner.victory { animation-duration: 4.2s; top: 24%; }
  @keyframes banner { 0% { opacity: 0; transform: translateY(40px) scale(1.06); letter-spacing: .1em; } 16% { opacity: 1; transform: none; } 76% { opacity: 1; } 100% { opacity: 0; transform: translateY(-16px); } }

  .endcard { position: absolute; left: 0; right: 0; top: 70%; text-align: center; animation: offer .6s 1.8s both; }
  .endcard p { margin: 0 0 16px; font-size: 26px; font-style: italic; text-shadow: 0 2px 0 #000, 0 0 18px #000; }
  .endcard button { padding: 10px 34px 12px; font: italic 700 26px var(--serif); color: #1b1114; background: linear-gradient(#f8f0dd, #e2d5b8); border: 0; border-radius: 4px; box-shadow: 0 10px 24px rgba(10,4,8,.6); cursor: pointer; }
</style>
