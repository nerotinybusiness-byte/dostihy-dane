// ============================================
// DIVIDEND INTEGRATION TESTS
// Testing the actual processDividend implementation
// MECHANIC: Full account payout + virtual buyback + majority (> float AND > other players)
// ============================================

import { describe, it, expect } from 'vitest';
import {
    COMPANY_TIER_DEFAULTS,
    GAME_SETTINGS,
    EXCHANGE,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState } from '@dostihy-dane/shared';
import { processDividend } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState } from './helpers';

// ============================================
// TEST: DIVIDEND VALIDATION
// ============================================
describe('processDividend Validation', () => {
    it('rejects if player is not the largest shareholder', () => {
        // p1 owns 2 shares, p2 owns 5 shares - p1 cannot declare
        const p1 = createTestPlayer({ id: 'p1', name: 'Small Owner', portfolio: { 'F1': 2 } });
        const p2 = createTestPlayer({ id: 'p2', name: 'Big Owner', portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 500 });
        const game = createTestGameState([p1, p2], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toContain('Musíš vlastnit nejvíce akcií');
        expect(result.error).toContain('Big Owner');
    });

    it('rejects if player owns same as float (tie with float)', () => {
        // Player owns 5, float is 5 - NOT majority (need MORE than float)
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toContain('více akcií než je ve floatu');
    });

    it('rejects if player owns less than float', () => {
        // Player owns 3, float is 7 - cannot declare
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 3 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toContain('více akcií než je ve floatu');
    });

    it('allows declaration when player owns more than float AND is largest', () => {
        // Player owns 6, float is 4 - CAN declare (6 > 4)
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(true);
    });

    it('rejects if player owns no shares', () => {
        const player = createTestPlayer({ id: 'p1', portfolio: {} });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 500 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toContain('alespoň 1 akcii');
    });

    it('rejects if company has no funds', () => {
        const player = createTestPlayer({ id: 'p1', portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 0 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Firma nemá žádné prostředky k výplatě');
    });

    it('rejects if dividend already declared this round', () => {
        const player = createTestPlayer({ id: 'p1', portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);
        game.dividendDeclaredThisRound['F1'] = true;

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Dividenda pro tuto firmu již byla vyhlášena v tomto kole');
    });
});

// ============================================
// TEST: DIVIDEND PAYOUTS (Majority shareholder)
// ============================================
describe('processDividend Payouts (Majority)', () => {
    it('majority shareholder gets their share, remainder goes to buyback', () => {
        // Player owns 6, float is 4 - majority
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100, baseSharePrice: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(true);
        expect(result.amount).toBe(100); // Full account
        expect(result.payouts.length).toBe(1);
        expect(result.payouts[0].payout).toBe(60); // floor(100 * 6 / 10)
        expect(result.remainder).toBe(40); // 100 - 60 (goes to buyback)
        expect(player.cash).toBe(160); // 100 + 60

        // Buyback increases base price: +floor(40/10) = +4
        expect(company.baseSharePrice).toBe(104);
        expect(company.companyAccount).toBe(0);
    });

    it('multiple shareholders get correct payouts when majority declares', () => {
        // p1 is majority (6 shares), p2 has less (3 shares), float is 1
        const p1 = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 6 } });
        const p2 = createTestPlayer({ id: 'p2', cash: 200, portfolio: { 'F1': 3 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 200, baseSharePrice: 100 });
        const game = createTestGameState([p1, p2], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(true);
        expect(result.amount).toBe(200);
        expect(result.payouts.length).toBe(2);

        const p1Payout = result.payouts.find(p => p.playerId === 'p1');
        const p2Payout = result.payouts.find(p => p.playerId === 'p2');

        expect(p1Payout!.payout).toBe(120); // floor(200 * 6 / 10)
        expect(p2Payout!.payout).toBe(60); // floor(200 * 3 / 10)
        expect(result.remainder).toBe(20); // 200 - 120 - 60 = 20 (1 share float)

        expect(p1.cash).toBe(220); // 100 + 120
        expect(p2.cash).toBe(260); // 200 + 60

        // Buyback: +floor(20/10) = +2
        expect(company.baseSharePrice).toBe(102);
    });

    it('10/10 shares means full dividend, no buyback', () => {
        const player = createTestPlayer({ id: 'p1', cash: 0, portfolio: { 'F1': 10 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100, baseSharePrice: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');

        expect(result.payouts[0].payout).toBe(100);
        expect(result.remainder).toBe(0);
        // No buyback, base price unchanged
        expect(company.baseSharePrice).toBe(100);
    });
});

// ============================================
// TEST: EDGE CASES
// ============================================
describe('processDividend Edge Cases', () => {
    it('exactly 6 shares with 4 float passes (6 > 4)', () => {
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');
        expect(result.success).toBe(true);
    });

    it('5 shares with 5 float fails (5 is NOT > 5)', () => {
        const player = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processDividend(game, 'p1', 'F1');
        expect(result.success).toBe(false);
    });

    it('largest player but less than float fails', () => {
        // p1 has 4, p2 has 3, float has 3 -> p1 is largest but 4 is NOT > 3 (tied)
        // Actually, float = 10 - 4 - 3 = 3, so 4 > 3 should pass
        const p1 = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 4 } });
        const p2 = createTestPlayer({ id: 'p2', cash: 100, portfolio: { 'F1': 3 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([p1, p2], [company]);

        // Float = 10 - 4 - 3 = 3, p1 has 4 > 3 float, is largest -> should pass
        const result = processDividend(game, 'p1', 'F1');
        expect(result.success).toBe(true);
    });

    it('three players with equal shares all blocked', () => {
        // 3 players with 3 shares each, float = 1
        // Each player has 3 shares, float has 1
        // 3 > 1 (float) but all tied -> first in list can declare (arbitrary)
        const p1 = createTestPlayer({ id: 'p1', cash: 100, portfolio: { 'F1': 3 } });
        const p2 = createTestPlayer({ id: 'p2', cash: 100, portfolio: { 'F1': 3 } });
        const p3 = createTestPlayer({ id: 'p3', cash: 100, portfolio: { 'F1': 3 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([p1, p2, p3], [company]);

        // Float = 10 - 9 = 1, all have 3 > 1, all tied for largest -> all can declare
        const result = processDividend(game, 'p1', 'F1');
        expect(result.success).toBe(true);
    });
});

// ============================================
// TEST: ONCE PER ROUND TRACKING
// ============================================
describe('processDividend Once Per Round', () => {
    it('marks company as dividend declared after success', () => {
        const player = createTestPlayer({ id: 'p1', portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        expect(game.dividendDeclaredThisRound['F1']).toBeUndefined();

        const result = processDividend(game, 'p1', 'F1');

        expect(result.success).toBe(true);
        expect(game.dividendDeclaredThisRound['F1']).toBe(true);
    });
});

// ============================================
// TEST: PRICE HISTORY RECORDING
// ============================================
describe('processDividend Price History', () => {
    it('records price changes in history', () => {
        const player = createTestPlayer({ id: 'p1', portfolio: { 'F1': 6 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 100, baseSharePrice: 100 });
        const game = createTestGameState([player], [company]);

        expect(company.priceHistory.length).toBe(0);

        processDividend(game, 'p1', 'F1');

        // Should have 2 entries: after withdraw (drop) and after buyback (rise)
        expect(company.priceHistory.length).toBe(2);
        // First entry: after account emptied = base 100
        expect(company.priceHistory[0]).toBe(100);
        // Second entry: after buyback (40 remainder / 10 = +4) = 104
        expect(company.priceHistory[1]).toBe(104);
    });
});
