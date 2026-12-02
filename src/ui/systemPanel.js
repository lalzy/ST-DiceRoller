import { getPack, defaultPackId, setDefaultPack, chatPackId, setChatPack, templateStore, packRules, findPack } from '../system/index.js';
import { BUILT_IN, BLANK, normalizePack } from '../system/packs.js';
import { diceText, isPool } from '../system/pool.js';
import { mountRulesTemplates } from './rulesTemplates.js';

function summary(p) {
    const dice = diceText(p);
    const roll = isPool(p) ? `${dice}, meet or beat the ${p.labels.target}` : p.test === 'under' ? `${dice}, roll at or under the ${p.labels.value}` : `${dice} + ${p.labels.value}, meet or beat the ${p.labels.target}`;
    const def = p.defense.model === 'active' ? `defender rolls ${p.defense.names.join(' / ') || 'a defense'}` : p.defense.model === 'opposed' ? `defender rolls ${p.defense.names.join(' / ') || 'a defense'} against the attack's roll` : `attacks must reach the target's ${p.defense.passiveName}`;
    const armor = p.armor === 'reduce' ? 'armor reduces damage' : `armor adds to ${p.defense.passiveName}`;
    return `${roll} · ${def} · ${armor}`;
}

const BUILT_INS = BUILT_IN.map(p => ({ id: p.id, name: p.name, rules: packRules(p) }));

/** Roll Dice's tab of the TTRPG Rules drawer: the game system templates, with this chat's system above them. */
export function mountSystem() {
    let summaryEl = null;
    const showSummary = () => {
        const p = getPack(chatPackId() || defaultPackId());
        if (summaryEl) summaryEl.textContent = `In this chat: ${p.name}. ${summary(p)}`;
    };
    const block = mountRulesTemplates({
        section: { id: 'rolldice', label: 'Roll Dice', icon: 'fa-dice-d20', order: 10 },
        title: 'Game system',
        prefix: 'rd',
        intro: 'The active template is the game system for new chats; "This chat uses" can pick another one for the open chat. Roll Dice ships no game system: missing keys are filled in from Blank, or from another of your packs that "base" names by its id. The list under the box shows every key as it is used.',
        builtIns: BUILT_INS,
        newRules: () => packRules(BLANK),
        store: templateStore,
        save: () => SillyTavern.getContext().saveSettingsDebounced(),
        validate: (rules) => {
            const out = [];
            if (rules.test !== undefined && !['under', 'over'].includes(rules.test)) out.push(`test "${rules.test}": use "under" or "over"`);
            if (rules.armor !== undefined && !['reduce', 'class'].includes(rules.armor)) out.push(`armor "${rules.armor}": use "reduce" or "class"`);
            if (rules.id !== undefined || rules.name !== undefined) out.push('id and name are ignored here: the template\'s name is used');
            return out;
        },
        apply: (_rules, id) => { setDefaultPack(id); showSummary(); return ''; },
        exportName: 'roll-dice-system',
        // the pack as it is used: what "base" fills in shows here (base: "none" fills in nothing a game would notice)
        inherited: (rules) => packRules(normalizePack(rules, findPack)),
        inheritedLabel: 'Every key, with what the base fills in',
        chatRow: { label: 'This chat uses', get: chatPackId, set: (id) => { setChatPack(id); showSummary(); } },
    });
    const head = document.createElement('div');
    head.className = 'rd-sys-summary';
    head.innerHTML = '<small>Used when you roll from a character sheet, and by Combat Mode. Rolling by hand works as before.</small><br><small class="rd-sys-now"></small>';
    block.pane.prepend(head);
    summaryEl = head.querySelector('.rd-sys-now');
    // the chat's choice changes when another chat opens
    const refresh = () => { block.refresh(); showSummary(); };
    const c = SillyTavern.getContext();
    c.eventSource.on(c.event_types.CHAT_CHANGED, refresh);
    document.addEventListener('rolldice:pack', showSummary);
    showSummary();
}
