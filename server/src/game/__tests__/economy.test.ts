// ============================================
// PHASE 1: BASIC ECONOMY TESTS
// Testing: SharePrice, CF Income, Operating Costs, Interest
// ============================================

import { describe, it, expect } from 'vitest';
import {
    calculateSharePrice,
    clampHeat,
    clampInfluence,
    COMPANY_TIER_DEFAULTS,
    START,
    GAME_SETTINGS,
} from '@dostihy-dane/shared';
import {
    processEconomyPhase,
    processInterestPhase,
} from '../engine';
import { SeededRNG } from '../rng';
import { createTestPlayer, createTestCompany, createTestGameState, createMockRng } from './helpers';

// Create a mock RNG for tests
const mockRng = createMockRng();

// ============================================
// TEST 1: SHARE PRICE CALCULATION
// Rule: SharePrice = BaseSharePrice + floor(CompanyAccount / 10)
// ============================================
describe('SharePrice Calculation', () => {
    it('should return baseSharePrice when companyAccount is 0', () => {
        const company = createTestCompany('SMALL', { companyAccount: 0 });
        // Expected: 100 + floor(0/10) = 100
        expect(calculateSharePrice(company)).toBe(100);
    });

    it('should add floor(companyAccount/10) to baseSharePrice', () => {
        const company = createTestCompany('SMALL', { companyAccount: 50 });
        // Expected: 100 + floor(50/10) = 100 + 5 = 105
        expect(calculateSharePrice(company)).toBe(105);
    });

    it('should floor the companyAccount division', () => {
        const company = createTestCompany('SMALL', { companyAccount: 99 });
        // Expected: 100 + floor(99/10) = 100 + 9 = 109
        expect(calculateSharePrice(company)).toBe(109);
    });

    it('should work correctly for MID tier', () => {
        const company = createTestCompany('MID', { companyAccount: 200 });
        // Expected: 200 + floor(200/10) = 200 + 20 = 220
        expect(calculateSharePrice(company)).toBe(220);
    });

    it('should work correctly for STRATEGIC tier', () => {
        const company = createTestCompany('STRATEGIC', { companyAccount: 500 });
        // Expected: 300 + floor(500/10) = 300 + 50 = 350
        expect(calculateSharePrice(company)).toBe(350);
    });
});

// ============================================
// TEST 2: CLAMP FUNCTIONS
// Rule: Heat 0..100, Influence 0..10
// ============================================
describe('Clamp Functions', () => {
    describe('clampHeat', () => {
        it('should clamp heat to 0 if negative', () => {
            expect(clampHeat(-10)).toBe(0);
        });

        it('should clamp heat to 100 if over', () => {
            expect(clampHeat(150)).toBe(100);
        });

        it('should not change heat if in range', () => {
            expect(clampHeat(50)).toBe(50);
        });
    });

    describe('clampInfluence', () => {
        it('should clamp influence to 0 if negative', () => {
            expect(clampInfluence(-5)).toBe(0);
        });

        it('should clamp influence to 10 if over', () => {
            expect(clampInfluence(15)).toBe(10);
        });

        it('should not change influence if in range', () => {
            expect(clampInfluence(5)).toBe(5);
        });
    });
});

// ============================================
// TEST 3: TIER DEFAULTS
// Rule: Small=100/100/20/10, Mid=200/200/40/20, Strategic=300/300/60/30
// ============================================
describe('Company Tier Defaults', () => {
    it('SMALL tier has correct values', () => {
        expect(COMPANY_TIER_DEFAULTS.SMALL).toEqual({
            baseSharePrice: 100,
            baseMin: 80,
            rent: 100,
            fixedCF: 60,
            operatingCost: 10,
            totalShares: 100,
        });
    });

    it('MID tier has correct values', () => {
        expect(COMPANY_TIER_DEFAULTS.MID).toEqual({
            baseSharePrice: 200,
            baseMin: 160,
            rent: 200,
            fixedCF: 120,
            operatingCost: 20,
            totalShares: 100,
        });
    });

    it('STRATEGIC tier has correct values', () => {
        expect(COMPANY_TIER_DEFAULTS.STRATEGIC).toEqual({
            baseSharePrice: 300,
            baseMin: 240,
            rent: 300,
            fixedCF: 180,
            operatingCost: 30,
            totalShares: 100,
        });
    });
});

// ============================================
// TEST 4: START CONSTANTS
// Rule: Pass=1500, Land=3000, HeatDown=10
// ============================================
describe('START Constants', () => {
    it('START_PASS_CASH is 1500', () => {
        expect(START.PASS_CASH).toBe(1500);
    });

    it('START_LAND_CASH is 3000', () => {
        expect(START.LAND_CASH).toBe(3000);
    });

    it('START_LAND_HEAT_DOWN is 10', () => {
        expect(START.LAND_HEAT_DOWN).toBe(10);
    });
});

// ============================================
// TEST 5: CF INCOME
// Rule: CFIncome = floor(FixedCF * shares / 10)
// Rule: JailTurns > 0 → CFIncome = 0
// Rule: FreezeTurns > 0 → FixedCF = 0 for that company
// ============================================
describe('CF Income Calculation', () => {
    it('player with 5 shares of SMALL company gets floor(60*5/10) = 30', () => {
        const player = createTestPlayer({
            portfolio: { 'F1': 5 },
        });
        const companies = [createTestCompany('SMALL', { id: 'F1' })];
        const game = createTestGameState([player], companies);

        const initialCash = player.cash;
        processEconomyPhase(game);

        // CF Income: floor(60 * 5 / 10) = 30
        // Operating Cost: floor(10 * 5 / 10) = 5
        // Net: +30 - 5 = +25
        expect(player.cash).toBe(initialCash + 30 - 5);
    });

    it('player with 10 shares gets full CF', () => {
        const player = createTestPlayer({
            portfolio: { 'F1': 10 },
        });
        const companies = [createTestCompany('SMALL', { id: 'F1' })];
        const game = createTestGameState([player], companies);

        const initialCash = player.cash;
        processEconomyPhase(game);

        // CF Income: floor(60 * 10 / 10) = 60
        // Operating Cost: floor(10 * 10 / 10) = 10
        // Net: +60 - 10 = +50
        expect(player.cash).toBe(initialCash + 60 - 10);
    });

    it('player in jail (jailTurns > 0) gets NO CF income but still pays costs', () => {
        const player = createTestPlayer({
            portfolio: { 'F1': 10 },
            jailTurns: 3,
        });
        const companies = [createTestCompany('SMALL', { id: 'F1' })];
        const game = createTestGameState([player], companies);

        const initialCash = player.cash;
        processEconomyPhase(game);

        // CF Income: 0 (in jail)
        // Operating Cost: floor(10 * 10 / 10) = 10
        // Net: -10
        expect(player.cash).toBe(initialCash - 10);
    });

    it('frozen company (freezeTurns > 0) produces no CF', () => {
        const player = createTestPlayer({
            portfolio: { 'F1': 10 },
        });
        const companies = [createTestCompany('SMALL', { id: 'F1', freezeTurns: 2 })];
        const game = createTestGameState([player], companies);

        const initialCash = player.cash;
        processEconomyPhase(game);

        // CF Income: 0 (frozen)
        // Operating Cost: floor(10 * 10 / 10) = 10
        // Net: -10
        expect(player.cash).toBe(initialCash - 10);
    });

    it('MID company with 3 shares: floor(120*3/10) = 36 income', () => {
        const player = createTestPlayer({
            portfolio: { 'F3': 3 },
        });
        const companies = [createTestCompany('MID', { id: 'F3' })];
        const game = createTestGameState([player], companies);

        const initialCash = player.cash;
        processEconomyPhase(game);

        // CF Income: floor(120 * 3 / 10) = 36
        // Operating Cost: floor(20 * 3 / 10) = 6
        // Net: +36 - 6 = +30
        expect(player.cash).toBe(initialCash + 36 - 6);
    });
});

// ============================================
// TEST 6: INTEREST PAYMENT
// Rule: InterestDue = ceil(Debt * BaseInterestRate)
// ============================================
describe('Interest Payment', () => {
    it('player with 0 debt pays no interest', () => {
        const player = createTestPlayer({ debt: 0 });
        const dummy = createTestPlayer({ id: 'dummy', influence: 0 }); // Tie for influence
        const game = createTestGameState([player, dummy], []);

        const initialCash = player.cash;
        processInterestPhase(game, mockRng);

        expect(player.cash).toBe(initialCash);
    });

    it('player with 1000 debt at 5% pays ceil(1000*0.05) = 50', () => {
        const player = createTestPlayer({ debt: 1000, influence: 0 });
        const dummy = createTestPlayer({ id: 'dummy', influence: 0 }); // Tie for influence
        const game = createTestGameState([player, dummy], []);
        game.interestRate = 0.05;

        const initialCash = player.cash;
        processInterestPhase(game, mockRng);

        // Interest: ceil(1000 * 0.05) = 50
        expect(player.cash).toBe(initialCash - 50);
    });

    it('player with 800 debt at 10% pays ceil(800*0.10) = 80', () => {
        const player = createTestPlayer({ debt: 800, influence: 0 });
        const dummy = createTestPlayer({ id: 'dummy', influence: 0 }); // Tie for influence
        const game = createTestGameState([player, dummy], []);
        game.interestRate = 0.10;

        const initialCash = player.cash;
        processInterestPhase(game, mockRng);

        // Interest: ceil(800 * 0.10) = 80
        expect(player.cash).toBe(initialCash - 80);
    });

    it('ceil rounds up correctly: 500 debt at 3% = ceil(15) = 15', () => {
        const player = createTestPlayer({ debt: 500, influence: 0 });
        const dummy = createTestPlayer({ id: 'dummy', influence: 0 }); // Tie for influence
        const game = createTestGameState([player, dummy], []);
        game.interestRate = 0.03;

        const initialCash = player.cash;
        processInterestPhase(game, mockRng);

        // Interest: ceil(500 * 0.03) = ceil(15) = 15
        expect(player.cash).toBe(initialCash - 15);
    });

    it('ceil rounds up: 333 debt at 2% = ceil(6.66) = 7', () => {
        const player = createTestPlayer({ debt: 333, influence: 0 });
        const dummy = createTestPlayer({ id: 'dummy', influence: 0 }); // Tie for influence
        const game = createTestGameState([player, dummy], []);
        game.interestRate = 0.02;

        const initialCash = player.cash;
        processInterestPhase(game, mockRng);

        // Interest: ceil(333 * 0.02) = ceil(6.66) = 7
        expect(player.cash).toBe(initialCash - 7);
    });
});
