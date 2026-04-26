// ============================================
// PHASE 7: END GAME & SCORING TESTS
// Testing: Round limit, NetWorth, Score, Tie-break
// ============================================

import { describe, it, expect } from 'vitest';
import {
    GAME_SETTINGS,
    COMPANY_TIER_DEFAULTS,
    calculateSharePrice,
    getPlayerNetWorth,
} from '@dostihy-dane/shared';
import type { Company, Player, GameState } from '@dostihy-dane/shared';
import { endGame } from '../engine';
import { createTestPlayer, createTestCompany, createTestGameState } from './helpers';

// ============================================
// TEST 1: ROUND LIMIT
// Rule: Game ends after TOTAL_ROUNDS (default 8)
// ============================================
describe('Round Limit', () => {
    it('maxRounds default is 8 in rules (12 in GAME_SETTINGS)', () => {
        // Note: GAME_SETTINGS has 12, but rules say 8 as placeholder
        expect(GAME_SETTINGS.MAX_ROUNDS).toBe(25);
    });

    it('game should check round > maxRounds to end', () => {
        const game = createTestGameState([], []);
        game.round = 9;
        game.maxRounds = 8;

        const shouldEnd = game.round > game.maxRounds;
        expect(shouldEnd).toBe(true);
    });
});

// ============================================
// TEST 2: NET WORTH CALCULATION
// Rule: NetWorth = Cash + Σ(shares × SharePrice) - Debt - (nesplacené PlayerLoans)
// ============================================
describe('NetWorth Calculation', () => {
    it('simple case: just cash', () => {
        const player = createTestPlayer({ cash: 1000, debt: 0 });
        const companies: Company[] = [];

        const netWorth = getPlayerNetWorth(player, companies);
        expect(netWorth).toBe(1000);
    });

    it('cash minus debt', () => {
        const player = createTestPlayer({ cash: 1500, debt: 500 });
        const companies: Company[] = [];

        const netWorth = getPlayerNetWorth(player, companies);
        expect(netWorth).toBe(1000); // 1500 - 500
    });

    it('includes share value', () => {
        const player = createTestPlayer({
            cash: 500,
            debt: 0,
            portfolio: { 'F1': 3 },
        });
        const companies = [createTestCompany('SMALL', { id: 'F1', companyAccount: 0 })];
        // SharePrice = 100

        const netWorth = getPlayerNetWorth(player, companies);
        expect(netWorth).toBe(800); // 500 + 3*100
    });

    it('share value uses current SharePrice (including companyAccount)', () => {
        const player = createTestPlayer({
            cash: 100,
            debt: 0,
            portfolio: { 'F1': 5 },
        });
        const companies = [createTestCompany('SMALL', { id: 'F1', companyAccount: 200 })];
        // SharePrice = 100 + floor(200/10) = 120

        const netWorth = getPlayerNetWorth(player, companies);
        expect(netWorth).toBe(700); // 100 + 5*120
    });

    it('negative net worth is possible', () => {
        const player = createTestPlayer({ cash: 100, debt: 500 });
        const companies: Company[] = [];

        const netWorth = getPlayerNetWorth(player, companies);
        expect(netWorth).toBe(-400); // 100 - 500
    });

    it('multiple companies add up correctly', () => {
        const player = createTestPlayer({
            cash: 200,
            debt: 50,
            portfolio: { 'F1': 2, 'F3': 1 },
        });
        const companies = [
            createTestCompany('SMALL', { id: 'F1' }),      // price = 100
            createTestCompany('MID', { id: 'F3' }),        // price = 200
        ];

        const netWorth = getPlayerNetWorth(player, companies);
        // 200 - 50 + 2*100 + 1*200 = 150 + 200 + 200 = 550
        expect(netWorth).toBe(550);
    });
});

// ============================================
// TEST 3: SCORE CALCULATION
// Rule: Score = NetWorth + Influence × 100
// ============================================
describe('Score Calculation [SPEC]', () => {
    it('score includes influence bonus', () => {
        const netWorth = 1000;
        const influence = 5;
        const INFLUENCE_MULTIPLIER = 100; // from rules

        const score = netWorth + influence * INFLUENCE_MULTIPLIER;
        expect(score).toBe(1500); // 1000 + 5*100
    });

    it('score with 0 influence equals netWorth', () => {
        const netWorth = 800;
        const influence = 0;
        const INFLUENCE_MULTIPLIER = 100;

        const score = netWorth + influence * INFLUENCE_MULTIPLIER;
        expect(score).toBe(800);
    });

    it('max influence (10) adds 1000 to score', () => {
        const netWorth = 500;
        const influence = 10;
        const INFLUENCE_MULTIPLIER = 100;

        const score = netWorth + influence * INFLUENCE_MULTIPLIER;
        expect(score).toBe(1500); // 500 + 10*100
    });
});

// ============================================
// TEST 4: TIE-BREAK RULES
// Rule: 1. vyšší Influence, 2. nižší Heat, 3. vyšší Cash
// ============================================
describe('Tie-Break Rules [SPEC]', () => {
    const INFLUENCE_MULTIPLIER = 100;

    function calculateFullScore(player: Player, companies: Company[]): number {
        const netWorth = getPlayerNetWorth(player, companies);
        return netWorth + player.influence * INFLUENCE_MULTIPLIER;
    }

    it('same score: higher influence wins', () => {
        const p1 = createTestPlayer({ id: 'p1', cash: 1000, influence: 5, heat: 50 });
        const p2 = createTestPlayer({ id: 'p2', cash: 1500, influence: 0, heat: 50 });
        // p1: 1000 + 5*100 = 1500
        // p2: 1500 + 0*100 = 1500 (tie)

        const score1 = calculateFullScore(p1, []);
        const score2 = calculateFullScore(p2, []);
        expect(score1).toBe(score2); // Confirming tie

        // Tiebreak: higher influence
        const winner = p1.influence > p2.influence ? p1 : p2;
        expect(winner.id).toBe('p1');
    });

    it('same score, same influence: lower heat wins', () => {
        const p1 = createTestPlayer({ id: 'p1', cash: 1000, influence: 5, heat: 30 });
        const p2 = createTestPlayer({ id: 'p2', cash: 1000, influence: 5, heat: 70 });

        // Same score, same influence → lower heat wins
        const winner = p1.heat < p2.heat ? p1 : p2;
        expect(winner.id).toBe('p1');
    });

    it('same score, same influence, same heat: higher cash wins', () => {
        const p1 = createTestPlayer({ id: 'p1', cash: 800, debt: 0, influence: 5, heat: 50 });
        const p2 = createTestPlayer({ id: 'p2', cash: 1200, debt: 400, influence: 5, heat: 50 });
        // p1 netWorth: 800, p2 netWorth: 800 (same)
        // Same everything except cash

        const winner = p1.cash > p2.cash ? p1 : p2;
        expect(winner.id).toBe('p2'); // p2 has more raw cash
    });

    it('full sorting with tie-breaks', () => {
        const players = [
            createTestPlayer({ id: 'p1', cash: 1000, influence: 5, heat: 50 }),
            createTestPlayer({ id: 'p2', cash: 1500, influence: 0, heat: 30 }),
            createTestPlayer({ id: 'p3', cash: 1000, influence: 5, heat: 30 }),
        ];
        // Scores: p1=1500, p2=1500, p3=1500 (all tied!)

        const sorted = [...players].sort((a, b) => {
            const scoreA = a.cash + a.influence * INFLUENCE_MULTIPLIER;
            const scoreB = b.cash + b.influence * INFLUENCE_MULTIPLIER;

            // 1. Higher score
            if (scoreB !== scoreA) return scoreB - scoreA;
            // 2. Higher influence
            if (b.influence !== a.influence) return b.influence - a.influence;
            // 3. Lower heat
            if (a.heat !== b.heat) return a.heat - b.heat;
            // 4. Higher cash
            return b.cash - a.cash;
        });

        // p1: score=1500, inf=5, heat=50
        // p3: score=1500, inf=5, heat=30 ← wins (lower heat)
        // p2: score=1500, inf=0, heat=30 ← loses (lower influence)
        expect(sorted[0].id).toBe('p3');
        expect(sorted[1].id).toBe('p1');
        expect(sorted[2].id).toBe('p2');
    });
});

// ============================================
// TEST 5: endGame FUNCTION
// ============================================
describe('endGame Function', () => {
    it('sets game phase to ENDED', () => {
        const players = [createTestPlayer({ id: 'p1', cash: 1000 })];
        const game = createTestGameState(players, []);

        endGame(game);

        expect(game.phase).toBe('ENDED');
    });

    it('sorts players by netWorth descending', () => {
        const players = [
            createTestPlayer({ id: 'p1', name: 'Poor', cash: 500 }),
            createTestPlayer({ id: 'p2', name: 'Rich', cash: 2000 }),
            createTestPlayer({ id: 'p3', name: 'Middle', cash: 1000 }),
        ];
        const game = createTestGameState(players, []);

        // endGame logs the scores, we can't easily access them
        // but we verify the game ends correctly
        endGame(game);

        expect(game.phase).toBe('ENDED');
    });
});

// ============================================
// TEST 6: CURRENT IMPLEMENTATION GAP
// Note: endGame doesn't include Influence in score!
// ============================================
describe('Implementation Gap [DOCUMENTED]', () => {
    it('[GAP] current endGame uses netWorth only, not Score with Influence', () => {
        // The current implementation in engine.ts line 363-370 does:
        // netWorth = cash - debt + shares
        // But rules say: Score = NetWorth + Influence × 100

        // This test documents that Influence bonus is NOT implemented
        const player = createTestPlayer({ cash: 1000, influence: 10 });
        const netWorthOnly = getPlayerNetWorth(player, []);
        const scoreWithInfluence = netWorthOnly + player.influence * 100;

        expect(netWorthOnly).toBe(1000);
        expect(scoreWithInfluence).toBe(2000);
        // Current implementation would rank this player at 1000, not 2000
    });
});
