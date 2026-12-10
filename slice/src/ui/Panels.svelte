<script lang="ts">
  import { ui } from '../app/store.svelte';
  import { restart, setArt, setPoses, stage } from '../app/game';
  import { sound } from '../app/audio';
  const v = $derived(ui.view!);
  const party = $derived(Object.values(v.figures).filter((f) => f.side === 'party'));
  const foes = $derived(Object.values(v.figures).filter((f) => f.side === 'hostile'));
  function vol(k: 'master' | 'sfx' | 'music' | 'amb', e: Event) { const n = Number((e.target as HTMLInputElement).value); ui.settings[k] = n; sound.setVol(k, n); }
  function close() { ui.panel = null; sound.play('ui.close'); }
  const tone = (t?: string) => (t === 'crit' ? 'var(--gold)' : t === 'hit' ? 'var(--cream)' : t === 'miss' ? 'var(--mute)' : t === 'bad' ? 'var(--red)' : t === 'heal' ? 'var(--teal)' : t === 'say' ? 'var(--brass)' : 'var(--mute)');
</script>

{#if ui.panel}
  <button class="scrim" aria-label="Close" onclick={close}></button>
  <aside class="panel" style:bottom="{ui.view ? window.innerHeight - ui.tableTop + 14 : 0}px">
    <header><span class="lab">{ui.panel === 'log' ? 'The log' : ui.panel === 'party' ? 'The table' : 'Menu'}</span><button class="lab x" onclick={close}>Close</button></header>
    {#if ui.panel === 'log'}
      <div class="scroll">
        {#each [...v.log].reverse() as l (l.id)}
          <div class="entry"><span class="lab r">R{l.round}</span><div><span class="f who" style:color={tone(l.tone)}>{l.who}</span> <span class="f txt">{l.text}</span>{#if l.detail}<span class="sm det">{l.detail}</span>{/if}</div></div>
        {/each}
        {#if !v.log.length}<span class="f none">Nothing has happened yet.</span>{/if}
      </div>
    {:else if ui.panel === 'party'}
      <div class="scroll">
        <span class="lab sec">Your side</span>
        {#each party as f (f.id)}
          <div class="who2"><span class="f n">{f.isHero ? `${f.name} (you)` : f.name}</span>{#if f.hp}<span class="a hp">{f.hp.cur}<small>/ {f.hp.max}</small></span>{/if}
            <span class="bar"><span style:width="{f.hpFrac * 100}%" class:low={f.hpFrac <= 0.5}></span></span>
            <span class="sm c">{[f.ac != null ? `AC ${f.ac}` : '', f.down ? 'Down' : '', ...f.conditions, ...f.effects, f.concentration ? `Holding ${f.concentration}` : '', f.reactionReady ? 'Reaction ready' : 'Reaction spent'].filter(Boolean).join(' · ')}</span></div>
        {/each}
        <span class="lab sec">Against you</span>
        {#each foes as f (f.id)}
          <div class="who2" class:dead={f.dead}><span class="f n">{f.reveal === 0 ? 'Something unseen' : f.name}</span>
            <span class="sm c">{f.dead ? 'Out of the fight' : [f.reveal === 0 ? 'Unknown' : f.tier, f.ac != null ? `AC ${f.ac}` : f.acRange ? `AC ${f.acRange[0]}–${f.acRange[1]}` : 'AC not learned', ...f.conditions, ...f.effects].filter(Boolean).join(' · ')}</span></div>
        {/each}
        <span class="lab sec">Places</span>
        {#each v.zones as z (z.id)}<div class="who2"><span class="f n">{z.name}{z.here ? ' (you are here)' : ''}</span><span class="sm c">{z.note}{z.locked ? ' · locked' : ''}</span></div>{/each}
      </div>
    {:else}
      <div class="scroll">
        <span class="lab sec">Sound</span>
        {#each [['master', 'Everything'], ['sfx', 'Effects'], ['amb', 'The room'], ['music', 'Music']] as [k, label]}
          <label class="sl"><span class="f">{label}</span><input type="range" min="0" max="1" step="0.05" value={ui.settings[k as 'master']} oninput={(e) => vol(k as 'master', e)} /></label>
        {/each}
        <span class="lab sec">Feel</span>
        <label class="sl"><span class="f">Drama</span><input type="range" min="0.4" max="1.6" step="0.1" bind:value={ui.settings.drama} oninput={() => { stage.drama = ui.settings.drama; }} /></label>
        <label class="sl"><span class="f">Speed</span><input type="range" min="0.7" max="2" step="0.1" bind:value={ui.settings.speed} /></label>
        <span class="lab sec">Art step for the whole cast</span>
        <div class="seg">
          <button class="lab" class:on={ui.settings.art === 'painted'} onclick={() => setArt('painted')}>Painted</button>
          <button class="lab" class:on={ui.settings.art === 'ink'} onclick={() => setArt('ink')}>Ink shadows</button>
        </div>
        <span class="sm help">Ink is what a creature with no art looks like. Every effect works the same on it.</span>
        <span class="lab sec">Pictures per figure</span>
        <div class="seg">
          <button class="lab" class:on={!ui.settings.poses} onclick={() => setPoses(false)}>One picture</button>
          <button class="lab" class:on={ui.settings.poses} onclick={() => setPoses(true)}>Painted poses</button>
        </div>
        <span class="sm help">One picture is the rule: every pose is that picture bent and tipped in code. Painted poses are an extra, where a figure has them.</span>
        <span class="lab sec">Under the hood</span>
        <label class="ck"><input type="checkbox" bind:checked={ui.showMatch} /><span class="f">Show what the matchmaker picked</span></label>
        <span class="lab sec">Keys</span>
        <span class="sm help">Q W E R T: pick up a ready card · Enter: play it · Esc: put it back · N: end turn · Z: undo · C: sheet · L: log · P: table</span>
        <button class="again" onclick={restart}><span class="lab">Start the fight again</span></button>
        <span class="sm help">The rules run on the real engine. No DM is connected here: “Say what you do” is answered by a small stand-in that calls a fitting check.</span>
      </div>
    {/if}
  </aside>
{/if}

<style>
  .scrim { position: absolute; inset: 0; z-index: 44; cursor: default; }
  .panel { position: absolute; right: 26px; top: 62px; width: 380px; z-index: 46; display: flex; flex-direction: column; background: rgba(16,10,13,.95); border: 1px solid rgba(208,168,92,.4); box-shadow: 0 24px 60px rgba(0,0,0,.6); animation: slide .25s cubic-bezier(.2,.9,.2,1) both; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px 10px; border-bottom: 1px solid rgba(239,230,210,.14); } header .lab { color: var(--brass); } .x { color: var(--mute) !important; } .x:hover { color: var(--cream) !important; }
  .scroll { flex: 1; overflow-y: auto; padding: 12px 18px 18px; display: flex; flex-direction: column; gap: 9px; min-height: 0; }
  .entry { display: flex; gap: 10px; align-items: baseline; } .r { font-size: 9px !important; color: var(--mute); width: 22px; flex: none; }
  .who { font-weight: 600; font-size: 14px; } .txt { font-size: 14px; line-height: 1.35; color: var(--cream); } .det { display: block; font-size: 11.5px; color: var(--mute); margin-top: 1px; line-height: 1.3; }
  .none { font-style: italic; color: var(--mute); }
  .sec { color: var(--red); margin-top: 8px; padding-bottom: 5px; border-bottom: 1px solid rgba(239,230,210,.14); display: block; }
  .who2 { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: baseline; } .who2 .n { font-size: 15px; font-weight: 600; } .who2 .hp { font-size: 20px; font-weight: 700; } .who2 small { font-size: 12px; color: var(--mute); margin-left: 3px; font-weight: 500; }
  .who2 .bar { grid-column: 1 / -1; height: 3px; background: rgba(239,230,210,.18); } .who2 .bar span { display: block; height: 3px; background: var(--cream); transition: width .5s; } .who2 .bar span.low { background: var(--red); }
  .who2 .c { grid-column: 1 / -1; color: var(--mute); font-size: 12px; text-transform: none; } .who2.dead { opacity: .45; }
  .sl { display: flex; align-items: center; gap: 14px; } .sl .f { width: 96px; font-size: 14px; } .sl input { flex: 1; accent-color: #d0a85c; }
  .seg { display: flex; gap: 0; } .seg button { flex: 1; height: 36px; display: grid; place-items: center; border: 1px solid rgba(239,230,210,.3); color: var(--mute); transition: all .15s; } .seg button.on { border-color: var(--brass); color: var(--cream); background: rgba(208,168,92,.16); }
  .help { color: var(--mute); line-height: 1.4; font-size: 12px; } .ck { display: flex; gap: 10px; align-items: center; } .ck .f { font-size: 14px; } .ck input { accent-color: #d0a85c; }
  .again { margin-top: 10px; height: 42px; border: 1px solid var(--brass); display: grid; place-items: center; transition: background .15s; } .again:hover { background: rgba(208,168,92,.18); }
  @keyframes slide { from { opacity: 0; transform: translateX(24px); } }
</style>
