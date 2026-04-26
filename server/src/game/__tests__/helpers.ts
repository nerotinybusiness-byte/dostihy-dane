// ============================================
// SHARED TEST HELPERS
// ============================================

import type { Company, Player, GameState, CompanyTier } from '@dostihy-dane/shared';
import { COMPANY_TIER_DEFAULTS, GAME_SETTINGS } from '@dostihy-dane/shared';
import { SeededRNG } from '../rng';

// ============================================
// HELPER: Create test player
// ============================================
export function createTestPlayer(overrides: Partial<Player> = {}): Player {
    return {
        id: 'test-player-1',
        name: 'Test Player',
        characterId: 'magnate',
        isHost: true,
        isConnected: true,
        isReady: true,
        isSpectator: false,
        cash: GAME_SETTINGS.STARTING_CASH,
        debt: 0,
        grayDebt: 0,
        heat: 0,
        influence: 0,
        position: 1,
        jailTurns: 0,
        portfolio: {},
        portfolioCost: {},
        loans: [],
        exchangeBlockTurns: 0,
        ...overrides,
    };
}

// ============================================
// HELPER: Create test company
// ============================================
export function createTestCompany(tier: CompanyTier, overrides: Partial<Company> = {}): Company {
    const defaults = COMPANY_TIER_DEFAULTS[tier];
    return {
        id: 'test-company',
        name: 'Test Company',
        tier,
        baseSharePrice: defaults.baseSharePrice,
        companyAccount: 0,
        rent: defaults.rent,
        fixedCF: defaults.fixedCF,
        operatingCost: defaults.operatingCost,
        freezeTurns: 0,
        totalShares: 10,
        priceHistory: [],
        ...overrides,
    };
}

// ============================================
// HELPER: Create minimal game state
// ============================================
export function createTestGameState(players: Player[], companies: Company[]): GameState {
    return {
        id: 'test-game',
        roomCode: 'TEST01',
        phase: 'RUNNING',
        roundPhase: 'ECONOMY',
        players,
        currentPlayerIndex: 0,
        turnOrder: players.map(p => p.id),
        round: 1,
        maxRounds: 8,
        currentMacroCard: null,
        interestRate: 0.05,
        stateAccount: 0,
        companies,
        macroDeckRemaining: 12,
        eventDeckRemaining: 25,
        buyoutState: null,
        auditState: null,
        paymentCrisisState: null,
        ipoState: null,
        isExchangeVisit: false,
        isBankVisit: false,
        isCasinoVisit: false,
        teleportUsedThisTurn: false,
        canBribe: false,
        grayLoanCount: 0,
        bankLoanTaken: false,
        currentEventCard: null,
        blackjackState: null,
        slotsState: null,
        logs: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        seed: 'test-seed',
        financialHistory: [],
        dividendDeclaredThisRound: {},
    };
}

// ============================================
// HELPER: Create mock RNG
// ============================================
export function createMockRng(seed: string = 'test-seed'): SeededRNG {
    return new SeededRNG(seed);
}
