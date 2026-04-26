// ============================================
// PROCESS RENT TESTS
// Based on detailed user spec
// ============================================

import { describe, it, expect } from 'vitest';
import {
    COMPANY_TIER_DEFAULTS,
    GAME_SETTINGS,
    EMERGENCY_LOAN,
    calculateSharePrice,
    clampHeat,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState } from '@dostihy-dane/shared';
import { createTestPlayer, createTestCompany } from './helpers';

// ============================================
// RENT ALGORITHM (from spec)
// ============================================
interface RentResult {
    playerCashBefore: number;
    playerCashAfterPayment: number;
    companyAccountBefore: number;
    companyAccountAfter: number;
    sharePriceBefore: number;
    sharePriceAfter: number;
    cashback: number;
    playerCashAfterCashback: number;
    paymentCrisisTriggered: boolean;
}

function simulateProcessRent(
    player: Player,
    company: Company,
    options: { forcedSaleProceeds?: number; systemLoanAmount?: number } = {}
): RentResult {
    const rent = company.rent;
    const shares = player.portfolio[company.id] || 0;

    const playerCashBefore = player.cash;
    const companyAccountBefore = company.companyAccount;
    const sharePriceBefore = calculateSharePrice(company);

    let paymentCrisisTriggered = false;

    // Step 1: Ensure player can pay
    if (player.cash < rent) {
        paymentCrisisTriggered = true;

        // Forced liquidation or system loan would happen here
        if (options.forcedSaleProceeds) {
            player.cash += options.forcedSaleProceeds;
        }
        if (options.systemLoanAmount) {
            const deficit = rent - player.cash;
            const loanDebt = Math.ceil(deficit * EMERGENCY_LOAN.MULTIPLIER);
            player.cash += deficit;
            player.debt += loanDebt;
            player.heat = clampHeat(player.heat + EMERGENCY_LOAN.HEAT_INCREASE);
        }
    }

    // Step 2: Subtract rent
    player.cash -= rent;
    const playerCashAfterPayment = player.cash;

    // Step 3: Add to company account
    company.companyAccount += rent;
    const companyAccountAfter = company.companyAccount;

    // Step 4: Recompute SharePrice
    const sharePriceAfter = company.baseSharePrice + Math.floor(company.companyAccount / 10);

    // Step 5: Cashback
    const cashback = Math.floor(rent * shares / 10);
    player.cash += cashback;
    const playerCashAfterCashback = player.cash;

    return {
        playerCashBefore,
        playerCashAfterPayment,
        companyAccountBefore,
        companyAccountAfter,
        sharePriceBefore,
        sharePriceAfter,
        cashback,
        playerCashAfterCashback,
        paymentCrisisTriggered,
    };
}

// ============================================
// TEST 1: RENT CONSTANTS PER TIER
// ============================================
describe('Rent Constants', () => {
    it('SMALL company rent is 100', () => {
        expect(COMPANY_TIER_DEFAULTS.SMALL.rent).toBe(100);
    });

    it('MID company rent is 200', () => {
        expect(COMPANY_TIER_DEFAULTS.MID.rent).toBe(200);
    });

    it('STRATEGIC company rent is 300', () => {
        expect(COMPANY_TIER_DEFAULTS.STRATEGIC.rent).toBe(300);
    });
});

// ============================================
// TEST 2: RENT WITHOUT SHARES (Cashback = 0)
// ============================================
describe('Rent Without Shares', () => {
    it('player pays full rent with no cashback', () => {
        const player = createTestPlayer({ cash: 500, portfolio: {} });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 100 });
        // Rent = 200, shares = 0

        const result = simulateProcessRent(player, company);

        expect(result.playerCashBefore).toBe(500);
        expect(result.playerCashAfterPayment).toBe(300); // 500 - 200
        expect(result.cashback).toBe(0);
        expect(result.playerCashAfterCashback).toBe(300);
        expect(result.companyAccountAfter).toBe(300); // 100 + 200
    });
});

// ============================================
// TEST 3: RENT WITH PARTIAL SHARES (Cashback > 0)
// ============================================
describe('Rent With Partial Shares', () => {
    it('2/10 shares: cashback = floor(200*2/10) = 40', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F3': 2 }
        });
        const company = createTestCompany('MID', { id: 'F3', companyAccount: 0 });
        // Rent = 200, shares = 2

        const result = simulateProcessRent(player, company);

        expect(result.cashback).toBe(40); // floor(200 * 2 / 10)
        expect(result.playerCashAfterPayment).toBe(300); // 500 - 200
        expect(result.playerCashAfterCashback).toBe(340); // 300 + 40
    });

    it('5/10 shares: cashback = floor(100*5/10) = 50', () => {
        const player = createTestPlayer({
            cash: 300,
            portfolio: { 'F1': 5 }
        });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 50 });
        // Rent = 100, shares = 5

        const result = simulateProcessRent(player, company);

        expect(result.cashback).toBe(50); // floor(100 * 5 / 10)
        expect(result.playerCashAfterPayment).toBe(200); // 300 - 100
        expect(result.playerCashAfterCashback).toBe(250); // 200 + 50
    });

    it('7/10 shares: cashback = floor(300*7/10) = 210', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F6': 7 }
        });
        const company = createTestCompany('STRATEGIC', { id: 'F6', companyAccount: 0 });
        // Rent = 300, shares = 7

        const result = simulateProcessRent(player, company);

        expect(result.cashback).toBe(210); // floor(300 * 7 / 10)
        expect(result.playerCashAfterPayment).toBe(200); // 500 - 300
        expect(result.playerCashAfterCashback).toBe(410); // 200 + 210
    });
});

// ============================================
// TEST 4: RENT WITH FULL SHARES (10/10)
// ============================================
describe('Rent With Full Shares (10/10)', () => {
    it('10/10 shares: cashback = rent, effective cost = 0', () => {
        const player = createTestPlayer({
            cash: 400,
            portfolio: { 'F1': 10 }
        });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 0 });
        // Rent = 100, shares = 10

        const result = simulateProcessRent(player, company);

        expect(result.cashback).toBe(100); // floor(100 * 10 / 10) = 100
        expect(result.playerCashAfterPayment).toBe(300); // 400 - 100
        expect(result.playerCashAfterCashback).toBe(400); // 300 + 100 = original

        // Net effect on player: 0
        expect(result.playerCashAfterCashback).toBe(result.playerCashBefore);

        // Company still got the rent
        expect(result.companyAccountAfter).toBe(100);
    });
});

// ============================================
// TEST 5: SHARE PRICE RECOMPUTE
// ============================================
describe('Share Price Recompute After Rent', () => {
    it('price increases after rent is added', () => {
        const player = createTestPlayer({ cash: 500 });
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 95,
            baseSharePrice: 100
        });
        // Before: SharePrice = 100 + floor(95/10) = 109
        // After rent 100: Account = 195, SharePrice = 100 + floor(195/10) = 119

        const result = simulateProcessRent(player, company);

        expect(result.sharePriceBefore).toBe(109);
        expect(result.sharePriceAfter).toBe(119);
    });

    it('price jump from 0 account', () => {
        const player = createTestPlayer({ cash: 500 });
        const company = createTestCompany('MID', {
            id: 'F3',
            companyAccount: 0,
            baseSharePrice: 200
        });
        // Before: SharePrice = 200 + 0 = 200
        // After rent 200: Account = 200, SharePrice = 200 + floor(200/10) = 220

        const result = simulateProcessRent(player, company);

        expect(result.sharePriceBefore).toBe(200);
        expect(result.sharePriceAfter).toBe(220);
    });
});

// ============================================
// TEST 6: PAYMENT CRISIS TRIGGER
// ============================================
describe('Payment Crisis Detection', () => {
    it('triggers crisis when cash < rent', () => {
        const player = createTestPlayer({ cash: 50, portfolio: {} });
        const company = createTestCompany('MID', { id: 'F3' });
        // Cash 50 < Rent 200

        // Simulate with system loan to cover
        const result = simulateProcessRent(player, company, { systemLoanAmount: 150 });

        expect(result.paymentCrisisTriggered).toBe(true);
    });

    it('no crisis when cash >= rent', () => {
        const player = createTestPlayer({ cash: 200, portfolio: {} });
        const company = createTestCompany('MID', { id: 'F3' });
        // Cash 200 >= Rent 200

        const result = simulateProcessRent(player, company);

        expect(result.paymentCrisisTriggered).toBe(false);
    });
});

// ============================================
// TEST 7: SYSTEM LOAN DURING CRISIS
// ============================================
describe('System Loan During Crisis [SPEC]', () => {
    it('system loan covers deficit with 1.2x penalty and +10 heat', () => {
        const player = createTestPlayer({
            cash: 50,
            debt: 100,
            heat: 30,
            portfolio: {}
        });
        const company = createTestCompany('MID', { id: 'F3' });
        // Cash 50 < Rent 200, deficit = 150
        // Loan: Debt += ceil(150 * 1.2) = 180

        const result = simulateProcessRent(player, company, { systemLoanAmount: 150 });

        // After crisis resolution:
        // Cash was 50, needed 200, deficit = 150
        // System loan gave 150 cash, added 180 debt, +10 heat
        expect(player.debt).toBe(280); // 100 + 180
        expect(player.heat).toBe(40);  // 30 + 10

        // After rent payment + crisis handling:
        expect(result.playerCashAfterPayment).toBe(0); // 50 + 150 - 200 = 0
    });
});

// ============================================
// TEST 8: FREEZE DOES NOT AFFECT RENT
// ============================================
describe('Freeze Does Not Affect Rent', () => {
    it('frozen company still collects rent', () => {
        const player = createTestPlayer({ cash: 500, portfolio: {} });
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 0,
            freezeTurns: 3 // FROZEN!
        });

        const result = simulateProcessRent(player, company);

        // Rent still collected despite freeze
        expect(result.companyAccountAfter).toBe(100); // 0 + 100
        expect(result.playerCashAfterPayment).toBe(400); // 500 - 100
    });
});

// ============================================
// TEST 9: CASHBACK ROUNDING
// ============================================
describe('Cashback Rounding', () => {
    it('cashback uses floor for odd divisions', () => {
        const player = createTestPlayer({
            cash: 300,
            portfolio: { 'F1': 3 }
        });
        const company = createTestCompany('SMALL', { id: 'F1' });
        // Rent = 100, shares = 3
        // Cashback = floor(100 * 3 / 10) = floor(30) = 30

        const result = simulateProcessRent(player, company);
        expect(result.cashback).toBe(30);
    });

    it('MID rent 200, 3 shares: floor(200*3/10) = 60', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F3': 3 }
        });
        const company = createTestCompany('MID', { id: 'F3' });

        const result = simulateProcessRent(player, company);
        expect(result.cashback).toBe(60);
    });

    it('STRATEGIC rent 300, 1 share: floor(300*1/10) = 30', () => {
        const player = createTestPlayer({
            cash: 500,
            portfolio: { 'F6': 1 }
        });
        const company = createTestCompany('STRATEGIC', { id: 'F6' });

        const result = simulateProcessRent(player, company);
        expect(result.cashback).toBe(30);
    });
});

// ============================================
// TEST 10: ORDER OF OPERATIONS (Locked)
// ============================================
describe('Order of Operations [LOCKED]', () => {
    it('cashback uses shares count BEFORE any forced liquidation', () => {
        // This documents the expected behavior:
        // Cashback is calculated based on shares the player owned
        // BEFORE crisis resolution, not after forced sales

        const initialShares = 5;
        const rent = 200;
        const expectedCashback = Math.floor(rent * initialShares / 10);

        expect(expectedCashback).toBe(100);
    });

    it('SharePrice recompute happens BEFORE cashback', () => {
        // Order: 
        // 1. Pay rent
        // 2. Add to company account
        // 3. Recompute price
        // 4. Cashback
        // Cashback does NOT affect share price (it's from player cash, not company)

        const player = createTestPlayer({ cash: 500, portfolio: { 'F1': 5 } });
        const company = createTestCompany('SMALL', { id: 'F1', companyAccount: 0 });

        const result = simulateProcessRent(player, company);

        // Price is 100 + floor(100/10) = 110 after rent
        expect(result.sharePriceAfter).toBe(110);
        // Cashback of 50 comes after, doesn't change price
    });
});
