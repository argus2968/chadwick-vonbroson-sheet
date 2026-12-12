<script lang="ts">
  // Your character, as a sheet of paper. At rest only the top of it shows: your name, hit points, armour and the three marks
  // you spend. Pull it up and the whole character is there to read. While it is up, the world behind falls back to ink.
  import type { HeroView } from '@table/stage';
  let { hero, open, ontoggle, hit = 0, assets }: { hero: HeroView; open: boolean; ontoggle: () => void; hit?: number; assets: string } = $props();
  let shaking = $state(false);
  $effect(() => { if (!hit) return; shaking = true; const t = setTimeout(() => { shaking = false; }, 460); return () => clearTimeout(t); });
  const sign = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
  const AB: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const lvl = (n: number) => (n === 0 ? 'Cantrip' : `Level ${n}`);
</script>

<aside class="sheet" class:open class:shaking>
  <button class="head" onclick={ontoggle} aria-label={open ? 'Put the sheet down' : 'Pull up your sheet'}>
    <span class="who"><b>{hero.name}</b><i>{hero.classLine}</i></span>
    <span class="nums">
      <span class="hp" class:hurt={hero.hp <= hero.maxHp / 2}><b>{hero.hp}</b><i>of {hero.maxHp}{hero.tempHp ? `, ${hero.tempHp} extra` : ''}</i></span>
      <span class="ac"><b>{hero.ac}</b><i>armour</i></span>
      <span class="toks"><img alt="action" class:spent={hero.economy.action} src="{assets}kit/tokens/tok_seal.webp" /><img alt="bonus action" class:spent={hero.economy.bonus} src="{assets}kit/tokens/tok_tri.webp" /><img alt="reaction" class:spent={hero.economy.reaction} src="{assets}kit/tokens/tok_gem.webp" /></span>
    </span>
    <span class="pull">{open ? 'Put it down' : 'Pull up the whole sheet'}</span>
  </button>
  <div class="body">
    <p class="states">{hero.move.left} ft to move{#each hero.states as s}<span class={s.tone}>{s.label}</span>{/each}{#if hero.concentration}<span class="info">holding {hero.concentration}</span>{/if}</p>
    <section class="abil">
      {#each hero.abilities as a}<div><b>{sign(a.mod)}</b><i>{AB[a.key] ?? a.key}</i><span>save {sign(a.save)}{a.proficient ? ' ●' : ''}</span></div>{/each}
    </section>
    <section class="cols">
      <div>
        <h3>Skills</h3>
        <ul class="skills">{#each hero.skills as s}<li><span>{s.rank >= 2 ? '●●' : s.rank === 1 ? '●' : ''}</span>{s.name}<b>{sign(s.bonus)}</b></li>{/each}</ul>
      </div>
      <div>
        <h3>At a glance</h3>
        <ul class="facts">
          <li>Initiative<b>{sign(hero.initiative)}</b></li>
          <li>Passive Perception<b>{hero.passives.perception}</b></li>
          <li>Passive Insight<b>{hero.passives.insight}</b></li>
          <li>Passive Investigation<b>{hero.passives.investigation}</b></li>
          <li>Spell save<b>DC {hero.spellDc}</b></li>
          <li>Spell attack<b>{sign(hero.spellAttack)}</b></li>
        </ul>
        <p class="plain">{hero.speedText}</p>
        {#if hero.senses.length}<p class="plain">{hero.senses.join(', ')}</p>{/if}
        {#if hero.resistances.length}<p class="plain">Resists {hero.resistances.map((r) => r.replace(/\s*resistance$/i, '').toLowerCase()).join(', ')}</p>{/if}
        <h3>What you have left</h3>
        <ul class="pools">{#each hero.pools as p}<li>{p.name}<span>{#each Array(p.max) as _, i}<em class:gone={i >= p.cur}></em>{/each}</span></li>{/each}</ul>
      </div>
    </section>
    {#if hero.spells.length}<h3>Spells</h3>
    <ul class="list">{#each hero.spells as s}<li><b>{s.name}</b><i>{lvl(s.level)}{s.meta ? `, ${s.meta}` : ''}</i><p>{s.detail}</p></li>{/each}</ul>{/if}
    {#each hero.features as g}
      <h3>{g.group}</h3>
      <ul class="list">{#each g.items as f}<li><b>{f.name}</b><p>{f.text}</p></li>{/each}</ul>
    {/each}
    <h3>What you carry</h3>
    <ul class="items">{#each hero.items as it}<li><b>{it.name}{it.qty > 1 ? ` ×${it.qty}` : ''}</b>{#if it.note}<i>{it.note}</i>{/if}</li>{/each}</ul>
    <p class="plain">{hero.coins}</p>
    <h3>Who you are</h3>
    <p class="plain">{hero.identity.race}. {hero.identity.background}. {hero.identity.alignment}.</p>
    {#if hero.identity.details}<p class="plain">{hero.identity.details}</p>{/if}
  </div>
</aside>

<style>
  .sheet { position: absolute; left: 22px; bottom: 0; width: min(455px, 38vw); height: 94vh; display: flex; flex-direction: column; color: #1b1114; font-family: var(--serif); z-index: 6;
    background: radial-gradient(140% 60% at 30% 0%, #f7f0de, #ece1c9 60%, #e2d5b8); border-radius: 4px 10px 0 0; box-shadow: 0 1px 0 #fffaf0 inset, 0 -18px 50px rgba(10,4,8,.5), 0 0 0 1px rgba(60,40,20,.25);
    transform: translateY(calc(100% - 172px)) rotate(-1.2deg); transform-origin: 20% 100%; transition: transform .6s cubic-bezier(.2,.9,.2,1), width .5s cubic-bezier(.2,.9,.2,1); }
  .sheet.open { transform: translateY(0) rotate(0deg); width: min(640px, 48vw); }
  .sheet:not(.open) .who i { display: none; }
  .head { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 8px; padding: 14px 26px 10px; border-bottom: 3px solid #1b1114; position: relative; }
  .who { display: flex; align-items: baseline; gap: 14px; min-width: 0; }
  .who b { font-size: 29px; line-height: 1; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; } .who i { font-size: 17px; color: #4a3a34; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nums { display: flex; align-items: flex-end; gap: 16px; }
  .hp b { font-size: 84px; line-height: .8; font-style: italic; font-weight: 700; letter-spacing: -.04em; } .hp.hurt b { color: #a8202c; }
  .ac b { font-size: 58px; line-height: .8; font-style: italic; font-weight: 600; color: #3a2a2c; }
  .hp, .ac { display: flex; align-items: baseline; gap: 8px; } .hp i, .ac i { font-size: 17px; color: #4a3a34; }
  .toks { display: flex; gap: 8px; align-self: center; margin-left: auto; } .toks img { height: 40px; width: auto; transition: filter .3s, transform .4s; filter: drop-shadow(0 2px 2px rgba(0,0,0,.35)); } .toks img.spent { filter: grayscale(1) brightness(.55) opacity(.5); transform: rotateY(180deg) scale(.9); }
  .pull { align-self: flex-start; font-size: 17px; font-style: italic; color: #6b5a50; border-bottom: 1px solid rgba(27,17,20,.35); }
  .body { flex: 1; overflow-y: auto; padding: 14px 26px 60px; scrollbar-width: thin; }
  .states { margin: 0 0 14px; font-size: 19px; font-style: italic; } .states span { margin-left: 14px; } .states .good { color: #1d5f58; } .states .bad { color: #a8202c; }
  .abil { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; padding-bottom: 14px; border-bottom: 1px solid rgba(27,17,20,.3); }
  .abil div { display: flex; flex-direction: column; align-items: center; } .abil b { font-size: 46px; line-height: .9; font-style: italic; font-weight: 700; letter-spacing: -.03em; } .abil i { font-size: 15px; font-style: normal; font-weight: 600; margin-top: 4px; } .abil span { font-size: 15px; color: #4a3a34; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 30px; }
  h3 { margin: 20px 0 8px; font-size: 25px; font-style: italic; font-weight: 700; letter-spacing: -.01em; border-bottom: 1px solid rgba(27,17,20,.3); padding-bottom: 3px; }
  ul { list-style: none; margin: 0; padding: 0; }
  .skills li, .facts li, .pools li { display: flex; align-items: baseline; font-size: 17px; line-height: 1.45; } .skills li span { width: 30px; font-size: 11px; letter-spacing: 1px; } .skills li b, .facts li b { margin-left: auto; font-size: 19px; font-weight: 700; }
  .pools li span { margin-left: auto; display: flex; gap: 5px; } .pools em { width: 13px; height: 13px; border-radius: 50%; background: #1b1114; } .pools em.gone { background: none; box-shadow: 0 0 0 1.5px rgba(27,17,20,.6) inset; }
  .plain { margin: 6px 0 0; font-size: 17px; line-height: 1.35; color: #2e2224; }
  .list li { margin-bottom: 10px; } .list b { font-size: 19px; font-weight: 700; } .list i { margin-left: 8px; font-size: 16px; color: #4a3a34; } .list p { margin: 2px 0 0; font-size: 16px; line-height: 1.35; color: #2e2224; }
  .items { columns: 2; column-gap: 30px; } .items li { break-inside: avoid; margin-bottom: 6px; font-size: 17px; } .items i { display: block; font-size: 15px; color: #4a3a34; }
  .sheet.shaking { animation: shake .45s cubic-bezier(.3,.7,.3,1); }
  .sheet.shaking .hp b { color: #b0101e; }
  @keyframes shake { 0% { translate: 0 0; rotate: 0deg; } 15% { translate: -10px 6px; rotate: -1.6deg; } 35% { translate: 8px -3px; rotate: 1.1deg; } 55% { translate: -5px 2px; rotate: -.6deg; } 100% { translate: 0 0; rotate: 0deg; } }
</style>
