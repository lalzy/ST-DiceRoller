import { PRESETS, PRESET_LABEL } from '../core/constants.js';
import { esc } from '../core/html.js';
import { settings, saveSettings } from '../core/settings.js';
import { dieOptions, cmpOptions } from './options.js';
import { mountSystem } from './systemPanel.js';
import { hiddenSettings, rollHidden, updateHiddenInjection, lastHidden } from '../hidden/hiddenDice.js';
import { requestSettings, updateRequestInjection, requestPrompt } from '../request/rollRequest.js';

function presetRow(p, s) {
    return `
      <div class="roll-dice-settings-preset" data-preset="${p}">
        <b>${PRESET_LABEL[p]}</b>
        <div class="roll-dice-row">
          <div><label># of dice</label><input class="text_pole rd-set-count" type="number" min="1" max="100" step="1" value="${esc(s[p].count)}"></div>
          <div><label>Die</label><select class="text_pole rd-set-die">${dieOptions(s[p].die)}</select></div>
          <div><label>Versus</label><select class="text_pole rd-set-cmp">${cmpOptions(s[p].cmp)}</select></div>
        </div>
        <div class="roll-dice-row">
          <div><label title="Dice totals that are always a critical success, e.g. 1 or 3-4. Leave empty for none.">Critical success totals</label>
            <input class="text_pole rd-set-crit-s" type="text" placeholder="none" value="${esc(s[p].critSuccess)}"></div>
          <div><label title="Dice totals that are always a critical failure, e.g. 1 or 17-18. Leave empty for none.">Critical failure totals</label>
            <input class="text_pole rd-set-crit-f" type="text" placeholder="none" value="${esc(s[p].critFail)}"></div>
        </div>
      </div>`;
}

function damageRow(s) {
    return `
      <div class="roll-dice-settings-damage">
        <b>Damage</b>
        <div class="roll-dice-row">
          <div><label title="Lowest damage a roll can deal. Empty = 0.">Minimum damage</label>
            <input class="text_pole rd-set-min-dmg" type="number" min="0" step="1" placeholder="0" value="${esc(s.damage.minDamage)}"></div>
          <div><label title="Lowest injury when damage gets through armor. Empty = 0.">Minimum injury</label>
            <input class="text_pole rd-set-min-inj" type="number" min="0" step="1" placeholder="0" value="${esc(s.damage.minInjury)}"></div>
        </div>
        <small>Fill these in from the rules of the game you play. They ship empty.</small>
      </div>`;
}

function bindPreset(box) {
    const p = box.dataset.preset;
    box.querySelector('.rd-set-count').addEventListener('input', (e) => {
        const v = Math.floor(Number(e.target.value));
        if (v >= 1 && v <= 100) { settings()[p].count = v; saveSettings(); }
    });
    box.querySelector('.rd-set-die').addEventListener('change', (e) => { settings()[p].die = Number(e.target.value); saveSettings(); });
    box.querySelector('.rd-set-cmp').addEventListener('change', (e) => { settings()[p].cmp = e.target.value; saveSettings(); });
    box.querySelector('.rd-set-crit-s').addEventListener('input', (e) => { settings()[p].critSuccess = e.target.value; saveSettings(); });
    box.querySelector('.rd-set-crit-f').addEventListener('input', (e) => { settings()[p].critFail = e.target.value; saveSettings(); });
}

function bindDamage(box) {
    box.querySelector('.rd-set-min-dmg').addEventListener('input', (e) => { settings().damage.minDamage = e.target.value; saveSettings(); });
    box.querySelector('.rd-set-min-inj').addEventListener('input', (e) => { settings().damage.minInjury = e.target.value; saveSettings(); });
}

function requestRow() {
    const q = requestSettings();
    const opt = (v, cur, label) => `<option value="${v}"${Number(cur) === v ? ' selected' : ''}>${label}</option>`;
    return `
      <div class="roll-dice-settings-requests">
        <b>Roll requests from the LLM</b>
        <label class="checkbox_label"><input type="checkbox" class="rd-req-on"${q.enabled ? ' checked' : ''}> Tell the LLM to ask you to roll when your character actively tries something uncertain</label>
        <small>It writes <code>[[roll: Persuasion | for: bribe the gate guard | modifiers: Attractive]]</code>, shown as a button in its message. The roll window opens with those checks and modifiers picked and "Rolling for" filled in; change anything you disagree with, then roll. Your checks and reaction modifiers come from your character sheet.</small>
        <label class="checkbox_label"><input type="checkbox" class="rd-req-auto"${q.autoOpen ? ' checked' : ''}> Open the roll window by itself when a reply asks for a roll</label>
        <div class="roll-dice-row">
          <div><label>Where</label><select class="text_pole rd-req-pos">${opt(1, q.position, 'In chat @ depth')}${opt(0, q.position, 'After main prompt')}${opt(2, q.position, 'Before main prompt')}${opt(-1, q.position, 'Only {{rollRequests}} macro')}</select></div>
          <div><label>Depth</label><input class="text_pole rd-req-depth" type="number" min="0" max="10000" step="1" value="${esc(q.depth)}"></div>
          <div><label>Role</label><select class="text_pole rd-req-role">${opt(0, q.role, 'System')}${opt(1, q.role, 'User')}${opt(2, q.role, 'Assistant')}</select></div>
        </div>
        <details class="rd-req-peek"><summary>Show what the LLM is told</summary><pre class="rd-req-text"></pre></details>
      </div>`;
}

function bindRequests(box) {
    const q = () => requestSettings();
    const peek = () => { box.querySelector('.rd-req-text').textContent = requestPrompt() || '(off)'; };
    const changed = () => { saveSettings(); updateRequestInjection(); peek(); };
    box.querySelector('.rd-req-on').addEventListener('change', (e) => { q().enabled = e.target.checked; changed(); });
    box.querySelector('.rd-req-auto').addEventListener('change', (e) => { q().autoOpen = e.target.checked; changed(); });
    box.querySelector('.rd-req-pos').addEventListener('change', (e) => { q().position = Number(e.target.value); changed(); });
    box.querySelector('.rd-req-depth').addEventListener('change', (e) => { q().depth = Math.max(0, Math.floor(Number(e.target.value) || 0)); changed(); });
    box.querySelector('.rd-req-role').addEventListener('change', (e) => { q().role = Number(e.target.value); changed(); });
    box.querySelector('.rd-req-peek').addEventListener('toggle', peek);
    peek();
}

function hiddenRow() {
    const h = hiddenSettings();
    const opt = (v, cur, label) => `<option value="${v}"${Number(cur) === v ? ' selected' : ''}>${label}</option>`;
    return `
      <div class="roll-dice-settings-hidden">
        <b>Hidden dice for the LLM</b>
        <label class="checkbox_label"><input type="checkbox" class="rd-hid-on"${h.enabled ? ' checked' : ''}> Give the LLM one secret roll before each reply</label>
        <small>For the check the player shouldn't know about (an NPC's roll, a guard deciding to open the gate, a lie seen through). One roll, with this chat's game system (its dice, how a roll is read, its criticals), never shown in the chat. A swipe rolls a new one.</small>
        <div class="roll-dice-row">
          <div><label>Where</label><select class="text_pole rd-hid-pos">${opt(1, h.position, 'In chat @ depth')}${opt(0, h.position, 'After main prompt')}${opt(2, h.position, 'Before main prompt')}${opt(-1, h.position, 'Only {{hiddenDice}} macro')}</select></div>
          <div><label>Depth</label><input class="text_pole rd-hid-depth" type="number" min="0" max="10000" step="1" value="${esc(h.depth)}"></div>
          <div><label>Role</label><select class="text_pole rd-hid-role">${opt(0, h.role, 'System')}${opt(1, h.role, 'User')}${opt(2, h.role, 'Assistant')}</select></div>
        </div>
        <details class="rd-hid-peek"><summary>Peek at the hidden roll (spoilers)</summary><pre class="rd-hid-text"></pre></details>
      </div>`;
}

function bindHidden(box) {
    const h = () => hiddenSettings();
    const peek = () => { box.querySelector('.rd-hid-text').textContent = lastHidden().text || '(off)'; };
    const changed = () => { saveSettings(); rollHidden(); updateHiddenInjection(); peek(); };
    box.querySelector('.rd-hid-on').addEventListener('change', (e) => { h().enabled = e.target.checked; changed(); });
    box.querySelector('.rd-hid-pos').addEventListener('change', (e) => { h().position = Number(e.target.value); changed(); });
    box.querySelector('.rd-hid-depth').addEventListener('change', (e) => { h().depth = Math.max(0, Math.floor(Number(e.target.value) || 0)); changed(); });
    box.querySelector('.rd-hid-role').addEventListener('change', (e) => { h().role = Number(e.target.value); changed(); });
    document.addEventListener('rolldice:hidden', peek);
    document.addEventListener('rolldice:pack', () => { rollHidden(); updateHiddenInjection(); peek(); });
    peek();
}

/** Extensions → Roll Dice drawer with per-preset defaults, and Roll Dice's tab of the TTRPG Rules drawer. */
export function mountSettingsPanel() {
    if (document.getElementById('roll_dice_settings')) return;
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host) return;
    const s = settings();
    host.insertAdjacentHTML('beforeend', `
      <div id="roll_dice_settings" class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b>Roll Dice</b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">${PRESETS.map(p => presetRow(p, s)).join('')}${damageRow(s)}${requestRow()}${hiddenRow()}<hr><small>Game system templates: Extensions → <b>TTRPG Rules</b> → Roll Dice.</small></div>
      </div>`);
    document.querySelectorAll('#roll_dice_settings .roll-dice-settings-preset').forEach(bindPreset);
    bindDamage(document.querySelector('#roll_dice_settings .roll-dice-settings-damage'));
    bindRequests(document.querySelector('#roll_dice_settings .roll-dice-settings-requests'));
    bindHidden(document.querySelector('#roll_dice_settings .roll-dice-settings-hidden'));
    mountSystem();
}
