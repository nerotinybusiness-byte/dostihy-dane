// ============================================
// PROCESS RENT INTEGRATION TESTS
// Testing the actual processRent implementation
// ============================================

import { describe, it, expect } from 'vitest';
import {
    COMPANY_TIER_DEFAULTS,
    GAME_SETTINGS,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState } from '@dostihy-dane/shared';
import { processRent, resolvePaymentCrisis } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState, createMockRng } from './helpers';

const mockRng = createMockRng();

// ============================================
// TEST: PROCESS RENT INTEGRATION
// ============================================
describe('processRent Integration', () => {
    it('correctly processes rent without shares', () => {
        const player = createTestPlayer({ cash: 500, portfolio: {} });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 100 });
        const game = createTestGameState([player], [company]);

        const result = processRent(game, player, 'F3', mockRng);

        expect(result).not.toBeNull();
        expect(result!.rent).toBe(200);
        expect(result!.cashback).toBe(0);
        expect(player.cash).toBe(300); // 500 - 200
        expect(company.companyAccount).toBe(300); // 100 + 200
    });

    it('correctly calculates cashback with shares', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F3': 3 }
        });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 0 });
        const game = createTestGameState([player], [company]);

        const result = processRent(game, player, 'F3', mockRng);

        expect(result!.rent).toBe(200);
        expect(result!.cashback).toBe(60); // floor(200 * 3 / 10)
        expect(player.cash).toBe(360); // 500 - 200 + 60
    });

    it('10/10 shares means net rent cost is 0', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F1': 10 }
        });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 0 });
        const game = createTestGameState([player], [company]);

        processRent(game, player, 'F1', mockRng);

        expect(player.cash).toBe(500); // 500 - 100 + 100 = unchanged
        expect(company.companyAccount).toBe(100); // rent still goes to company
    });

    it('updates share price correctly', () => {
        const player = createTestPlayer({ cash: 500 });
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 95,
            baseSharePrice: 100
        });
        const game = createTestGameState([player], [company]);

        const result = processRent(game, player, 'F1', mockRng);

        expect(result!.sharePriceBefore).toBe(109); // 100 + floor(95/10)
        expect(result!.sharePriceAfter).toBe(119); // 100 + floor(195/10)
    });
});

// ============================================
// TEST: PAYMENT CRISIS RESOLUTION
// ============================================
describe('resolvePaymentCrisis Integration', () => {
    it('no crisis when cash is sufficient', () => {
        const player = createTestPlayer({ cash: 500 });
        const game = createTestGameState([player], []);

        const result = resolvePaymentCrisis(game, player, 300, 'TEST', mockRng);

        expect(result.resolved).toBe(true);
        expect(result.forcedSales.length).toBe(0);
        expect(result.systemLoanUsed).toBe(false);
    });

    it('forced sale when shares available', () => {
        const player = createTestPlayer({
            cash: 50,
            portfolio: { 'F3': 2 }
        });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 0 }); // price = 200
        const game = createTestGameState([player], [company]);

        const result = resolvePaymentCrisis(game, player, 200, 'RENT', mockRng);

        // Should sell 1 share at 200 to cover
        expect(result.forcedSales.length).toBe(1);
        expect(result.forcedSales[0].companyId).toBe('F3');
        expect(result.forcedSales[0].proceeds).toBe(200);
        expect(player.cash).toBe(250); // 50 + 200
        expect(player.portfolio['F3']).toBe(1);
    });

    it('system loan when no shares available', () => {
        const player = createTestPlayer({
            cash: 50,
            debt: 100,
            heat: 30,
            portfolio: {}
        });
        const game = createTestGameState([player], []);

        const result = resolvePaymentCrisis(game, player, 200, 'RENT', mockRng);

        // Deficit = 150, loan = ceil(150 * 1.2) = 180
        expect(result.systemLoanUsed).toBe(true);
        expect(result.systemLoanDebt).toBe(180);
        expect(player.cash).toBe(200); // 50 + 150
        expect(player.debt).toBe(280); // 100 + 180
        expect(player.heat).toBe(40); // 30 + 10
    });

    it('sells highest price shares first', () => {
        const player = createTestPlayer({
            cash: 50,
            portfolio: { 'F1': 2, 'F6': 1 }
        });
        const companies = [
            createTestCompany('SMALL', { id: 'F1' }),      // price = 100
            createTestCompany('STRATEGIC', { id: 'F6' }), // price = 300
        ];
        const game = createTestGameState([player], companies);

        const result = resolvePaymentCrisis(game, player, 200, 'TEST', mockRng);

        // Should sell F6 first (highest price)
        expect(result.forcedSales.length).toBe(1);
        expect(result.forcedSales[0].companyId).toBe('F6');
        expect(result.forcedSales[0].proceeds).toBe(300);
    });
});

// ============================================
// TEST: RENT WITH PAYMENT CRISIS
// ============================================
describe('processRent with Payment Crisis', () => {
    it('triggers crisis and still completes rent', () => {
        const player = createTestPlayer({
            cash: 50,
            portfolio: { 'F3': 3 } // 3 shares at 200 = 600 value
        });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 0 });
        const game = createTestGameState([player], [company]);

        // Rent = 200, Cash = 50, need crisis resolution
        const result = processRent(game, player, 'F3', mockRng);

        expect(result!.paid).toBe(true);
        expect(result!.crisisResult).toBeDefined();
        expect(result!.crisisResult!.forcedSales.length).toBeGreaterThan(0);

        // After: rent paid, some cashback based on remaining shares
        expect(company.companyAccount).toBe(200); // rent received
    });
});
