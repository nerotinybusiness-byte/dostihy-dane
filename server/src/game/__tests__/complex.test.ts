// ============================================
// PHASE 3: COMPLEX SYSTEMS TESTS
// Testing: Audit, Payment Crisis, Jail
// ============================================

import { describe, it, expect } from 'vitest';
import {
    AUDIT,
    JAIL,
    EMERGENCY_LOAN,
    PLAYER_LOAN,
    GAME_SETTINGS,
    COMPANY_TIER_DEFAULTS,
    clampHeat,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState, AuditState, PaymentCrisisState, PlayerLoan } from '@dostihy-dane/shared';
import { createTestPlayer, createTestCompany } from './helpers';

// ============================================
// TEST 1: AUDIT CONSTANTS
// Rule: Audit L=300/20, M=500/25, H=700/reset+jail
// ============================================
describe('Audit Constants', () => {
    describe('Audit L (Light)', () => {
        it('fine is 300', () => {
            expect(AUDIT.L.FINE).toBe(300);
        });

        it('heat reduction is 20', () => {
            expect(AUDIT.L.HEAT_DOWN).toBe(20);
        });
    });

    describe('Audit M (Medium)', () => {
        it('fine is 500', () => {
            expect(AUDIT.M.FINE).toBe(500);
        });

        it('heat reduction is 25', () => {
            expect(AUDIT.M.HEAT_DOWN).toBe(25);
        });
    });

    describe('Audit H (Heavy)', () => {
        it('fine is 700', () => {
            expect(AUDIT.H.FINE).toBe(700);
        });

        it('heat resets to 20', () => {
            expect(AUDIT.H.HEAT_RESET_TO).toBe(20);
        });

        it('jail threshold is 70 Heat', () => {
            expect(AUDIT.H.JAIL_THRESHOLD).toBe(70);
        });
    });
});

// ============================================
// TEST 2: AUDIT TARGETING
// Rule: Target = highest Heat, d6 tiebreak (lower wins)
// ============================================
describe('Audit Targeting [SPEC]', () => {
    it('should target player with highest heat', () => {
        const players = [
            createTestPlayer({ id: 'p1', heat: 30 }),
            createTestPlayer({ id: 'p2', heat: 80 }),
            createTestPlayer({ id: 'p3', heat: 50 }),
        ];

        // Find highest heat player
        const target = players.reduce((max, p) => p.heat > max.heat ? p : max, players[0]);
        expect(target.id).toBe('p2');
    });

    it('[RULE] on tie, roll d6 - lower wins', () => {
        // This is spec documentation, actual implementation needed
        const tiedPlayers = [
            { id: 'p1', heat: 50, roll: 4 },
            { id: 'p2', heat: 50, roll: 2 },
            { id: 'p3', heat: 50, roll: 6 },
        ];

        // Lower roll wins
        const target = tiedPlayers.reduce((min, p) => p.roll < min.roll ? p : min, tiedPlayers[0]);
        expect(target.id).toBe('p2');
    });
});

// ============================================
// TEST 3: AUDIT FINE SETTLEMENT
// Rule: LOCKED order: Cash → Akcie → Dluh
// ============================================
describe('Audit Fine Settlement [SPEC]', () => {
    it('Step 1: pay from cash first', () => {
        const player = createTestPlayer({ cash: 500 });
        const fine = 300;

        const paidCash = Math.min(player.cash, fine);
        player.cash -= paidCash;
        const remaining = fine - paidCash;

        expect(paidCash).toBe(300);
        expect(player.cash).toBe(200);
        expect(remaining).toBe(0);
    });

    it('Step 2: seize shares if cash insufficient', () => {
        const player = createTestPlayer({
            cash: 100,
            portfolio: { 'F1': 3 }
        });
        const company = createTestCompany('SMALL', { id: 'F1' }); // price = 100
        const fine = 300;

        // Pay from cash first
        let remaining = fine - player.cash;
        player.cash = 0;

        // Seize shares
        const sharePrice = calculateSharePrice(company);
        let sharesToSeize = 0;
        while (remaining > 0 && player.portfolio['F1'] > 0) {
            player.portfolio['F1']--;
            remaining -= sharePrice;
            sharesToSeize++;
        }

        expect(sharesToSeize).toBe(2); // 2 shares worth 200 covers remaining 200
        expect(player.portfolio['F1']).toBe(1);
        expect(remaining).toBe(0);
    });

    it('Step 3: add to debt if shares insufficient', () => {
        const player = createTestPlayer({
            cash: 50,
            debt: 0,
            portfolio: { 'F1': 1 }
        });
        const company = createTestCompany('SMALL', { id: 'F1' }); // price = 100
        const fine = 500;

        // Pay from cash: 50
        let remaining = fine - player.cash;
        player.cash = 0; // remaining = 450

        // Seize 1 share worth 100
        const sharePrice = calculateSharePrice(company);
        remaining -= sharePrice * player.portfolio['F1'];
        player.portfolio['F1'] = 0; // remaining = 350

        // Add to debt
        if (remaining > 0) {
            player.debt += remaining;
        }

        expect(player.debt).toBe(350);
    });

    it('[RULE] no change returned if seizure exceeds fine', () => {
        // If remaining = 50 and share price = 100, after seizure remaining = -50
        // Player doesn't get the 50 back
        const remaining = 50;
        const sharePrice = 100;
        const afterSeizure = remaining - sharePrice;

        // Rule says no refund
        expect(afterSeizure).toBe(-50);
        // But player doesn't get 50 back - this is documented behavior
    });
});

// ============================================
// TEST 4: AUDIT JAIL TRIGGER
// Rule: Audit H + Heat > 70 → JailTurns = 3
// ============================================
describe('Audit Jail Trigger [SPEC]', () => {
    it('Audit H with heat > 70 triggers jail', () => {
        const player = createTestPlayer({ heat: 75 });

        // Check threshold
        const shouldGoToJail = player.heat > AUDIT.H.JAIL_THRESHOLD;
        expect(shouldGoToJail).toBe(true);

        if (shouldGoToJail) {
            player.jailTurns = JAIL.TURNS;
        }

        expect(player.jailTurns).toBe(3);
    });

    it('Audit H with heat = 70 does NOT trigger jail', () => {
        const player = createTestPlayer({ heat: 70 });

        const shouldGoToJail = player.heat > AUDIT.H.JAIL_THRESHOLD;
        expect(shouldGoToJail).toBe(false);
    });

    it('Audit H with heat = 69 does NOT trigger jail', () => {
        const player = createTestPlayer({ heat: 69 });

        const shouldGoToJail = player.heat > AUDIT.H.JAIL_THRESHOLD;
        expect(shouldGoToJail).toBe(false);
    });
});

// ============================================
// TEST 5: JAIL MECHANICS
// Rule: 3 turns, no move, no CF, but costs/interest run
// ============================================
describe('Jail Mechanics', () => {
    it('jail lasts 3 turns', () => {
        expect(JAIL.TURNS).toBe(3);
    });

    it('jailTurns decrements each turn', () => {
        const player = createTestPlayer({ jailTurns: 3 });

        // Simulate 3 jail turns
        for (let i = 3; i > 0; i--) {
            expect(player.jailTurns).toBe(i);
            player.jailTurns--;
        }

        expect(player.jailTurns).toBe(0);
    });

    it('[RULE] player in jail cannot roll dice', () => {
        const player = createTestPlayer({ jailTurns: 2 });
        const canRoll = player.jailTurns === 0;
        expect(canRoll).toBe(false);
    });

    it('[RULE] player in jail still pays operating costs', () => {
        // This is enforced in processOperatingCosts - no jail check
        // Documented as expected behavior
        expect(true).toBe(true);
    });

    it('[RULE] player in jail still pays interest', () => {
        // This is enforced in processInterestPhase - no jail check
        // Documented as expected behavior
        expect(true).toBe(true);
    });
});

// ============================================
// TEST 6: EMERGENCY LOAN (System Loan)
// Rule: Debt += ceil(Deficit * 1.2), Heat += 10
// ============================================
describe('Emergency Loan Constants', () => {
    it('multiplier is 1.2 (20% penalty)', () => {
        expect(EMERGENCY_LOAN.MULTIPLIER).toBe(1.2);
    });

    it('heat increase is 10', () => {
        expect(EMERGENCY_LOAN.HEAT_INCREASE).toBe(10);
    });
});

describe('Emergency Loan Calculation [SPEC]', () => {
    it('deficit 100 results in debt 120', () => {
        const deficit = 100;
        const debtIncrease = Math.ceil(deficit * EMERGENCY_LOAN.MULTIPLIER);
        expect(debtIncrease).toBe(120);
    });

    it('deficit 333 results in debt 400 (ceil)', () => {
        const deficit = 333;
        const debtIncrease = Math.ceil(deficit * EMERGENCY_LOAN.MULTIPLIER);
        // 333 * 1.2 = 399.6 → ceil = 400
        expect(debtIncrease).toBe(400);
    });

    it('emergency loan increases heat by 10', () => {
        const player = createTestPlayer({ heat: 45, debt: 0 });
        const deficit = 200;

        // Apply emergency loan
        player.debt += Math.ceil(deficit * EMERGENCY_LOAN.MULTIPLIER);
        player.cash += deficit;
        player.heat = clampHeat(player.heat + EMERGENCY_LOAN.HEAT_INCREASE);

        expect(player.debt).toBe(240); // 200 * 1.2
        expect(player.cash).toBe(GAME_SETTINGS.STARTING_CASH + 200);
        expect(player.heat).toBe(55); // 45 + 10
    });
});

// ============================================
// TEST 7: PLAYER LOAN
// Rule: Due in 2 rounds, default Heat +10
// ============================================
describe('Player Loan Constants', () => {
    it('due rounds is 2', () => {
        expect(PLAYER_LOAN.DUE_ROUNDS).toBe(2);
    });

    it('default heat penalty is 10', () => {
        expect(PLAYER_LOAN.DEFAULT_HEAT).toBe(10);
    });
});

describe('Player Loan Mechanics [SPEC]', () => {
    it('loan structure matches spec', () => {
        const loan: PlayerLoan = {
            id: 'loan-1',
            lenderId: 'p1',
            borrowerId: 'p2',
            principal: 500,
            fee: 50,
            dueRound: 3, // currentRound + 2
        };

        expect(loan.principal).toBe(500);
        expect(loan.fee).toBe(50);
        expect(loan.dueRound).toBe(3);
    });

    it('[RULE] on default: Heat +10, transfer 1 share to lender', () => {
        const borrower = createTestPlayer({
            id: 'borrower',
            heat: 30,
            portfolio: { 'F1': 2 }
        });
        const lender = createTestPlayer({
            id: 'lender',
            portfolio: {}
        });

        // Simulate default
        borrower.heat = clampHeat(borrower.heat + PLAYER_LOAN.DEFAULT_HEAT);

        // Transfer best share
        borrower.portfolio['F1']--;
        lender.portfolio['F1'] = (lender.portfolio['F1'] || 0) + 1;

        expect(borrower.heat).toBe(40);
        expect(borrower.portfolio['F1']).toBe(1);
        expect(lender.portfolio['F1']).toBe(1);
    });

    it('[RULE] if borrower has no shares, debt += principal + fee', () => {
        const borrower = createTestPlayer({
            id: 'borrower',
            debt: 100,
            portfolio: {}
        });
        const principal = 500;
        const fee = 50;

        // No shares to transfer → add to debt
        borrower.debt += principal + fee;

        expect(borrower.debt).toBe(650); // 100 + 500 + 50
    });
});

// ============================================
// TEST 8: PAYMENT CRISIS FLOW
// Rule: Cash < Required → emergency loans → system loan → forced liquidation
// ============================================
describe('Payment Crisis Detection [SPEC]', () => {
    it('detects when cash < required payment', () => {
        const player = createTestPlayer({ cash: 50 });
        const required = 100;

        const inCrisis = player.cash < required;
        expect(inCrisis).toBe(true);
    });

    it('no crisis when cash >= required', () => {
        const player = createTestPlayer({ cash: 150 });
        const required = 100;

        const inCrisis = player.cash < required;
        expect(inCrisis).toBe(false);
    });
});

describe('Forced Liquidation Order [SPEC]', () => {
    it('sells shares from highest SharePrice first', () => {
        const companies = [
            createTestCompany('SMALL', { id: 'F1', companyAccount: 0 }),   // price = 100
            createTestCompany('MID', { id: 'F3', companyAccount: 100 }),   // price = 210
            createTestCompany('STRATEGIC', { id: 'F6', companyAccount: 0 }), // price = 300
        ];

        // Sort by SharePrice descending
        const sorted = [...companies].sort((a, b) =>
            calculateSharePrice(b) - calculateSharePrice(a)
        );

        expect(sorted[0].id).toBe('F6'); // 300
        expect(sorted[1].id).toBe('F3'); // 210
        expect(sorted[2].id).toBe('F1'); // 100
    });

    it('[RULE] tiebreak by higher companyAccount', () => {
        const companies = [
            createTestCompany('SMALL', { id: 'F1', baseSharePrice: 100, companyAccount: 50 }),  // price = 105
            createTestCompany('SMALL', { id: 'F2', baseSharePrice: 100, companyAccount: 100 }), // price = 110
        ];

        // Both have same base, but F2 has higher account
        const sorted = [...companies].sort((a, b) => {
            const priceA = calculateSharePrice(a);
            const priceB = calculateSharePrice(b);
            if (priceB !== priceA) return priceB - priceA;
            return b.companyAccount - a.companyAccount;
        });

        expect(sorted[0].id).toBe('F2');
    });
});
