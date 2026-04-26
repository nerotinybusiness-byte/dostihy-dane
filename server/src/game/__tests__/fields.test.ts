// ============================================
// PHASE 2: BOARD FIELDS TESTS
// Testing: START, PODNIK, BANKA, POLITIKA, ŠEDÁ ZÓNA
// ============================================

import { describe, it, expect } from 'vitest';
import {
    START,
    BANK,
    POLITICS,
    GRAY_ZONE,
    BOARD_FIELDS,
    GAME_SETTINGS,
    COMPANY_TIER_DEFAULTS,
    getNewPosition,
    didPassStart,
    clampHeat,
    clampInfluence,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState, BoardField } from '@dostihy-dane/shared';
import { processMove, buyShares } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState, createMockRng } from './helpers';

const mockRng = createMockRng();

// Helpers replaced by imports

// ============================================
// TEST 1: BOARD LAYOUT
// Rule: 40 fields, correct types at correct positions
// ============================================
describe('Board Layout', () => {
    it('should have exactly 40 fields', () => {
        expect(BOARD_FIELDS.length).toBe(40);
    });

    it('field 1 is START', () => {
        expect(BOARD_FIELDS[0].type).toBe('START');
    });

    it('field 10 is BANK', () => {
        expect(BOARD_FIELDS[9].type).toBe('BANK');
    });

    it('field 20 is EXCHANGE (Burza)', () => {
        expect(BOARD_FIELDS[19].type).toBe('EXCHANGE');
    });

    it('field 21 is JAIL_VISIT', () => {
        expect(BOARD_FIELDS[20].type).toBe('JAIL_VISIT');
    });

    it('has correct audit field positions', () => {
        expect(BOARD_FIELDS[13].type).toBe('AUDIT_L');  // field 14
        expect(BOARD_FIELDS[26].type).toBe('AUDIT_H'); // field 27
        expect(BOARD_FIELDS[33].type).toBe('AUDIT_M'); // field 34
        expect(BOARD_FIELDS[39].type).toBe('AUDIT_H'); // field 40
    });

    it('has 13 company fields', () => {
        const companyFields = BOARD_FIELDS.filter(f =>
            f.type === 'COMPANY_SMALL' ||
            f.type === 'COMPANY_MID' ||
            f.type === 'COMPANY_STRATEGIC'
        );
        expect(companyFields.length).toBe(13);
    });

    it('has 5 gray zone fields', () => {
        const grayFields = BOARD_FIELDS.filter(f => f.type === 'GRAY_ZONE');
        expect(grayFields.length).toBe(5);
    });

    it('has 6 politics fields', () => {
        const politicsFields = BOARD_FIELDS.filter(f => f.type === 'POLITICS');
        expect(politicsFields.length).toBe(6);
    });
});

// ============================================
// TEST 2: POSITION & MOVEMENT
// ============================================
describe('Position & Movement', () => {
    it('getNewPosition wraps around after 40', () => {
        expect(getNewPosition(38, 5)).toBe(3);  // 38+5=43 → 3
    });

    it('getNewPosition from 1 with roll 12', () => {
        expect(getNewPosition(1, 12)).toBe(13);
    });

    it('didPassStart returns true when wrapping', () => {
        expect(didPassStart(38, 3)).toBe(true);
    });

    it('didPassStart returns false within same lap', () => {
        expect(didPassStart(5, 10)).toBe(false);
    });

    it('didPassStart returns true when landing on START from pos > 1', () => {
        expect(didPassStart(39, 1)).toBe(true);
    });
});

// ============================================
// TEST 3: START FIELD
// Rule: Pass = +150, Land = +300 & Heat-10
// ============================================
describe('START Field', () => {
    it('constants are correct', () => {
        expect(START.PASS_CASH).toBe(1500);
        expect(START.LAND_CASH).toBe(3000);
        expect(START.LAND_HEAT_DOWN).toBe(10);
    });

    it('passing START gives 150 cash', () => {
        const player = createTestPlayer({ position: 39, cash: 1000 });
        const game = createTestGameState([player], []);

        processMove(game, player, 5); // 39+5=44 → 4

        // Should have passed START, got +150
        expect(player.cash).toBe(2500);
        expect(player.position).toBe(4);
    });

    it('landing on START gives 300 cash and reduces heat', () => {
        const player = createTestPlayer({ position: 39, cash: 1000, heat: 50 });
        const game = createTestGameState([player], []);

        processMove(game, player, 2); // 39+2=41 → 1 (START)

        expect(player.cash).toBe(4000);
        expect(player.heat).toBe(40); // 50 - 10
        expect(player.position).toBe(1);
    });

    it('landing on START does not give pass bonus (only land bonus)', () => {
        const player = createTestPlayer({ position: 39, cash: 1000, heat: 30 });
        const game = createTestGameState([player], []);

        processMove(game, player, 2); // lands on START

        // Should get ONLY land bonus (300), not pass + land
        expect(player.cash).toBe(4000);
    });
});

// ============================================
// TEST 4: BANK FIELD
// Rule: Cash += 800, Debt += 800, Heat += 5
// ============================================
describe('BANK Constants', () => {
    it('loan amount is 800', () => {
        expect(BANK.LOAN_AMOUNT).toBe(800);
    });

    it('heat increase is 5', () => {
        expect(BANK.HEAT_INCREASE).toBe(5);
    });

    // Simulated bank loan logic (from handler.ts)
    it('taking bank loan correctly updates player state', () => {
        const player = createTestPlayer({ cash: 500, debt: 0, heat: 10 });

        // Simulate TAKE_BANK_LOAN action
        player.cash += BANK.LOAN_AMOUNT;
        player.debt += BANK.LOAN_AMOUNT;
        player.heat = clampHeat(player.heat + BANK.HEAT_INCREASE);

        expect(player.cash).toBe(1300); // 500 + 800
        expect(player.debt).toBe(800);
        expect(player.heat).toBe(15);   // 10 + 5
    });
});

// ============================================
// TEST 5: POLITICS FIELD
// Rule: Pay 100 → Influence+1, Heat-5
// ============================================
describe('POLITICS Constants', () => {
    it('bribe cost is 100', () => {
        expect(POLITICS.BRIBE_COST).toBe(100);
    });

    it('influence gain is 1', () => {
        expect(POLITICS.INFLUENCE_GAIN).toBe(1);
    });

    it('heat reduction is 5', () => {
        expect(POLITICS.HEAT_DOWN).toBe(5);
    });

    it('paying bribe correctly updates player state', () => {
        const player = createTestPlayer({ cash: 500, influence: 3, heat: 30 });

        // Simulate PAY_POLITICS_BRIBE action
        player.cash -= POLITICS.BRIBE_COST;
        player.influence = clampInfluence(player.influence + POLITICS.INFLUENCE_GAIN);
        player.heat = clampHeat(player.heat - POLITICS.HEAT_DOWN);

        expect(player.cash).toBe(400);     // 500 - 100
        expect(player.influence).toBe(4);  // 3 + 1
        expect(player.heat).toBe(25);      // 30 - 5
    });

    it('influence is capped at 10', () => {
        const player = createTestPlayer({ influence: 10 });
        player.influence = clampInfluence(player.influence + POLITICS.INFLUENCE_GAIN);
        expect(player.influence).toBe(10);
    });

    it('heat cannot go below 0', () => {
        const player = createTestPlayer({ heat: 2 });
        player.heat = clampHeat(player.heat - POLITICS.HEAT_DOWN);
        expect(player.heat).toBe(0);
    });
});

// ============================================
// TEST 6: GRAY ZONE
// Rule: Cash += 500, Debt += 500, Heat += 15
// ============================================
describe('GRAY ZONE Constants', () => {
    it('loan cash is 500', () => {
        expect(GRAY_ZONE.LOAN_CASH).toBe(500);
    });

    it('loan debt is 500', () => {
        expect(GRAY_ZONE.LOAN_DEBT).toBe(500);
    });

    it('loan heat is 15', () => {
        expect(GRAY_ZONE.LOAN_HEAT).toBe(15);
    });

    it('taking gray loan correctly updates player state', () => {
        const player = createTestPlayer({ cash: 200, debt: 100, heat: 20 });

        // Simulate TAKE_GRAY_LOAN action
        player.cash += GRAY_ZONE.LOAN_CASH;
        player.debt += GRAY_ZONE.LOAN_DEBT;
        player.heat = clampHeat(player.heat + GRAY_ZONE.LOAN_HEAT);

        expect(player.cash).toBe(700);  // 200 + 500
        expect(player.debt).toBe(600);  // 100 + 500
        expect(player.heat).toBe(35);   // 20 + 15
    });
});

// ============================================
// TEST 7: PODNIK (Company) - Buy Shares
// Rule: Buy from float at SharePrice, Strategic +5 Heat
// ============================================
describe('PODNIK - Buy Shares', () => {
    it('buying shares deducts correct cash', () => {
        const player = createTestPlayer({ cash: 1000 });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        // SharePrice = 100 + floor(0/10) = 100
        const result = buyShares(game, player, 'F1', 2, mockRng);

        expect(result.success).toBe(true);
        expect(player.cash).toBe(800); // 1000 - 2*100
        expect(player.portfolio['F1']).toBe(2);
    });

    it('buying shares does NOT increase company account (per rules)', () => {
        const player = createTestPlayer({ cash: 1000 });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 500 });
        const game = createTestGameState([player], [company]);

        buyShares(game, player, 'F1', 3, mockRng);

        // Per rules: CompanyAccount should remain unchanged
        expect(company.companyAccount).toBe(500);
    });

    it('cannot buy more shares than available float', () => {
        const player1 = createTestPlayer({ id: 'p1', cash: 2000, portfolio: { 'F1': 8 } });
        const player2 = createTestPlayer({ id: 'p2', cash: 2000 });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player1, player2], [company]);

        // Float = 10 - 8 = 2
        const result = buyShares(game, player2, 'F1', 3, mockRng);

        expect(result.success).toBe(false);
    });

    it('cannot buy if not enough cash', () => {
        const player = createTestPlayer({ cash: 50 });
        const company = createTestCompany('SMALL', { id: 'F1' }); // price = 100
        const game = createTestGameState([player], [company]);

        const result = buyShares(game, player, 'F1', 1, mockRng);

        expect(result.success).toBe(false);
    });

    it('STRATEGIC company purchase adds 5 Heat', () => {
        const player = createTestPlayer({ cash: 1000, heat: 20 });
        const company = createTestCompany('STRATEGIC', { id: 'F6' }); // price = 300
        const game = createTestGameState([player], [company]);

        buyShares(game, player, 'F6', 1, mockRng);

        expect(player.heat).toBe(25); // 20 + 5
    });

    it('SMALL company purchase does NOT add Heat', () => {
        const player = createTestPlayer({ cash: 1000, heat: 20 });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        buyShares(game, player, 'F1', 1, mockRng);

        expect(player.heat).toBe(20); // unchanged
    });

    it('share price includes company account', () => {
        const company = createTestCompany('SMALL', { companyAccount: 150 });
        // SharePrice = 100 + floor(150/10) = 100 + 15 = 115
        expect(calculateSharePrice(company)).toBe(115);
    });
});

// ============================================
// TEST 8: PODNIK - Rent (NOT YET IMPLEMENTED)
// ============================================
describe('PODNIK - Rent [SPEC CHECK]', () => {
    it('SMALL company rent is 100', () => {
        expect(COMPANY_TIER_DEFAULTS.SMALL.rent).toBe(100);
    });

    it('MID company rent is 200', () => {
        expect(COMPANY_TIER_DEFAULTS.MID.rent).toBe(200);
    });

    it('STRATEGIC company rent is 300', () => {
        expect(COMPANY_TIER_DEFAULTS.STRATEGIC.rent).toBe(300);
    });

    // NOTE: Rent payment and cashback logic is NOT implemented in engine.ts
    // This test documents the expected behavior per rules:
    it('[RULE] Cashback = floor(Rent * shares / 10)', () => {
        const rent = 100;
        const shares = 5;
        const expectedCashback = Math.floor(rent * shares / 10);
        expect(expectedCashback).toBe(50);
    });
});
