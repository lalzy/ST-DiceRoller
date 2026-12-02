// Popup markup. Rendered from the popup's view state (see index.js); all text is escaped.
import { DIE_TYPES, COMPARATORS } from '../../core/constants.js';
import { esc } from '../../core/html.js';
import { listFor, valueText, attackMeta, groupOf, plainName, modifierList } from './sheetPicker.js';
import { signedAdd } from '../../rolls/dice.js';

export const TAB_LABEL = { check: 'Check', attack: 'Attack', damage: 'Damage', custom: 'Custom dice' };
const CMP_LABEL = { '>': '> over', '>=': '≥ meet or beat', '<': '< under', '<=': '≤ roll under' };

const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;

const stepper = (field, value, title = '') => `
    <div class="rd-step"${title ? ` title="${esc(title)}"` : ''}>
      <button type="button" class="menu_button rd-step-btn" data-step="-1" tabindex="-1">−</button>
      <input class="text_pole" type="number" step="1" data-f="${field}" value="${esc(value)}">
      <button type="button" class="menu_button rd-step-btn" data-step="1" tabindex="-1">+</button>
    </div>`;

function chipsHtml(v) {
    const saved = v.saved.map(({ e, i }) => `<span class="rd-chip rd-chip-saved" data-act="saved" data-i="${i}" title="Use this preset">★ ${esc(e.label)}<b class="rd-chip-x" data-act="unsave" data-i="${i}" title="Remove preset">×</b></span>`).join('');
    const recent = v.recent.map(({ e, i }) => `<span class="rd-chip rd-chip-recent" data-act="recent" data-i="${i}" title="Roll this again">↺ ${esc(e.label)}</span>`).join('');
    if (!saved && !recent) return '';
    return `<div class="rd-chips">${saved}${recent}</div>`;
}

function manualHtml(m) {
    const groups = m.groups.map((g, i) => `
      <div class="rd-group">
        ${stepper(`gn:${i}`, g.n, 'Number of dice')}
        <select class="text_pole rd-die" data-f="gdie:${i}" title="Die">${DIE_TYPES.map(d => opt(d, `d${d}`, g.die)).join('')}</select>
        ${stepper(`gmod:${i}`, g.mod, 'Modifier for these dice')}
        ${m.groups.length > 1 ? `<button type="button" class="menu_button rd-del" data-act="delg" data-i="${i}" title="Remove these dice">×</button>` : '<span class="rd-del-pad"></span>'}
      </div>`).join('');
    return `
      <div class="rd-field"><label>Name <small>(optional)</small></label>
        <input class="text_pole" type="text" data-f="mname" value="${esc(m.name)}" placeholder="e.g. Persuasion" autocomplete="off"></div>
      <div class="rd-field"><label class="rd-group-head"><span>Dice</span><span>Die</span><span>Modifier</span><span></span></label>${groups}
        <button type="button" class="menu_button rd-add" data-act="addg">+ Add dice</button></div>
      <div class="rd-row">
        <div class="rd-field"><label>Versus <small>(optional)</small></label>
          <select class="text_pole" data-f="cmp">${COMPARATORS.map(c => opt(c, CMP_LABEL[c] || c, m.cmp)).join('')}</select></div>
        <div class="rd-field"><label>Target</label>
          <input class="text_pole" type="number" step="1" data-f="target" value="${esc(m.target)}" placeholder="none"></div>
      </div>`;
}

/** Whether a category is open: a search shows every match; otherwise what the user opened (v.open). */
const isOpen = (v, g) => !!v.filter.trim() || v.open.has(`${v.tab}:${g}`);

const groupHead = (v, g, n, on) => `<div class="rd-list-group${isOpen(v, g) ? ' rd-open' : ''}" data-act="grp" data-g="${esc(g)}" role="button" tabindex="0">
          <i class="fa-solid fa-caret-${isOpen(v, g) ? 'down' : 'right'}"></i> ${esc(g)} <small>${n}${on ? ` · ${on} picked` : ''}</small></div>`;

/**
 * The list of picks for a sheet tab, in collapsible categories, filtered by the search text. On the Check tab several
 * can be picked (the box on each row), and the character's modifiers (reaction modifiers…) are categories too.
 */
export function listHtml(v) {
    const f = v.filter.trim().toLowerCase();
    const hit = (txt) => !f || txt.toLowerCase().includes(f);
    const items = listFor(v.tab, v.char, v.defenses).map((r, i) => ({ r, i })).filter(({ r }) => hit(`${r.name} ${r.group || ''} ${r.item || ''}`));
    const mods = v.tab === 'check' ? modifierList(v.char).map((m, i) => ({ m, i })).filter(({ m }) => hit(`${m.name} ${m.group} ${m.note}`)) : [];
    if (!items.length && !mods.length) return `<div class="rd-empty">${f ? 'Nothing matches.' : v.tab === 'check' ? 'This sheet has nothing to roll.' : `No ${TAB_LABEL[v.tab].toLowerCase()} rolls on this sheet.`}</div>`;
    const multi = v.tab === 'check';
    const groups = new Map();
    for (const x of items) { const g = groupOf(v.tab, x.r) || 'Other'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
    const out = [];
    for (const [g, rows] of groups) {
        const on = rows.filter(({ i }) => v.picked.includes(i)).length;
        out.push(groupHead(v, g, rows.length, on));
        if (!isOpen(v, g)) continue;
        for (const { r, i } of rows) {
            const meta = v.tab === 'attack' ? attackMeta(r) : (r.note && v.tab !== 'damage' ? String(r.note) : '');
            const sel = v.picked.includes(i);
            out.push(`<div class="rd-item${sel ? ' rd-on' : ''}" data-act="pick" data-i="${i}" title="Click: roll this. Double-click: roll it now.${multi ? ' The box: add it to the checks rolled together.' : ''}">
          ${multi ? `<input type="checkbox" class="rd-tick" data-act="tick" data-i="${i}"${sel ? ' checked' : ''} title="Roll this too" tabindex="-1">` : ''}
          <span class="rd-item-name">${esc(r.name)}${meta ? `<small>${esc(meta)}</small>` : ''}</span><i>${esc(valueText(v.pack, v.tab, r))}</i></div>`);
        }
    }
    const mgroups = new Map();
    for (const x of mods) { if (!mgroups.has(x.m.group)) mgroups.set(x.m.group, []); mgroups.get(x.m.group).push(x); }
    for (const [g, rows] of mgroups) {
        const on = rows.filter(({ m }) => v.mods.includes(m.name)).length;
        out.push(groupHead(v, g, rows.length, on));
        if (!isOpen(v, g)) continue;
        for (const { m, i } of rows) {
            const sel = v.mods.includes(m.name);
            out.push(`<div class="rd-item rd-mod${sel ? ' rd-on' : ''}" data-act="modt" data-i="${i}" title="Add this modifier to the roll">
          <input type="checkbox" class="rd-tick" data-act="modt" data-i="${i}"${sel ? ' checked' : ''} tabindex="-1">
          <span class="rd-item-name">${esc(m.name)}${m.note ? `<small>${esc(m.note)}</small>` : ''}</span><i>${esc(signedAdd(m.mod) || '+0')}</i></div>`);
        }
    }
    return out.join('');
}

function sheetHtml(v) {
    const others = v.chars.filter(ch => ch.key !== v.char?.key);
    const vsLabel = (ch) => {
        if (v.tab === 'damage') return v.pack.armor === 'reduce' ? `${plainName(ch)} (armor ${Number(ch.dr) || 0})` : plainName(ch);
        if (v.pack.test === 'over' && v.pack.defense.model === 'passive' && ch.ac !== null && ch.ac !== undefined) return `${plainName(ch)} (${v.pack.defense.passiveName} ${ch.ac})`;
        return plainName(ch);
    };
    const target = v.tab === 'attack' || v.tab === 'damage' ? `
      <div class="rd-field"><label>Target</label>
        <select class="text_pole" data-f="vs">${opt('', '— none —', v.vs)}${others.map(ch => opt(ch.key, vsLabel(ch), v.vs)).join('')}</select></div>` : '';
    const dc = v.pack.test === 'over' && v.tab !== 'damage' ? `
      <div class="rd-field"><label>${esc(v.tab === 'attack' && v.pack.defense.model === 'passive' ? v.pack.defense.passiveName : v.pack.labels.target)}</label>
        <input class="text_pole" type="number" step="1" data-f="dc" value="${esc(v.dc)}" placeholder="${esc(v.dcDefault ?? '')}"></div>` : '';
    return `
      <input class="text_pole rd-filter" type="search" data-f="filter" value="${esc(v.filter)}" placeholder="Search…" autocomplete="off">
      <div class="rd-list">${listHtml(v)}</div>
      <div class="rd-row">${target}${dc}
        <div class="rd-field"><label>Modifier</label>${stepper('mod', v.mod, 'Situational modifier')}</div></div>`;
}

/** The whole popup body. */
export function bodyHtml(v) {
    const chars = v.chars.length ? `
      <div class="rd-field"><label>Character</label>
        <select class="text_pole" data-f="char">${v.chars.map(ch => opt(ch.key, ch.name, v.char?.key)).join('')}</select></div>` : '';
    const tabs = v.tabs.length > 1 ? `<div class="rd-tabs">${v.tabs.map(t => `<div class="rd-tab${t === v.tab ? ' rd-on' : ''}" data-act="tab" data-tab="${t}">${TAB_LABEL[t]}</div>`).join('')}</div>` : '';
    const note = v.combat && v.chars.length ? '<div class="rd-note">Attacks, defenses and damage are rolled by the combat plugin.</div>' : '';
    return `
      <div class="rd-head"><span><i class="fa-solid fa-dice"></i> Roll Dice</span><small title="Game system for this chat">${esc(v.pack.name)}</small></div>
      ${chipsHtml(v)}
      <div class="rd-field"><label>Rolling for <small>(optional)</small></label>
        <input class="text_pole" type="text" data-f="for" value="${esc(v.rollingFor)}" placeholder="e.g. bribe the gate guard" autocomplete="off"></div>
      ${v.request ? `<div class="rd-note">The story asks for this roll. Change the check or the modifiers if you disagree.${v.request.missing.length ? ` Not on your sheet: ${esc(v.request.missing.join(', '))}.` : ''}</div>` : ''}
      ${chars}
      ${tabs}
      <div class="rd-body">${v.tab === 'custom' ? manualHtml(v.manual) : sheetHtml(v)}</div>
      <div class="rd-info"></div>
      <div class="rd-preview"></div>
      ${note}
      <div class="rd-foot"><span class="rd-save" data-act="save" title="Keep this roll as a preset">☆ Save as preset</span></div>`;
}
