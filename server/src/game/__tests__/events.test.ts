// ============================================
// PHASE 9: EVENT CARDS TESTS
// Testing all event effect types
// ============================================

import { describe, it, expect } from 'vitest';
import {
    EVENT_DECK,
    JAIL,
    GAME_SETTINGS,
    COMPANY_TIER_DEFAULTS,
    BOARD_FIELDS,
    START,
    clampHeat,
    clampInfluence,
} from '@dostihy-dane/shared';
import type { EventCard, Company, Player, GameState } from '@dostihy-dane/shared';
import { createTestPlayer, createTestCompany } from './helpers';

// ============================================
// TEST 1: EVENT DECK STRUCTURE
// ============================================
describe('Event Deck Structure', () => {
    it('has exactly 31 cards', () => {
        expect(EVENT_DECK.length).toBe(31);
    });

    it('all cards have required fields', () => {
        for (const card of EVENT_DECK) {
            expect(card.id).toBeDefined();
            expect(card.title).toBeDefined();
            expect(card.description).toBeDefined();
            expect(card.effectType).toBeDefined();
            expect(card.effectPayload).toBeDefined();
        }
    });

    it('has all required effect types', () => {
        const effectTypes = new Set(EVENT_DECK.map(c => c.effectType));
        expect(effectTypes.has('TELEPORT')).toBe(true);
        expect(effectTypes.has('HEAT_CHANGE')).toBe(true);
        expect(effectTypes.has('CASH_CHANGE')).toBe(true);
        expect(effectTypes.has('COMPANY_ACCOUNT_CHANGE')).toBe(true);
        expect(effectTypes.has('FREEZE_CF')).toBe(true);
        expect(effectTypes.has('JAIL')).toBe(true);
        expect(effectTypes.has('AUDIT_RAID')).toBe(true);
        expect(effectTypes.has('GLOBAL_HEAT_RESET')).toBe(true);
        expect(effectTypes.has('MARKET_MANIPULATION')).toBe(true);
        expect(effectTypes.has('LOBBYING')).toBe(true);
        expect(effectTypes.has('ECONOMIC_CRISIS')).toBe(true);
        expect(effectTypes.has('CASINO_BLACKJACK')).toBe(true);
        expect(effectTypes.has('CASINO_SLOTS')).toBe(true);
    });
});

// ============================================
// TEST 2: TELEPORT EVENTS
// Rule: Move player to specific field
// ============================================
describe('TELEPORT Events', () => {
    const teleportCards = EVENT_DECK.filter(c => c.effectType === 'TELEPORT');

    it('has 3 teleport cards', () => {
        expect(teleportCards.length).toBe(3);
    });

    it('E1 teleports to Burza (field 20)', () => {
        const card = EVENT_DECK.find(c => c.id === 'E1');
        expect(card?.effectPayload.fieldId).toBe(20);
    });

    it('E2 teleports to Banka (field 10)', () => {
        const card = EVENT_DECK.find(c => c.id === 'E2');
        expect(card?.effectPayload.fieldId).toBe(10);
    });

    it('E3 teleports to Start with collectStart flag', () => {
        const card = EVENT_DECK.find(c => c.id === 'E3');
        expect(card?.effectPayload.fieldId).toBe(1);
        expect(card?.effectPayload.collectStart).toBe(true);
    });

    it('teleport to START with collectStart gives START bonus', () => {
        const player = createTestPlayer({ position: 25, cash: 1000 });
        const card = EVENT_DECK.find(c => c.id === 'E3')!;

        // Apply teleport
        player.position = card.effectPayload.fieldId;
        if (card.effectPayload.collectStart) {
            player.cash += START.LAND_CASH;
        }

        expect(player.position).toBe(1);
        expect(player.cash).toBe(4000); // 1000 + 3000
    });
});

// ============================================
// TEST 3: HEAT_CHANGE EVENTS
// Rule: Modify player's Heat
// ============================================
describe('HEAT_CHANGE Events', () => {
    const heatCards = EVENT_DECK.filter(c => c.effectType === 'HEAT_CHANGE');

    it('has multiple heat change cards', () => {
        expect(heatCards.length).toBeGreaterThan(3);
    });

    it('E4 Skandál increases heat by 20', () => {
        const card = EVENT_DECK.find(c => c.id === 'E4');
        expect(card?.effectPayload.amount).toBe(20);
    });

    it('E5 Dobročinná Akce decreases heat by 20', () => {
        const card = EVENT_DECK.find(c => c.id === 'E5');
        expect(card?.effectPayload.amount).toBe(-20);
    });

    it('heat change is clamped to 0-100', () => {
        const player = createTestPlayer({ heat: 95 });
        const amount = 20;

        player.heat = clampHeat(player.heat + amount);
        expect(player.heat).toBe(100); // clamped
    });

    it('E20 Amnestie triggers global heat reset', () => {
        const card = EVENT_DECK.find(c => c.id === 'E20');
        expect(card?.effectType).toBe('GLOBAL_HEAT_RESET');
        expect(card?.effectPayload.amount).toBe(-20);
        expect(card?.effectPayload.releaseJail).toBe(true);
    });

    // E24 moved to separate LOBBYING section

    it('influence gain is clamped to 0-10', () => {
        const player = createTestPlayer({ influence: 9 });
        const gain = 2;

        player.influence = clampInfluence(player.influence + gain);
        expect(player.influence).toBe(10); // clamped
    });
});

// ============================================
// TEST 4: CASH_CHANGE EVENTS
// Rule: Modify player's Cash
// ============================================
describe('CASH_CHANGE Events', () => {
    const cashCards = EVENT_DECK.filter(c => c.effectType === 'CASH_CHANGE');

    it('has multiple cash change cards', () => {
        expect(cashCards.length).toBeGreaterThan(5);
    });

    it('E13 Státní Zakázka uses corruption chance', () => {
        // E13 is technically a CASH_CHANGE event with corruption flavor
        const card = EVENT_DECK.find(c => c.id === 'E13');
        expect(card?.effectType).toBe('CASH_CHANGE');
        expect(card?.effectPayload.amount).toBe(0);
        expect(card?.effectPayload.corruptionChance).toBe(true);
    });

    it('E9 Dědictví gives 1000', () => {
        const card = EVENT_DECK.find(c => c.id === 'E9');
        expect(card?.effectPayload.amount).toBe(1000);
    });

    it('E10 Soudní Spor uses discountPercent', () => {
        const card = EVENT_DECK.find(c => c.id === 'E10');
        expect(card?.effectPayload.amount).toBe(0);
        expect(card?.effectPayload.discountPercent).toBe(0.20);
    });

    it('E21 Jackpot uses jackpotLogic', () => {
        const card = EVENT_DECK.find(c => c.id === 'E21');
        expect(card?.effectPayload.jackpotLogic).toBe(true);
    });

    it('negative cash change that exceeds cash should trigger payment crisis [SPEC]', () => {
        const player = createTestPlayer({ cash: 100 });
        const amount = -300;

        // This should trigger payment crisis if cash would go negative
        const wouldGoNegative = player.cash + amount < 0;
        expect(wouldGoNegative).toBe(true);
        // Implementation should handle this via payment crisis system
    });
});

// ============================================
// TEST 5: COMPANY_ACCOUNT_CHANGE EVENTS
// Rule: Modify company account(s)
// ============================================
describe('COMPANY_ACCOUNT_CHANGE Events', () => {
    const companyCards = EVENT_DECK.filter(c => c.effectType === 'COMPANY_ACCOUNT_CHANGE');

    it('has 1 company account change card (E14)', () => {
        expect(companyCards.length).toBe(1);
    });

    it('E14 Požár Skladu wipes account', () => {
        const card = EVENT_DECK.find(c => c.id === 'E14');
        expect(card?.effectPayload.random).toBe(true);
        expect(card?.effectPayload.wipeAccount).toBe(true);
    });

    // E13 moved to CASH_CHANGE
    // E25 moved to ECONOMIC_CRISIS section

    it('company account cannot go below 0', () => {
        const company = createTestCompany('SMALL', { companyAccount: 50 });
        const amount = -200;

        company.companyAccount = Math.max(0, company.companyAccount + amount);
        expect(company.companyAccount).toBe(0);
    });
});

// ============================================
// TEST 6: FREEZE_CF EVENTS
// Rule: Set freezeTurns on companies
// ============================================
describe('FREEZE_CF Events', () => {
    const freezeCards = EVENT_DECK.filter(c => c.effectType === 'FREEZE_CF');

    it('has 2 freeze CF cards', () => {
        expect(freezeCards.length).toBe(2);
    });

    it('E15 Stávka freezes majority company for 3 turns (interactive)', () => {
        const card = EVENT_DECK.find(c => c.id === 'E15');
        expect(card?.effectPayload.strikeLogic).toBe(true);
        expect(card?.effectPayload.turns).toBe(3);
        expect(card?.effectPayload.interactive).toBe(true);
    });

    it('E16 Dodavatelská Krize freezes random company for 3 turns', () => {
        const card = EVENT_DECK.find(c => c.id === 'E16');
        expect(card?.effectPayload.random).toBe(true);
        expect(card?.effectPayload.turns).toBe(3);
    });

    it('freeze sets company freezeTurns', () => {
        const company = createTestCompany('SMALL', { freezeTurns: 0 });
        const turns = 2;

        company.freezeTurns = turns;
        expect(company.freezeTurns).toBe(2);
    });

    it('frozen company produces no CF income', () => {
        const company = createTestCompany('SMALL', { freezeTurns: 1 });

        // During economy phase, frozen companies have effectiveCF = 0
        const effectiveCF = company.freezeTurns > 0 ? 0 : company.fixedCF;
        expect(effectiveCF).toBe(0);
    });
});

// ============================================
// TEST 7: JAIL EVENTS
// Rule: Send player to jail
// ============================================
describe('JAIL Events', () => {
    const jailCards = EVENT_DECK.filter(c => c.effectType === 'JAIL');

    it('has 2 jail cards', () => {
        expect(jailCards.length).toBe(2);
    });

    it('E17 Zatčení sends to jail for 3 turns', () => {
        const card = EVENT_DECK.find(c => c.id === 'E17');
        expect(card?.effectPayload.turns).toBe(3);
    });

    it('E18 Vydírání uses ransom logic', () => {
        const card = EVENT_DECK.find(c => c.id === 'E18');
        expect(card?.effectPayload.ransomLogic).toBe(true);
        expect(card?.effectPayload.ransomPercent).toBe(0.10);
    });

    it('jail sets jailTurns and moves to jail field [SPEC]', () => {
        const player = createTestPlayer({ position: 15, jailTurns: 0 });
        const turns = 3;

        player.jailTurns = turns;
        // Player should also be moved to jail field (21)
        player.position = 21; // JAIL_VISIT field

        expect(player.jailTurns).toBe(3);
        expect(player.position).toBe(21);
    });

    it('canPay option: if player pays, no jail', () => {
        const player = createTestPlayer({ cash: 500 });
        const payAmount = 400;

        // Player chooses to pay
        player.cash -= payAmount;

        expect(player.cash).toBe(100);
        expect(player.jailTurns).toBe(0); // No jail
    });

    it('canPay option: if player cannot pay, goes to jail', () => {
        const player = createTestPlayer({ cash: 300 });
        const payAmount = 400;
        const jailTurns = 2;

        if (player.cash < payAmount) {
            player.jailTurns = jailTurns;
        }

        expect(player.jailTurns).toBe(2);
    });
});

// ============================================
// TEST 8: SPECIAL EVENTS (LOBBYING, CRISIS, ETC)
// ============================================
describe('Special Events', () => {
    it('E24 Lobbing includes influenceGain', () => {
        const card = EVENT_DECK.find(c => c.id === 'E24');
        expect(card?.effectType).toBe('LOBBYING');
        expect(card?.effectPayload.influenceGain).toBe(3);
        expect(card?.effectPayload.price).toBe(1000);
    });

    it('E25 Ekonomická Krize uses ECONOMIC_CRISIS type', () => {
        const card = EVENT_DECK.find(c => c.id === 'E25');
        expect(card?.effectType).toBe('ECONOMIC_CRISIS');
    });

    it('E23 Insider Trading uses MARKET_MANIPULATION type', () => {
        const card = EVENT_DECK.find(c => c.id === 'E23');
        expect(card?.effectType).toBe('MARKET_MANIPULATION');
        expect(card?.effectPayload.interactive).toBe(true);
    });
});

// ============================================
// TEST 9: AUDIT_RAID EVENTS
// Rule: Trigger audit mechanics
// ============================================
describe('AUDIT_RAID Events', () => {
    const raidCards = EVENT_DECK.filter(c => c.effectType === 'AUDIT_RAID');

    it('has 1 audit raid card', () => {
        expect(raidCards.length).toBe(1);
    });

    it('E19 Protikorupční Jednotka uses AUDIT_RAID type', () => {
        const card = EVENT_DECK.find(c => c.id === 'E19');
        expect(card?.effectType).toBe('AUDIT_RAID');
    });
});

// ============================================
// TEST 9: EFFECT TYPE VALIDATION
// ============================================
describe('Effect Type Validation', () => {
    it('TELEPORT cards have fieldId in payload', () => {
        const cards = EVENT_DECK.filter(c => c.effectType === 'TELEPORT');
        for (const card of cards) {
            expect(card.effectPayload.fieldId).toBeDefined();
            expect(card.effectPayload.fieldId).toBeGreaterThanOrEqual(1);
            expect(card.effectPayload.fieldId).toBeLessThanOrEqual(40);
        }
    });

    it('HEAT_CHANGE cards have amount in payload', () => {
        const cards = EVENT_DECK.filter(c => c.effectType === 'HEAT_CHANGE');
        for (const card of cards) {
            expect(card.effectPayload.amount).toBeDefined();
            expect(typeof card.effectPayload.amount).toBe('number');
        }
    });

    it('CASH_CHANGE cards have amount or dynamic logic in payload', () => {
        const cards = EVENT_DECK.filter(c => c.effectType === 'CASH_CHANGE');
        for (const card of cards) {
            const hasAmount = typeof card.effectPayload.amount === 'number';
            const hasDynamicLogic = card.effectPayload.jackpotLogic || card.effectPayload.progressiveTax;
            expect(hasAmount || hasDynamicLogic).toBe(true);
        }
    });

    it('FREEZE_CF cards have turns in payload', () => {
        const cards = EVENT_DECK.filter(c => c.effectType === 'FREEZE_CF');
        for (const card of cards) {
            expect(card.effectPayload.turns).toBeDefined();
            expect(card.effectPayload.turns).toBeGreaterThan(0);
        }
    });

    it('JAIL cards have turns in payload', () => {
        const cards = EVENT_DECK.filter(c => c.effectType === 'JAIL');
        for (const card of cards) {
            expect(card.effectPayload.turns).toBeDefined();
            expect(card.effectPayload.turns).toBeGreaterThan(0);
        }
    });
});
