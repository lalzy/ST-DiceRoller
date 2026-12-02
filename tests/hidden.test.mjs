// Hidden dice: secret rolls for the LLM, rolled and read with the chat's game system.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePack, CORE_D100 } from '../src/system/packs.js';
import { CLASSIC_3D6, GENERIC_D20 } from './fixtures/packs.mjs';

const ext = {};
let saved = 0;
const handlers = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings: ext, chatMetadata: {}, saveSettingsDebounced: () => { saved++; }, eventSource: { on: (e, f) => { handlers[e] = f; } }, event_types: { GENERATION_STARTED: 'gs' } }) };
const { rollCheck, readingRules, rollHidden, hiddenSettings, lastHidden } = await import('../src/hidden/hiddenDice.js');
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('a check rolls the pack\'s dice: 3d6 summed, d20 and d100 single numbers', () => {
    const r = rollCheck(normalizePack(CLASSIC_3D6), seq(4, 3, 2));
    assert.deepEqual(r.dice, [4, 3, 2]);
    assert.equal(r.text, '4 + 3 + 2 = 9');
    assert.equal(rollCheck(normalizePack(GENERIC_D20), seq(17)).text, '17');
    assert.equal(rollCheck(normalizePack(CORE_D100), seq(42)).text, '42');
});

test('a pool pack gets a row of dice to take from', () => {
    const r = rollCheck(normalizePack({ test: 'over', dice: { die: 6, pool: '{VALUE}', faces: [0, 0, 0, 0, 1, 1] } }), seq(1, 6, 5));
    assert.equal(r.text.split(' ').length, 10);
    assert.match(r.text, /^0 1 1 /);
    assert.equal(r.dice.length, 10);
    assert.equal(r.total, null);
});

test('the reading rules follow the pack: under / over, criticals, difficulty', () => {
    const core = readingRules(normalizePack(CORE_D100));
    assert.match(core, /Core d100/);
    assert.match(core, /at or under/);
    assert.match(core, /Critical success when the roll is 1/);
    assert.match(core, /critical failure when the roll is 100/);
    assert.match(core, /easy \+20, hard -20/);
    assert.match(readingRules(normalizePack(GENERIC_D20)), /meets or beats/);
});

test('off by default; on: exactly one roll with the rules, the number kept out of the story', () => {
    assert.equal(hiddenSettings().enabled, false);
    assert.equal(rollHidden(), '');
    hiddenSettings().enabled = true;
    const text = rollHidden(seq(5));
    assert.match(text, /Hidden roll/);
    assert.match(text, /Roll: 5\./);
    assert.doesNotMatch(text, /#\d/);
    assert.match(text, /Never mention the number/);
    assert.equal(lastHidden().roll.text, '5');
    hiddenSettings().enabled = false;
});
