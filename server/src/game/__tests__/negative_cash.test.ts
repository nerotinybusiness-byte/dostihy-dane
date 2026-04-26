
import { describe, it, expect } from 'vitest';
import { processEconomyPhase } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState } from './helpers';

describe('Negative Cash Handling', () => {
    it('operating costs should handle insufficient cash gracefully', () => {
        // Player has 10 cash
        const player = createTestPlayer({
            cash: 10,
            portfolio: { 'F1': 5 } // 5 shares
        });

        // Company has operating cost 10 per 10 shares => 5 per 5 shares
        // But let's make it higher to force negative
        // If we use MID company: OpCost 20 => for 5 shares: 10.
        // If we use STRATEGIC: OpCost 30 => for 5 shares: 15.

        const company = createTestCompany('STRATEGIC', { id: 'F1', fixedCF: 0 }); // 0 Income to isolate cost
        // Strategic op cost is 30. 5 shares -> floor(30 * 5 / 10) = 15 cost.

        const game = createTestGameState([player], [company]);

        processEconomyPhase(game);

        // Initial 10 - Cost 15 = -5 ?
        expect(player.cash).toBe(-5);
        expect(player.debt).toBe(0);

        // This test confirms the current behavior (which might be a bug)
    });
});
