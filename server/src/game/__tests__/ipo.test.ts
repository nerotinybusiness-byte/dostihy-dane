

import { describe, test, expect, beforeEach } from 'vitest';
import { startIPO, resolveIPO } from '../engine';
import { SeededRNG } from '../rng';
import { GameState, IPO_SETTINGS } from '@dostihy-dane/shared';
import { createTestGameState, createTestPlayer } from './helpers';

describe('IPO Logic', () => {
    let game: GameState;
    let rng: SeededRNG;

    beforeEach(() => {
        // Create players
        const p1 = createTestPlayer({ id: 'p1', name: 'Host', cash: 100000 });
        const p2 = createTestPlayer({ id: 'p2', name: 'P2', cash: 100000, isHost: false });

        // Create game
        game = createTestGameState([p1, p2], []);

        rng = new SeededRNG('test-seed');
    });

    test('startIPO initializes correct state', () => {
        const ipo = startIPO(game, rng);
        expect(ipo).not.toBeNull();
        expect(game.ipoState).toBeDefined();
        expect(game.ipoState?.totalShares).toBe(100);
        expect(game.ipoState?.orders).toEqual({});
        // Verify base price logic (mock company might be variable but valid)
        expect(game.ipoState?.basePrice).toBeGreaterThan(0);
        expect(game.ipoState?.targetRaise).toBe(game.ipoState!.basePrice * 100);
    });

    test('resolveIPO - Exact Subscription (Hype = 1.0)', () => {
        const ipo = startIPO(game, rng)!;
        const target = ipo.targetRaise;

        // Player 1 bids 100%
        game.ipoState!.orders['p1'] = target;

        const result = resolveIPO(game, rng);

        // Price should be Base (maybe small float error logic? logic says if > 1.0 rise. Exactly 1.0 is "else" block -> drops?)
        // Wait, logic: if (hypeRatio > 1.0) ... else ...
        // If Hype == 1.0, it falls into else.
        // Else block: multiplier = max(0.5, hype).
        // If hype = 1.0, multiplier = 1.0. 
        // So price = Base * 1.0. Correct.

        expect(result.company).not.toBeNull();
        expect(result.company!.baseSharePrice).toBe(ipo.basePrice);
        expect(result.company!.totalShares).toBe(100);

        // Shares: Bid / Price -> Target / Base = 100.
        // P1 gets 100 shares.

        const player = game.players.find(p => p.id === 'p1');
        expect(player!.portfolio[result.company!.id]).toBe(100);
    });

    test('resolveIPO - Over Subscription (Hype = 10.0)', () => {
        const ipo = startIPO(game, rng)!;
        const target = ipo.targetRaise;

        // Player 1 bids 10x Target
        game.ipoState!.orders['p1'] = target * 10;

        const result = resolveIPO(game, rng);

        // Price should rise
        // Multiplier = 1 + 0.5 * log10(10) = 1 + 0.5 * 1 = 1.5.
        // Price = Base * 1.5.
        expect(result.company!.baseSharePrice).toBe(Math.round(ipo.basePrice * 1.5));

        // Shares: 100 * (Bid / TotalPledged) = 100 * (10T / 10T) = 100.
        // Player gets 100 shares.
        const player = game.players.find(p => p.id === 'p1');
        expect(player!.portfolio[result.company!.id]).toBe(100);

        // Cost = 100 * (1.5 * Base) = 150 * Base.
        // Bid = 1000 * Base (10x target).
        // Refund = 850 * Base.
        const expectedRefund = (target * 10) - (100 * result.company!.baseSharePrice);
        expect(result.refunds['p1']).toBe(expectedRefund);
    });

    test('resolveIPO - Under Subscription (Hype = 0.5)', () => {
        const ipo = startIPO(game, rng)!;
        const target = ipo.targetRaise;

        // Host bids 0.5x Target
        game.ipoState!.orders['p1'] = target * 0.5;

        const result = resolveIPO(game, rng);

        // Price should drop
        // Hype = 0.5.
        // Multiplier = max(0.5, 0.5) = 0.5.
        // Price = Base * 0.5.
        const expectedPrice = Math.round(ipo.basePrice * 0.5);
        expect(result.company!.baseSharePrice).toBe(expectedPrice);

        // Shares logic in Under sub:
        // Shares = Bid / Price
        // Bid = 0.5 * Target = 0.5 * 100 * Base = 50 * Base.
        // Price = 0.5 * Base.
        // Shares = 50 * Base / 0.5 * Base = 100.

        const player = game.players.find(p => p.id === 'p1');
        expect(player!.portfolio[result.company!.id]).toBe(100);
    });

    test('resolveIPO - Massive Under Subscription (Hype = 0.1)', () => {
        const ipo = startIPO(game, rng)!;
        const target = ipo.targetRaise;

        // Host bids 0.1x Target
        game.ipoState!.orders['p1'] = target * 0.1;

        const result = resolveIPO(game, rng);

        // Hype = 0.1.
        // Multiplier = max(0.5, 0.1) = 0.5 (Floor).
        // Price = Base * 0.5.
        const expectedPrice = Math.round(ipo.basePrice * 0.5);
        expect(result.company!.baseSharePrice).toBe(expectedPrice);

        // Shares:
        // Bid = 10 * Base.
        // Price = 0.5 * Base.
        // Shares = 10 / 0.5 = 20 shares.

        const player = game.players.find(p => p.id === 'p1');
        expect(player!.portfolio[result.company!.id]).toBe(20);
    });
});
