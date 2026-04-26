// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Blackjack Modal Component with Animations
// ============================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BlackjackState, BlackjackCard } from '@dostihy-dane/shared';
import './BlackjackModal.css';

interface BlackjackModalProps {
    state: BlackjackState;
    playerCash: number;
    onStart: (bet: number) => void;
    onHit: () => void;
    onStand: () => void;
    onDecline: () => void;
    isSpectating?: boolean;
}

// Animation timing constants (ms)
// ... (start context)

// ...


// Animation timing constants (ms)
const CARD_DEAL_DELAY = 400;
const DEALER_REVEAL_DELAY = 800; // Increased for better visibility
const RESULT_SHOW_DELAY = 600;

// Helper: Calculate total value locally for animation sync
const getCardValue = (card: BlackjackCard): number => {
    if (['J', 'Q', 'K'].includes(card.rank)) return 10;
    if (card.rank === 'A') return 11;
    return parseInt(card.rank, 10);
};

const calculateLocalTotal = (cards: BlackjackCard[]): number => {
    let total = 0;
    let aces = 0;
    cards.forEach(card => {
        const val = getCardValue(card);
        total += val;
        if (card.rank === 'A') aces++;
    });
    while (total > 21 && aces > 0) {
        total -= 10;
        aces--;
    }
    return total;
};

// Card display component with animation
const Card: React.FC<{
    card: BlackjackCard;
    hidden?: boolean;
}> = ({ card, hidden }) => {
    if (hidden) {
        return <div className="bj-card bj-card-hidden bj-card-deal">?</div>;
    }

    const suitSymbols: Record<string, string> = {
        hearts: '♥',
        diamonds: '♦',
        clubs: '♣',
        spades: '♠',
    };

    const isRed = card.suit === 'hearts' || card.suit === 'diamonds';

    return (
        <div className={`bj-card ${isRed ? 'bj-card-red' : 'bj-card-black'} bj-card-deal`}>
            <span className="bj-card-rank">{card.rank}</span>
            <span className="bj-card-suit">{suitSymbols[card.suit]}</span>
        </div>
    );
};

// Animated Hand component
const AnimatedHand: React.FC<{
    cards: BlackjackCard[];
    label: string;
    hideFirst?: boolean;
    dealerHidden?: boolean;
    visibleCount: number;
}> = ({ cards, label, hideFirst, dealerHidden, visibleCount }) => {
    const visibleCards = cards.slice(0, visibleCount);
    const currentTotal = calculateLocalTotal(visibleCards);
    const displayTotal = dealerHidden ? '??' : currentTotal;

    return (
        <div className="bj-hand">
            <div className="bj-hand-label">
                {label}: <span className="bj-hand-total">{displayTotal}</span>
            </div>
            <div className="bj-cards">
                {visibleCards.map((card, index) => (
                    <Card
                        key={`${card.suit}-${card.rank}-${index}`}
                        card={card}
                        hidden={hideFirst && index === 0}
                    />
                ))}
            </div>
        </div>
    );
};

export const BlackjackModal: React.FC<BlackjackModalProps> = ({
    state,
    playerCash,
    onStart,
    onHit,
    onStand,
    onDecline,
    isSpectating = false,
}) => {
    const [bet, setBet] = useState(state.minBet);

    // Animation states
    const [visiblePlayerCards, setVisiblePlayerCards] = useState(
        state.phase === 'BETTING' ? 0 : state.playerCards.length
    );
    const [visibleDealerCards, setVisibleDealerCards] = useState(
        state.phase === 'BETTING' ? 0 :
            (state.phase === 'RESULT' ? 2 : state.dealerCards.length)
    );
    const [showDealerHidden, setShowDealerHidden] = useState(true);
    const [showResult, setShowResult] = useState(false);
    const [canClose, setCanClose] = useState(false);
    const [isAnimating, setIsAnimating] = useState(false);

    const prevPhaseRef = useRef(state.phase);
    const prevPlayerCardsRef = useRef(state.playerCards.length);
    const timeoutsRef = useRef<number[]>([]);

    const addTimeout = (cb: () => void, delay: number) => {
        const id = window.setTimeout(cb, delay);
        timeoutsRef.current.push(id);
        return id;
    };

    useEffect(() => {
        return () => {
            timeoutsRef.current.forEach(window.clearTimeout);
        };
    }, []);

    // Update bet when min/max changes
    useEffect(() => {
        setBet(Math.max(state.minBet, Math.min(bet, state.maxBet)));
    }, [state.minBet, state.maxBet]);

    // Handle initial deal animation
    useEffect(() => {
        // If transitioning from BETTING to PLAYER_TURN (New Game)
        if (state.phase === 'PLAYER_TURN' && prevPhaseRef.current === 'BETTING') {
            setIsAnimating(true);
            setVisiblePlayerCards(0);
            setVisibleDealerCards(0);
            setShowDealerHidden(true);
            setShowResult(false);
            setCanClose(false);

            // Deal cards one by one: P1, D1, P2, D2
            const dealSequence = [
                { type: 'player', delay: CARD_DEAL_DELAY },
                { type: 'dealer', delay: CARD_DEAL_DELAY * 2 },
                { type: 'player', delay: CARD_DEAL_DELAY * 3 },
                { type: 'dealer', delay: CARD_DEAL_DELAY * 4 },
            ];

            dealSequence.forEach(({ type, delay }) => {
                addTimeout(() => {
                    if (type === 'player') {
                        setVisiblePlayerCards(prev => Math.min(prev + 1, state.playerCards.length));
                    } else {
                        setVisibleDealerCards(prev => Math.min(prev + 1, state.dealerCards.length));
                    }
                }, delay);
            });

            // Finish dealing animation
            addTimeout(() => {
                setIsAnimating(false);
            }, CARD_DEAL_DELAY * 5);
        } else if (state.phase === 'BETTING') {
            // Reset for next game
            setVisiblePlayerCards(0);
            setVisibleDealerCards(0);
            setShowDealerHidden(true);
            setShowResult(false);
            setCanClose(false);
            setIsAnimating(false);
        }

        prevPhaseRef.current = state.phase;
    }, [state.phase, state.playerCards.length, state.dealerCards.length]);

    // Handle HIT animation changes
    useEffect(() => {
        const diff = state.playerCards.length - prevPlayerCardsRef.current;

        // If cards increased by 1 (Hit) - show new card immediately to animate it in
        // This handles both normal hits and the final bust card (which switches phase to RESULT)
        if (diff === 1) {
            setVisiblePlayerCards(state.playerCards.length);

            // Briefly disable buttons
            setIsAnimating(true);
            addTimeout(() => {
                setIsAnimating(false);
            }, CARD_DEAL_DELAY);
        }
        prevPlayerCardsRef.current = state.playerCards.length;
    }, [state.playerCards.length]);

    // Handle RESULT phase animation
    useEffect(() => {
        if (state.phase === 'RESULT' && state.result) {
            setIsAnimating(true);

            // If we just arrived in result phase (and not just refreshing)
            if (!showResult) {
                // Initial state: Dealer has 2 cards, one hidden
                setVisibleDealerCards(2);

                // Sequence:
                // 1. Reveal hole card
                addTimeout(() => {
                    setShowDealerHidden(false);
                }, DEALER_REVEAL_DELAY);

                // 2. Deal any additional cards sequentially
                const totalCards = state.dealerCards.length;
                if (totalCards > 2) {
                    const startDelay = DEALER_REVEAL_DELAY + 500;

                    state.dealerCards.slice(2).forEach((_, index) => {
                        addTimeout(() => {
                            setVisibleDealerCards(prev => prev + 1);
                        }, startDelay + (index * CARD_DEAL_DELAY));
                    });
                }

                // 3. Show result and Enable close immediately
                const totalAnimationTime = DEALER_REVEAL_DELAY + 500 + (Math.max(0, totalCards - 2) * CARD_DEAL_DELAY);

                addTimeout(() => {
                    setShowResult(true);
                    setCanClose(true);
                    setIsAnimating(false);
                }, totalAnimationTime + RESULT_SHOW_DELAY);
            } else {
                // If refreshed in result state
                setVisibleDealerCards(state.dealerCards.length);
                setShowDealerHidden(false);
                setShowResult(true);
                setCanClose(true);
                setIsAnimating(false);
            }
        }
    }, [state.phase, state.result, state.dealerCards.length]);

    const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const value = parseInt(e.target.value, 10);
        setBet(value);
    }, []);

    const handleStart = useCallback(() => {
        onStart(bet);
    }, [bet, onStart]);

    const handleClose = useCallback(() => {
        onDecline();
    }, [onDecline]);

    const betPercentage = playerCash > 0 ? Math.round((bet / playerCash) * 100) : 0;

    // Determine if this is a VIP game
    const isVip = state.minBet > 0.15 * playerCash; // Heuristic: >15% min bet implies 20% tier

    return (
        <div className="bj-modal-overlay">
            <div className={`bj-modal ${isVip ? 'vip' : ''}`}>
                <div className="bj-modal-header">
                    <h2>{isVip ? '🎰 VIP SALÓNEK 🎰' : '🎰 KASINO ROYAL 🎰'}</h2>
                    <p className="bj-subtitle">Blackjack {isSpectating ? '(Sledujete)' : ''}</p>
                </div>

                <div className="bj-modal-content">
                    {state.phase === 'BETTING' && (
                        <div className="bj-betting">
                            {isSpectating ? (
                                <div className="bj-waiting">
                                    <p>Hráč momentálně sází...</p>
                                    <div className="loading-spinner"></div>
                                </div>
                            ) : (
                                <>
                                    <div className="bj-bet-info">
                                        <span>Vaše sázka:</span>
                                        <span className="bj-bet-amount">${bet.toLocaleString()}</span>
                                        <span className="bj-bet-percent">({betPercentage}%)</span>
                                    </div>

                                    <div className="bj-slider-container">
                                        <span className="bj-slider-label">${state.minBet}</span>
                                        <input
                                            type="range"
                                            min={state.minBet}
                                            max={state.maxBet}
                                            value={bet}
                                            onChange={handleSliderChange}
                                            className="bj-slider"
                                        />
                                        <span className="bj-slider-label">${state.maxBet}</span>
                                    </div>

                                    <div className="bj-bet-presets">
                                        <button onClick={() => setBet(Math.floor(playerCash * 0.1))} className="bj-preset">10%</button>
                                        <button onClick={() => setBet(Math.floor(playerCash * 0.25))} className="bj-preset">25%</button>
                                        <button onClick={() => setBet(Math.floor(playerCash * 0.5))} className="bj-preset">50%</button>
                                        <button onClick={() => setBet(state.maxBet)} className="bj-preset">MAX</button>
                                    </div>

                                    <div className="bj-actions">
                                        <button onClick={onDecline} className="bj-btn bj-btn-decline">
                                            ❌ Odmítnout
                                        </button>
                                        <button onClick={handleStart} className="bj-btn bj-btn-start">
                                            🎰 Hrát!
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {(state.phase === 'PLAYER_TURN' || state.phase === 'RESULT') && (
                        <div className="bj-game">
                            <div className="bj-table">
                                <AnimatedHand
                                    cards={state.dealerCards}
                                    label="DEALER"
                                    hideFirst={showDealerHidden}
                                    dealerHidden={showDealerHidden}
                                    visibleCount={visibleDealerCards}
                                />
                                <div className="bj-divider">VS</div>
                                <AnimatedHand
                                    cards={state.playerCards}
                                    label={isSpectating ? "HRÁČ" : "VY"}
                                    visibleCount={visiblePlayerCards}
                                />
                            </div>

                            <div className="bj-bet-display">
                                Sázka: <span className="bj-bet-value">${state.bet.toLocaleString()}</span>
                            </div>

                            {state.phase === 'PLAYER_TURN' && !isAnimating && !isSpectating && (
                                <div className="bj-actions">
                                    <button onClick={onHit} className="bj-btn bj-btn-hit">
                                        🃏 HIT
                                    </button>
                                    <button onClick={onStand} className="bj-btn bj-btn-stand">
                                        ✋ STAND
                                    </button>
                                </div>
                            )}

                            {state.phase === 'RESULT' && showResult && state.result && (
                                <div className={`bj-result bj-result-${state.result.toLowerCase()} bj-result-animate`}>
                                    <div className="bj-result-text">
                                        {state.result === 'BLACKJACK' && '🎉 BLACKJACK!'}
                                        {state.result === 'WIN' && '✅ VÝHRA!'}
                                        {state.result === 'PUSH' && '🤝 REMÍZA'}
                                        {state.result === 'LOSE' && '❌ PROHRA'}
                                        {state.result === 'BUST' && '💥 PŘETAŽENO!'}
                                    </div>
                                    <div className="bj-payout">
                                        {state.payout > 0
                                            ? `Výplata: +$${state.payout.toLocaleString()}`
                                            : `Ztráta: -$${state.bet.toLocaleString()}`
                                        }
                                    </div>
                                    {canClose && !isSpectating && (
                                        <button onClick={handleClose} className="bj-btn bj-btn-close">
                                            ✓ Pokračovat
                                        </button>
                                    )}
                                    {canClose && isSpectating && (
                                        <div className="bj-waiting-text" style={{ marginTop: '10px' }}>
                                            Čekání na hráče...
                                        </div>
                                    )}
                                </div>
                            )}

                            {state.phase === 'RESULT' && !showResult && (
                                <div className="bj-waiting">
                                    <span className="bj-waiting-text">Dealer hraje...</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default BlackjackModal;
