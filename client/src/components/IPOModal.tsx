// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// IPO Modal Component
// ============================================

import React, { useState, useEffect } from 'react';
import { useGameStore, useCurrentPlayer } from '../store/gameStore';
import { socketClient } from '../socket';
import { formatMoney } from '@dostihy-dane/shared';
import './IPOModal.css';

export const IPOModal: React.FC = () => {
    const { game, ipoTotalPledged } = useGameStore();
    const player = useCurrentPlayer();
    const [bidAmount, setBidAmount] = useState<number>(0);
    const [timeLeft, setTimeLeft] = useState<number>(30);
    const [hasBid, setHasBid] = useState(false);

    const ipo = game?.ipoState;

    // Timer logic
    useEffect(() => {
        if (!ipo) return;

        const interval = setInterval(() => {
            const now = Date.now();
            const remaining = Math.max(0, Math.ceil((ipo.endTime - now) / 1000));
            setTimeLeft(remaining);

            if (remaining <= 0) {
                clearInterval(interval);
            }
        }, 100);

        return () => clearInterval(interval);
    }, [ipo?.endTime]);

    // Set default reasonable bid
    useEffect(() => {
        if (ipo && player && !hasBid && bidAmount === 0) {
            // Default ~10% of cash or 10 shares
            setBidAmount(Math.min(player.cash, ipo.basePrice * 10));
        }
    }, [ipo?.id]);

    if (!ipo || !player) return null;

    const maxBid = player.cash;
    const hypeRatio = ipo.targetRaise > 0 ? ipoTotalPledged / ipo.targetRaise : 0;
    // Scale for bar: 1.0 is middle (50%). 2.0 is full (100%).
    // formula: width% = (ratio / 2) * 100
    const hypePercentage = Math.min(100, (hypeRatio / 2) * 100);

    const handleBid = () => {
        socketClient.bidIPO(bidAmount);
        setHasBid(true);
    };

    const projectedShares = Math.floor(bidAmount / ipo.basePrice);

    return (
        <div className="ipo-modal-overlay">
            <div className="ipo-modal-content">
                <div className="ipo-timer">
                    ⏱️ 00:{timeLeft.toString().padStart(2, '0')}
                </div>

                <div className="ipo-header">
                    <h2 className="ipo-title">⚠️ IPO PŘÍLEŽITOST ⚠️</h2>
                    <div className="ipo-subtitle">Vstup nové firmy na burzu</div>
                </div>

                <div className="ipo-details">
                    <div className="ipo-company-desc">
                        <strong style={{ fontSize: '1.3rem', color: '#fff' }}>{ipo.companyName}</strong>
                        <br />
                        <span style={{ opacity: 0.8 }}>{ipo.description}</span>
                    </div>

                    <div className="ipo-stats-grid">
                        <div className="ipo-stat">
                            <span className="stat-label">Startovací Cena</span>
                            <span className="stat-value highlight-gold">{formatMoney(ipo.basePrice)}</span>
                        </div>
                        <div className="ipo-stat">
                            <span className="stat-label">Cíl</span>
                            <span className="stat-value">{formatMoney(ipo.targetRaise)}</span>
                        </div>
                        <div className="ipo-stat">
                            <span className="stat-label">Upsáno</span>
                            <span className="stat-value highlight-green">{formatMoney(ipoTotalPledged)}</span>
                        </div>
                        <div className="ipo-stat">
                            <span className="stat-label">Tvůj zůstatek</span>
                            <span className={`stat-value ${player.cash < ipo.basePrice ? 'text-danger' : ''}`}>
                                {formatMoney(player.cash)}
                            </span>
                        </div>
                    </div>

                    <div className="ipo-hype-meter-container">
                        <div className="hype-label">
                            <span>Hype Meter</span>
                            <span>{hypeRatio.toFixed(2)}x</span>
                        </div>
                        <div className="hype-bar-bg" title="1.0x = Cíl splněn">
                            <div className="hype-bar-fill" style={{ width: `${hypePercentage}%` }}></div>
                            <div className="hype-marker marker-100" style={{ left: '50%', height: '100%', top: 0, position: 'absolute', background: 'white', width: '2px', opacity: 0.6 }}></div>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#7f8c8d', textAlign: 'center', marginTop: '2px' }}>
                            {hypeRatio > 1.0 ? 'Přeupsáno (Cena poroste)' : 'Podupsáno (Cena klesne)'}
                        </div>
                    </div>
                </div>

                <div className="ipo-bidding-section">
                    <div className="bid-controls">
                        <label className="stat-label" style={{ textAlign: 'center' }}>Tvá investice</label>
                        <input
                            type="range"
                            min="0"
                            max={maxBid}
                            step={ipo.basePrice}
                            value={bidAmount}
                            onChange={(e) => {
                                setBidAmount(parseInt(e.target.value));
                                setHasBid(false);
                            }}
                            className="bid-slider"
                        />
                        <div className="bid-input-display">{formatMoney(bidAmount)}</div>
                        <div className="bid-info">≈ {projectedShares} ks (při startovací ceně)</div>
                    </div>

                    <button
                        className="btn-bid"
                        onClick={handleBid}
                        disabled={bidAmount <= 0 || bidAmount > maxBid}
                    >
                        {hasBid ? 'Upravit investici' : 'Investovat'}
                    </button>
                    {hasBid && <div style={{ textAlign: 'center', color: '#2ecc71', fontSize: '0.8rem' }}>✓ Odesláno</div>}
                </div>
            </div>
        </div>
    );
};
