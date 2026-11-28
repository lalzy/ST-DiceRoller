// Game system packs: how a roll is made and read. Generic mechanics only, no game's rules text.
//
// A pack answers:
//   dice      what is rolled for a check                      { count, die }
//   test      'under': the dice total must be at or below the target value (value = skill / attribute)
//             'over':  dice total + value must meet or beat a target number (value = bonus)
//   crit      { mode: 'total' | 'natural' | 'none', success, failure, successMax, failureMin, effect }
//             successMax / failureMin: formulas on {SKILL} (the value rolled with); a roll at or below successMax is a
//             critical success, at or above failureMin a critical failure, on top of the lists (e.g. "4 + min(2, max(0, {SKILL} - 14))")
//             total: the dice sum is checked against the lists; natural: the face of the first die is
//             effect on a critical hit: 'none' | 'double' (damage dice twice) | 'max' (dice at max) | 'nodefense'
//   defense   { model: 'active' | 'passive' | 'opposed', ties, compare ('total' | 'levels'), names, retreat, passiveName, passiveBase, passiveStat, against }
//             active: the defender rolls one of `names` (matched on the sheet); passive: the attack must reach a
//             fixed number (sheet `ac`, else passiveBase + the stat modifier of passiveStat)
//             against: { melee: [names], ranged: [names] } which defenses work against melee / ranged attacks
//             (weapons and abilities alike; a missing kind = every defense). An ability's own "defended by" wins.
//             perTurn: { name: n } how often each defense can be used between the defender's turns (missing = no limit);
//             again: { name: mod } a defense used past its limit is still allowed at this modifier per extra use (missing = not allowed)
//   armor     'reduce' (armor subtracts from damage) | 'class' (armor adds to the passive defense instead)
//   damage    { multipliers: use wound multipliers from the sheet; bonus: { melee, ranged } stat roles whose modifier adds to damage,
//               weapons: [{ match, stats }]: a weapon whose name or stat text holds the word `match` adds the best modifier of `stats` instead }
//   stats     role → names a sheet may use for it (first = label). A pack that sets `stats` defines exactly its roles:
//             any role names, and no others are added. The engine's own uses (strength, agility, mind, health, will, perception)
//             are only filled in from the built-in pack when the pack leaves `stats` out.
//   statMod   formula on `score` turning an attribute into the number rolled with ('score' = use it as is)
//   modStats  [stat names] already modifiers: statMod leaves them as they are
//   checks    { easy, normal, hard }: modifiers (under) or target numbers (over) for plain checks
//   caps      { situation, judge }: the most free-form situation modifiers / an LLM judgement may add, either way
//   aim       bonus for aiming (null = use the Combat rules value)
//   labels    words used in logs and prompts

import { evalSkillFormula } from './formula.js';
import { normalizeDiceExtras, normalizeSymbols, normalizeLevels, normalizeSpend, isPool, formulaOk } from './pool.js';

export const STAT_ROLES = ['strength', 'agility', 'mind', 'health', 'will', 'perception'];

/**
 * The empty built-in pack: no defense names, no stat names, no criticals, no modifiers. Every key a game needs is written in the pack itself; missing keys come from here.
 */
export const BLANK = {
    id: 'blank',
    name: 'Blank',
    dice: { count: 1, die: 6 },
    test: 'over',
    crit: { mode: 'none', success: '', failure: '', successMax: '', failureMin: '', effect: 'none' },
    defense: { model: 'passive', names: [], retreat: false, passiveName: 'defense', passiveBase: 0, passiveStat: '' },
    armor: 'reduce',
    damage: { multipliers: false, bonus: { melee: '', ranged: '' } },
    stats: {},
    statMod: 'score',
    checks: { easy: 0, normal: 0, hard: 0 },
    caps: { situation: 0, judge: 0 },
    aim: null,
    labels: { value: 'value', target: 'target', passive: 'defense' },
};

/**
 * Core d100: the default game system (it matches the character sheet's and Combat Mode's "Core rules").
 * Roll 1d100 at or under the skill. Attributes (Body, Mind, Personality: 1-10, 5 = average) roll at score x 5.
 * 01 is a critical success (double damage), 100 a fumble. No defense roll: the target's Defense (from its armor:
 * 0, 10, 15 or 20) comes off the attacker's skill; reactions (block, parry, dodge…) are Combat Mode effects.
 */
export const CORE_D100 = {
    id: 'core-d100',
    name: 'Core d100',
    dice: { count: 1, die: 100 },
    test: 'under',
    crit: { mode: 'total', success: '1', failure: '100', successMax: '', failureMin: '', effect: 'double' },
    defense: { model: 'passive', names: [], retreat: false, passiveName: 'Defense', passiveBase: 0, passiveStat: '' },
    armor: 'class',
    damage: { multipliers: false, bonus: { melee: '', ranged: '' } },
    stats: {
        strength: ['Body'],
        agility: ['Body'],
        health: ['Body'],
        mind: ['Mind'],
        perception: ['Mind'],
        will: ['Mind'],
        presence: ['Personality'],
    },
    statMod: 'score * 5',
    checks: { easy: 20, normal: 0, hard: -20 },
    caps: { situation: 40, judge: 20 },
    aim: null,
    labels: { value: 'skill', target: 'target', passive: 'Defense' },
};

/** The pack new installs start with. */
export const DEFAULT_PACK = CORE_D100;

export const BUILT_IN = [CORE_D100, BLANK];

const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const str = (v, d) => (v === null || v === undefined ? d : String(v));
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

/** A critical-range formula that reads ('' when empty or broken). */
function critFormula(v) {
    const s = v === null || v === undefined ? '' : String(v).trim();
    return s && evalSkillFormula(s, 10) !== null ? s : '';
}

/** Fill and validate a pack (custom JSON or a saved copy). Missing keys come from the built-in pack it is closest to. */
/** { name: number } with lower-case names; values that aren't numbers are dropped (min: the smallest allowed, null = any). */
function countMap(m, min) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
    return Object.fromEntries(Object.entries(m).filter(([k, v]) => String(k).trim() && v !== '' && v !== null && Number.isFinite(Number(v)))
        .map(([k, v]) => [String(k).toLowerCase().trim(), min === null ? Number(v) : Math.max(min, Math.floor(Number(v)))]));
}

/**
 * `findBase(id)`: another pack by id (a built-in or one of your own packs), for a `base` that names one.
 * It returns that pack normalized, or null.
 */
export function normalizePack(p, findBase = null) {
    const src = p && typeof p === 'object' ? p : {};
    // base: the pack the missing keys come from: a whole pack object, another pack's id, else Blank (with the pack's test)
    const named = typeof src.base === 'string' && src.base && !['none', 'blank'].includes(src.base) && typeof findBase === 'function' ? findBase(src.base) : null;
    const base = src.base && typeof src.base === 'object' ? src.base
        : named || { ...BLANK, test: src.test === 'under' ? 'under' : 'over' };
    const d = src.dice || {};
    const c = src.crit || {};
    const df = src.defense || {};
    const dm = src.damage || {};
    const out = {
        id: str(src.id, base.id).trim().toLowerCase().replace(/\s+/g, '-') || base.id,
        name: str(src.name, base.name).trim() || base.name,
        dice: normalizeDiceExtras({ dice: { ...d, count: Math.min(20, Math.max(1, Math.floor(num(d.count, base.dice.count)))), die: Math.min(1000, Math.max(2, Math.floor(num(d.die, base.dice.die)))) } }, base),
        test: oneOf(src.test, ['under', 'over'], base.test),
        crit: {
            mode: oneOf(c.mode, ['total', 'natural', 'none', 'symbol'], base.crit.mode),
            successAt: c.successAt !== undefined && formulaOk(c.successAt, ['DICE']) ? String(c.successAt) : '',
            failureAt: c.failureAt !== undefined && formulaOk(c.failureAt, ['DICE']) ? String(c.failureAt) : '',
            success: str(c.success, base.crit.success),
            failure: str(c.failure, base.crit.failure),
            successMax: critFormula(c.successMax),
            failureMin: critFormula(c.failureMin),
            effect: oneOf(c.effect, ['none', 'double', 'max', 'nodefense'], base.crit.effect),
        },
        defense: {
            model: oneOf(df.model, ['active', 'passive', 'opposed'], base.defense.model),
            // opposed: who wins a tie between the attack and the defense roll
            ties: oneOf(df.ties, ['defender', 'attacker'], 'defender'),
            // opposed: what decides between the attack and the defense roll: 'total' (the totals, or margins under a
            // roll-under test) or 'levels' (the higher result level wins; the margins decide a tie)
            compare: oneOf(df.compare, ['total', 'levels'], base.defense.compare || 'total'),
            names: (Array.isArray(df.names) ? df.names : base.defense.names).map(x => String(x).toLowerCase().trim()).filter(Boolean),
            retreat: typeof df.retreat === 'boolean' ? df.retreat : base.defense.retreat,
            passiveName: str(df.passiveName, base.defense.passiveName),
            passiveBase: num(df.passiveBase, base.defense.passiveBase),
            passiveStat: str(df.passiveStat, base.defense.passiveStat).trim(),
            against: Object.fromEntries(['melee', 'ranged'].filter(k => Array.isArray(df.against?.[k]))
                .map(k => [k, df.against[k].map(x => String(x).toLowerCase().trim()).filter(Boolean)])),
            perTurn: countMap(df.perTurn, 1),
            again: countMap(df.again, null),
        },
        armor: oneOf(src.armor, ['reduce', 'class'], base.armor),
        damage: {
            multipliers: typeof dm.multipliers === 'boolean' ? dm.multipliers : base.damage.multipliers,
            bonus: {
                melee: str(dm.bonus?.melee, base.damage.bonus.melee).trim(),
                ranged: str(dm.bonus?.ranged, base.damage.bonus.ranged).trim(),
                weapons: (Array.isArray(dm.bonus?.weapons) ? dm.bonus.weapons : [])
                    .filter(w => w && String(w.match || '').trim())
                    .map(w => ({ match: String(w.match).trim().toLowerCase(), stats: (Array.isArray(w.stats) ? w.stats : [w.stats]).map(x => String(x || '').trim()).filter(Boolean) }))
                    .filter(w => w.stats.length),
            },
        },
        stats: {},
        statMod: str(src.statMod, base.statMod).trim() || 'score',
        // stats that already are the number rolled with (a "Proficiency" or "Attack bonus" stat): statMod leaves them as they are
        modStats: (Array.isArray(src.modStats) ? src.modStats : Array.isArray(base.modStats) ? base.modStats : []).map(x => String(x).trim().toLowerCase()).filter(Boolean),
        checks: {
            easy: num(src.checks?.easy, base.checks.easy),
            normal: num(src.checks?.normal, base.checks.normal),
            hard: num(src.checks?.hard, base.checks.hard),
        },
        caps: { situation: Math.max(0, num(src.caps?.situation, base.caps.situation)), judge: Math.max(0, num(src.caps?.judge, base.caps.judge)) },
        aim: src.aim === null ? null : num(src.aim, base.aim),
        labels: { ...base.labels, ...(src.labels && typeof src.labels === 'object' ? src.labels : {}) },
    };
    // the pack's own roles, exactly as it defines them; only a pack without `stats` gets the built-in ones
    const own = src.stats && typeof src.stats === 'object' && !Array.isArray(src.stats) ? src.stats : null;
    for (const [role, names] of Object.entries(own || base.stats)) {
        const key = String(role).trim().toLowerCase();
        if (!key) continue;
        out.stats[key] = (Array.isArray(names) ? names : [names]).map(x => String(x ?? '').trim()).filter(Boolean);
    }
    if (out.dice.count > 1 && out.crit.mode === 'natural' && !out.dice.keep) out.crit.mode = 'total';
    out.symbols = normalizeSymbols(src.symbols);
    out.spend = normalizeSpend(src.spend ?? base.spend);
    out.levels = normalizeLevels(src.levels);
    // a pool counts up to a target: it is always read as "meet or beat"
    if (isPool(out)) out.test = 'over';
    return out;
}
