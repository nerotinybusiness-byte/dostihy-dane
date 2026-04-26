// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Seeded Random Number Generator
// ============================================

export class SeededRNG {
    private seed: number;

    constructor(seed: string) {
        // Convert string seed to number using simple hash
        this.seed = this.hashString(seed);
    }

    private hashString(str: string): number {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32bit integer
        }
        return Math.abs(hash) || 1;
    }

    // Mulberry32 PRNG
    next(): number {
        this.seed += 0x6D2B79F5;
        let t = this.seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // Roll a die (1 to sides)
    rollDie(sides: number = 6): number {
        return Math.floor(this.next() * sides) + 1;
    }

    // Roll 2d6
    roll2d6(): { dice1: number; dice2: number; total: number; doubles: boolean } {
        const dice1 = this.rollDie(6);
        const dice2 = this.rollDie(6);
        return {
            dice1,
            dice2,
            total: dice1 + dice2,
            doubles: dice1 === dice2,
        };
    }

    // Shuffle array
    shuffle<T>(array: T[]): T[] {
        const result = [...array];
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(this.next() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    // Random integer in range [min, max] inclusive
    randomInt(min: number, max: number): number {
        return Math.floor(this.next() * (max - min + 1)) + min;
    }

    // Random element from array
    randomElement<T>(array: T[]): T {
        return array[Math.floor(this.next() * array.length)];
    }
}

export function generateSeed(): string {
    return Date.now().toString(36) + Math.random().toString(36).substring(2);
}
