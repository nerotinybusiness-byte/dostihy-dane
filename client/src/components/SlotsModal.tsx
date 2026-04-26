import React, { useState, useEffect, useRef } from 'react';
import { SlotsState, SlotSymbol } from '@dostihy-dane/shared';
import './SlotsModal.css';

// Symbol display mapping (1920s vintage style symbols)
const SYMBOL_DISPLAY: Record<SlotSymbol, string> = {
    'SEVEN': '7',
    'BAR': 'BAR',
    'CHERRY': '🍒',
    'BELL': '🔔',
    'LEMON': '🍋',
    'STAR': '⭐',
};

const SYMBOL_CLASS: Record<SlotSymbol, string> = {
    'SEVEN': 'symbol-seven',
    'BAR': 'symbol-bar',
    'CHERRY': 'symbol-cherry',
    'BELL': 'symbol-bell',
    'LEMON': 'symbol-lemon',
    'STAR': 'symbol-star',
};

interface SlotsModalProps {
    state: SlotsState;
    playerId: string;
    playerCash: number;
    onStart: (bet: number) => void;
    onSpin: () => void;
    onDecline: () => void;
}

export const SlotsModal: React.FC<SlotsModalProps> = ({
    state,
    playerId,
    playerCash,
    onStart,
    onSpin,
    onDecline,
}) => {
    const [bet, setBet] = useState(state.minBet);
    const [isSpinning, setIsSpinning] = useState(false);
    const [displayReels, setDisplayReels] = useState<[SlotSymbol, SlotSymbol, SlotSymbol]>(state.reels);
    const hasSpunRef = useRef(false);
    const onSpinRef = useRef(onSpin);

    // Keep ref up to date
    useEffect(() => {
        onSpinRef.current = onSpin;
    }, [onSpin]);

    const isMyTurn = state.playerId === playerId;

    // Update display reels when state changes
    useEffect(() => {
        if (state.phase === 'RESULT') {
            setIsSpinning(false);
            setDisplayReels(state.reels);
            hasSpunRef.current = false; // Reset for next game
        }
    }, [state.phase, state.reels]);

    // Spinning animation - trigger spin only once
    useEffect(() => {
        if (state.phase === 'SPINNING' && !hasSpunRef.current) {
            setIsSpinning(true);
            hasSpunRef.current = true;
            // Trigger actual spin after brief animation start
            const timer = setTimeout(() => {
                onSpinRef.current();
            }, 500);
            return () => clearTimeout(timer);
        }
    }, [state.phase]);

    const handleBetChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setBet(Number(e.target.value));
    };

    const handleStart = () => {
        if (bet >= state.minBet && bet <= state.maxBet && bet <= playerCash) {
            onStart(bet);
        }
    };

    const getResultText = () => {
        if (!state.result) return '';
        switch (state.result) {
            case 'JACKPOT': return '🎉 JACKPOT! 🎉';
            case 'TRIPLE_BAR': return '🍫 TRIPLE BAR! 🍫';
            case 'TRIPLE_CHERRY': return '🍒 TRIPLE CHERRY! 🍒';
            case 'TRIPLE_BELL': return '🔔 TRIPLE BELL! 🔔';
            case 'TRIPLE_LEMON': return '🍋 TRIPLE LEMON! 🍋';
            case 'ANY_TRIPLE': return '⭐ TRIPLE! ⭐';
            case 'TWO_SEVENS': return '7️⃣ TWO SEVENS! 7️⃣';
            case 'TWO_CHERRIES': return '🍒 TWO CHERRIES 🍒';
            default: return 'Smůla...';
        }
    };

    return (
        <div className="slots-modal-overlay">
            <div className="slots-modal vintage-machine">
                {/* Ornate top decoration */}
                <div className="machine-top">
                    <div className="machine-title">SLOT MACHINE</div>
                    <div className="machine-subtitle">Fortune Awaits</div>
                </div>

                {/* Main display with reels */}
                <div className="machine-body">
                    <div className="reels-window">
                        <div className="reels-container">
                            {[0, 1, 2].map((i) => (
                                <div
                                    key={i}
                                    className={`reel ${isSpinning ? 'spinning' : ''} ${SYMBOL_CLASS[displayReels[i]]}`}
                                    style={{ animationDelay: `${i * 0.1}s` }}
                                >
                                    <div className="reel-symbol">
                                        {SYMBOL_DISPLAY[displayReels[i]]}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {/* Vintage window frame overlay */}
                        <div className="window-frame"></div>
                    </div>

                    {/* Result display */}
                    {state.phase === 'RESULT' && (
                        <div className={`result-display ${state.payout > 0 ? 'win' : 'lose'}`}>
                            <div className="result-text">{getResultText()}</div>
                            {state.payout > 0 && (
                                <div className="payout-amount">+${state.payout}</div>
                            )}
                        </div>
                    )}
                </div>

                {/* Controls section */}
                <div className="machine-controls">
                    {state.phase === 'BETTING' && (
                        !isMyTurn ? (
                            <div className="center-text" style={{ padding: '20px', color: '#ffd700', textShadow: '0 0 5px #ff0000' }}>
                                Hráč se rozhoduje...
                            </div>
                        ) : isMyTurn && (
                            <>
                                <div className="spins-remaining">
                                    Zbývá pokusů: <strong>{state.spinsLeft ?? 3}</strong>
                                </div>

                                <div className="bet-section">
                                    <label className="bet-label">SÁZKA</label>
                                    <input
                                        type="range"
                                        min={state.minBet}
                                        max={Math.min(state.maxBet, playerCash)}
                                        value={bet}
                                        onChange={handleBetChange}
                                        className="bet-slider"
                                    />
                                    <div className="bet-display">${bet}</div>
                                </div>

                                <div className="button-row">
                                    <button
                                        className="btn-vintage btn-pull"
                                        onClick={handleStart}
                                        disabled={bet > playerCash}
                                    >
                                        TÁHNI PÁKU!
                                    </button>
                                    <button
                                        className="btn-vintage btn-decline"
                                        onClick={onDecline}
                                    >
                                        Odejít
                                    </button>
                                </div>
                            </>
                        )
                    )}

                    {state.phase === 'SPINNING' && (
                        <div className="spinning-text">
                            <span className="spinning-dots">Točí se...</span>
                        </div>
                    )}

                    {state.phase === 'RESULT' && isMyTurn && (
                        <div className="result-controls">
                            <div className="spins-remaining-result">
                                Zbývá pokusů: <strong>{state.spinsLeft}</strong>
                            </div>
                            {state.spinsLeft > 0 ? (
                                <div style={{ display: 'flex', gap: '10px' }}>
                                    <button
                                        className="btn-vintage btn-close"
                                        onClick={handleStart} // Re-use bet and spin again
                                    >
                                        Zatočit znovu!
                                    </button>
                                    <button
                                        className="btn-vintage btn-decline"
                                        onClick={onDecline}
                                    >
                                        Ukončit
                                    </button>
                                </div>
                            ) : (
                                <button
                                    className="btn-vintage btn-decline"
                                    onClick={onDecline}
                                >
                                    Konec hry
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Decorative lever */}
                <div className="machine-lever">
                    <div className={`lever-arm ${isSpinning ? 'pulled' : ''}`}>
                        <div className="lever-ball"></div>
                    </div>
                </div>

                {/* Info display */}
                <div className="machine-info">
                    <div className="payout-table">
                        <div className="payout-row jackpot">
                            <span>7-7-7</span>
                            <span>10x</span>
                            <span className="prob">(0.01%)</span>
                        </div>
                        <div className="payout-row">
                            <span>BAR-BAR-BAR</span>
                            <span>5x</span>
                            <span className="prob">(0.1%)</span>
                        </div>
                        <div className="payout-row">
                            <span>🍒🍒🍒</span>
                            <span>3x</span>
                            <span className="prob">(0.8%)</span>
                        </div>
                        <div className="payout-row">
                            <span>🔔🔔🔔</span>
                            <span>3x</span>
                            <span className="prob">(0.8%)</span>
                        </div>
                        <div className="payout-row">
                            <span>🍋🍋🍋</span>
                            <span>2x</span>
                            <span className="prob">(1.6%)</span>
                        </div>
                        <div className="payout-row">
                            <span>⭐⭐⭐</span>
                            <span>1.5x</span>
                            <span className="prob">(0.8%)</span>
                        </div>
                        <div className="payout-row">
                            <span>7-7-X</span>
                            <span>1.5x</span>
                            <span className="prob">(0.7%)</span>
                        </div>
                        <div className="payout-row">
                            <span>🍒🍒-X</span>
                            <span>1x</span>
                            <span className="prob">(3.2%)</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
