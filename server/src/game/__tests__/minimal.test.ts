// Test shared imports
import { describe, it, expect } from 'vitest';
import { calculateSharePrice, COMPANY_TIER_DEFAULTS, START } from '@dostihy-dane/shared';

describe('Shared Package Imports', () => {
    it('COMPANY_TIER_DEFAULTS exists and has correct structure', () => {
        expect(COMPANY_TIER_DEFAULTS).toBeDefined();
        expect(COMPANY_TIER_DEFAULTS.SMALL.baseSharePrice).toBe(100);
    });

    it('calculateSharePrice function works', () => {
        const company = {
            id: 'test',
            name: 'Test',
            tier: 'SMALL' as const,
            baseSharePrice: 100,
            companyAccount: 50,
            rent: 100,
            fixedCF: 20,
            operatingCost: 10,
            freezeTurns: 0,
            totalShares: 10,
            priceHistory: [],
        };
        // 100 + floor(50/10) = 105
        expect(calculateSharePrice(company)).toBe(105);
    });

    it('START constants are correct', () => {
        expect(START.PASS_CASH).toBe(1500);
        expect(START.LAND_CASH).toBe(3000);
        expect(START.LAND_HEAT_DOWN).toBe(10);
    });
});
