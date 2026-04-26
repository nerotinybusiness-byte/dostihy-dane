import React, { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { socketClient } from '../socket';
import { EventCard, formatMoney } from '@dostihy-dane/shared';

interface EventChoiceModalProps {
    card: EventCard;
    details: any;
    onClose: () => void;
}

export const EventChoiceModal: React.FC<EventChoiceModalProps> = ({ card, details, onClose }) => {
    const { game, playerId } = useGameStore();
    const [selectedTarget, setSelectedTarget] = useState<string>('');

    if (!game) return null;

    // Check if this player is the one who drew the card (current player on turn)
    const currentPlayer = game.players.find((_, idx) => idx === game.currentPlayerIndex);
    const isMyTurn = currentPlayer?.id === playerId;

    const handleChoice = (choice: string) => {
        if (!isMyTurn) return; // Extra safety
        socketClient.eventChoice(choice, selectedTarget || undefined);
        onClose();
    };

    // Spectator view - show card info but no interaction
    const SpectatorOverlay = () => (
        <div style={{
            marginTop: '15px',
            padding: '12px',
            background: 'rgba(0, 0, 0, 0.6)',
            borderRadius: '8px',
            border: '1px solid #666',
            textAlign: 'center'
        }}>
            <p style={{ color: '#ffd700', margin: 0, fontWeight: 'bold' }}>
                👁️ Sleduješ rozhodnutí hráče {currentPlayer?.name}
            </p>
            <p style={{ color: '#aaa', margin: '5px 0 0', fontSize: '0.85em' }}>
                Pouze hráč na tahu může reagovat na tuto událost.
            </p>
        </div>
    );

    // --- JAIL (Zatčení) ---
    if (card.effectType === 'JAIL' && details.bailType === 'POLICE') {
        const cost = details.bailCost;
        const canPay = (game.players.find(p => p.id === playerId)?.cash || 0) >= cost;

        return (
            <div className="modal-overlay">
                <div className="modal-content" style={{ border: '2px solid #e74c3c', background: 'linear-gradient(135deg, #2c3e50 0%, #000000 100%)' }}>
                    <h2 style={{ color: '#e74c3c' }}>🚔 {card.title}</h2>
                    <p>{card.description}</p>
                    <div style={{ margin: '20px 0', fontSize: '1.2em' }}>
                        Kauce: <span style={{ color: '#f1c40f' }}>{formatMoney(cost)}</span>
                    </div>
                    {isMyTurn ? (
                        <>
                            <div className="modal-actions">
                                <button
                                    className="btn btn-primary"
                                    disabled={!canPay}
                                    onClick={() => handleChoice('PAY')}
                                    style={{ background: '#27ae60' }}
                                >
                                    Zaplatit kauci ({formatMoney(cost)})
                                </button>
                                <button
                                    className="btn btn-danger"
                                    onClick={() => handleChoice('JAIL')}
                                >
                                    Jít do vězení ({card.effectPayload.turns || 3} kola)
                                </button>
                            </div>
                            {!canPay && <p style={{ color: '#e74c3c', fontSize: '0.9em' }}>Nemáte dostatek hotovosti na kauci.</p>}
                        </>
                    ) : (
                        <SpectatorOverlay />
                    )}
                </div>
            </div>
        );
    }

    // --- FREEZE_CF (Stávka) ---
    if (card.effectType === 'FREEZE_CF' && details.targetCompanyId) {
        const company = game.companies.find(c => c.id === details.targetCompanyId);
        const cost = company?.companyAccount || 0;
        const turns = card.effectPayload.turns || 3;

        return (
            <div className="modal-overlay">
                <div className="modal-content" style={{ border: '2px solid #e67e22', background: 'linear-gradient(135deg, #1f1c2c 0%, #928DAB 100%)' }}>
                    <h2 style={{ color: '#e67e22' }}>📢 {card.title}</h2>
                    <p>Odbory ve firmě <b>{company?.name}</b> vyhlásily stávku!</p>
                    <p>{card.description}</p>
                    <div style={{ margin: '20px 0', textAlign: 'left' }}>
                        <p>Možnosti:</p>
                        <ul>
                            <li><b>Zaplatit požadavky:</b> Vyprázdnit účet firmy ({formatMoney(cost)}).</li>
                            <li><b>Neustoupit:</b> Firma bude zmrazena na {turns} kola (žádné CF).</li>
                        </ul>
                    </div>
                    {isMyTurn ? (
                        <div className="modal-actions">
                            <button
                                className="btn btn-warning"
                                onClick={() => { socketClient.eventChoice('PAY', details.targetCompanyId); onClose(); }}
                            >
                                Zaplatit požadavky (Účet: {formatMoney(cost)})
                            </button>
                            <button
                                className="btn btn-secondary"
                                onClick={() => { socketClient.eventChoice('FREEZE', details.targetCompanyId); onClose(); }}
                            >
                                Nechat stávkovat (Freeze {turns})
                            </button>
                        </div>
                    ) : (
                        <SpectatorOverlay />
                    )}
                </div>
            </div>
        );
    }

    // --- HEAT_CHANGE (Spin Doctor) ---
    if (card.effectType === 'HEAT_CHANGE' && card.effectPayload.heatTransfer) {
        const targets = game.players.filter(p => p.id !== playerId && !p.isSpectator);

        return (
            <div className="modal-overlay">
                <div className="modal-content" style={{ border: '2px solid #9b59b6', background: '#1a1a1a' }}>
                    <h2 style={{ color: '#9b59b6' }}>🕵️ {card.title}</h2>
                    <p>{card.description}</p>
                    {isMyTurn ? (
                        <>
                            <p>Vyberte soupeře, na kterého "hodíte špínu" (přenesete Heat):</p>
                            <div className="target-list" style={{ display: 'grid', gap: '10px', margin: '20px 0' }}>
                                {targets.map(t => (
                                    <button
                                        key={t.id}
                                        className={`btn ${selectedTarget === t.id ? 'btn-primary' : 'btn-secondary'}`}
                                        onClick={() => setSelectedTarget(t.id)}
                                    >
                                        {t.name} (Heat: {t.heat})
                                    </button>
                                ))}
                            </div>
                            <div className="modal-actions">
                                <button
                                    className="btn btn-success"
                                    disabled={!selectedTarget}
                                    onClick={() => handleChoice('TARGET')}
                                >
                                    Potvrdit cíl
                                </button>
                            </div>
                        </>
                    ) : (
                        <SpectatorOverlay />
                    )}
                </div>
            </div>
        );
    }

    // Default fallback (should not happen for interactive cards)
    return (
        <div className="modal-overlay">
            <div className="modal-content">
                <h2>{card.title}</h2>
                <p>{card.description}</p>
                <button className="btn btn-primary" onClick={onClose}>Pokračovat</button>
            </div>
        </div>
    );
};
