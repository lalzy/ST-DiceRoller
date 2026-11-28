// The Core d100 pack: roll 1d100 at or under the skill; 01 a critical success, 100 a fumble; attributes x 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_D100, normalizePack } from '../src/system/packs.js';
import { test as rollTest, statMod } from '../src/system/resolve.js';

const P = normalizePack(CORE_D100);
const at = (face) => () => face;

test('roll under the skill', () => {
    assert.equal(rollTest(P, 45, { roll: at(45) }).success, true);
    assert.equal(rollTest(P, 45, { roll: at(46) }).success, false);
});

test('01 is a critical success, 100 a fumble, whatever the skill', () => {
    const c = rollTest(P, 5, { roll: at(1) });
    assert.equal(c.crit, 'success');
    assert.equal(c.success, true);
    const f = rollTest(P, 120, { roll: at(100) });
    assert.equal(f.crit, 'failure');
    assert.equal(f.success, false);
});

test('attributes roll at score x 5; Defense is passive and comes from armor', () => {
    assert.equal(P.statMod, 'score * 5');
    assert.equal(P.defense.model, 'passive');
    assert.equal(P.defense.passiveName, 'Defense');
    assert.equal(P.armor, 'class');
    assert.equal(P.crit.effect, 'double');
    assert.deepEqual(P.stats.strength, ['Body']);
    assert.deepEqual(P.stats.presence, ['Personality']);
    assert.equal(statMod(P, 5, 'Body'), 25);
});
