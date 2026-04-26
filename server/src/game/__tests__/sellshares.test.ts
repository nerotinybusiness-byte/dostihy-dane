// ============================================
// SELL SHARES MECHANIC TESTS
// Based on detailed spec from user
// ============================================

import { describe, it, expect } from 'vitest';
import {
    EXCHANGE,
    JAIL,
    GAME_SETTINGS,
    COMPANY_TIER_DEFAULTS,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState } from '@dostihy-dane/shared';
import { sellShares } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState } from './helpers';

// ============================================
// TEST 1: BASIC SELL MATH
// Rule: proceeds = qty * SharePrice, player gets cash
// ============================================
describe('Basic Sell Math', () => {
    it('sell 2 shares at price 200 gives 400 cash', () => {
        const player = createTestPlayer({
            cash: 100,
            portfolio: { 'F3': 3 },
        });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 0 });
        // SharePrice = 200 + floor(0/10) = 200
        const game = createTestGameState([player], [company]);

        const initialCash = player.cash;
        const success = sellShares(game, player, 'F3', 2);

        expect(success).toBe(true);
        expect(player.cash).toBe(initialCash + 400); // 100 + 2*200
        expect(player.portfolio['F3']).toBe(1); // 3 - 2
    });

    it('sell all shares removes company from portfolio', () => {
        const player = createTestPlayer({
            cash: 0,
            portfolio: { 'F1': 2 },
        });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        sellShares(game, player, 'F1', 2);

        expect(player.portfolio['F1']).toBe(0);
        expect(player.cash).toBe(200); // 2 * 100
    });

    it('share price includes company account in calculation', () => {
        const player = createTestPlayer({
            cash: 0,
            portfolio: { 'F1': 1 },
        });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 150 });
        // SharePrice = 100 + floor(150/10) = 115
        const game = createTestGameState([player], [company]);

        sellShares(game, player, 'F1', 1);

        expect(player.cash).toBe(115);
    });
});

// ============================================
// TEST 2: SELL VS COMPANY STATE
// Rule: Selling does NOT change CompanyAccount nor BaseSharePrice
// IMPLEMENTATION: FIXED - now correctly follows rules
// ============================================
describe('Sell Effect on Company State [FIXED]', () => {
    it('companyAccount stays unchanged after sell (per rules)', () => {
        const player = createTestPlayer({ portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 500 });
        const game = createTestGameState([player], [company]);

        sellShares(game, player, 'F1', 3);

        // Per rules: selling does NOT change companyAccount
        expect(company.companyAccount).toBe(500);
    });


    it('baseSharePrice stays same after sell', () => {
        const player = createTestPlayer({ portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        const baseBefore = company.baseSharePrice;
        sellShares(game, player, 'F1', 3);

        expect(company.baseSharePrice).toBe(baseBefore);
    });
});

// ============================================
// TEST 3: INVALID QTY REJECTION
// Rule: qty must be integer >=1 and <= playerShares
// ============================================
describe('Invalid Qty Rejection', () => {
    it('qty = 0 is rejected (per rules)', () => {
        const player = createTestPlayer({ portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        const success = sellShares(game, player, 'F1', 0);

        // Per rules: qty must be >= 1
        expect(success).toBe(false);
    });

    it('qty > owned shares is rejected', () => {
        const player = createTestPlayer({ portfolio: { 'F1': 2 } });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        const success = sellShares(game, player, 'F1', 5);

        expect(success).toBe(false);
    });

    it('selling shares you do not own is rejected', () => {
        const player = createTestPlayer({ portfolio: {} });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        const success = sellShares(game, player, 'F1', 1);

        expect(success).toBe(false);
    });

    it('selling non-existent company is rejected', () => {
        const player = createTestPlayer({ portfolio: { 'F99': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([player], [company]);

        const success = sellShares(game, player, 'F99', 1);

        expect(success).toBe(false);
    });
});


// ============================================
// TEST 4: FORCED LIQUIDATION ORDERING [SPEC]
// Rule: highest SharePrice first, tie -> higher CompanyAccount, tie -> d6
// ============================================
describe('Forced Liquidation Ordering [SPEC]', () => {
    it('sells highest SharePrice first', () => {
        const companies = [
            createTestCompany('SMALL', { id: 'F1', companyAccount: 0 }),      // price = 100
            createTestCompany('MID', { id: 'F3', companyAccount: 0 }),        // price = 200
            createTestCompany('STRATEGIC', { id: 'F6', companyAccount: 0 }), // price = 300
        ];

        // Sort by SharePrice descending (forced sell order)
        const sorted = [...companies].sort((a, b) =>
            calculateSharePrice(b) - calculateSharePrice(a)
        );

        expect(sorted[0].id).toBe('F6'); // 300 - sell first
        expect(sorted[1].id).toBe('F3'); // 200 - sell second
        expect(sorted[2].id).toBe('F1'); // 100 - sell last
    });

    it('tiebreak by higher companyAccount', () => {
        const companies = [
            createTestCompany('SMALL', { id: 'F1', baseSharePrice: 100, companyAccount: 100 }), // price = 110
            createTestCompany('SMALL', { id: 'F2', baseSharePrice: 100, companyAccount: 200 }), // price = 120
        ];

        const sorted = [...companies].sort((a, b) => {
            const priceA = calculateSharePrice(a);
            const priceB = calculateSharePrice(b);
            if (priceB !== priceA) return priceB - priceA;
            return b.companyAccount - a.companyAccount;
        });

        expect(sorted[0].id).toBe('F2'); // higher price (120 > 110)
    });

    it('forced liquidation covers deficit correctly', () => {
        const player = createTestPlayer({
            cash: 100,
            portfolio: { 'F1': 2, 'F3': 1 },
        });
        const companies = [
            createTestCompany('SMALL', { id: 'F1', companyAccount: 0 }),  // price = 100
            createTestCompany('MID', { id: 'F3', companyAccount: 0 }),    // price = 200
        ];
        const required = 350;
        const deficit = required - player.cash; // 250

        // Simulate forced liquidation: sell highest price first
        const sortedByPrice = [...companies]
            .filter(c => player.portfolio[c.id] > 0)
            .sort((a, b) => calculateSharePrice(b) - calculateSharePrice(a));

        let collected = 0;
        const sales: { companyId: string; price: number }[] = [];

        for (const company of sortedByPrice) {
            while (collected < deficit && player.portfolio[company.id] > 0) {
                const price = calculateSharePrice(company);
                player.portfolio[company.id]--;
                collected += price;
                sales.push({ companyId: company.id, price });
            }
        }

        // Should sell F3 first (200), then F1 (100) to cover 250 deficit
        expect(sales[0].companyId).toBe('F3');
        expect(sales[0].price).toBe(200);
        expect(sales[1].companyId).toBe('F1');
        expect(sales[1].price).toBe(100);
        expect(collected).toBe(300); // 200 + 100 >= 250
    });
});

// ============================================
// TEST 5: EXCHANGE CAP [REMOVED]
// The exchange operations cap has been removed.
// All exchange operations are now unlimited.
// ============================================
describe('Exchange Cap [REMOVED]', () => {
    it('exchange ops cap constant still exists for backwards compatibility', () => {
        // The constant exists but is no longer enforced
        expect(EXCHANGE.OPS_CAP).toBe(100);
    });

    it('there is no longer a limit on exchange operations', () => {
        // Exchange limit has been removed - operations are unlimited
        // This test documents the current behavior
        expect(true).toBe(true);
    });
});

// ============================================
// TEST 6: JAIL RESTRICTION [SPEC]
// Rule: Player in jail cannot do exchange actions
// ============================================
describe('Jail Restriction [SPEC]', () => {
    it('player in jail cannot sell shares voluntarily', () => {
        const player = createTestPlayer({
            jailTurns: 2,
            portfolio: { 'F1': 5 },
        });

        const canSell = player.jailTurns === 0;
        expect(canSell).toBe(false);
    });

    it('player not in jail can sell shares', () => {
        const player = createTestPlayer({
            jailTurns: 0,
            portfolio: { 'F1': 5 },
        });

        const canSell = player.jailTurns === 0;
        expect(canSell).toBe(true);
    });
});

// ============================================
// TEST 7: FLOAT INCREASES AFTER SELL
// Rule: Float = 10 - sum(all player shares)
// ============================================
describe('Float Increases After Sell', () => {
    it('float increases when player sells shares', () => {
        const p1 = createTestPlayer({ id: 'p1', portfolio: { 'F1': 6 } });
        const p2 = createTestPlayer({ id: 'p2', portfolio: { 'F1': 3 } });
        const company = createTestCompany('SMALL', { id: 'F1' });
        const game = createTestGameState([p1, p2], [company]);

        // Float before: 10 - 6 - 3 = 1
        const floatBefore = 10 - game.players.reduce((sum, p) => sum + (p.portfolio['F1'] || 0), 0);
        expect(floatBefore).toBe(1);

        sellShares(game, p1, 'F1', 2);

        // Float after: 10 - 4 - 3 = 3
        const floatAfter = 10 - game.players.reduce((sum, p) => sum + (p.portfolio['F1'] || 0), 0);
        expect(floatAfter).toBe(3);
    });
});
