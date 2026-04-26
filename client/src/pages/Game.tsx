// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Game Page
// ============================================


import { useState, useEffect } from 'react';
import { useGameStore, useCurrentPlayer, useIsMyTurn, useCurrentTurnPlayer } from '../store/gameStore';
import { socketClient } from '../socket';
import { BOARD_FIELDS, formatMoney, calculateSharePrice, LogEntry, BANK, EVENT_DECK, INFLUENCE, isHighestInfluencePlayer } from '@dostihy-dane/shared';
import { BlackjackModal } from '../components/BlackjackModal';
import { SlotsModal } from '../components/SlotsModal';
import { EventChoiceModal } from '../components/EventChoiceModal';
import { IPOModal } from '../components/IPOModal';
import './Game.css';


export default function Game() {
    const { game, playerId, diceResult, isRolling, toasts, removeToast, activeEventDetails, setActiveEventDetails } = useGameStore();
    const currentPlayer = useCurrentPlayer();
    const isMyTurn = useIsMyTurn();
    const turnPlayer = useCurrentTurnPlayer();
    const [purchaseAmount, setPurchaseAmount] = useState(1);
    const [showBankLoan, setShowBankLoan] = useState(false);
    const [loanAmount, setLoanAmount] = useState(BANK.LOAN_AMOUNT);
    const [showRepayLoan, setShowRepayLoan] = useState(false);
    const [repayAmount, setRepayAmount] = useState(100);
    const [skippedPurchase, setSkippedPurchase] = useState(false);

    // Admin mode state
    const [adminDie1, setAdminDie1] = useState(1);
    const [adminDie2, setAdminDie2] = useState(1);
    const [showAdminPanel, setShowAdminPanel] = useState(false);
    const [showFinancialLog, setShowFinancialLog] = useState(false);
    const [activeCompanyMenu, setActiveCompanyMenu] = useState<string | null>(null);

    // Teleport modal state
    const [showTeleportModal, setShowTeleportModal] = useState(false);
    const [teleportTarget, setTeleportTarget] = useState<string | null>(null);
    const [teleportField, setTeleportField] = useState<number>(8);

    // Keyboard shortcut for admin panel (Ctrl+Shift+A)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'A') {
                setShowAdminPanel(prev => !prev);
                e.preventDefault();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Reset skipped purchase when landing changes
    useEffect(() => {
        setSkippedPurchase(false);
    }, [game?.landedCompanyId, currentPlayer?.position]);

    if (!game || !currentPlayer) {
        return <div className="game loading">Načítání...</div>;
    }

    const currentField = BOARD_FIELDS[currentPlayer.position - 1];

    if (game.phase === 'ENDED' && game.scores) {
        return (
            <div className="game-screen results-screen" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexDirection: 'column', gap: '20px' }}>
                <h1 className="text-gold">🏆 Konec hry - Výsledky 🏆</h1>
                <div className="results-table" style={{ background: '#222', padding: '20px', borderRadius: '10px', minWidth: '600px' }}>
                    <div className="results-header" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr 1fr', borderBottom: '1px solid #555', paddingBottom: '10px', marginBottom: '10px', fontWeight: 'bold' }}>
                        <span>#</span>
                        <span>Hráč</span>
                        <span>Net Worth</span>
                        <span>Vliv</span>
                        <span>Skóre</span>
                    </div>
                    {game.scores.map((score, index) => (
                        <div key={score.playerId} className="results-row" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr 1fr', padding: '10px 0', borderBottom: '1px solid #333' }}>
                            <span style={{ fontSize: '1.2em' }}>{index + 1}. {index === 0 ? '👑' : ''}</span>
                            <span style={{ color: score.playerId === playerId ? '#ffd700' : 'inherit' }}>{score.name}</span>
                            <span>{formatMoney(score.netWorth)}</span>
                            <span>{score.influence}</span>
                            <span style={{ fontWeight: 'bold', color: '#4caf50' }}>{formatMoney(score.score)}</span>
                        </div>
                    ))}
                </div>
                <button className="btn btn-primary" onClick={() => window.location.reload()}>Zpět do menu</button>
            </div>
        );
    }

    const handleRollDice = () => {
        if (isMyTurn && !isRolling && !diceResult) {
            socketClient.rollDice();
        }
    };

    const handleEndTurn = () => {
        if (isMyTurn && diceResult) {
            socketClient.endTurn();
        }
    };

    const handleBankLoan = (amount?: number) => {
        if (isMyTurn && currentField.type === 'BANK') {
            socketClient.takeBankLoan(amount || BANK.LOAN_AMOUNT);
            setShowBankLoan(false);
        }
    };

    const handleRepayBankLoan = (amount: number) => {
        if (isMyTurn && currentField.type === 'BANK') {
            socketClient.repayBankLoan(amount);
            setShowRepayLoan(false);
        }
    };

    const handlePoliticsBribe = () => {
        if (isMyTurn && currentField.type === 'POLITICS') {
            socketClient.payPoliticsBribe();
        }
    };

    const handleGrayLoan = () => {
        if (isMyTurn && currentField.type === 'GRAY_ZONE') {
            socketClient.takeGrayLoan();
        }
    };

    const handleBuyShares = () => {
        if (game?.landedCompanyId) {
            socketClient.buyShares(game.landedCompanyId, purchaseAmount);
        }
    };

    const handleExchangeBuy = (companyId: string) => {
        socketClient.buyShares(companyId, 1);
    };

    const handleExchangeSell = (companyId: string) => {
        socketClient.sellShares(companyId, 1);
    };

    const getLogIcon = (type: string) => {
        switch (type) {
            case 'GAME_START': return '🏁';
            case 'ROUND_START': return '🔄';
            case 'MACRO_CARD': return '📊';
            case 'DICE_ROLL': return '🎲';
            case 'PLAYER_MOVE': return '👟';
            case 'START_BONUS': return '🎁';
            case 'RENT_PAID': return '💸';
            case 'CASHBACK': return '🪙';
            case 'SHARE_BUY': return '➕';
            case 'SHARE_SELL': return '➖';
            case 'DIVIDEND': return '💰';
            case 'AUDIT_TARGET': return '🚨';
            case 'AUDIT_FINE': return '📑';
            case 'AUDIT_SEIZURE': return '🛑';
            case 'PRICE_CHANGE': return '💹';
            case 'CF_INCOME': return '📈';
            case 'OPERATING_COST': return '📉';
            case 'INTEREST_PAYMENT': return '🏦';
            case 'EMERGENCY_LOAN': return '🆘';
            case 'JAIL_ENTER': return '🔒';
            case 'JAIL_RELEASE': return '🔓';
            default: return '📝';
        }
    };

    return (
        <div className="game" onClick={() => setActiveCompanyMenu(null)}>
            {/* Left Panel - Players */}
            <div className="panel panel-left glass-panel">
                <h3>Hráči</h3>
                <div className="players-list">
                    {game.players.map((player) => (
                        <div
                            key={player.id}
                            className={`player-card ${player.id === playerId ? 'is-me' : ''} ${player.id === turnPlayer?.id ? 'is-turn' : ''}`}
                        >
                            <div className="player-header">
                                <span className="player-avatar">
                                    {player.characterId === 'magnate' && '🎩'}
                                    {player.characterId === 'politician' && '🗳️'}
                                    {player.characterId === 'banker' && '💰'}
                                </span>
                                <span className="player-name">{player.name}</span>
                                {player.id === turnPlayer?.id && <span className="turn-indicator">▶</span>}
                            </div>

                            <div className="player-stats">
                                <div className="stat stat-with-tooltip">
                                    <span className="stat-label">💵</span>
                                    <span className={`stat-value ${player.cash < 0 ? 'negative' : ''}`}>
                                        {formatMoney(player.cash)}
                                    </span>
                                    <div className="stat-tooltip">
                                        <div style={{ fontWeight: 'bold', color: '#ffd700' }}>💵 HOTOVOST</div>
                                        <div>+ Přechod přes START</div>
                                        <div>+ CF z firem (každé kolo)</div>
                                        <div>+ Prodej akcií, dividendy</div>
                                        <div style={{ color: '#e74c3c' }}>- Nájmy, nákupy, pokuty</div>
                                    </div>
                                </div>
                                <div className="stat debt-section stat-with-tooltip" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                                        <span className="stat-label">📉</span>
                                        {player.debt === 0 && (!player.grayDebt || player.grayDebt === 0) && (
                                            <span className="stat-value">{formatMoney(0)}</span>
                                        )}
                                    </div>
                                    {(() => {
                                        const hasInfluenceBonus = isHighestInfluencePlayer(player, game.players);
                                        const effectiveBankRate = hasInfluenceBonus
                                            ? Math.max(0, game.interestRate - INFLUENCE.BANK_INTEREST_BONUS)
                                            : game.interestRate;
                                        const effectiveGrayRate = hasInfluenceBonus
                                            ? INFLUENCE.GRAY_ZONE_INTEREST_BONUS + game.interestRate
                                            : 0.2 + game.interestRate;

                                        return (
                                            <>
                                                <div className="stat-tooltip">
                                                    <div style={{ fontWeight: 'bold', color: '#e74c3c' }}>📉 DLUHY</div>
                                                    <div>🏦 <b>Banka</b>: úrok = makro sazba</div>
                                                    <div style={{ fontSize: '0.9em', opacity: 0.8 }}>   Splacení: -5 Heat bonus</div>
                                                    <div>🌑 <b>Šedá</b>: 20% + makro sazba</div>
                                                    <div style={{ fontSize: '0.9em', opacity: 0.8 }}>   Bez bonusu při splacení</div>
                                                    {hasInfluenceBonus && (
                                                        <div style={{ marginTop: '8px', padding: '4px', background: 'rgba(255, 215, 0, 0.2)', borderRadius: '4px' }}>
                                                            <div style={{ fontWeight: 'bold', color: '#ffd700' }}>⭐ BONUS ZA VLIV</div>
                                                            <div>🏦 Banka: -{(INFLUENCE.BANK_INTEREST_BONUS * 100).toFixed(0)}% sazba</div>
                                                            <div>🌑 Šedá: 10% místo 20%</div>
                                                        </div>
                                                    )}
                                                </div>

                                                {player.debt > 0 && (
                                                    <div style={{ fontSize: '0.8em', display: 'flex', gap: '4px', color: '#e74c3c' }}>
                                                        <span>🏦 {formatMoney(player.debt)}</span>
                                                        <span style={{ opacity: hasInfluenceBonus ? 1 : 0.8, color: hasInfluenceBonus ? '#4caf50' : 'inherit' }}>
                                                            ({(effectiveBankRate * 100).toFixed(0)}%{hasInfluenceBonus ? ' ⭐' : ''})
                                                        </span>
                                                    </div>
                                                )}
                                                {(player.grayDebt || 0) > 0 && (
                                                    <div style={{ fontSize: '0.8em', display: 'flex', gap: '4px', color: '#8e44ad' }}>
                                                        <span>🌑 {formatMoney(player.grayDebt)}</span>
                                                        <span style={{ opacity: hasInfluenceBonus ? 1 : 0.8, color: hasInfluenceBonus ? '#4caf50' : 'inherit' }}>
                                                            ({(effectiveGrayRate * 100).toFixed(0)}%{hasInfluenceBonus ? ' ⭐' : ''})
                                                        </span>
                                                    </div>
                                                )}
                                            </>
                                        );
                                    })()}
                                </div>

                                {/* New Stats: Net Worth & Round Balance */}
                                {(() => {
                                    // Calculate Net Worth & Round Finances
                                    let stockValue = 0;
                                    let operatingCosts = 0;
                                    let cfIncome = 0;
                                    game.companies.forEach(c => {
                                        const shares = player.portfolio[c.id] || 0;
                                        if (shares > 0) {
                                            stockValue += shares * calculateSharePrice(c);
                                            operatingCosts += Math.floor(c.operatingCost * shares / 10);
                                            if (c.freezeTurns === 0) {
                                                cfIncome += Math.floor(c.fixedCF * shares / 10);
                                            }
                                        }
                                    });
                                    const netWorth = player.cash - player.debt - (player.grayDebt || 0) + stockValue;

                                    // Calculate Interest Costs with influence bonus
                                    const hasInfluenceBonus = isHighestInfluencePlayer(player, game.players);
                                    const effectiveBankRate = hasInfluenceBonus
                                        ? Math.max(0, game.interestRate - INFLUENCE.BANK_INTEREST_BONUS)
                                        : game.interestRate;
                                    const effectiveGrayRate = hasInfluenceBonus
                                        ? INFLUENCE.GRAY_ZONE_INTEREST_BONUS + game.interestRate
                                        : 0.2 + game.interestRate;
                                    const bankInterest = Math.floor(player.debt * effectiveBankRate);
                                    const grayInterest = Math.floor((player.grayDebt || 0) * effectiveGrayRate);
                                    const totalExpenses = operatingCosts + bankInterest + grayInterest;
                                    const netBalance = cfIncome - totalExpenses;

                                    return (
                                        <>
                                            <div className="stat stat-with-tooltip">
                                                <span className="stat-label">💎</span>
                                                <span className="stat-value">{formatMoney(netWorth)}</span>
                                                <div className="stat-tooltip">
                                                    <div style={{ fontWeight: 'bold', color: '#00bcd4' }}>💎 MAJETEK (Net Worth)</div>
                                                    <div>💵 Hotovost: {formatMoney(player.cash)}</div>
                                                    <div style={{ color: '#e74c3c' }}>📉 Dluhy: -{formatMoney(player.debt + (player.grayDebt || 0))}</div>
                                                    <div style={{ color: '#4caf50' }}>📈 Akcie: +{formatMoney(stockValue)}</div>
                                                    <div style={{ borderTop: '1px solid #555', marginTop: '4px', paddingTop: '4px', fontWeight: 'bold' }}>
                                                        = {formatMoney(netWorth)}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="stat expenses-stat" style={{ position: 'relative', cursor: 'help' }}>
                                                <span className="stat-label">📊</span>
                                                <span className={`stat-value ${netBalance >= 0 ? 'text-success' : 'text-danger'}`}>
                                                    {netBalance >= 0 ? '+' : ''}{formatMoney(netBalance)}
                                                </span>
                                                <div className="expenses-tooltip">
                                                    <div style={{ color: '#4caf50', fontWeight: 'bold' }}>📈 PŘÍJMY</div>
                                                    <div>CF z firem: +{formatMoney(cfIncome)}</div>
                                                    <div style={{ borderTop: '1px solid #555', marginTop: '4px', paddingTop: '4px', color: '#e74c3c', fontWeight: 'bold' }}>📉 NÁKLADY</div>
                                                    <div>Provoz firem: -{formatMoney(operatingCosts)}</div>
                                                    <div>Úroky banka: -{formatMoney(bankInterest)}{hasInfluenceBonus ? ' ⭐' : ''}</div>
                                                    <div>Úroky šedá: -{formatMoney(grayInterest)}{hasInfluenceBonus ? ' ⭐' : ''}</div>
                                                    {hasInfluenceBonus && (
                                                        <div style={{ marginTop: '4px', padding: '4px', background: 'rgba(255, 215, 0, 0.2)', borderRadius: '4px', color: '#ffd700' }}>
                                                            ⭐ Sazby sníženy díky vlivu
                                                        </div>
                                                    )}
                                                    <div style={{ borderTop: '1px solid #555', marginTop: '4px', paddingTop: '4px', fontWeight: 'bold' }}>
                                                        Bilance: <span style={{ color: netBalance >= 0 ? '#4caf50' : '#e74c3c' }}>
                                                            {netBalance >= 0 ? '+' : ''}{formatMoney(netBalance)} / kolo
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()}

                                <div className="stat heat stat-with-tooltip">
                                    <span className="stat-label">🔥</span>
                                    <div className="heat-bar-container">
                                        <div
                                            className="heat-bar-fill"
                                            style={{ width: `${player.heat}%`, backgroundColor: `hsl(${120 - player.heat * 1.2}, 80%, 50%)` }}
                                        />
                                        <span className="heat-value">{player.heat}</span>
                                    </div>
                                    <div className="stat-tooltip">
                                        <div style={{ fontWeight: 'bold', color: '#ff6b6b' }}>🔥 HEAT (0-100)</div>
                                        <div style={{ color: '#e74c3c' }}>+ Půjčky (banka/šedá)</div>
                                        <div style={{ color: '#e74c3c' }}>+ Nákup strategických akcií</div>
                                        <div style={{ color: '#e74c3c' }}>+ Šedá zóna aktivity</div>
                                        <div style={{ color: '#4caf50' }}>- Přechod přes START</div>
                                        <div style={{ color: '#4caf50' }}>- Splacení banky (-5)</div>
                                        <div style={{ color: '#4caf50' }}>- Audit (reset)</div>
                                        <div style={{ marginTop: '4px', fontWeight: 'bold' }}>⚠️ Při 100 = okamžitý audit H!</div>
                                    </div>
                                </div>
                                {(() => {
                                    const hasInfluenceBonus = isHighestInfluencePlayer(player, game.players);
                                    return (
                                        <div className="stat stat-with-tooltip">
                                            <span className="stat-label">⭐</span>
                                            <span className="stat-value" style={{ color: hasInfluenceBonus ? '#ffd700' : 'inherit' }}>
                                                {player.influence}{hasInfluenceBonus ? ' 👑' : ''}
                                            </span>
                                            <div className="stat-tooltip">
                                                <div style={{ fontWeight: 'bold', color: '#ffd700' }}>⭐ VLIV ({INFLUENCE.MIN}-{INFLUENCE.MAX})</div>
                                                <div style={{ color: '#4caf50' }}>+ Politik: Úplatek (+1)</div>
                                                <div style={{ color: '#e74c3c' }}>- Vězení: Vliv / 2</div>
                                                <div style={{ marginTop: '8px', fontWeight: 'bold' }}>📊 BONUSY NEJVYŠŠÍHO VLIVU:</div>
                                                <div>🏦 Úrok banky: -{(INFLUENCE.BANK_INTEREST_BONUS * 100).toFixed(0)}%</div>
                                                <div>🌑 Úrok šedá: 10% místo 20%</div>
                                                <div>🗳️ Teleport hráčů (za Heat)</div>
                                                {hasInfluenceBonus ? (
                                                    <div style={{ marginTop: '8px', padding: '4px', background: 'rgba(255, 215, 0, 0.3)', borderRadius: '4px', color: '#ffd700', fontWeight: 'bold' }}>
                                                        👑 Máš nejvyšší vliv! Bonusy aktivní.
                                                    </div>
                                                ) : (
                                                    <div style={{ marginTop: '8px', opacity: 0.7, fontStyle: 'italic' }}>
                                                        Bonusy dostane pouze hráč s unikátně nejvyšším vlivem.
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>

                            {player.jailTurns > 0 && (
                                <div className="jail-badge">🔒 Vězení ({player.jailTurns})</div>
                            )}
                            {player.exchangeBlockTurns > 0 && (
                                <div className="jail-badge" style={{ backgroundColor: '#5d4037', marginTop: '2px' }}>📉 Zákaz Burzy ({player.exchangeBlockTurns})</div>
                            )}

                            <div className="player-position">
                                Pole {player.position}: {BOARD_FIELDS[player.position - 1]?.name}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Game Log Section */}
                <div className="game-log-container">
                    <div className="game-log-header">📜 Herní Log</div>
                    <div className="game-log-messages">
                        {(game.logs || []).length === 0 && <div className="waiting-message">Čekám na události...</div>}
                        {[...(game.logs || [])].reverse().map((log: LogEntry) => {
                            const playerIndex = log.playerId ? game.players.findIndex(p => p.id === log.playerId) : -1;
                            const playerClass = playerIndex !== -1 ? `log-player-${playerIndex % 4}` : '';

                            let tooltipText = undefined;
                            if (log.type === 'EVENT' && log.details) {
                                const cardId = log.details.card || log.details.cardId;
                                if (cardId) {
                                    const card = EVENT_DECK.find(c => c.id === cardId);
                                    if (card) {
                                        tooltipText = `${card.title}: ${card.description}`;
                                    }
                                }
                            }
                            // Also support existing 'reason' tooltips if any
                            if (!tooltipText && log.details?.reason) {
                                tooltipText = log.details.reason;
                            }

                            return (
                                <div
                                    key={log.id}
                                    className={`log-entry log-type-${log.type.toLowerCase()} ${playerClass}`}
                                    title={tooltipText}
                                >
                                    <span className="log-icon">{getLogIcon(log.type)}</span>
                                    <div className="log-content">
                                        <span className="log-message">{log.message}</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Center - Board */}
            <div className="panel panel-center">
                <div className="board-container">
                    <div className="board">
                        {BOARD_FIELDS.map((field) => {
                            const playersHere = game.players.filter(p => p.position === field.id);
                            return (
                                <div
                                    key={field.id}
                                    className={`board-field field-${field.id} type-${field.type.toLowerCase()}`}
                                >
                                    <span className="field-number">{field.id}</span>
                                    <span className="field-name">{field.name}</span>
                                    {playersHere.length > 0 && (
                                        <div className="field-players">
                                            {playersHere.map(p => (
                                                <span
                                                    key={p.id}
                                                    className={`player-token ${p.id === playerId ? 'is-me' : ''}`}
                                                    title={p.name}
                                                >
                                                    {p.characterId === 'magnate' && '🎩'}
                                                    {p.characterId === 'politician' && '🗳️'}
                                                    {p.characterId === 'banker' && '💰'}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Game Info Overlay */}
                <div className="game-info-overlay">
                    <div className="round-info">
                        Kolo {game.round} / {game.maxRounds}
                    </div>
                    {game.currentMacroCard && (
                        <div className="macro-card-mini">
                            📊 {game.currentMacroCard.title} | Úrok: {(game.interestRate * 100).toFixed(0)}% | Trh: {game.currentMacroCard.equityDriftPercent > 0 ? '+' : ''}{game.currentMacroCard.equityDriftPercent}%
                        </div>
                    )}
                </div>
            </div>

            {/* Right Panel - Companies */}
            <div className="panel panel-right glass-panel">
                <h3>Firmy</h3>
                <div className="companies-list">
                    {[...game.companies]
                        .sort((a, b) => calculateSharePrice(b) - calculateSharePrice(a))
                        .map((company) => {
                            const sharePrice = calculateSharePrice(company);
                            const owned = game.players.reduce((sum, p) => sum + (p.portfolio[company.id] || 0), 0);
                            const float = (company.totalShares || 10) - owned;
                            const myShares = currentPlayer.portfolio[company.id] || 0;
                            const isMenuOpen = activeCompanyMenu === company.id;

                            // Shareholder Logic - must own more than float AND more than other players
                            const shareholdersRaw = game.players
                                .filter(p => (p.portfolio[company.id] || 0) > 0)
                                .map(p => ({
                                    ...p,
                                    shareCount: p.portfolio[company.id]
                                }))
                                .sort((a, b) => b.shareCount - a.shareCount);
                            const maxShareCount = shareholdersRaw.length > 0 ? shareholdersRaw[0].shareCount : 0;
                            const shareholders = shareholdersRaw.map(sh => ({
                                ...sh,
                                // Crown only if: largest player AND owns more than float
                                isMajority: sh.shareCount === maxShareCount && sh.shareCount > float
                            }));

                            return (
                                <div key={company.id} className={`company-card tier-${company.tier.toLowerCase()}`}>
                                    <div className="company-header">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flex: 1 }}>
                                            <span className="company-name">{company.name}</span>
                                            <span className="company-tier">{company.tier}</span>
                                        </div>
                                        <button
                                            className="company-menu-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveCompanyMenu(isMenuOpen ? null : company.id);
                                            }}
                                        >
                                            ⋮
                                        </button>

                                        {/* Company Menu Dropdown */}
                                        {isMenuOpen && (
                                            <div className="company-menu-dropdown" onClick={e => e.stopPropagation()}>
                                                <div className="menu-header">Akcionáři</div>
                                                <div className="shareholders-list">
                                                    {shareholders.length === 0 ? (
                                                        <div className="menu-item empty">Žádní vlastníci</div>
                                                    ) : (
                                                        shareholders.map(sh => (
                                                            <div key={sh.id} className="shareholder-item">
                                                                <span className="sh-avatar">
                                                                    {sh.characterId === 'magnate' && '🎩'}
                                                                    {sh.characterId === 'politician' && '🗳️'}
                                                                    {sh.characterId === 'banker' && '💰'}
                                                                </span>
                                                                <span className={`sh-name ${sh.id === playerId ? 'is-me' : ''}`}>
                                                                    {sh.name}
                                                                </span>
                                                                <span className="sh-count">{sh.shareCount}</span>
                                                                {sh.isMajority && <span className="sh-crown" title="Majoritní vlastník (více než float)">👑</span>}
                                                            </div>
                                                        ))
                                                    )}
                                                </div>
                                                <div className="menu-divider"></div>
                                                <div className="menu-info">
                                                    Startovací cena: {company.baseSharePrice}<br />
                                                    Celkem akcií: {company.totalShares}
                                                </div>
                                                {/* Mini Price Chart */}
                                                <div className="menu-chart">
                                                    <div className="menu-header" style={{ marginTop: '8px' }}>📈 Cenový vývoj</div>
                                                    {company.priceHistory && company.priceHistory.length > 0 ? (
                                                        <>
                                                            <svg viewBox="0 0 120 50" className="price-sparkline" style={{ overflow: 'visible' }}>
                                                                {(() => {
                                                                    const prices = company.priceHistory.length > 1
                                                                        ? company.priceHistory
                                                                        : [company.baseSharePrice, company.priceHistory[0]];
                                                                    const min = Math.min(...prices);
                                                                    const max = Math.max(...prices);
                                                                    const range = max - min || 1;

                                                                    const points = prices.map((p, i) => {
                                                                        const x = 20 + (i / Math.max(1, prices.length - 1)) * 90;
                                                                        const y = 42 - ((p - min) / range) * 32;
                                                                        return `${x},${y}`;
                                                                    }).join(' ');

                                                                    const lastPrice = prices[prices.length - 1];
                                                                    const firstPrice = prices[0];
                                                                    const trend = lastPrice >= firstPrice ? '#4caf50' : '#e74c3c';

                                                                    return (
                                                                        <>
                                                                            {/* Y Axis */}
                                                                            <line x1="18" y1="5" x2="18" y2="45" stroke="#555" strokeWidth="1" />
                                                                            {/* X Axis */}
                                                                            <line x1="18" y1="45" x2="115" y2="45" stroke="#555" strokeWidth="1" />

                                                                            {/* Y Labels */}
                                                                            <text x="2" y="12" fill="#888" fontSize="6">{max}</text>
                                                                            <text x="2" y="44" fill="#888" fontSize="6">{min}</text>

                                                                            {/* Price line */}
                                                                            <polyline
                                                                                fill="none"
                                                                                stroke={trend}
                                                                                strokeWidth="2"
                                                                                points={points}
                                                                            />

                                                                            {/* Current point */}
                                                                            <circle
                                                                                cx={20 + 90}
                                                                                cy={42 - ((lastPrice - min) / range) * 32}
                                                                                r="3"
                                                                                fill={trend}
                                                                            />
                                                                        </>
                                                                    );
                                                                })()}
                                                            </svg>
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6rem', opacity: 0.6, marginLeft: '20px' }}>
                                                                <span>Kolo {Math.max(1, game.round - company.priceHistory.length + 1)}</span>
                                                                <span style={{ marginLeft: 'auto' }}>Kolo {game.round}</span>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div style={{ fontSize: '0.7rem', color: '#666', padding: '8px', textAlign: 'center' }}>
                                                            Aktuální cena: <b style={{ color: '#ffd700' }}>{calculateSharePrice(company)}</b><br />
                                                            <span style={{ opacity: 0.6 }}>(Graf po 1. kole)</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    <div className="company-stats">
                                        <div className="stat" title="Cena akcie = Základ + (Účet firmy / 50)">
                                            <span>Cena:</span>
                                            <span className="text-gold">{formatMoney(sharePrice)}</span>
                                        </div>
                                        <div className="stat" title="Firemní účet - Hromadí se z nájmů, používá se na dividendy. Ovlivňuje cenu akcie.">
                                            <span>🏦</span>
                                            <span style={{ color: '#4caf50' }}>{formatMoney(company.companyAccount)}</span>
                                        </div>
                                        <div className="stat" title={`Volné akcie k nákupu (z celkových ${company.totalShares || 10})`}>
                                            <span>Float:</span>
                                            <span>{float}/{company.totalShares || 10}</span>
                                        </div>
                                        {myShares > 0 && (() => {
                                            const currentValue = myShares * sharePrice;
                                            const costBasis = currentPlayer.portfolioCost?.[company.id] || 0;
                                            const unrealizedPL = currentValue - costBasis;
                                            const plPercent = costBasis > 0 ? ((unrealizedPL / costBasis) * 100).toFixed(0) : 0;

                                            return (
                                                <div className="stat my-shares" title={`Nákup: ${formatMoney(costBasis)} | Hodnota: ${formatMoney(currentValue)} | P/L: ${formatMoney(unrealizedPL)}`}>
                                                    <span>Moje:</span>
                                                    <span className="text-green">{myShares}</span>
                                                    <span style={{
                                                        marginLeft: '4px',
                                                        fontSize: '0.8em',
                                                        color: unrealizedPL >= 0 ? '#4caf50' : '#e74c3c'
                                                    }}>
                                                        ({unrealizedPL >= 0 ? '+' : ''}{plPercent}%)
                                                    </span>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                    {company.freezeTurns > 0 && (
                                        <div className="freeze-badge">❄️ Freeze: {company.freezeTurns}</div>
                                    )}
                                </div>
                            );
                        })}
                </div>
            </div>

            {/* Bottom Panel - Actions */}
            <div className="panel panel-bottom glass-panel">
                <div className="action-bar">
                    {/* Current Field Info */}
                    <div className="current-field-info">
                        <span className="field-label">Pole:</span>
                        <span className="field-value">{currentField.name}</span>
                    </div>
                    {/* Dice Section */}
                    <div className="dice-section">
                        {isRolling && (
                            <div className="dice-rolling">
                                <span className="dice">🎲</span>
                                <span className="dice">🎲</span>
                            </div>
                        )}
                        {diceResult && !isRolling && (
                            <div className="dice-result">
                                <span className="dice">{diceResult.dice1}</span>
                                <span className="dice-plus">+</span>
                                <span className="dice">{diceResult.dice2}</span>
                                <span className="dice-equals">=</span>
                                <span className="dice-total">{diceResult.total}</span>
                            </div>
                        )}
                    </div>

                    {/* Action Buttons */}
                    <div className="action-buttons">
                        {isMyTurn ? (
                            <>
                                {!diceResult && (
                                    <button
                                        className="btn btn-primary"
                                        onClick={handleRollDice}
                                        disabled={isRolling || currentPlayer.jailTurns > 0}
                                    >
                                        {currentPlayer.jailTurns > 0 ? `Ve vězení (${currentPlayer.jailTurns})` : '🎲 Hodit kostky'}
                                    </button>
                                )}

                                {(diceResult || game.currentEventCard) && currentField.type === 'BANK' && (
                                    <>
                                        <button className="btn btn-secondary" onClick={() => setShowBankLoan(true)}>
                                            🏦 Vzít bankovní půjčku
                                        </button>
                                        {currentPlayer.debt > 0 && (
                                            <button className="btn btn-primary" onClick={() => setShowRepayLoan(true)} style={{ marginLeft: '10px' }}>
                                                💸 Splatit půjčku
                                            </button>
                                        )}
                                    </>
                                )}

                                {diceResult && currentField.type === 'POLITICS' && game.canBribe && currentPlayer.cash >= 100 && (
                                    <button className="btn btn-secondary" onClick={handlePoliticsBribe}>
                                        🗳️ Úplatek (-100, +Influence)
                                    </button>
                                )}

                                {diceResult && currentField.type === 'POLITICS' && isHighestInfluencePlayer(currentPlayer, game.players) && !game.teleportUsedThisTurn && (
                                    <button
                                        className="btn btn-secondary"
                                        onClick={() => setShowTeleportModal(true)}
                                        style={{ marginLeft: '10px', background: 'linear-gradient(135deg, #ffd700, #b8860b)' }}
                                    >
                                        👑 Teleport hráče (+{INFLUENCE.POLITICS_TELEPORT_HEAT} Heat)
                                    </button>
                                )}

                                {diceResult && currentField.type === 'GRAY_ZONE' && (
                                    <button className="btn btn-secondary" onClick={handleGrayLoan}>
                                        💰 Šedá půjčka (+500, +15 Heat)
                                    </button>
                                )}

                                {diceResult && (
                                    <button className="btn btn-primary" onClick={handleEndTurn}>
                                        ✓ Ukončit tah
                                    </button>
                                )}
                            </>
                        ) : (
                            <div className="waiting-message">
                                Čekám na {turnPlayer?.name}...
                            </div>
                        )}
                    </div>


                </div>
            </div>

            {/* Bank Loan Modal */}
            {showBankLoan && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h3>🏦 Bankovní půjčka</h3>
                        <p>Zadejte výši půjčky (max {BANK.MAX_LOAN}):</p>

                        <div className="share-input-group">
                            <input
                                type="range"
                                min="100"
                                max={BANK.MAX_LOAN}
                                step="100"
                                value={loanAmount}
                                onChange={(e) => setLoanAmount(parseInt(e.target.value))}
                            />
                            <span className="share-count-display">{loanAmount}</span>
                        </div>

                        <div className="modal-actions">
                            <button className="btn btn-secondary" onClick={() => setShowBankLoan(false)}>Zrušit</button>
                            <button className="btn btn-primary" onClick={() => handleBankLoan(loanAmount)}>Potvrdit</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Bank Repay Modal */}
            {showRepayLoan && (() => {
                const hasInfluenceBonus = isHighestInfluencePlayer(currentPlayer, game.players);
                const effectiveRate = hasInfluenceBonus
                    ? Math.max(0, game.interestRate - INFLUENCE.BANK_INTEREST_BONUS)
                    : game.interestRate;
                const repayCost = Math.floor(repayAmount * (1 + effectiveRate));

                return (
                    <div className="modal-overlay">
                        <div className="modal-content">
                            <h3>💸 Splatit půjčku</h3>
                            <p>Celkový dluh: <span className="text-danger">{formatMoney(currentPlayer.debt)}</span></p>

                            {hasInfluenceBonus ? (
                                <div style={{
                                    background: 'linear-gradient(135deg, rgba(255, 215, 0, 0.2), rgba(255, 215, 0, 0.05))',
                                    border: '1px solid rgba(255, 215, 0, 0.4)',
                                    borderRadius: '8px',
                                    padding: '8px 12px',
                                    marginBottom: '10px'
                                }}>
                                    <span style={{ color: '#ffd700' }}>👑 Vliv bonus: Úrok snížen z {(game.interestRate * 100).toFixed(0)}% na <b>{(effectiveRate * 100).toFixed(0)}%</b></span>
                                </div>
                            ) : (
                                <p>Zadejte částku ke splacení (vč. úroku {(effectiveRate * 100).toFixed(0)}%):</p>
                            )}

                            <div className="share-input-group">
                                <input
                                    type="range"
                                    min="100"
                                    max={currentPlayer.debt}
                                    step="100"
                                    value={repayAmount}
                                    onChange={(e) => setRepayAmount(Math.min(currentPlayer.debt, parseInt(e.target.value)))}
                                />
                                <span className="share-count-display">{repayAmount}</span>
                            </div>
                            <div style={{ textAlign: 'center', marginBottom: '10px', fontSize: '0.9em', color: '#aaa' }}>
                                Cena: <span className="text-gold">{formatMoney(repayCost)}</span>
                                {hasInfluenceBonus && <span style={{ color: '#4caf50', marginLeft: '8px' }}>(ušetříš {formatMoney(Math.floor(repayAmount * INFLUENCE.BANK_INTEREST_BONUS))})</span>}
                            </div>

                            <div className="modal-actions">
                                <button className="btn btn-secondary" onClick={() => setShowRepayLoan(false)}>Zrušit</button>
                                <button
                                    className="btn btn-primary"
                                    disabled={currentPlayer.cash < repayCost}
                                    onClick={() => handleRepayBankLoan(repayAmount)}
                                >
                                    Potvrdit
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Teleport Modal */}
            {showTeleportModal && (
                <div className="modal-overlay">
                    <div className="modal-content" style={{ minWidth: '350px' }}>
                        <h3 style={{ color: '#ffd700' }}>👑 Teleport hráče</h3>
                        <p style={{ fontSize: '0.9em', color: '#aaa', marginBottom: '15px' }}>
                            Díky svému vlivu můžeš poslat jiného hráče na pole Událost!
                            <br />
                            <span style={{ color: '#ff6b6b' }}>Cena: +{INFLUENCE.POLITICS_TELEPORT_HEAT} Heat</span>
                        </p>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Cílový hráč:</label>
                            <select
                                value={teleportTarget || ''}
                                onChange={(e) => setTeleportTarget(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '8px',
                                    background: '#333',
                                    color: 'white',
                                    border: '1px solid #555',
                                    borderRadius: '4px'
                                }}
                            >
                                <option value="">-- Vyber hráče --</option>
                                {game.players
                                    .filter(p => !p.isSpectator)
                                    .map(p => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} (Pole {p.position}){p.id === currentPlayer.id ? ' - TY' : ''}
                                        </option>
                                    ))
                                }
                            </select>
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Cílové pole Událost:</label>
                            <select
                                value={teleportField}
                                onChange={(e) => setTeleportField(parseInt(e.target.value))}
                                style={{
                                    width: '100%',
                                    padding: '8px',
                                    background: '#333',
                                    color: 'white',
                                    border: '1px solid #555',
                                    borderRadius: '4px'
                                }}
                            >
                                <option value={8}>Pole 8: {BOARD_FIELDS[7].name}</option>
                                <option value={16}>Pole 16: {BOARD_FIELDS[15].name}</option>
                                <option value={25}>Pole 25: {BOARD_FIELDS[24].name}</option>
                                <option value={33}>Pole 33: {BOARD_FIELDS[32].name}</option>
                            </select>
                        </div>

                        <div className="modal-actions">
                            <button
                                className="btn btn-secondary"
                                onClick={() => {
                                    setShowTeleportModal(false);
                                    setTeleportTarget(null);
                                }}
                            >
                                Zrušit
                            </button>
                            <button
                                className="btn btn-primary"
                                disabled={!teleportTarget}
                                onClick={() => {
                                    if (teleportTarget) {
                                        socketClient.politicsTeleport(teleportTarget, teleportField);
                                        setShowTeleportModal(false);
                                        setTeleportTarget(null);
                                    }
                                }}
                                style={{ background: 'linear-gradient(135deg, #ffd700, #b8860b)' }}
                            >
                                👑 Teleportovat
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Buy Shares Modal/Overlay */}
            {isMyTurn && game.landedCompanyId && (diceResult || game.currentEventCard) && !skippedPurchase && (
                <div className="modal-overlay">
                    <div className="modal-content purchase-modal">
                        <h3>🛍️ Koupit akcie: {BOARD_FIELDS[currentPlayer.position - 1].name}</h3>
                        <p>Máte možnost nakoupit akcie z volného floatu za aktuální cenu.</p>

                        {(() => {
                            const company = game.companies.find(c => c.id === game.landedCompanyId);
                            if (!company) return null;
                            const owned = game.players.reduce((sum, p) => sum + (p.portfolio[company.id] || 0), 0);
                            const float = (company.totalShares || 10) - owned;
                            const price = calculateSharePrice(company);

                            return (
                                <div className="purchase-details">
                                    <div className="purchase-stat">
                                        <span>Aktuální vypočtená cena:</span>
                                        <span className="text-gold value-highlight">{formatMoney(price)}</span>
                                        <div className="price-breakdown-tiny">(Base: {company.baseSharePrice}, Účet: {company.companyAccount})</div>
                                    </div>
                                    <div className="purchase-stat">
                                        <span>Volných akcií:</span>
                                        <span>{float}</span>
                                    </div>
                                    <div className="purchase-input-group">
                                        <label>Počet:</label>
                                        <input
                                            type="number"
                                            min="1"
                                            max={float}
                                            value={purchaseAmount}
                                            onChange={(e) => setPurchaseAmount(Math.min(float, Math.max(1, parseInt(e.target.value) || 1)))}
                                        />
                                    </div>
                                    <div className="purchase-total">
                                        <span>Celkem:</span>
                                        <span className="text-gold">{price * purchaseAmount}</span>
                                    </div>
                                    <div className="modal-actions">
                                        <button
                                            className="btn btn-secondary"
                                            onClick={() => setSkippedPurchase(true)}
                                            style={{ marginRight: '10px' }}
                                        >
                                            ⏭ Přeskočit
                                        </button>
                                        <button
                                            className="btn btn-success"
                                            disabled={purchaseAmount > float || (price * purchaseAmount) > currentPlayer.cash}
                                            onClick={handleBuyShares}
                                        >
                                            💰 Koupit akcie
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                </div>
            )}

            {/* Casino Choice Modal (F8) */}
            {isMyTurn && game.isCasinoVisit && (
                <div className="modal-overlay">
                    <div className="modal-content casino-modal" style={{ background: 'linear-gradient(135deg, #1a1a1a 0%, #2c0000 100%)', border: '2px solid #d4af37', maxWidth: '500px' }}>
                        <div className="modal-header" style={{ borderBottom: '1px solid #d4af37', paddingBottom: '10px', marginBottom: '20px' }}>
                            <h2 style={{ color: '#d4af37', textAlign: 'center', margin: 0 }}>🎰 Kasino Royal 🎲</h2>
                            <p style={{ textAlign: 'center', color: '#ccc', margin: '5px 0 0 0' }}>Vítejte! Máte chuť zkusit štěstí?</p>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
                            {/* Blackjack Option */}
                            <div
                                className="casino-option"
                                onClick={() => socketClient.casinoSelectGame('BLACKJACK')}
                                style={{
                                    background: 'rgba(0,0,0,0.5)',
                                    padding: '20px',
                                    borderRadius: '10px',
                                    border: '1px solid #555',
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    transition: 'transform 0.2s',
                                }}
                                onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
                                onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                                <div style={{ fontSize: '3em', marginBottom: '10px' }}>♠️</div>
                                <h3 style={{ color: '#fff', margin: '0 0 5px 0' }}>Blackjack</h3>
                                <p style={{ fontSize: '0.8em', color: '#aaa' }}>Poraz dealera a získej 2x sázku!</p>
                            </div>

                            {/* Slots Option */}
                            <div
                                className="casino-option"
                                onClick={() => socketClient.casinoSelectGame('SLOTS')}
                                style={{
                                    background: 'rgba(0,0,0,0.5)',
                                    padding: '20px',
                                    borderRadius: '10px',
                                    border: '1px solid #555',
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    transition: 'transform 0.2s',
                                }}
                                onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
                                onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                                <div style={{ fontSize: '3em', marginBottom: '10px' }}>🎰</div>
                                <h3 style={{ color: '#fff', margin: '0 0 5px 0' }}>Automaty</h3>
                                <p style={{ fontSize: '0.8em', color: '#aaa' }}>3 zatočení. Jackpot 50x!</p>
                            </div>
                        </div>

                        <button
                            className="btn btn-secondary"
                            style={{ width: '100%', background: 'transparent', border: '1px solid #666', color: '#aaa' }}
                            onClick={() => socketClient.casinoSelectGame('SKIP' as any)}
                        >
                            Ne, děkuji (Pouze koukám)
                        </button>
                    </div>
                </div>
            )}

            {/* Burza (Exchange) Modal */}
            {isMyTurn && game.isExchangeVisit && (diceResult || game.currentEventCard) && (
                <div className="modal-overlay">
                    <div className="modal-content burza-modal">
                        <div className="burza-header">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <h3>💹 Burza - Nákup akcií</h3>
                                <button className="btn btn-sm btn-danger" onClick={() => socketClient.endTurn()}>zrušit</button>
                            </div>
                            <p style={{ fontSize: '0.9em', opacity: 0.8 }}>Nakupujte akcie libovolné firmy. Jste v Šedé zóně? Ne, jste na Burze.</p>
                        </div>

                        <div className="burza-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                            {game.companies.map(company => {
                                const ownedTotal = game.players.reduce((sum, p) => sum + (p.portfolio[company.id] || 0), 0);
                                const float = 10 - ownedTotal;
                                const price = calculateSharePrice(company);
                                const myShares = currentPlayer.portfolio[company.id] || 0;
                                const isMenuOpen = activeCompanyMenu === company.id;

                                // Shareholder Logic for Exchange - must own more than float AND more than other players
                                const shareholdersRaw = game.players
                                    .filter(p => (p.portfolio[company.id] || 0) > 0)
                                    .map(p => ({
                                        ...p,
                                        shareCount: p.portfolio[company.id]
                                    }))
                                    .sort((a, b) => b.shareCount - a.shareCount);
                                const maxShareCount = shareholdersRaw.length > 0 ? shareholdersRaw[0].shareCount : 0;
                                const shareholders = shareholdersRaw.map(sh => ({
                                    ...sh,
                                    // Crown only if: largest player AND owns more than float
                                    isMajority: sh.shareCount === maxShareCount && sh.shareCount > float
                                }));

                                return (
                                    <div key={company.id} className={`burza-card tier-${company.tier.toLowerCase()}`} style={{
                                        padding: '8px',
                                        background: '#2a2a2a',
                                        borderRadius: '8px',
                                        border: `2px solid ${company.tier === 'STRATEGIC' ? '#ffd700' : company.tier === 'MID' ? '#c0c0c0' : '#cd7f32'}`
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', position: 'relative' }}>
                                            <span style={{ fontWeight: 'bold', fontSize: '0.95em' }}>{company.name}</span>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                {myShares > 0 && (
                                                    <span style={{
                                                        fontSize: '0.75em',
                                                        color: (currentPlayer.portfolioCost?.[company.id] || 0) <= (price * myShares) ? '#4caf50' : '#ff6b6b',
                                                        marginRight: '4px',
                                                        fontWeight: 'bold'
                                                    }}>
                                                        {(() => {
                                                            const cost = currentPlayer.portfolioCost?.[company.id] || 0;
                                                            const val = price * myShares;
                                                            if (cost === 0) return val > 0 ? '+100%' : '0%';
                                                            const pct = ((val - cost) / cost) * 100;
                                                            return `${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%`;
                                                        })()}
                                                    </span>
                                                )}
                                                <span style={{ fontSize: '0.75em', background: '#444', padding: '2px 6px', borderRadius: '4px' }}>{company.tier}</span>
                                                <button
                                                    className="company-menu-btn"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveCompanyMenu(isMenuOpen ? null : company.id);
                                                    }}
                                                >
                                                    ⋮
                                                </button>
                                            </div>

                                            {/* Shareholder Menu Dropdown */}
                                            {isMenuOpen && (
                                                <div className="company-menu-dropdown" onClick={e => e.stopPropagation()}>
                                                    <div className="menu-header">Akcionáři</div>
                                                    <div className="shareholders-list">
                                                        {shareholders.length === 0 ? (
                                                            <div className="menu-item empty">Žádní vlastníci</div>
                                                        ) : (
                                                            shareholders.map(sh => (
                                                                <div key={sh.id} className="shareholder-item">
                                                                    <span className="sh-avatar">
                                                                        {sh.characterId === 'magnate' && '🎩'}
                                                                        {sh.characterId === 'politician' && '🗳️'}
                                                                        {sh.characterId === 'banker' && '💰'}
                                                                    </span>
                                                                    <span className={`sh-name ${sh.id === playerId ? 'is-me' : ''}`}>
                                                                        {sh.name}
                                                                    </span>
                                                                    <span className="sh-count">{sh.shareCount}</span>
                                                                    {sh.isMajority && <span className="sh-crown" title="Majoritní vlastník (více než float)">👑</span>}
                                                                </div>
                                                            ))
                                                        )}
                                                    </div>
                                                    <div className="menu-divider"></div>
                                                    <div className="menu-info">
                                                        Celkem akcií: {company.totalShares}
                                                    </div>
                                                    {/* Mini Price Chart */}
                                                    <div className="menu-chart">
                                                        <div className="menu-header" style={{ marginTop: '8px' }}>📈 Cenový vývoj</div>
                                                        {company.priceHistory && company.priceHistory.length > 0 ? (
                                                            <>
                                                                <svg viewBox="0 0 120 50" className="price-sparkline" style={{ overflow: 'visible' }}>
                                                                    {(() => {
                                                                        const prices = company.priceHistory.length > 1
                                                                            ? company.priceHistory
                                                                            : [company.baseSharePrice, company.priceHistory[0]];
                                                                        const min = Math.min(...prices);
                                                                        const max = Math.max(...prices);
                                                                        const range = max - min || 1;

                                                                        const points = prices.map((p, i) => {
                                                                            const x = 20 + (i / Math.max(1, prices.length - 1)) * 90;
                                                                            const y = 42 - ((p - min) / range) * 32;
                                                                            return `${x},${y}`;
                                                                        }).join(' ');

                                                                        const lastPrice = prices[prices.length - 1];
                                                                        const firstPrice = prices[0];
                                                                        const trend = lastPrice >= firstPrice ? '#4caf50' : '#e74c3c';

                                                                        return (
                                                                            <>
                                                                                {/* Y Axis */}
                                                                                <line x1="18" y1="5" x2="18" y2="45" stroke="#555" strokeWidth="1" />
                                                                                {/* X Axis */}
                                                                                <line x1="18" y1="45" x2="115" y2="45" stroke="#555" strokeWidth="1" />

                                                                                {/* Y Labels */}
                                                                                <text x="2" y="12" fill="#888" fontSize="6">{max}</text>
                                                                                <text x="2" y="44" fill="#888" fontSize="6">{min}</text>

                                                                                {/* Price line */}
                                                                                <polyline
                                                                                    fill="none"
                                                                                    stroke={trend}
                                                                                    strokeWidth="2"
                                                                                    points={points}
                                                                                />

                                                                                {/* Current point */}
                                                                                <circle
                                                                                    cx={20 + 90}
                                                                                    cy={42 - ((lastPrice - min) / range) * 32}
                                                                                    r="3"
                                                                                    fill={trend}
                                                                                />
                                                                            </>
                                                                        );
                                                                    })()}
                                                                </svg>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6rem', opacity: 0.6, marginLeft: '20px' }}>
                                                                    <span>Kolo {Math.max(1, game.round - company.priceHistory.length + 1)}</span>
                                                                    <span style={{ marginLeft: 'auto' }}>Kolo {game.round}</span>
                                                                </div>
                                                            </>
                                                        ) : (
                                                            <div style={{ fontSize: '0.7rem', color: '#666', padding: '8px', textAlign: 'center' }}>
                                                                Aktuální cena: <b style={{ color: '#ffd700' }}>{calculateSharePrice(company)}</b><br />
                                                                <span style={{ opacity: 0.6 }}>(Graf po 1. kole)</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', gap: '8px', fontSize: '0.85em', marginBottom: '6px', flexWrap: 'wrap' }}>
                                            <span>💰 <span style={{ color: '#ffd700' }}>{formatMoney(price)}</span></span>
                                            <span>🏦 <span style={{ color: '#4caf50' }}>{formatMoney(company.companyAccount)}</span></span>
                                            <span>📊 {float}/{myShares > 0 ? <span style={{ color: '#4caf50' }}>{myShares}</span> : '0'}</span>
                                        </div>

                                        <div style={{ display: 'flex', gap: '4px' }}>
                                            <button
                                                className="btn btn-success"
                                                style={{ flex: 1, padding: '4px', fontSize: '0.85em' }}
                                                disabled={float <= 0 || price > currentPlayer.cash}
                                                onClick={() => handleExchangeBuy(company.id)}
                                            >
                                                Koupit
                                            </button>
                                            {myShares > 0 && (
                                                <button
                                                    className="btn btn-danger"
                                                    style={{ flex: 1, padding: '4px', fontSize: '0.85em' }}
                                                    onClick={() => handleExchangeSell(company.id)}
                                                >
                                                    Prodat
                                                </button>
                                            )}
                                            {(() => {
                                                // Majority shareholder logic: must own more than float AND more than other players
                                                const sortedShareholders = [...shareholders].sort((a, b) => b.shareCount - a.shareCount);
                                                const maxShares = sortedShareholders.length > 0 ? sortedShareholders[0].shareCount : 0;
                                                const isLargestPlayer = myShares === maxShares && myShares > 0;
                                                const ownsMoreThanFloat = myShares > float;
                                                const isMajorityShareholder = isLargestPlayer && ownsMoreThanFloat;
                                                const largestHolder = sortedShareholders.length > 0 ? sortedShareholders[0] : null;
                                                const alreadyDeclared = game.dividendDeclaredThisRound?.[company.id];

                                                // Show dividend button only if player owns shares and company has funds
                                                if (myShares <= 0 || company.companyAccount <= 0) return null;

                                                if (alreadyDeclared) {
                                                    // Already declared this round
                                                    return (
                                                        <button
                                                            className="btn btn-gold tooltip-container tooltip-info tooltip-bottom"
                                                            style={{ flex: 1, padding: '4px', fontSize: '0.85em', opacity: 0.6 }}
                                                            disabled
                                                            data-tooltip="✅ Dividenda již byla vyhlášena v tomto kole"
                                                        >
                                                            ✓ Vyplaceno
                                                        </button>
                                                    );
                                                }

                                                if (!isMajorityShareholder) {
                                                    // Not majority shareholder - show lock with reason
                                                    let lockReason = 'Nejsi majoritní akcionář';
                                                    if (!isLargestPlayer && largestHolder) {
                                                        lockReason = `🔒 Potřebuješ nejvíce akcií!\n\nNejvětší akcionář: ${largestHolder.name} (${largestHolder.shareCount} ks)`;
                                                    } else if (!ownsMoreThanFloat) {
                                                        lockReason = `🔒 Potřebuješ víc akcií než je ve floatu!\n\nFloat: ${float} ks | Ty máš: ${myShares} ks`;
                                                    }
                                                    return (
                                                        <button
                                                            className="btn btn-gold tooltip-container tooltip-warning tooltip-bottom"
                                                            style={{ flex: 1, padding: '4px', fontSize: '0.85em', opacity: 0.5, cursor: 'not-allowed' }}
                                                            disabled
                                                            data-tooltip={lockReason}
                                                        >
                                                            🔒 Dividenda
                                                        </button>
                                                    );
                                                }

                                                // Is majority shareholder - can declare
                                                return (
                                                    <button
                                                        className="btn btn-gold tooltip-container tooltip-success tooltip-bottom"
                                                        style={{ flex: 1, padding: '4px', fontSize: '0.85em' }}
                                                        onClick={() => socketClient.declareDividend(company.id)}
                                                        data-tooltip={`👑 Jsi majoritní vlastník!\n\nVlastníš ${myShares} ks (float: ${float})\nKlikni pro vyplacení dividendy`}
                                                    >
                                                        👑 Dividenda
                                                    </button>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="modal-actions" style={{ marginTop: '20px', justifyContent: 'center' }}>
                            <button className="btn btn-gold" onClick={() => socketClient.endTurn()}>
                                ✓ Ukončit nákupy (Konec tahu)
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Admin Panel */}
            {(showAdminPanel || game.isAdminMode) && (
                <div className="admin-panel" style={{
                    position: 'fixed',
                    top: '80px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: 'rgba(30, 30, 30, 0.95)',
                    padding: '15px 20px',
                    borderRadius: '10px',
                    border: '2px solid #ff6b6b',
                    zIndex: 9999,
                    display: 'flex',
                    gap: '15px',
                    alignItems: 'center',
                    boxShadow: '0 4px 15px rgba(255, 0, 0, 0.3)'
                }}>
                    <span style={{ color: '#ff6b6b', fontWeight: 'bold' }}>🛠️ ADMIN</span>

                    <button
                        className={`btn ${game.isAdminMode ? 'btn-danger' : 'btn-secondary'}`}
                        onClick={() => socketClient.devToggleAdmin()}
                        style={{ padding: '4px 10px', fontSize: '0.85em' }}
                    >
                        {game.isAdminMode ? 'Vypnout' : 'Zapnout'}
                    </button>

                    {game.isAdminMode && isMyTurn && !diceResult && (
                        <>
                            <span style={{ color: '#888' }}>|</span>
                            <span>🎲</span>
                            <input
                                type="number"
                                min="1"
                                max="6"
                                value={adminDie1}
                                onChange={(e) => setAdminDie1(Math.min(6, Math.max(1, parseInt(e.target.value) || 1)))}
                                style={{ width: '40px', textAlign: 'center' }}
                            />
                            <span>+</span>
                            <input
                                type="number"
                                min="1"
                                max="6"
                                value={adminDie2}
                                onChange={(e) => setAdminDie2(Math.min(6, Math.max(1, parseInt(e.target.value) || 1)))}
                                style={{ width: '40px', textAlign: 'center' }}
                            />
                            <span>= {adminDie1 + adminDie2}</span>
                            <button
                                className="btn btn-gold"
                                onClick={() => socketClient.devRollDice(adminDie1, adminDie2)}
                                style={{ padding: '4px 10px', fontSize: '0.85em' }}
                            >
                                Hodit
                            </button>
                        </>
                    )}

                    <span style={{ color: '#666', fontSize: '0.75em' }}>(Ctrl+Shift+A)</span>
                </div>
            )}

            {/* Toast notifications */}
            <div className="toast-container">
                {toasts.map((toast) => (
                    <div
                        key={toast.id}
                        className={`toast ${toast.type}`}
                        onClick={() => removeToast(toast.id)}
                    >
                        {toast.message}
                    </div>
                ))}
            </div>

            {/* Admin Toolbar (Hamburger) */}
            {game.isAdminMode && (
                <div className="admin-toolbar">
                    <button
                        className="btn btn-icon admin-menu-btn"
                        onClick={() => setShowAdminPanel(!showAdminPanel)}
                        title="Admin Menu"
                    >
                        🛠️
                    </button>
                    {showAdminPanel && (
                        <div className="admin-dropdown">
                            <button onClick={() => setShowFinancialLog(true)}>📜 Finanční historie</button>
                            <div className="admin-divider"></div>
                            {/* Existing admin controls could go here or remain in their own overlay */}
                            <div className="admin-dice-controls">
                                <span>Hod:</span>
                                <input type="number" value={adminDie1} onChange={e => setAdminDie1(Number(e.target.value))} min="1" max="6" />
                                <input type="number" value={adminDie2} onChange={e => setAdminDie2(Number(e.target.value))} min="1" max="6" />
                                <button onClick={() => socketClient.devRollDice(adminDie1, adminDie2)}>Hodit</button>
                            </div>
                            <div className="admin-divider"></div>
                            <div className="admin-event-controls">
                                <span>🎴 Event karta:</span>
                                <select
                                    onChange={(e) => {
                                        if (e.target.value) {
                                            socketClient.devDrawEvent(e.target.value);
                                            e.target.value = '';
                                        }
                                    }}
                                    style={{ maxWidth: '150px', fontSize: '0.85em' }}
                                >
                                    <option value="">-- Vybrat --</option>
                                    {EVENT_DECK.map(card => (
                                        <option key={card.id} value={card.id}>
                                            {card.id}: {card.title}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="admin-divider"></div>
                            <div className="admin-ipo-controls" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>🚀 IPO:</span>
                                <button
                                    onClick={() => socketClient.devStartIPO()}
                                    style={{ background: 'linear-gradient(135deg, #f1c40f, #f39c12)', color: '#2c3e50', fontWeight: 'bold' }}
                                >
                                    Spustit
                                </button>
                            </div>
                            <div className="admin-divider"></div>
                            <div className="admin-money-controls">
                                <span>💰 Cash:</span>
                                <input
                                    type="number"
                                    placeholder="Částka"
                                    style={{ width: '80px', marginRight: '5px' }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            const val = parseInt((e.target as HTMLInputElement).value);
                                            if (!isNaN(val) && val !== 0 && playerId) {
                                                socketClient.devAddCash(playerId, val);
                                                (e.target as HTMLInputElement).value = '';
                                            }
                                        }
                                    }}
                                />
                                <button
                                    onClick={(e) => {
                                        const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                                        const val = parseInt(input.value);
                                        if (!isNaN(val) && val !== 0 && playerId) {
                                            socketClient.devAddCash(playerId, val);
                                            input.value = '';
                                        }
                                    }}
                                    style={{ fontSize: '0.8em', padding: '2px 5px' }}
                                >
                                    Přidat
                                </button>
                            </div>
                            <div className="admin-divider"></div>
                            <button
                                onClick={() => {
                                    if (confirm('Opravdu ukončit hru?')) {
                                        socketClient.leaveGame();
                                    }
                                }}
                                style={{ backgroundColor: '#d32f2f', color: 'white', marginTop: '5px' }}
                            >
                                🚪 Opustit hru
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Financial Log Modal */}
            {showFinancialLog && (
                <div className="modal-overlay" onClick={() => setShowFinancialLog(false)}>
                    <div className="modal-content financial-log-modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Transakční historie</h2>
                            <button className="close-btn" onClick={() => setShowFinancialLog(false)}>×</button>
                        </div>
                        <div className="modal-body">
                            <table className="financial-table">
                                <thead>
                                    <tr>
                                        <th>Kolo</th>
                                        <th>Čas</th>
                                        <th>Subjekt</th>
                                        <th>Typ</th>
                                        <th>Částka</th>
                                        <th>Důvod</th>
                                        <th>Protistrana</th>
                                        <th>Detail</th>
                                        <th>Zůstatek</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {[...(game.financialHistory || [])].reverse().map((record) => (
                                        <tr key={record.id} className={`row-${record.type.toLowerCase()}`}>
                                            <td>{record.round}</td>
                                            <td>{new Date(record.timestamp).toLocaleTimeString()}</td>
                                            <td className="font-bold">{record.entityName}</td>
                                            <td>
                                                <span className={`badge badge-${record.type.toLowerCase()}`}>
                                                    {record.type}
                                                </span>
                                            </td>
                                            <td className={`amount ${['INCOME', 'LOAN'].includes(record.type) ? 'text-success' : 'text-danger'}`}>
                                                {['INCOME', 'LOAN'].includes(record.type) ? '+' : '-'}{formatMoney(record.amount)}
                                            </td>
                                            <td>{record.reason}</td>
                                            <td>{record.counterpartyName || '-'}</td>
                                            <td>
                                                <span title={record.entityId} style={{ fontSize: '0.8em', opacity: 0.7 }}>
                                                    {record.id.substring(0, 4)}...
                                                </span>
                                            </td>
                                            <td className="font-mono">{formatMoney(record.balanceAfter)}</td>
                                        </tr>
                                    ))}
                                    {(game.financialHistory || []).length === 0 && (
                                        <tr>
                                            <td colSpan={9} style={{ textAlign: 'center', padding: '20px' }}>
                                                Žádné transakce
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Event Choice Modal */}
            {activeEventDetails && (
                <EventChoiceModal
                    card={activeEventDetails.card}
                    details={activeEventDetails.details}
                    onClose={() => setActiveEventDetails(null)}
                />
            )}

            {/* Blackjack Modal */}
            {game.blackjackState && game.blackjackState.active && (
                <BlackjackModal
                    state={game.blackjackState}
                    playerCash={currentPlayer.cash}
                    onStart={(bet) => socketClient.blackjackStart(bet)}
                    onHit={() => socketClient.blackjackHit()}
                    onStand={() => socketClient.blackjackStand()}
                    onDecline={() => socketClient.blackjackDecline()}
                    isSpectating={game.blackjackState.playerId !== playerId}
                />
            )}

            {/* Slots Modal */}
            {game.slotsState && game.slotsState.active && (
                <SlotsModal
                    state={game.slotsState}
                    playerId={playerId!}
                    playerCash={currentPlayer.cash}
                    onStart={(bet) => socketClient.slotsStart(bet)}
                    onSpin={() => socketClient.slotsSpin()}
                    onDecline={() => socketClient.slotsDecline()}
                />
            )}

            {/* IPO Modal */}
            {game.ipoState && <IPOModal />}
        </div>
    );
}

