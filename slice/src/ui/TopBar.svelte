<script lang="ts">
  import { ui } from '../app/store.svelte';
  import { sound } from '../app/audio';
  import { headStyle, tierFilter } from './figart';
  const v = $derived(ui.view!);
  const order = $derived(v.order.map((id) => v.figures[id]).filter(Boolean));
  const turnLine = $derived(ui.intro ? '' : v.phase === 'victory' ? 'The fight is over' : v.isPlayerTurn ? 'Your turn' : v.activeId && v.figures[v.activeId] ? `${v.figures[v.activeId].short} is acting` : '');
  function open(p: 'log' | 'party' | 'menu') { ui.panel = ui.panel === p ? null : p; sound.play('ui.tab'); }
</script>

<div class="where shadow">
  <span class="lab" class:mine={v.isPlayerTurn}>{ui.intro ? 'Red dusk on the docks' : `Round ${v.round}${turnLine ? ` · ${turnLine}` : ''}`}</span>
  <span class="f place">{v.place}</span>
  <span class="lab sub">{v.zoneLabel} · {v.vibe}</span>
</div>

<div class="banners">
  {#each order as f, i (f.id)}
    {@const active = f.active}
    {@const W = active ? 58 : 44}
    {@const H = active ? 84 : 60}
    <div class="pen" class:active class:foe={f.side === 'hostile'} class:dead={f.dead} class:down={f.down} class:in={i < ui.bannersShown || !ui.intro} style:--i={i}>
      <span class="cord"></span>
      <span class="cloth" style:width="{W}px" style:height="{H}px">
        {#if f.reveal === 0}<span class="face unknown"><b class="f">?</b></span>{:else}<span class="face" style="{headStyle(f.art, W - 4, H - 4)}filter:{tierFilter(f.reveal, ui.settings.art === 'ink')};"></span>{/if}
        {#each Array(Math.min(4, f.notches)) as _, n}<span class="notch" style:left="{6 + n * 7}px"></span>{/each}
      </span>
      <span class="f nm shadow">{f.reveal === 0 ? '?' : f.isHero ? 'You' : f.short}</span>
      {#if f.hp && !f.dead}
        <span class="hp"><span style:width="{Math.max(0, f.hpFrac) * 100}%" class:low={f.hpFrac <= 0.5}></span></span>
      {:else if !f.dead && f.reveal > 0}
        <span class="lab tier shadow" class:hurt={f.tier === 'bloodied' || f.tier === 'critical'}>{f.tier === 'healthy' ? '' : f.tier}</span>
      {/if}
      {#if active}<span class="lab act shadow">Acting</span>{/if}
    </div>
  {/each}
</div>

<div class="right shadow">
  <button class="lab" class:on={ui.panel === 'log'} onclick={() => open('log')}>Log</button>
  <button class="lab" class:on={ui.panel === 'party'} onclick={() => open('party')}>Party</button>
  <button aria-label="Menu" class:on={ui.panel === 'menu'} onclick={() => open('menu')}>
    <svg width="20" height="14" viewBox="0 0 20 14"><path d="M0 1h20M0 7h20M0 13h12" stroke="currentColor" stroke-width="1.4" fill="none" /></svg>
  </button>
</div>

<style>
  .where { position: absolute; left: 40px; top: 24px; z-index: 30; display: flex; flex-direction: column; gap: 4px; pointer-events: none; }
  .where .lab { color: var(--mute); transition: color .3s; } .where .lab.mine { color: var(--brass); }
  .place { font-size: 17px; font-weight: 600; color: var(--cream); }
  .sub { font-size: 9.5px !important; }
  .banners { position: absolute; left: 50%; top: 0; z-index: 30; transform: translateX(-50%); display: flex; gap: 12px; align-items: flex-start; pointer-events: none; }
  .pen { display: flex; flex-direction: column; align-items: center; opacity: 0; transform: translateY(-70px) scaleY(.4); transform-origin: 50% 0; transition: opacity .25s, transform .5s cubic-bezier(.2,1.5,.3,1), filter .4s; min-width: 46px; }
  .pen.in { opacity: 1; transform: none; }
  .cord { width: 1px; height: 14px; background: rgba(239,230,210,.4); } .active .cord { height: 10px; }
  .cloth { position: relative; display: block; padding: 2px; background: rgba(239,230,210,.55); clip-path: polygon(0 0, 100% 0, 100% 82%, 50% 100%, 0 82%); transition: width .35s cubic-bezier(.2,.9,.2,1), height .35s cubic-bezier(.2,.9,.2,1), background .3s; animation: sway 4s ease-in-out infinite; animation-delay: calc(var(--i) * -.6s); transform-origin: 50% 0; }
  .foe .cloth { background: rgba(226,83,91,.78); } .active .cloth { background: var(--brass); }
  .face { display: block; width: 100%; height: 100%; background-color: #2a1018; clip-path: polygon(0 0, 100% 0, 100% 82%, 50% 100%, 0 82%); }
  .face.unknown { display: grid; place-items: center; background: #1b161d; } .face.unknown b { font-size: 22px; font-style: italic; color: var(--mute); transform: translateY(-4px); }
  .notch { position: absolute; top: 0; width: 0; height: 0; border-left: 3px solid transparent; border-right: 3px solid transparent; border-top: 7px solid var(--gold); }
  .nm { font-size: 12.5px; color: var(--mute); margin-top: 5px; white-space: nowrap; } .active .nm { font-size: 15px; font-weight: 600; color: var(--cream); }
  .hp { width: 34px; height: 2px; background: rgba(239,230,210,.25); margin-top: 3px; } .hp span { display: block; height: 2px; background: var(--cream); transition: width .5s cubic-bezier(.2,.8,.2,1); } .hp span.low { background: var(--red); }
  .tier { font-size: 8.5px !important; color: var(--mute); margin-top: 3px; } .tier.hurt { color: var(--red); }
  .act { font-size: 9.5px !important; color: var(--brass); margin-top: 3px; }
  .dead { filter: grayscale(1) brightness(.5); } .dead .cloth { clip-path: polygon(0 0, 100% 0, 100% 46%, 62% 58%, 44% 44%, 0 60%); animation: none; }
  .down .cloth { transform: rotate(9deg) translateY(4px); animation: none; }
  .right { position: absolute; right: 40px; top: 20px; z-index: 30; display: flex; gap: 6px; align-items: center; }
  .right button { color: var(--cream); padding: 8px 9px; transition: color .15s; } .right button:hover, .right button.on { color: var(--brass); }
  @keyframes sway { 0%, 100% { transform: rotate(-1.4deg); } 50% { transform: rotate(1.4deg); } }
</style>
