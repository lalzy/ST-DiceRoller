// Test fixtures: the old built-in packs (Classic 3d6, Generic d20, Generic (default)), removed from Roll Dice (only Blank ships).
export const CLASSIC_3D6 = {
    id: 'classic-3d6',
    name: 'Classic 3d6',
    dice: { count: 3, die: 6 },
    test: 'under',
    crit: { mode: 'none', success: '', failure: '', successMax: '', failureMin: '', effect: 'none' },
    defense: { model: 'active', names: ['dodge', 'parry', 'block'], retreat: false, passiveName: 'defense', passiveBase: 10, passiveStat: 'agility' },
    armor: 'reduce',
    damage: { multipliers: true, bonus: { melee: '', ranged: '' } },
    stats: {
        strength: ['Strength', 'Str'],
        agility: ['Agility', 'Agi', 'Dexterity', 'Dex'],
        mind: ['Mind', 'Intellect', 'Int'],
        health: ['Health', 'Body', 'Constitution', 'Con'],
        will: ['Will', 'Resolve'],
        perception: ['Perception', 'Awareness'],
    },
    statMod: 'score',
    checks: { easy: 3, normal: 0, hard: -3 },
    caps: { situation: 6, judge: 4 },
    aim: null,
    labels: { value: 'skill', target: 'target', passive: 'defense' },
};

export const GENERIC_D20 = {
    id: 'generic-d20',
    name: 'Generic d20',
    dice: { count: 1, die: 20 },
    test: 'over',
    crit: { mode: 'natural', success: '20', failure: '1', successMax: '', failureMin: '', effect: 'double' },
    defense: { model: 'passive', names: [], retreat: false, passiveName: 'AC', passiveBase: 10, passiveStat: 'agility' },
    armor: 'class',
    damage: { multipliers: false, bonus: { melee: 'strength', ranged: 'agility' } },
    stats: {
        strength: ['Strength', 'Str'],
        agility: ['Agility', 'Agi', 'Dexterity', 'Dex'],
        mind: ['Mind', 'Intellect', 'Int'],
        health: ['Health', 'Body', 'Constitution', 'Con'],
        will: ['Will', 'Resolve'],
        perception: ['Perception', 'Awareness'],
    },
    statMod: 'floor((score - 10) / 2)',
    checks: { easy: 10, normal: 15, hard: 20 },
    caps: { situation: 5, judge: 4 },
    aim: 2,
    labels: { value: 'bonus', target: 'DC', passive: 'AC' },
};

/**
 * The default pack: made to match the character sheet's "Generic (default)" rule set (attributes Body / Agility / Mind /
 * Spirit as target numbers, 10 = average; Dodge, Parry and Block as defenses; armor that soaks damage; wound multipliers).
 * Every value is meant to be edited: duplicate it in Rules templates.
 */
export const GENERIC = {
    id: 'generic-default',
    name: 'Generic (default)',
    dice: { count: 3, die: 6 },
    test: 'under',
    crit: { mode: 'total', success: '3-4', failure: '17-18', successMax: '', failureMin: '', effect: 'none' },
    defense: { model: 'active', names: ['dodge', 'parry', 'block'], retreat: false, passiveName: 'defense', passiveBase: 10, passiveStat: 'agility',
        against: { melee: ['dodge', 'parry', 'block'], ranged: ['dodge', 'block'] } },
    armor: 'reduce',
    damage: { multipliers: true, bonus: { melee: '', ranged: '' } },
    stats: {
        strength: ['Body', 'BOD'],
        agility: ['Agility', 'AGI'],
        mind: ['Mind', 'MND'],
        spirit: ['Spirit', 'SPI'],
        health: ['Body', 'BOD'],
        will: ['Will', 'Mind', 'MND'],
        perception: ['Perception', 'Mind', 'MND'],
    },
    statMod: 'score',
    checks: { easy: 3, normal: 0, hard: -3 },
    caps: { situation: 6, judge: 4 },
    aim: null,
    labels: { value: 'skill', target: 'target', passive: 'defense' },
};

export const FIXTURE_PACKS = [GENERIC, CLASSIC_3D6, GENERIC_D20];
