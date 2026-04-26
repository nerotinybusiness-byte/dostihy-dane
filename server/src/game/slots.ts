// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Casino Slots Logic
// ============================================

import { SlotSymbol, SlotsResult, SlotsState } from '@dostihy-dane/shared';
import { SeededRNG } from './rng';

// ============================================
// CONSTANTS
// ============================================

// Symbol weights (higher = more common)
const SYMBOL_WEIGHTS: Record<SlotSymbol, number> = {
    'SEVEN': 5,    // Rare
    'BAR': 10,     // Uncommon
    'CHERRY': 20,  // Common
    'BELL': 20,    // Common
    'LEMON': 25,   // Very common
    'STAR': 20,    // Common
};

// All symbols for lookup
const ALL_SYMBOLS: SlotSymbol[] = ['SEVEN', 'BAR', 'CHERRY', 'BELL', 'LEMON', 'STAR'];

// Payout multipliers
const PAYOUTS: Record<Exclude<SlotsResult, null>, number> = {
    'JACKPOT': 10,        // 7-7-7
    'TRIPLE_BAR': 5,      // BAR-BAR-BAR
    'TRIPLE_CHERRY': 3,   // CHERRY-CHERRY-CHERRY
    'TRIPLE_BELL': 3,     // BELL-BELL-BELL
    'TRIPLE_LEMON': 2,    // LEMON-LEMON-LEMON
    'ANY_TRIPLE': 1.5,    // Any 3 same (STAR)
    'TWO_SEVENS': 1.5,    // 7-7-X
    'TWO_CHERRIES': 1,    // CHERRY-CHERRY-X (returns bet)
    'LOSE': 0,
};

// Symbol display mapping for UI
export const SYMBOL_DISPLAY: Record<SlotSymbol, string> = {
    'SEVEN': '7️⃣',
    'BAR': '🍫',
    'CHERRY': '🍒',
    'BELL': '🔔',
    'LEMON': '🍋',
    'STAR': '⭐',
};

// ============================================
// CORE FUNCTIONS
// ============================================

/**
 * Spin the reels using weighted random selection
 */
export function spinReels(rng: SeededRNG): [SlotSymbol, SlotSymbol, SlotSymbol] {
    const totalWeight = Object.values(SYMBOL_WEIGHTS).reduce((a, b) => a + b, 0);

    const pickSymbol = (): SlotSymbol => {
        const roll = rng.next() * totalWeight;
        let cumulative = 0;
        for (const symbol of ALL_SYMBOLS) {
            cumulative += SYMBOL_WEIGHTS[symbol];
            if (roll < cumulative) {
                return symbol;
            }
        }
        return 'LEMON'; // Fallback
    };

    return [pickSymbol(), pickSymbol(), pickSymbol()];
}

/**
 * Determine the result based on reel symbols
 */
export function calculateResult(reels: [SlotSymbol, SlotSymbol, SlotSymbol]): SlotsResult {
    const [a, b, c] = reels;

    // Three of a kind
    if (a === b && b === c) {
        switch (a) {
            case 'SEVEN': return 'JACKPOT';
            case 'BAR': return 'TRIPLE_BAR';
            case 'CHERRY': return 'TRIPLE_CHERRY';
            case 'BELL': return 'TRIPLE_BELL';
            case 'LEMON': return 'TRIPLE_LEMON';
            case 'STAR': return 'ANY_TRIPLE';
        }
    }

    // Two 7s (any position)
    const sevens = reels.filter(s => s === 'SEVEN').length;
    if (sevens >= 2) {
        return 'TWO_SEVENS';
    }

    // Two cherries (first two positions)
    if (a === 'CHERRY' && b === 'CHERRY') {
        return 'TWO_CHERRIES';
    }

    return 'LOSE';
}

/**
 * Calculate payout amount
 */
export function calculatePayout(result: SlotsResult, bet: number, bonusMultiplier: number = 1): number {
    if (!result || result === 'LOSE') return 0;

    const baseMultiplier = PAYOUTS[result];
    return Math.floor(bet * baseMultiplier * bonusMultiplier);
}

/**
 * Create initial slots state for betting phase
 */
export function createSlotsState(
    playerId: string,
    playerCash: number,
    minBetPercent: number,
    maxBetPercent: number
): SlotsState {
    return {
        active: true,
        playerId,
        bet: 0,
        minBet: Math.max(1, Math.floor(playerCash * minBetPercent / 100)),
        maxBet: Math.floor(playerCash * maxBetPercent / 100),
        reels: ['STAR', 'STAR', 'STAR'],
        phase: 'BETTING',
        result: null,
        payout: 0,
        spinsLeft: 3,
    };
}

/**
 * Process a spin and return updated state
 */
export function processSpin(
    state: SlotsState,
    rng: SeededRNG,
    bonusMultiplier: number = 1
): SlotsState {
    const reels = spinReels(rng);
    const result = calculateResult(reels);
    const payout = calculatePayout(result, state.bet, bonusMultiplier);

    return {
        ...state,
        reels,
        phase: 'RESULT',
        result,
        payout,
        spinsLeft: Math.max(0, state.spinsLeft - 1),
    };
}
