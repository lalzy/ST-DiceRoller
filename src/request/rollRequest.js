// Roll requests: the chat LLM asks the player to roll. When the player's character actively tries something with an
// uncertain outcome (bribing a guard, climbing a wall, lying), the LLM stops at the attempt and writes
//   [[roll: Bribery | for: bribe the gate guard | modifiers: Beautiful | mod: -2]]
// Roll Dice shows it as a button in the message and (by default) opens the roll window with those checks and
// modifiers picked and "Rolling for" filled in. The player can change any of it, then rolls; the result is sent as
// their message and the LLM narrates what follows.
//
// The prompt (setExtensionPrompt or {{rollRequests}}) tells the LLM when to ask and lists the player's checks and
// modifiers, from the character sheet source (its rollables and modifiers). The request text stays in the message (the
// LLM sees what it asked for); only its display is a button.
//
// Settings (this extension's, `requests`): { enabled, autoOpen, position, depth, role }.
import { MODULE } from '../core/constants.js';
import { ctx } from '../core/context.js';
import { settings } from '../core/settings.js';
import { esc } from '../core/html.js';
import { sourceCharacters } from '../core/sources.js';
import { modifierList, checkList } from '../ui/popup/sheetPicker.js';
import { openRollPopup } from '../ui/popup/index.js';
import { signedAdd } from '../rolls/dice.js';

export const REQUEST_DEFAULTS = { enabled: true, autoOpen: true, position: 1, depth: 1, role: 0 };
const INJECT_KEY = `${MODULE}_requests`;
const MACRO = 'rollRequests';
/** [[roll: checks | key: value | …]] */
export const REQUEST_RX = /\[\[\s*roll\s*:([^\]]*)\]\]/gi;

export function requestSettings() {
    const s = settings();
    s.requests = s.requests && typeof s.requests === 'object' ? s.requests : {};
    for (const [k, v] of Object.entries(REQUEST_DEFAULTS)) if (s.requests[k] === undefined) s.requests[k] = v;
    return s.requests;
}

const list = (v) => String(v ?? '').split(',').map(x => x.trim()).filter(Boolean);
const KEYS = { for: 'for', 'rolling for': 'for', modifiers: 'modifiers', modifier: 'modifiers', mods: 'modifiers', mod: 'mod', bonus: 'mod', dc: 'dc', target: 'dc', character: 'character', who: 'character' };

/** One request from the text inside [[roll: …]]: { checks, for, modifiers, mod, dc, character }. */
export function parseRequest(inner) {
    const parts = String(inner ?? '').split('|').map(x => x.trim());
    const out = { checks: list(parts.shift()), for: '', modifiers: [], mod: 0, dc: null, character: '' };
    for (const p of parts) {
        const m = p.match(/^([a-z ]+?)\s*:\s*(.*)$/i);
        const key = m && KEYS[m[1].trim().toLowerCase()];
        if (!key) continue;
        const v = m[2].trim();
        if (key === 'modifiers') out.modifiers = list(v).filter(x => !/^(none|-)$/i.test(x));
        else if (key === 'mod') out.mod = Math.trunc(Number(v.replace(/\s+/g, '')) || 0);
        else if (key === 'dc') out.dc = Number.isFinite(Number(v)) && v !== '' ? Math.trunc(Number(v)) : null;
        else out[key] = v;
    }
    return out;
}

/** Every request in a text, in order. */
export const parseRequests = (text) => [...String(text ?? '').matchAll(REQUEST_RX)].map(m => parseRequest(m[1])).filter(r => r.checks.length);

/** The player's character from the sheet sources (key …:user), or null. */
const playerChar = () => { const all = sourceCharacters(); return all.find(ch => ch.key.endsWith(':user')) || null; };

/** The prompt text: when to ask, how, and the player's checks and modifiers ('' when off). */
export function requestPrompt() {
    if (!requestSettings().enabled) return '';
    const ch = playerChar();
    const lines = [
        '[Rolls by the player. When the player\'s character actively attempts something whose outcome is uncertain (persuading, bribing, lying, sneaking, climbing, searching, picking a lock…), do not decide the outcome yourself. Narrate up to the attempt, then ask the player to roll by writing, on its own line:',
        '[[roll: <check> | for: <what the roll decides, in a few words> | modifiers: <the player\'s modifiers that apply here> | mod: <situational modifier, only if there is one>]]',
        'and end your reply there. The player rolls and sends the result; narrate the outcome in your next reply, following the result.',
        'The check is a skill or attribute from the player\'s sheet below (use its name as written; for a skill against someone\'s reaction, add the reaction modifiers that apply to that person). Ask for two checks, separated by a comma, only when both are really rolled. "modifiers" and "mod" can be left out.',
        'Example: the player writes "I try to bribe the guard" -> [[roll: Persuasion | for: bribe the gate guard | modifiers: Attractive]]',
        'Do not ask for a roll for trivial actions, or for an NPC\'s own check (decide those yourself).',
    ];
    if (ch) {
        const groups = new Map();
        for (const r of checkList(ch, false)) { const g = r.group || 'Checks'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r.name); }
        lines.push(`The player's checks: ${[...groups].map(([g, names]) => `${g}: ${names.join(', ')}`).join('; ')}.`);
        const mods = modifierList(ch);
        if (mods.length) lines.push(`The player's modifiers: ${mods.map(m => `${m.name} ${signedAdd(m.mod) || '+0'}${m.note ? ` (${m.note})` : ''}`).join('; ')}.`);
    }
    lines[lines.length - 1] += ']';
    return lines.join('\n');
}

/** Put the instruction in the prompt at the chosen depth (or take it out). */
export function updateRequestInjection() {
    const c = ctx();
    if (!c?.setExtensionPrompt) return;
    const q = requestSettings();
    c.setExtensionPrompt(INJECT_KEY, q.enabled && q.position !== -1 ? requestPrompt() : '', Number(q.position), Number(q.depth) || 0, false, Number(q.role) || 0);
}

/** The label of a request button: "Roll Persuasion + Attractive: bribe the gate guard". */
export function requestLabel(r) {
    const mods = [...r.modifiers, ...(r.mod ? [signedAdd(r.mod)] : [])];
    return `Roll ${r.checks.join(' + ')}${mods.length ? ` (${mods.join(', ')})` : ''}${r.for ? `: ${r.for}` : ''}`;
}

/** Show each [[roll: …]] in a rendered message as a button that opens the roll window. */
export function decorate(root = document.getElementById('chat')) {
    if (!root) return;
    for (const box of root.querySelectorAll('.mes_text')) {
        if (!REQUEST_RX.test(box.textContent || '')) { REQUEST_RX.lastIndex = 0; continue; }
        REQUEST_RX.lastIndex = 0;
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        const nodes = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\[\[\s*roll\s*:/i.test(n.nodeValue || '')) nodes.push(n);
        for (const n of nodes) {
            const html = esc(n.nodeValue).replace(/\[\[\s*roll\s*:([^\]]*)\]\]/gi, (all, inner) => {
                const r = parseRequest(inner.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
                if (!r.checks.length) return all;
                return `<span class="rd-req menu_button" role="button" tabindex="0" data-req="${esc(JSON.stringify(r))}" title="Open Roll Dice with this roll"><i class="fa-solid fa-dice"></i> ${esc(requestLabel(r))}</span>`;
            });
            const span = document.createElement('span');
            span.innerHTML = html;
            n.replaceWith(...span.childNodes);
        }
    }
}

/** Open the roll window for a request. */
export const openRequest = (r) => openRollPopup({ request: r }).catch(e => console.error('[RollDice]', e));

export function initRollRequests() {
    const c = ctx();
    const t = c.event_types;
    // a fresh instruction (the sheet may have changed) before each reply
    c.eventSource.on(t.GENERATION_STARTED, (type, _o, dryRun) => { if (!dryRun && type !== 'quiet') updateRequestInjection(); });
    // the newest reply asks for a roll: open the window (once per reply)
    c.eventSource.on(t.MESSAGE_RECEIVED, (id) => {
        const chat = c.chat || [];
        const i = Number(id);
        const msg = chat[i];
        if (!msg || msg.is_user || i !== chat.length - 1) return;
        const r = parseRequests(msg.mes)[0];
        if (r && requestSettings().enabled && requestSettings().autoOpen) setTimeout(() => openRequest(r), 300);
    });
    const later = () => setTimeout(() => decorate(), 50);
    for (const ev of [t.CHARACTER_MESSAGE_RENDERED, t.MESSAGE_SWIPED, t.MESSAGE_UPDATED, t.MESSAGE_EDITED, t.CHAT_CHANGED, t.MORE_MESSAGES_LOADED]) if (ev) c.eventSource.on(ev, later);
    document.addEventListener('click', (e) => {
        const b = e.target.closest?.('.rd-req');
        if (!b) return;
        e.preventDefault();
        try { openRequest(JSON.parse(b.dataset.req)); } catch (err) { console.error('[RollDice] bad roll request', err); }
    });
    document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.rd-req')) { e.preventDefault(); e.target.click(); } });
    const handler = () => requestPrompt();
    const desc = 'Roll Dice: tells the LLM to ask the player to roll for active attempts, with the player\'s checks.';
    try {
        if (c.macros?.register) c.macros.register(MACRO, { category: 'Roll Dice', description: desc, handler });
        else c.registerMacro?.(MACRO, handler, desc);
    } catch (e) { console.error('[RollDice] {{rollRequests}} registration failed', e); }
    updateRequestInjection();
    later();
}
