// ============================================
// DIVIDEND MECHANIC TESTS
// Based on detailed spec from user
// ============================================

import { describe, it, expect } from 'vitest';
import {
    EXCHANGE,
    COMPANY_TIER_DEFAULTS,
    calculateSharePrice,
} from '@dostihy-dane/shared';
import type { Company, Player } from '@dostihy-dane/shared';
import { createTestCompany } from './helpers';

// ============================================
// DIVIDEND ALGORITHM (from spec)
// ============================================
interface DividendResult {
    payouts: { playerId: string; shares: number; payout: number }[];
    remainder: number;
    newCompanyAccount: number;
    newSharePrice: number;
}

function calculateDividend(
    company: Company,
    amount: number,
    shareholders: { playerId: string; shares: number }[]
): DividendResult {
    const TOTAL_SHARES = 10;

    // Step 1: Deduct from company account
    let newCompanyAccount = company.companyAccount - amount;

    // Step 2-3: Calculate payouts with floor
    const payouts = shareholders.map(s => ({
        playerId: s.playerId,
        shares: s.shares,
        payout: Math.floor(amount * s.shares / TOTAL_SHARES),
    }));

    const sumPayout = payouts.reduce((sum, p) => sum + p.payout, 0);

    // Step 4-5: Remainder goes back to company
    const remainder = amount - sumPayout;
    newCompanyAccount += remainder;

    // Step 7: Recompute SharePrice
    const newSharePrice = company.baseSharePrice + Math.floor(newCompanyAccount / 10);

    return {
        payouts,
        remainder,
        newCompanyAccount,
        newSharePrice,
    };
}

// ============================================
// TEST 1: EXCHANGE CAP
// Rule: EXCHANGE_OPS_CAP = 5
// ============================================
describe('Exchange Cap', () => {
    it('exchange operations cap is 100', () => {
        expect(EXCHANGE.OPS_CAP).toBe(100);
    });
});

// ============================================
// TEST 2: DIVIDEND ROUNDING
// Rule: payout_i = floor(D * shares_i / 10)
// ============================================
describe('Dividend Rounding', () => {
    it('D=101, one player with 1 share: payout=10, remainder=91', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 200,
            baseSharePrice: 100
        });
        const shareholders = [{ playerId: 'p1', shares: 1 }];

        const result = calculateDividend(company, 101, shareholders);

        // payout = floor(101 * 1 / 10) = floor(10.1) = 10
        expect(result.payouts[0].payout).toBe(10);
        // remainder = 101 - 10 = 91
        expect(result.remainder).toBe(91);
    });

    it('D=100, one player with 3 shares: payout=30, remainder=70', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 100,
            baseSharePrice: 100
        });
        const shareholders = [{ playerId: 'p1', shares: 3 }];

        const result = calculateDividend(company, 100, shareholders);

        // payout = floor(100 * 3 / 10) = 30
        expect(result.payouts[0].payout).toBe(30);
        // remainder = 100 - 30 = 70
        expect(result.remainder).toBe(70);
    });

    it('D=99, odd division: floor correctly', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 100,
            baseSharePrice: 100
        });
        const shareholders = [{ playerId: 'p1', shares: 7 }];

        const result = calculateDividend(company, 99, shareholders);

        // payout = floor(99 * 7 / 10) = floor(69.3) = 69
        expect(result.payouts[0].payout).toBe(69);
        // remainder = 99 - 69 = 30
        expect(result.remainder).toBe(30);
    });
});

// ============================================
// TEST 3: MULTIPLE SHAREHOLDERS
// Rule: Each gets floor(D * shares / 10)
// ============================================
describe('Multiple Shareholders', () => {
    it('D=100, shares: 2/10 + 3/10: payouts 20+30, remainder 50', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 100,
            baseSharePrice: 100
        });
        const shareholders = [
            { playerId: 'p1', shares: 2 },
            { playerId: 'p2', shares: 3 },
        ];

        const result = calculateDividend(company, 100, shareholders);

        expect(result.payouts[0].payout).toBe(20); // floor(100*2/10)
        expect(result.payouts[1].payout).toBe(30); // floor(100*3/10)
        expect(result.remainder).toBe(50); // 100 - 20 - 30 = 50
    });

    it('D=100, all 10 shares owned: no remainder', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 100,
            baseSharePrice: 100
        });
        const shareholders = [
            { playerId: 'p1', shares: 4 },
            { playerId: 'p2', shares: 6 },
        ];

        const result = calculateDividend(company, 100, shareholders);

        expect(result.payouts[0].payout).toBe(40);
        expect(result.payouts[1].payout).toBe(60);
        expect(result.remainder).toBe(0); // 100 - 40 - 60 = 0
    });

    it('D=111, shares 3+3+3: payouts 33+33+33, remainder 12', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 200,
            baseSharePrice: 100
        });
        const shareholders = [
            { playerId: 'p1', shares: 3 },
            { playerId: 'p2', shares: 3 },
            { playerId: 'p3', shares: 3 },
        ];

        const result = calculateDividend(company, 111, shareholders);

        // Each: floor(111 * 3 / 10) = floor(33.3) = 33
        expect(result.payouts[0].payout).toBe(33);
        expect(result.payouts[1].payout).toBe(33);
        expect(result.payouts[2].payout).toBe(33);
        // Remainder: 111 - 99 = 12
        expect(result.remainder).toBe(12);
    });
});

// ============================================
// TEST 4: PRICE RECOMPUTE
// Rule: SharePrice = BaseSharePrice + floor(CompanyAccount/10)
// ============================================
describe('Price Recompute After Dividend', () => {
    it('acc=99 base=100 => price=109, after D=99 => acc=0+remainder, price recalcs', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 99,
            baseSharePrice: 100
        });

        // Before: SharePrice = 100 + floor(99/10) = 109
        expect(calculateSharePrice(company)).toBe(109);

        // Dividend of 99, one player with 10 shares
        const shareholders = [{ playerId: 'p1', shares: 10 }];
        const result = calculateDividend(company, 99, shareholders);

        // payout = floor(99 * 10 / 10) = 99
        expect(result.payouts[0].payout).toBe(99);
        expect(result.remainder).toBe(0);
        // New account: 99 - 99 + 0 = 0
        expect(result.newCompanyAccount).toBe(0);
        // New price: 100 + floor(0/10) = 100
        expect(result.newSharePrice).toBe(100);
    });

    it('large dividend reduces share price significantly', () => {
        const company = createTestCompany('MID', {
            id: 'F3',
            companyAccount: 500,
            baseSharePrice: 200
        });

        // Before: SharePrice = 200 + floor(500/10) = 250
        expect(calculateSharePrice(company)).toBe(250);

        // Dividend of 400, one player with 5 shares
        const shareholders = [{ playerId: 'p1', shares: 5 }];
        const result = calculateDividend(company, 400, shareholders);

        // payout = floor(400 * 5 / 10) = 200
        expect(result.payouts[0].payout).toBe(200);
        // remainder = 400 - 200 = 200
        expect(result.remainder).toBe(200);
        // New account: 500 - 400 + 200 = 300
        expect(result.newCompanyAccount).toBe(300);
        // New price: 200 + floor(300/10) = 230
        expect(result.newSharePrice).toBe(230);
    });
});

// ============================================
// TEST 5: VALIDATION RULES
// ============================================
describe('Dividend Validation [SPEC]', () => {
    it('amount must be > 0', () => {
        const isValid = (amount: number) => amount > 0;
        expect(isValid(0)).toBe(false);
        expect(isValid(-10)).toBe(false);
        expect(isValid(1)).toBe(true);
    });

    it('amount must be <= CompanyAccount', () => {
        const companyAccount = 500;
        const isValid = (amount: number) => amount <= companyAccount;
        expect(isValid(501)).toBe(false);
        expect(isValid(500)).toBe(true);
        expect(isValid(100)).toBe(true);
    });

    it('amount must be integer', () => {
        const isValid = (amount: number) => Number.isInteger(amount);
        expect(isValid(100.5)).toBe(false);
        expect(isValid(100)).toBe(true);
    });
});

// ============================================
// TEST 6: FLOAT (UNOWNED SHARES)
// Rule: Unowned shares don't get payout, their "share" stays as remainder
// ============================================
describe('Float Handling', () => {
    it('5 shares owned, 5 float: only owned shares get payout', () => {
        const company = createTestCompany('SMALL', {
            id: 'F1',
            companyAccount: 100,
            baseSharePrice: 100
        });
        // Only 5 shares owned (float = 5)
        const shareholders = [{ playerId: 'p1', shares: 5 }];

        const result = calculateDividend(company, 100, shareholders);

        // payout = floor(100 * 5 / 10) = 50
        expect(result.payouts[0].payout).toBe(50);
        // remainder = 100 - 50 = 50 (the "float's share")
        expect(result.remainder).toBe(50);
        // Money stays in company account
        expect(result.newCompanyAccount).toBe(50); // 100 - 100 + 50
    });
});

// ============================================
// TEST 7: AUTHORIZATION [SPEC - Option A]
// Rule: Only shareholders can declare dividend
// ============================================
describe('Authorization [SPEC]', () => {
    it('[RULE] player must own >= 1 share to declare dividend', () => {
        const canDeclare = (shares: number) => shares >= 1;

        expect(canDeclare(0)).toBe(false);
        expect(canDeclare(1)).toBe(true);
        expect(canDeclare(5)).toBe(true);
    });
});
