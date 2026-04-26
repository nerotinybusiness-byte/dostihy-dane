// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Lobby Page
// ============================================


import { useGameStore } from '../store/gameStore';
import { socketClient } from '../socket';

import './Lobby.css';

export default function Lobby() {
    const {
        roomCode,
        playerId,
        isHost,
        game,
        toasts,
        removeToast,
    } = useGameStore();

    if (!game) return null;

    const players = game.players;
    // In admin mode, allow starting with 1 player
    const canStart = (game.isAdminMode && players.length >= 1) ||
        (players.length >= 2 && players.every(p => p.isReady || p.isHost));
    const currentPlayer = players.find(p => p.id === playerId);

    const copyRoomCode = () => {
        navigator.clipboard.writeText(roomCode || '');
        useGameStore.getState().addToast('Kód zkopírován!', 'success');
    };

    const toggleReady = () => {
        socketClient.setReady(!currentPlayer?.isReady);
    };

    const handleStart = () => {
        if (canStart && isHost) {
            socketClient.startGame();
        }
    };

    const handleLeave = () => {
        socketClient.leaveRoom();
        useGameStore.getState().setScreen('landing');
    };

    const handleKick = (targetId: string) => {
        if (isHost && targetId !== playerId) {
            socketClient.kickPlayer(targetId);
        }
    };

    return (
        <div className="lobby">
            <div className="bg-overlay" />

            <div className="lobby-content">
                <div className="lobby-header">
                    <h1>Čekárna</h1>
                    <div className="room-code-display" onClick={copyRoomCode}>
                        <span className="room-code-label">Kód místnosti</span>
                        <span className="room-code-value">{roomCode}</span>
                        <span className="copy-hint">📋 Klikni pro zkopírování</span>
                    </div>
                </div>

                {/* Admin Mode Toggle for Host */}
                {isHost && (
                    <div style={{
                        display: 'flex',
                        justifyContent: 'center',
                        marginBottom: '15px',
                        gap: '10px',
                        alignItems: 'center'
                    }}>
                        <button
                            className={`btn ${game.isAdminMode ? 'btn-danger' : 'btn-secondary'}`}
                            onClick={() => socketClient.devToggleAdmin()}
                            style={{ padding: '8px 15px' }}
                        >
                            🛠️ Admin Mód: {game.isAdminMode ? 'ZAPNUT' : 'VYPNUT'}
                        </button>
                        {game.isAdminMode && (
                            <span style={{ color: '#ff6b6b', fontSize: '0.9em' }}>
                                (Solo hra povolena)
                            </span>
                        )}
                    </div>
                )}

                <div className="glass-panel players-panel">
                    <h3>Hráči ({players.length}/6)</h3>
                    <div className="players-list">
                        {players.map((player) => (
                            <div
                                key={player.id}
                                className={`player-card ${player.id === playerId ? 'is-me' : ''}`}
                            >
                                <div className="player-avatar">
                                    {player.characterId === 'magnate' && '🎩'}
                                    {player.characterId === 'politician' && '🗳️'}
                                    {player.characterId === 'banker' && '💰'}
                                </div>
                                <div className="player-info">
                                    <span className="player-name">
                                        {player.name}
                                        {player.isHost && <span className="host-badge">👑 Host</span>}
                                        {player.id === playerId && <span className="you-badge">(Ty)</span>}
                                    </span>
                                    <span className={`ready-status ${player.isReady ? 'ready' : 'not-ready'}`}>
                                        {player.isReady ? '✓ Připraven' : '○ Čeká'}
                                    </span>
                                </div>
                                {isHost && player.id !== playerId && (
                                    <button
                                        className="btn-kick"
                                        onClick={() => handleKick(player.id)}
                                        title="Vyhodit hráče"
                                    >
                                        ✕
                                    </button>
                                )}
                            </div>
                        ))}

                        {/* Empty slots */}
                        {Array.from({ length: 6 - players.length }).map((_, i) => (
                            <div key={`empty-${i}`} className="player-card empty">
                                <div className="player-avatar">?</div>
                                <span className="player-name">Volné místo</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="lobby-actions">
                    <button
                        className="btn btn-secondary"
                        onClick={handleLeave}
                    >
                        Odejít
                    </button>

                    {!isHost ? (
                        <button
                            className={`btn ${currentPlayer?.isReady ? 'btn-danger' : 'btn-primary'}`}
                            onClick={toggleReady}
                        >
                            {currentPlayer?.isReady ? 'Zrušit připravenost' : 'Jsem připraven'}
                        </button>
                    ) : (
                        <button
                            className="btn btn-primary"
                            onClick={handleStart}
                            disabled={!canStart}
                        >
                            {canStart
                                ? (game.isAdminMode && players.length === 1 ? 'Spustit SOLO hru' : 'Spustit hru')
                                : `Čekám na hráče (min. 2)`}
                        </button>
                    )}
                </div>

                <div className="lobby-info">
                    <p>Sdílejte kód místnosti s přáteli pro připojení.</p>
                    <p>Hostitel může spustit hru, když jsou všichni připraveni.</p>
                </div>
            </div>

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
        </div>
    );
}
