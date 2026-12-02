// Hidden dice: an optional mode that hands the chat LLM a roll made in secret. Before each reply Roll Dice rolls ONE
// check with the game system in use in the chat (its dice: 1d100, 3d6, 1d20, a pool…; how a roll is read; its
// criticals) and puts it in the prompt. One roll, so the LLM can't pick the result it likes from several. It is for the
// one check the player must not see the outcome of in that reply: a guard deciding to open the city gate, a lie the
// NPC sees through. The number never shows in the chat.
//
// Settings (this extension's, `hidden`): { enabled, position, depth, role }. Off by default.
// Also the macro {{hiddenDice}} (the same text), for a Prompt Manager entry instead of the depth injection.
import { MODULE } from '../core/constants.js';
import { ctx } from '../core/context.js';
import { settings } from '../core/settings.js';
import { rollDie } from '../rolls/dice.js';
import { activePack } from '../system/index.js';
import { isPool, diceText } from '../system/pool.js';

export const HIDDEN_DEFAULTS = { enabled: false, position: 1, depth: 1, role: 0 };
const INJECT_KEY = `${MODULE}_hidden`;
const MACRO = 'hiddenDice';

/** The hidden-dice settings, missing keys filled in. */
export function hiddenSettings() {
    const s = settings();
    s.hidden = s.hidden && typeof s.hidden === 'object' ? s.hidden : {};
    for (const [k, v] of Object.entries(HIDDEN_DEFAULTS)) if (s.hidden[k] === undefined) s.hidden[k] = v;
    return s.hidden;
}

let last = { text: '', roll: null }; // the roll in the prompt now (memory only)

const show = (spec, face) => {
    const v = spec.faces?.length ? spec.faces[face - 1] ?? face : face;
    return typeof v === 'number' ? String(v) : Object.entries(v || {}).map(([k, n]) => `${n > 1 ? n : ''}${k}`).join('+') || '–';
};

/** One check as the pack rolls it: { dice: [faces], total, text }. Pools: a row of dice per kind to take from. */
export function rollCheck(p, roll = rollDie) {
    if (p.dice.kinds) {
        const parts = Object.entries(p.dice.kinds).map(([kind, k]) => `${kind}: ${Array.from({ length: 10 }, () => show(k, roll(k.die))).join(' ')}`);
        return { dice: [], total: null, text: parts.join(' | ') };
    }
    const one = { faces: p.dice.faces || [] };
    if (p.dice.pool) {
        const faces = Array.from({ length: 10 }, () => roll(p.dice.die));
        return { dice: faces, total: null, text: faces.map(f => show(one, f)).join(' ') };
    }
    const faces = Array.from({ length: p.dice.count }, () => roll(p.dice.die));
    const plain = !p.dice.faces?.length && !p.dice.keep;
    const total = plain ? faces.reduce((a, b) => a + b, 0) : null;
    const text = faces.length === 1 && plain ? String(total) : plain ? `${faces.join(' + ')} = ${total}` : faces.map(f => show(one, f)).join(' ');
    return { dice: faces, total, text };
}

/** How the pack reads a roll, in a line or two (the LLM has no other way to know). */
export function readingRules(p) {
    const lines = [`Game system: ${p.name}. A check rolls ${diceText(p)}.`];
    if (isPool(p)) {
        lines.push(`The roll below is a row of dice: take as many dice, from the left, as the pool the character's ${p.labels.value} gives${p.dice.keep ? ` (keep the best ${p.dice.keep})` : ''}, and read them as the game reads a pool.`);
    } else if (p.test === 'under') {
        lines.push(`Success when the roll is at or under the character's ${p.labels.value} (with any modifier); the margin is how far under.`);
    } else {
        lines.push(`Add the character's ${p.labels.value} (bonus) to the roll; success when it meets or beats the ${p.labels.target}.`);
    }
    if (p.dice.keep && !isPool(p)) lines.push(`Keep the ${p.dice.keepFrom === 'lowest' ? 'lowest' : 'highest'} ${p.dice.keep} dice.`);
    if (p.crit.mode === 'total' || p.crit.mode === 'natural') {
        const on = p.crit.mode === 'natural' ? 'the first die shows' : 'the roll is';
        const c = [p.crit.success && `critical success when ${on} ${p.crit.success}`, p.crit.failure && `critical failure when ${on} ${p.crit.failure}`].filter(Boolean);
        if (c.length) lines.push(`${c.join('; ')}.`.replace(/^c/, 'C'));
    }
    const ck = p.checks || {};
    if (ck.easy || ck.hard) lines.push(`Difficulty: easy ${ck.easy > 0 ? '+' : ''}${ck.easy}, hard ${ck.hard > 0 ? '+' : ''}${ck.hard} (${p.test === 'under' ? 'added to the value' : 'the target number'}).`);
    return lines.join(' ');
}

/** Roll the secret check for the next reply and build the prompt text (empty when off). */
export function rollHidden(roll = rollDie) {
    const h = hiddenSettings();
    if (!h.enabled) { last = { text: '', roll: null }; return ''; }
    const p = activePack();
    const r = rollCheck(p, roll);
    const text = [
        '[Hidden roll. A secret roll made for you; the player does not see it.',
        'If this reply has a check whose outcome the player should not know (an NPC\'s own roll: whether a guard notices something, whether an NPC sees through a lie, a trap no one has spotted yet), this roll decides it. Something the player\'s character actively attempts is not decided by this roll: ask the player to roll for it instead. There is exactly one roll: use it for the single most important such check, and decide any other by the story. If there is no such check, ignore it. Decide the character\'s value from the scene and their sheet, read the roll by the rules below, and narrate only what follows from it.',
        readingRules(p),
        `Roll: ${r.text}.`,
        'Never mention the number, the dice, or that a roll was made.]',
    ].join('\n');
    last = { text, roll: r, pack: p.name, at: Date.now() };
    return text;
}

/** The text in the prompt now ('' when off). */
export const hiddenText = () => last.text;
/** What was rolled for the last reply: { text, roll, pack, at } (a copy). */
export const lastHidden = () => structuredClone(last);

/** Put the current text in the prompt at the chosen depth (or take it out). */
export function updateHiddenInjection() {
    const c = ctx();
    if (!c?.setExtensionPrompt) return;
    const h = hiddenSettings();
    c.setExtensionPrompt(INJECT_KEY, h.enabled && h.position !== -1 ? last.text : '', Number(h.position), Number(h.depth) || 0, false, Number(h.role) || 0);
}

/** A new hidden roll for each reply (a continue keeps the reply's own); {{hiddenDice}} gives the same text. */
export function initHiddenDice() {
    const c = ctx();
    c.eventSource.on(c.event_types.GENERATION_STARTED, (type, _opts, dryRun) => {
        if (dryRun || type === 'quiet' || type === 'impersonate' || type === 'continue') return;
        rollHidden();
        updateHiddenInjection();
        document.dispatchEvent(new CustomEvent('rolldice:hidden', { detail: lastHidden() }));
    });
    const handler = () => hiddenText();
    const desc = 'Roll Dice: a secret roll for the LLM (Hidden dice).';
    try {
        if (c.macros?.register) c.macros.register(MACRO, { category: 'Roll Dice', description: desc, handler });
        else c.registerMacro?.(MACRO, handler, desc);
    } catch (e) { console.error('[RollDice] {{hiddenDice}} registration failed', e); }
    rollHidden();
    updateHiddenInjection();
}
