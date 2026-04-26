// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Utility Functions
// ============================================

import { Company, Player, COMPANY_TIER_DEFAULTS } from './index';

// ============================================
// SHARE PRICE CALCULATION
// ============================================

export function calculateSharePrice(company: Company): number {
    return company.baseSharePrice + Math.floor(company.companyAccount / 10);
}

// ============================================
// CLAMP FUNCTIONS
// ============================================

export function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

export function clampHeat(heat: number): number {
    return clamp(heat, 0, 100);
}

export function clampInfluence(influence: number): number {
    return clamp(influence, 0, 10);
}

// ============================================
// MONEY FORMATTING
// ============================================

export function formatMoney(amount: number): string {
    const sign = amount >= 0 ? '' : '-';
    const absAmount = Math.abs(amount);
    return `${sign}$${absAmount.toLocaleString()}`;
}

export function formatPercent(rate: number): string {
    return `${(rate * 100).toFixed(1)}%`;
}

// ============================================
// SHARE CALCULATIONS
// ============================================

export function getTotalShares(companyId: string, players: Player[]): number {
    return players.reduce((sum, p) => sum + (p.portfolio[companyId] || 0), 0);
}

export function getFloatShares(companyId: string, players: Player[]): number {
    return 10 - getTotalShares(companyId, players);
}

export function getPlayerNetWorth(player: Player, companies: Company[]): number {
    let worth = player.cash - player.debt;

    for (const company of companies) {
        const shares = player.portfolio[company.id] || 0;
        if (shares > 0) {
            worth += shares * calculateSharePrice(company);
        }
    }

    return worth;
}

// ============================================
// TURN ORDER
// ============================================

export function getNextPlayerIndex(currentIndex: number, players: Player[]): number {
    const activePlayers = players.filter(p => !p.isSpectator);
    if (activePlayers.length === 0) return 0;

    return (currentIndex + 1) % activePlayers.length;
}

// ============================================
// BOARD HELPERS
// ============================================

export function getNewPosition(current: number, steps: number): number {
    let newPos = current + steps;
    while (newPos > 40) {
        newPos -= 40;
    }
    return newPos;
}

export function didPassStart(oldPos: number, newPos: number): boolean {
    // Passed start if new position is less than old (wrapped around)
    // or if we landed exactly on start from a position > 1
    return newPos < oldPos || (newPos === 1 && oldPos !== 1);
}

// ============================================
// RANDOM HELPERS
// ============================================

export function shuffleArray<T>(array: T[], rng: () => number): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

// ============================================
// ROOM CODE
// ============================================

import { ROOM_CODE_LENGTH, ROOM_CODE_CHARS } from './constants';

export function generateRoomCode(): string {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    return code;
}

// ============================================
// UUID
// ============================================

export function generateId(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

// ============================================
// TIER HELPERS
// ============================================

export function getBasePriceMin(tier: 'SMALL' | 'MID' | 'STRATEGIC'): number {
    return COMPANY_TIER_DEFAULTS[tier].baseMin;
}

// ============================================
// INFLUENCE HELPERS
// ============================================

/**
 * Returns the player with the unique highest influence.
 * Returns null if there's a tie (multiple players share the highest influence).
 */
export function getUniqueHighestInfluencePlayer(players: Player[]): Player | null {
    const activePlayers = players.filter(p => !p.isSpectator);
    if (activePlayers.length === 0) return null;

    const maxInfluence = Math.max(...activePlayers.map(p => p.influence));

    // No bonus if highest influence is 0
    if (maxInfluence === 0) return null;

    const topPlayers = activePlayers.filter(p => p.influence === maxInfluence);

    // Return null if tie (no unique leader)
    return topPlayers.length === 1 ? topPlayers[0] : null;
}

/**
 * Checks if a player is the unique highest influence player.
 */
export function isHighestInfluencePlayer(player: Player, allPlayers: Player[]): boolean {
    const leader = getUniqueHighestInfluencePlayer(allPlayers);
    return leader !== null && leader.id === player.id;
}
