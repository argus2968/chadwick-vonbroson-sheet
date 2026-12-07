/**
 * Editing on the mast: the name plate (name, classes and levels, race, alignment), the speed
 * corrections on the ticket, maximum hit points, and the armor class modifiers.
 *
 * Every control is from the kit (src/ui/edit) and every commit is one registered command through
 * `act.command`, so the number it feeds recalculates at once and Z takes it back. Nothing here
 * keeps a value of its own; a field holds its text only while it is being typed.
 */
import { useEffect, useRef, useState } from 'react';
import { ruleWarnings } from '../../../engine/warnings';
import { derive } from '../../../engine/derive';
import { rulingsOf } from '../../../engine/rulings';
import { useSheet } from '../../../store/store';
import { AddButton, DeleteButton, NumberField, TextField, emitEditEvent } from '../../edit';
import { usePlay } from '../../view/PlayContext';
import { Key } from '../../primitives/kit';
import { WarnMark } from '../widgets/RuleWarnings';
import { Slip } from './parts';

// ---------------------------------------------------------------------------------------------
// the name plate
// ---------------------------------------------------------------------------------------------

/** The name, typed at the size it is printed. Enter or leaving the field commits; Escape puts it back. */
export function NameEdit() {
  const { view, act } = usePlay();
  const name = view.identity.name;
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const next = text.trim();
    setText(null);
    if (!next || next === name) return;
    act.command('updateIdentity', { patch: { name: next } });
    emitEditEvent({ kind: 'commit', target: 'Name' });
  };
  return (
    <input
      className="name name--edit"
      type="text"
      aria-label="Character name"
      autoComplete="off"
      spellCheck={false}
      value={text ?? name}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.blur();
        } else if (e.key === 'Escape' && text !== null && text !== name) {
          e.stopPropagation();
          setText(null);
        }
      }}
    />
  );
}

/**
 * The line under the name, as a pressable plate while the name plate is being edited: it opens a
 * slip with the classes (class, subclass and level; rows that can be added and deleted), race,
 * alignment, background and player. Each row is a class record of the character: every change is
 * a class command (addClass, updateClass, setClassLevel, removeClass), so the engine reads the same
 * classes the plate prints, and the character level follows the sum of the class levels. What a
 * level brings (hit points, hit dice, features) is applied on the Levels panel, and the slip says so.
 */
export function IdentEdit() {
  const { view, act } = usePlay();
  const identity = useSheet((s) => s.character.identity);
  const id = view.identity;
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const rows = id.classes.map((c) => ({ id: c.id ?? '', className: c.className ?? c.name, subclass: c.subclass ?? '', level: c.level }));
  const total = rows.reduce((n, r) => n + r.level, 0);
  const patch = (key: 'race' | 'alignment' | 'background' | 'player') => (value: string) => act.command('updateIdentity', { patch: { [key]: value } });
  return (
    <>
      <button ref={setAnchor} type="button" className="ident ident--edit" aria-expanded={open} aria-label="Edit classes, levels, race and alignment" onClick={() => setOpen((o) => !o)}>
        {id.classes.map((c, i) => (
          <span key={`${c.name}${i}`} className="ident__c">
            {c.name} <b className="ident__lv">{c.level}</b>
          </span>
        ))}
        <span className="ident__r">Level {id.level}</span>
        {id.race && <span className="ident__r">{id.race}</span>}
        {id.alignment && <span className="ident__r">{id.alignment}</span>}
      </button>
      {open && (
        <Slip anchor={anchor} title="Classes and identity" onClose={() => setOpen(false)} width={400}>
          <div className="cls">
            <span className="ek-label">Classes and levels</span>
            <ul className="cls__rows">
              {rows.map((r, i) => (
                <li key={r.id || i} className="cls__row cls__row--rec">
                  <TextField size="sm" name={`Class ${i + 1}`} value={r.className} required onCommit={(v) => v !== r.className && act.command('updateClass', { id: r.id, patch: { name: v } })} />
                  <TextField size="sm" name={`${r.className} subclass`} value={r.subclass} placeholder="Subclass" onCommit={(v) => v !== r.subclass && act.command('updateClass', { id: r.id, patch: { subclass: v } })} />
                  <NumberField size="sm" name={`${r.className} level`} value={r.level} min={1} max={20} onCommit={(v) => (v ?? 1) !== r.level && act.command('setClassLevel', { id: r.id, level: v ?? 1 })} />
                  <DeleteButton size="sm" label={`Delete class ${r.className}`} disabled={rows.length <= 1} onClick={() => act.command('removeClass', { id: r.id })} />
                </li>
              ))}
            </ul>
            <div className="cls__foot">
              <AddButton size="sm" label="Add a class" onClick={() => act.command('addClass', { name: 'New class', level: 1 })}>
                Add class
              </AddButton>
              <button
                type="button"
                className="eslip__link"
                onClick={() => act.command('syncSpellSlots')}
                title="Recompute Lv 1–9 PHB multiclass & Warlock Pact Magic spell slots from current classes"
              >
                Sync PHB Slots
              </button>
              <p className="cls__sum" data-off={total !== id.level}>
                Class levels: {total}. Character level: {id.level}.
              </p>
            </div>
            <p className="eslip__note">
              The character level follows the class levels. What a level brings (hit points, hit dice, features) is applied on the Levels panel.
              <button
                type="button"
                className="eslip__link"
                onClick={() => {
                  setOpen(false);
                  act.openPanel('levels');
                }}
              >
                Levels <Key>L</Key>
              </button>
            </p>
          </div>
          <div className="eslip__grid">
            <TextField size="sm" label="Race" value={identity.race} onCommit={patch('race')} />
            <TextField size="sm" label="Alignment" value={identity.alignment} onCommit={patch('alignment')} />
            <TextField size="sm" label="Background" value={identity.background} onCommit={patch('background')} />
            <TextField size="sm" label="Player" value={identity.player} onCommit={patch('player')} />
          </div>
        </Slip>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// speed
// ---------------------------------------------------------------------------------------------

/**
 * The speed corrections, opened from the ticket: the base walking speed (empty = what his features
 * give), feet added or taken off, and a text shown instead of the computed speed.
 */
export function SpeedEdit() {
  const { view, act } = usePlay();
  const character = useSheet((s) => s.character);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const manual = character.settings.manual;
  const walk = derive(character, rulingsOf(character)).movement.walk;
  const foot = view.vitals.moveModes.find((m) => m.id === 'foot');
  return (
    <>
      <button ref={setAnchor} type="button" className="ticket__edit" aria-expanded={open} aria-label="Edit speed" onClick={() => setOpen((o) => !o)}>
        <b>Speed</b>
        <span>{foot?.speed ?? `${walk} ft`} on foot</span>
        {(manual.walkSpeed != null || (manual.speedBonus ?? 0) !== 0 || character.movement.speedOverride) && <i>set by hand</i>}
      </button>
      {open && (
        <Slip anchor={anchor} title="Speed" onClose={() => setOpen(false)} width={300}>
          <div className="eslip__grid eslip__grid--1">
            <NumberField
              label="Base walking speed"
              value={manual.walkSpeed ?? null}
              nullable
              min={0}
              max={300}
              step={5}
              unit="ft"
              hint={manual.walkSpeed == null ? 'Empty: from his race and features.' : 'Typed by hand. Empty it to follow his features again.'}
              onCommit={(v) => act.command('setSpeed', { walk: v })}
            />
            <NumberField label="Added or taken off" value={manual.speedBonus ?? 0} signed step={5} min={-300} max={300} unit="ft" hint={`Walking speed now: ${walk} ft.`} onCommit={(v) => act.command('setSpeed', { bonus: v ?? 0 })} />
            <TextField label="Shown instead" value={character.movement.speedOverride} placeholder="Shown as computed" hint="A text printed in place of the computed speed. It clears when his movement changes." onCommit={(v) => act.command('setSpeed', { text: v })} />
          </div>
        </Slip>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// maximum hit points
// ---------------------------------------------------------------------------------------------

/** Maximum hit points in place of the "/70": a stepper, what the rule in use gives, and the way back to it. */
export function MaxHpEdit() {
  const { act } = usePlay();
  const character = useSheet((s) => s.character);
  const d = derive(character, rulingsOf(character));
  const house = character.settings.houseRules.maxHpPerLevel;
  const rule = house ? d.hp.maxHpRule.total : d.hp.phbAverage.total;
  const max = character.vitals.maxHp;
  const override = max !== rule;
  const warned = ruleWarnings(character).filter((w) => w.code === 'max-hp-override');
  return (
    <div className="hpmax" data-override={override}>
      <NumberField size="sm" label="Maximum" name="Maximum hit points" value={max} min={1} max={999} warnings={warned.map((w) => ({ id: w.id, text: w.text, ...(w.source ? { source: w.source } : {}) }))} onCommit={(v) => (v ?? rule) !== max && act.command('setMaxHp', { maxHp: v ?? rule })} />
      <p className="hpmax__rule">
        <span>
          {house ? 'House rule (full die each level)' : 'Fixed average each level'}: <b>{rule}</b>
        </span>
        {override && (
          <button type="button" className="hpmax__reset" onClick={() => act.command('resetMaxHp')}>
            Back to {rule}
          </button>
        )}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// armor class modifiers
// ---------------------------------------------------------------------------------------------

/**
 * Armor class modifiers added by hand, under the parts the sheet works out: each has a name and a
 * value, can be changed and deleted, and one press adds another. The old single correction
 * (settings.manual.acMisc) is listed with them when it is not zero.
 */
export function AcEdit() {
  const { act } = usePlay();
  const manual = useSheet((s) => s.character.settings.manual);
  const mods = manual.acModifiers ?? [];
  const count = useRef(mods.length);
  const list = useRef<HTMLUListElement>(null);
  // a row that was just added takes the keyboard on its name
  useEffect(() => {
    if (mods.length > count.current) {
      const input = list.current?.querySelector<HTMLInputElement>('li:last-child .ek-text__input');
      input?.focus();
      input?.select();
    }
    count.current = mods.length;
  }, [mods.length]);
  return (
    <div className="acedit">
      <ul ref={list} className="acedit__rows">
        {manual.acMisc !== 0 && (
          <li className="acedit__row">
            <span className="acedit__fixed">Manual adjustment</span>
            <NumberField size="sm" name="Manual adjustment" value={manual.acMisc} signed min={-20} max={20} onCommit={(v) => (v ?? 0) !== manual.acMisc && act.command('setAcModifier', { value: v ?? 0 })} />
            <DeleteButton size="sm" label="Delete the manual adjustment" onClick={() => act.command('setAcModifier', { value: 0 })} />
          </li>
        )}
        {mods.map((m) => (
          <li key={m.id} className="acedit__row">
            {/* a commit of the value it already has (Enter, then leaving the field) is not a change: no command, no undo step */}
            <TextField size="sm" name="Modifier name" value={m.label} required onCommit={(v) => v !== m.label && act.command('updateAcModifier', { id: m.id, label: v })} />
            <NumberField size="sm" name={`${m.label} value`} value={m.value} signed min={-20} max={20} onCommit={(v) => (v ?? 0) !== m.value && act.command('updateAcModifier', { id: m.id, value: v ?? 0 })} />
            <DeleteButton size="sm" label={`Delete modifier ${m.label}`} onClick={() => act.command('removeAcModifier', { id: m.id })} />
          </li>
        ))}
      </ul>
      <AddButton size="sm" label="Add an armor class modifier" onClick={() => act.command('addAcModifier', { label: 'Modifier', value: 1 })}>
        Add modifier
      </AddButton>
    </div>
  );
}

/** The mark by maximum hit points when it was set by hand. */
export function MaxHpMark() {
  return <WarnMark match="max-hp-override" onSlab />;
}
