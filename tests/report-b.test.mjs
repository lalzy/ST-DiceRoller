// Pack additions from the test report: level ranks for defense.compare "levels" (B2), modStats (B5), base "none" (B7).
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePack } from '../src/system/packs.js';
import { test as check, statMod } from '../src/system/resolve.js';
import { GENERIC, GENERIC_D20 } from './fixtures/packs.mjs';

const seq = (...faces) => { const q = [...faces]; return () => q.shift(); };

test('B2 a result carries its level rank; defense.compare is kept', () => {
    const p = normalizePack({ test: 'under', dice: { count: 1, die: 100 }, crit: { mode: 'none' }, defense: { model: 'opposed', compare: 'levels' },
        levels: [{ name: 'hard', atLeast: '{VALUE} - floor({VALUE} / 2)' }, { name: 'extreme', atLeast: '{VALUE} - floor({VALUE} / 5)' }, { name: 'regular', atLeast: '0' }] });
    assert.equal(p.defense.compare, 'levels');
    assert.equal(check(p, 60, { roll: seq(50) }).rank, 1);
    assert.equal(check(p, 60, { roll: seq(30) }).rank, 2);
    assert.equal(check(p, 60, { roll: seq(12) }).rank, 3);
    assert.equal(check(p, 60, { roll: seq(70) }).rank, undefined);
    assert.equal(normalizePack({}).defense.compare, 'total');
});

test('B5 modStats are used as they are', () => {
    const p = normalizePack({ base: GENERIC_D20, modStats: ['Proficiency'] });
    assert.equal(statMod(p, 14, 'Dex'), 2);
    assert.equal(statMod(p, 3, 'proficiency'), 3);
});

test('B7 base "none" takes nothing from the built-ins', () => {
    const p = normalizePack({ base: 'none', dice: { count: 2, die: 10 } });
    assert.deepEqual(p.defense.names, []);
    assert.equal(p.crit.mode, 'none');
    assert.equal(p.test, 'over');
    assert.deepEqual(Object.keys(p.stats), []);
    assert.equal(p.checks.normal, 0);
    // a built-in by id
    assert.equal(normalizePack({ base: GENERIC }).crit.mode, 'total');
});
