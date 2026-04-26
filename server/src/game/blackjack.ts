// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Blackjack Game Logic
// ============================================

import {
    BlackjackCard,
    BlackjackCardSuit,
    BlackjackCardRank,
    BlackjackState,
    BlackjackResult
} from '@dostihy-dane/shared';
import { SeededRNG } from './rng';

// ============================================
// CARD CONSTANTS
// ============================================

const SUITS: BlackjackCardSuit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: BlackjackCardRank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

// ============================================
// DECK FUNCTIONS
// ============================================

/**
 * Create a standard 52-card deck
 */
export function createDeck(): BlackjackCard[] {
    const deck: BlackjackCard[] = [];
    for (const suit of SUITS) {
        for (const rank of RANKS) {
            deck.push({ suit, rank });
        }
    }
    return deck;
}

/**
 * Shuffle the deck using Fisher-Yates algorithm with seeded RNG
 */
export function shuffleDeck(deck: BlackjackCard[], rng: SeededRNG): BlackjackCard[] {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

/**
 * Deal a card from the deck
 */
export function dealCard(deck: BlackjackCard[]): BlackjackCard | undefined {
    return deck.pop();
}

// ============================================
// HAND VALUE CALCULATION
// ============================================

/**
 * Get the numeric value of a single card
 */
export function getCardValue(card: BlackjackCard): number {
    if (card.rank === 'A') return 11; // Ace starts as 11
    if (['J', 'Q', 'K'].includes(card.rank)) return 10;
    return parseInt(card.rank, 10);
}

/**
 * Calculate the total value of a hand
 * Automatically adjusts Aces from 11 to 1 to avoid bust
 */
export function calculateHandTotal(cards: BlackjackCard[]): number {
    let total = 0;
    let aces = 0;

    for (const card of cards) {
        const value = getCardValue(card);
        total += value;
        if (card.rank === 'A') aces++;
    }

    // Reduce aces from 11 to 1 if we're over 21
    while (total > 21 && aces > 0) {
        total -= 10;
        aces--;
    }

    return total;
}

/**
 * Check if a hand is a natural blackjack (21 with 2 cards)
 */
export function isBlackjack(cards: BlackjackCard[]): boolean {
    return cards.length === 2 && calculateHandTotal(cards) === 21;
}

/**
 * Check if a hand is busted (over 21)
 */
export function isBust(cards: BlackjackCard[]): boolean {
    return calculateHandTotal(cards) > 21;
}

// ============================================
// DEALER AI
// ============================================

/**
 * Dealer plays according to standard rules: hit until 17+
 */
export function dealerPlay(
    dealerCards: BlackjackCard[],
    deck: BlackjackCard[]
): BlackjackCard[] {
    const result = [...dealerCards];

    while (calculateHandTotal(result) < 17) {
        const card = dealCard(deck);
        if (!card) break; // No more cards
        result.push(card);
    }

    return result;
}

// ============================================
// GAME RESULT DETERMINATION
// ============================================

/**
 * Determine the result of the game
 */
export function determineResult(
    playerCards: BlackjackCard[],
    dealerCards: BlackjackCard[]
): BlackjackResult {
    const playerTotal = calculateHandTotal(playerCards);
    const dealerTotal = calculateHandTotal(dealerCards);
    const playerBJ = isBlackjack(playerCards);
    const dealerBJ = isBlackjack(dealerCards);

    // Player busted
    if (playerTotal > 21) return 'BUST';

    // Blackjack cases
    if (playerBJ && dealerBJ) return 'PUSH'; // Both have blackjack
    if (playerBJ) return 'BLACKJACK'; // Player has blackjack

    // Dealer busted
    if (dealerTotal > 21) return 'WIN';

    // Compare totals
    if (playerTotal > dealerTotal) return 'WIN';
    if (playerTotal < dealerTotal) return 'LOSE';

    return 'PUSH'; // Tie
}

/**
 * Calculate payout based on result
 * @param bet The original bet amount
 * @param result The game result
 * @returns The payout amount (0 if lost, bet if push, 2x if win, 2.5x if blackjack)
 */
export function calculatePayout(bet: number, result: BlackjackResult): number {
    switch (result) {
        case 'BLACKJACK':
            return Math.floor(bet * 2.5);
        case 'WIN':
            return bet * 2;
        case 'PUSH':
            return bet; // Return original bet
        case 'LOSE':
        case 'BUST':
        default:
            return 0;
    }
}

// ============================================
// GAME STATE CREATION
// ============================================

/**
 * Create initial blackjack game state
 */
export function createBlackjackState(
    playerId: string,
    playerCash: number,
    minBetPercent: number,
    maxBetPercent: number
): BlackjackState {
    const minBet = Math.floor(playerCash * minBetPercent / 100);
    const maxBet = Math.floor(playerCash * maxBetPercent / 100);

    return {
        active: true,
        playerId,
        bet: 0,
        minBet: Math.max(minBet, 1), // At least 1
        maxBet,
        playerCards: [],
        dealerCards: [],
        dealerHidden: true,
        playerTotal: 0,
        dealerTotal: 0,
        phase: 'BETTING',
        result: null,
        payout: 0,
    };
}

/**
 * Start a new blackjack round after bet is placed
 */
export function startBlackjackRound(
    state: BlackjackState,
    bet: number,
    rng: SeededRNG
): BlackjackState {
    const deck = shuffleDeck(createDeck(), rng);

    // Deal initial cards
    const playerCards: BlackjackCard[] = [];
    const dealerCards: BlackjackCard[] = [];

    playerCards.push(dealCard(deck)!);
    dealerCards.push(dealCard(deck)!);
    playerCards.push(dealCard(deck)!);
    dealerCards.push(dealCard(deck)!);

    const playerTotal = calculateHandTotal(playerCards);

    // Check for immediate blackjack
    if (isBlackjack(playerCards)) {
        const dealerTotal = calculateHandTotal(dealerCards);
        const result = determineResult(playerCards, dealerCards);
        const payout = calculatePayout(bet, result);

        return {
            ...state,
            bet,
            playerCards,
            dealerCards,
            dealerHidden: false, // Reveal dealer's hidden card
            playerTotal,
            dealerTotal,
            phase: 'RESULT',
            result,
            payout,
        };
    }

    return {
        ...state,
        bet,
        playerCards,
        dealerCards,
        dealerHidden: true,
        playerTotal,
        dealerTotal: getCardValue(dealerCards[1]), // Only visible card
        phase: 'PLAYER_TURN',
        result: null,
        payout: 0,
    };
}

/**
 * Player hits (takes another card)
 */
export function playerHit(
    state: BlackjackState,
    rng: SeededRNG
): BlackjackState {
    if (state.phase !== 'PLAYER_TURN') return state;

    // Create a new deck and remove cards already in play
    let deck = shuffleDeck(createDeck(), rng);
    const cardsInPlay = [...state.playerCards, ...state.dealerCards];
    deck = deck.filter(c => !cardsInPlay.some(cp => cp.suit === c.suit && cp.rank === c.rank));

    const newCard = dealCard(deck);
    if (!newCard) return state;

    const playerCards = [...state.playerCards, newCard];
    const playerTotal = calculateHandTotal(playerCards);

    // Check for bust
    if (playerTotal > 21) {
        return {
            ...state,
            playerCards,
            playerTotal,
            dealerHidden: false,
            dealerTotal: calculateHandTotal(state.dealerCards),
            phase: 'RESULT',
            result: 'BUST',
            payout: 0,
        };
    }

    return {
        ...state,
        playerCards,
        playerTotal,
    };
}

/**
 * Player stands (dealer's turn)
 */
export function playerStand(
    state: BlackjackState,
    rng: SeededRNG
): BlackjackState {
    if (state.phase !== 'PLAYER_TURN') return state;

    // Create remaining deck
    let deck = shuffleDeck(createDeck(), rng);
    const cardsInPlay = [...state.playerCards, ...state.dealerCards];
    deck = deck.filter(c => !cardsInPlay.some(cp => cp.suit === c.suit && cp.rank === c.rank));

    // Dealer plays
    const dealerCards = dealerPlay(state.dealerCards, deck);
    const dealerTotal = calculateHandTotal(dealerCards);

    // Determine result
    const result = determineResult(state.playerCards, dealerCards);
    const payout = calculatePayout(state.bet, result);

    return {
        ...state,
        dealerCards,
        dealerHidden: false,
        dealerTotal,
        phase: 'RESULT',
        result,
        payout,
    };
}

/**
 * Get card display string (e.g., "A♥", "10♠")
 */
export function getCardDisplay(card: BlackjackCard): string {
    const suitSymbols: Record<BlackjackCardSuit, string> = {
        hearts: '♥',
        diamonds: '♦',
        clubs: '♣',
        spades: '♠',
    };
    return `${card.rank}${suitSymbols[card.suit]}`;
}

/**
 * Get color for card suit (red or black)
 */
export function getSuitColor(suit: BlackjackCardSuit): 'red' | 'black' {
    return suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
}
