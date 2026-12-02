// Roll requests: the LLM's [[roll: …]] and the prompt that tells it when to ask.
import test from 'node:test';
import assert from 'node:assert/strict';

const ext = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings: ext, chatMetadata: {}, saveSettingsDebounced() {}, eventSource: { on() {} }, event_types: {} }) };
const { parseRequests, parseRequest, requestPrompt, requestLabel, requestSettings } = await import('../src/request/rollRequest.js');
const { registerSource } = await import('../src/core/sources.js');
const { findByName, modifierList } = await import('../src/ui/popup/sheetPicker.js');

test('a request: checks, what it is for, modifiers, a situational modifier, a target', () => {
    const [r] = parseRequests('The guard eyes the coin.\n[[roll: Persuasion, Lore | for: bribe the gate guard | modifiers: Attractive | mod: -2 | dc: 15]]');
    assert.deepEqual(r, { checks: ['Persuasion', 'Lore'], for: 'bribe the gate guard', modifiers: ['Attractive'], mod: -2, dc: 15, character: '' });
    assert.deepEqual(parseRequest(' Stealth ').checks, ['Stealth']);
    assert.deepEqual(parseRequest('Stealth | modifiers: none').modifiers, []);
    assert.equal(parseRequests('[[roll: ]] and [[ROLL: Climbing]]').length, 1, 'an empty request is skipped; case ignored');
    assert.equal(requestLabel(r), 'Roll Persuasion + Lore (Attractive, -2): bribe the gate guard');
});

test('names the LLM writes find the sheet\'s entries', () => {
    const list = [{ name: 'Persuasion' }, { name: 'Bribery (Personality)' }, { name: 'Attractive (everyone)' }];
    assert.equal(findByName(list, 'bribery').name, 'Bribery (Personality)');
    assert.equal(findByName(list, 'attractive').name, 'Attractive (everyone)');
    assert.equal(findByName(list, 'Swimming'), null);
    assert.deepEqual(modifierList({ modifiers: [{ name: 'A', mod: '2' }, { name: '', mod: 1 }, { name: 'B', mod: 'x' }] }).map(m => [m.name, m.mod, m.group]), [['A', 2, 'Modifiers']]);
});

test('the prompt: on by default, asks for rolls on active attempts, lists the player\'s checks and modifiers', () => {
    assert.equal(requestSettings().enabled, true);
    registerSource({ id: 'sheet', getCharacters: () => [{ key: 'user', name: 'Arin (you)', rollables: [{ group: 'Attributes', name: 'Body', target: 25 }, { group: 'Skills', name: 'Persuasion', target: 40 }], modifiers: [{ group: 'Reaction modifiers', name: 'Attractive (everyone)', mod: 2 }] }] });
    const t = requestPrompt();
    assert.match(t, /actively attempts/);
    assert.match(t, /\[\[roll: <check>/);
    assert.match(t, /Attributes: Body; Skills: Persuasion/);
    assert.match(t, /Attractive \(everyone\) \+2/);
    assert.match(t, /\]$/);
    requestSettings().enabled = false;
    assert.equal(requestPrompt(), '');
    requestSettings().enabled = true;
});
