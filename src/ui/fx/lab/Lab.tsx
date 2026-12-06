import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CUES, useSound } from '../../audio';
import { DAMAGE_TYPES, Mark, MarkSheet, markFor } from '../../marks';
import { FX_NAMES, FxLayer, HalftoneShockwave, ImpactFrame, InkSplatter, PlateSplit, Slab, Slash, SpeedLines, SplitFlap, Squeegee, StampSlam, TICK, forceReducedMotion, fx, type FxName, type FxOptions, type PlateSplitHandle } from '..';

const q = new URLSearchParams(window.location.search);
const SOLO = q.get('view') === 'stage';
const ONLY_MARKS = q.get('view') === 'marks';
if (q.get('hold') === '1') (window as unknown as { __FX_HOLD__?: boolean }).__FX_HOLD__ = true;

interface Demo {
  name: string;
  group: 'Sequences' | 'Parts' | 'Cuts' | 'Wrappers';
  /** Length in ms, for the frame strips. */
  ms: number;
  /** A part to mount in the middle of the stage. */
  part?: (c: { x: number; y: number; w: number; h: number }) => ReactNode;
  /** Or something to fire. */
  fire?: (c: { target: Element | null; api: StageApi }) => void;
}
interface StageApi {
  snap(then: 'split' | 'registered'): void;
  flap(): void;
}

const SEQ_OPTS: Record<FxName, FxOptions> = {
  crit: { damageTypes: ['piercing', 'thunder'], text: 46 },
  hit: { damageTypes: ['thunder'] },
  miss: {},
  'damage-taken': { damageTypes: ['fire'], text: '-17' },
  heal: { text: '+12' },
  'condition-on': { condition: 'poisoned' },
  'condition-off': { condition: 'poisoned' },
  arm: {},
  disarm: {},
  'cloak-snap': {},
  'drop-to-zero': { damageTypes: ['necrotic'] },
  rest: {},
};
const SEQ_MS: Record<FxName, number> = { crit: 24 * TICK, hit: 5 * TICK, miss: 7 * TICK, 'damage-taken': 14 * TICK, heal: 16 * TICK, 'condition-on': 14 * TICK, 'condition-off': 7 * TICK, arm: 5 * TICK, disarm: 4 * TICK, 'cloak-snap': 10 * TICK, 'drop-to-zero': 34 * TICK, rest: 700 };

const DEMOS: Demo[] = [
  ...FX_NAMES.map(
    (name): Demo => ({
      name,
      group: 'Sequences',
      ms: SEQ_MS[name],
      fire: ({ target }) => {
        const box = name === 'arm' || name === 'disarm' || name === 'cloak-snap';
        fx.play(name, { ...SEQ_OPTS[name], at: box ? document.querySelector('[data-lab-chip]') : name === 'rest' ? null : target, seed: 11 });
      },
    }),
  ),
  { name: 'ImpactFrame', group: 'Parts', ms: 17 * TICK, part: ({ x, y }) => <ImpactFrame x={x} y={y} size={300}>46</ImpactFrame> },
  { name: 'ImpactFrame-hollow', group: 'Parts', ms: 17 * TICK, part: ({ x, y }) => <ImpactFrame x={x} y={y} size={330} hollow /> },
  { name: 'ImpactFrame-panel', group: 'Parts', ms: 17 * TICK, part: ({ x, y }) => <ImpactFrame x={x} y={y} size={340} shape="panel">-17</ImpactFrame> },
  { name: 'HalftoneShockwave', group: 'Parts', ms: 620, part: ({ x, y }) => <HalftoneShockwave x={x} y={y} size={520} pitch={14} bands={8} /> },
  { name: 'HalftoneShockwave-field', group: 'Parts', ms: 620, part: ({ x, y }) => <HalftoneShockwave x={x} y={y} mode="field" size={640} height={300} pitch={13} bands={9} dir={0} inks={{ key: 'cobalt' }} /> },
  { name: 'StampSlam', group: 'Parts', ms: 19 * TICK, part: ({ x, y }) => <StampSlam x={x} y={y} size={64}>Critical</StampSlam> },
  { name: 'StampSlam-solid', group: 'Parts', ms: 19 * TICK, part: ({ x, y }) => <StampSlam x={x} y={y} size={58} tone="solid" inks={{ key: 'ink' }}><Mark kind="condition" tag="prone" size={50} ink="paper" />Prone</StampSlam> },
  { name: 'InkSplatter', group: 'Parts', ms: 10 * TICK, part: ({ x, y }) => <InkSplatter x={x} y={y} radius={210} count={26} /> },
  { name: 'SpeedLines', group: 'Parts', ms: 6 * TICK, part: ({ x, y, w, h }) => <SpeedLines x={x} y={y} width={w} height={h} inner={150} /> },
  { name: 'SpeedLines-linear', group: 'Parts', ms: 6 * TICK, part: ({ x, y, w }) => <SpeedLines x={x} y={y} mode="linear" width={w} height={260} angle={-12} count={30} /> },
  { name: 'Slab', group: 'Parts', ms: 16 * TICK, part: ({ x, y }) => <Slab x={x} y={y} hold={10} /> },
  { name: 'Squeegee', group: 'Parts', ms: 700, part: () => <Squeegee ms={640} /> },
  {
    name: 'Slash-all',
    group: 'Cuts',
    ms: 9 * TICK,
    part: ({ w, h }) => (
      <>
        {DAMAGE_TYPES.map((d, i) => {
          const m = markFor('damage', d);
          const col = i % 4;
          const row = Math.floor(i / 4);
          return <Slash key={d} x={w * (0.2 + col * 0.22) + (row === 3 ? w * 0.33 : 0)} y={h * (0.16 + row * 0.23)} motif={m.motif} inks={{ key: m.ink.key, spot: m.ink.spot }} length={190} angle={-10} hold={4} seed={3 + i} />;
        })}
      </>
    ),
  },
  ...DAMAGE_TYPES.map((d): Demo => {
    const m = markFor('damage', d);
    return { name: `Slash-${d}`, group: 'Cuts', ms: 9 * TICK, part: ({ x, y }) => <Slash x={x} y={y} motif={m.motif} inks={{ key: m.ink.key, spot: m.ink.spot }} length={520} hold={4} /> };
  }),
  { name: 'PlateSplit-snap', group: 'Wrappers', ms: 9 * TICK, fire: ({ api }) => api.snap('split') },
  { name: 'PlateSplit-register', group: 'Wrappers', ms: 9 * TICK, fire: ({ api }) => api.snap('registered') },
  { name: 'SplitFlap', group: 'Wrappers', ms: 420, fire: ({ api }) => api.flap() },
];

export function Lab() {
  const [theme, setTheme] = useState(q.get('theme') === 'dark' ? 'dark' : 'paper');
  const [plates, setPlates] = useState(q.get('plates') ?? '');
  const [reduced, setReduced] = useState(false);
  const [part, setPart] = useState<{ demo: Demo; nonce: number } | null>(null);
  const [cloak, setCloak] = useState(true);
  const [hp, setHp] = useState(70);
  const [word, setWord] = useState('READY');
  const stage = useRef<HTMLDivElement | null>(null);
  const target = useRef<HTMLDivElement | null>(null);
  const split = useRef<PlateSplitHandle | null>(null);
  const sound = useSound();
  const drag = useRef<{ x: number; v: number } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => forceReducedMotion(reduced ? true : null), [reduced]);

  const api: StageApi = {
    snap: (then) => {
      if (then === 'registered') setCloak(false);
      else split.current?.snap();
    },
    flap: () => {
      setHp((v) => (v === 70 ? 46 : 70));
      setWord((v) => (v === 'READY' ? 'ARMED' : 'READY'));
    },
  };
  const run = (demo: Demo) => {
    flushSync(() => {
      if (demo.part) setPart((p) => ({ demo, nonce: (p?.nonce ?? 0) + 1 }));
      else setPart(null);
      if (demo.name !== 'PlateSplit-register') setCloak(true);
    });
    demo.fire?.({ target: target.current, api });
  };

  useEffect(() => {
    const w = window as unknown as { __FX_LAB__?: unknown };
    w.__FX_LAB__ = {
      ready: true,
      list: DEMOS.map((d) => ({ name: d.name, group: d.group, ms: d.ms })),
      fire: async (name: string) => {
        const demo = DEMOS.find((d) => d.name === name);
        if (!demo) return 0;
        if (demo.name.startsWith('PlateSplit')) await new Promise((r) => setTimeout(r, 60));
        flushSync(() => run(demo));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        document.getAnimations().forEach((a) => a.pause());
        return Math.ceil(demo.ms);
      },
      seek: async (ms: number) => {
        document.getAnimations().forEach((a) => {
          a.pause();
          a.currentTime = ms;
        });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      },
    };
  });

  if (ONLY_MARKS) return <MarkSheet />;

  const box = stage.current?.getBoundingClientRect();
  const w = box?.width ?? 960;
  const h = box?.height ?? 600;
  const stageNode = (
    <div ref={stage} className={`stage ${SOLO ? 'stage--solo' : ''}`} data-plates={plates || undefined}>
      <div className="stage__slab" />
      <div style={{ position: 'absolute', left: 26, top: 26, display: 'grid', gap: 14, color: 'var(--paper)' }}>
        {(['thunder', 'piercing', 'fire'] as const).map((d) => (
          <Mark key={d} kind="damage" tag={d} size={54} tone="spot" />
        ))}
      </div>
      <div ref={target} className="stage__num">
        <SplitFlap value={hp} onFlip={() => sound.play('flap')} />
      </div>
      <div style={{ position: 'absolute', right: 34, top: 30, textAlign: 'right' }}>
        <PlateSplit ref={split} active={cloak} drift offset={3} inline>
          <div style={{ font: "900 54px/0.86 var(--font-d)", fontStretch: '68%', textTransform: 'uppercase', letterSpacing: '-0.01em' }}>Displaced</div>
          <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 8, padding: '6px 10px 5px', background: 'var(--ink)', color: 'var(--paper)', font: '700 12px/1 var(--font-m)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            <Mark kind="school" tag="illusion" size={20} /> Cloak of displacement
          </div>
        </PlateSplit>
      </div>
      <div data-lab-chip style={{ position: 'absolute', right: 40, bottom: 44, padding: '14px 18px 12px', boxShadow: 'inset 0 0 0 3px var(--ink)', font: '800 20px/1 var(--font-d)', fontStretch: '76%', textTransform: 'uppercase', display: 'flex', gap: 10, alignItems: 'center' }}>
        <Mark kind="situation" tag="advantage" size={26} />
        <SplitFlap value={word} tone="slab" />
      </div>
      <div className="stage__cap">{part?.demo.name ?? 'fx lab'}</div>
      {part?.demo.part && <div key={part.nonce}>{part.demo.part({ x: w / 2, y: h / 2, w, h })}</div>}
      <FxLayer fixed={false} />
    </div>
  );
  if (SOLO) return stageNode;

  const groups = ['Sequences', 'Parts', 'Cuts', 'Wrappers'] as const;
  return (
    <div className="lab">
      <div className="lab__bar">
        <h1>FX lab</h1>
        <button aria-pressed={theme === 'dark'} onClick={() => setTheme(theme === 'dark' ? 'paper' : 'dark')}>
          {theme === 'dark' ? 'Dark stock' : 'Paper stock'}
        </button>
        <button aria-pressed={plates === 'cmy'} onClick={() => setPlates(plates === 'cmy' ? '' : 'cmy')}>
          Process plates
        </button>
        <button aria-pressed={reduced} onClick={() => setReduced(!reduced)}>
          Reduced motion
        </button>
        <button aria-pressed={sound.on} onClick={() => sound.toggle()}>
          Sound {sound.on ? 'on' : 'off'}
        </button>
        {CUES.map((c) => (
          <button key={c} onClick={() => sound.play(c)}>
            {c}
          </button>
        ))}
        <button
          onClick={() => {
            let at = 0;
            for (const d of DEMOS) {
              window.setTimeout(() => run(d), at);
              at += d.ms + 380;
            }
          }}
        >
          Play all
        </button>
      </div>
      <div className="lab__body">
        <div className="lab__list">
          {groups.map((g) => (
            <div key={g} style={{ display: 'contents' }}>
              <h2>{g}</h2>
              {DEMOS.filter((d) => d.group === g).map((d) => (
                <button key={d.name} onClick={() => run(d)}>
                  {d.name}
                </button>
              ))}
            </div>
          ))}
          <h2>Drag the number</h2>
          <div
            style={{ padding: '10px', boxShadow: 'inset 0 0 0 2px var(--ink)', cursor: 'ew-resize', font: '600 11px var(--font-m)', touchAction: 'none', userSelect: 'none' }}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, v: hp };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (drag.current) setHp(Math.max(0, Math.min(70, drag.current.v + Math.round((e.clientX - drag.current.x) / 3))));
            }}
            onPointerUp={() => (drag.current = null)}
          >
            ◄ drag here: SplitFlap follows ►
          </div>
        </div>
        <div>
          {stageNode}
          <MarkSheet />
        </div>
      </div>
    </div>
  );
}
