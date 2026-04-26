// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Landing Page
// ============================================

import { useState, useEffect } from 'react';
import { useGameStore } from '../store/gameStore';
import { socketClient } from '../socket';
import { CharacterId } from '@dostihy-dane/shared';
import logoImg from '../assets/logo.png';
import bgVideo from '../assets/back-vid.mp4';
import './Landing.css';

const CHARACTERS: { id: CharacterId; name: string; description: string }[] = [
    { id: 'magnate', name: 'Magnát', description: 'Průmyslový baron' },
    { id: 'politician', name: 'Politik', description: 'Mistr lobbingu' },
    { id: 'banker', name: 'Bankéř', description: 'Finanční génius' },
];

export default function Landing() {
    const [mode, setMode] = useState<'menu' | 'create' | 'join'>('menu');
    const [playerName, setPlayerName] = useState('');
    const [roomCode, setRoomCode] = useState('');
    const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>('magnate');

    const { isConnected, setPlayerName: storeSetName, setCharacterId } = useGameStore();

    useEffect(() => {
        socketClient.connect();
    }, []);

    const handleCreate = () => {
        if (!playerName.trim()) return;
        storeSetName(playerName);
        setCharacterId(selectedCharacter);
        socketClient.createRoom(playerName, selectedCharacter);
    };

    const handleJoin = () => {
        if (!playerName.trim() || !roomCode.trim()) return;
        storeSetName(playerName);
        setCharacterId(selectedCharacter);
        socketClient.joinRoom(roomCode, playerName, selectedCharacter);
    };

    return (
        <div className="landing">
            <video className="bg-video" autoPlay muted loop playsInline>
                <source src={bgVideo} type="video/mp4" />
            </video>
            <div className="bg-overlay" />

            <div className="landing-content">
                <img src={logoImg} alt="Dostihy & Daně" className="logo" />

                <div className="connection-status">
                    <span className={`status-dot ${isConnected ? 'connected' : 'disconnected'}`} />
                    {isConnected ? 'Připojeno' : 'Připojování...'}
                </div>

                {mode === 'menu' && (
                    <div className="glass-panel menu-panel">
                        <button
                            className="btn btn-primary w-full"
                            onClick={() => setMode('create')}
                            disabled={!isConnected}
                        >
                            Vytvořit Místnost
                        </button>
                        <button
                            className="btn btn-secondary w-full"
                            onClick={() => setMode('join')}
                            disabled={!isConnected}
                        >
                            Připojit se
                        </button>
                    </div>
                )}

                {mode === 'create' && (
                    <div className="glass-panel form-panel">
                        <h2>Vytvořit Místnost</h2>

                        <div className="form-group">
                            <label>Tvé jméno</label>
                            <input
                                type="text"
                                className="input w-full"
                                placeholder="Zadej jméno..."
                                value={playerName}
                                onChange={(e) => setPlayerName(e.target.value)}
                                maxLength={20}
                            />
                        </div>

                        <div className="form-group">
                            <label>Vyber postavu</label>
                            <div className="character-select">
                                {CHARACTERS.map(char => (
                                    <button
                                        key={char.id}
                                        className={`character-card ${selectedCharacter === char.id ? 'selected' : ''}`}
                                        onClick={() => setSelectedCharacter(char.id)}
                                    >
                                        <span className="character-icon">
                                            {char.id === 'magnate' && '🎩'}
                                            {char.id === 'politician' && '🗳️'}
                                            {char.id === 'banker' && '💰'}
                                        </span>
                                        <span className="character-name">{char.name}</span>
                                        <span className="character-desc">{char.description}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="form-actions">
                            <button className="btn btn-secondary" onClick={() => setMode('menu')}>
                                Zpět
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={handleCreate}
                                disabled={!playerName.trim()}
                            >
                                Vytvořit
                            </button>
                        </div>
                    </div>
                )}

                {mode === 'join' && (
                    <div className="glass-panel form-panel">
                        <h2>Připojit se</h2>

                        <div className="form-group">
                            <label>Kód místnosti</label>
                            <input
                                type="text"
                                className="input w-full room-code-input"
                                placeholder="XXXXXX"
                                value={roomCode}
                                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                                maxLength={6}
                            />
                        </div>

                        <div className="form-group">
                            <label>Tvé jméno</label>
                            <input
                                type="text"
                                className="input w-full"
                                placeholder="Zadej jméno..."
                                value={playerName}
                                onChange={(e) => setPlayerName(e.target.value)}
                                maxLength={20}
                            />
                        </div>

                        <div className="form-group">
                            <label>Vyber postavu</label>
                            <div className="character-select">
                                {CHARACTERS.map(char => (
                                    <button
                                        key={char.id}
                                        className={`character-card ${selectedCharacter === char.id ? 'selected' : ''}`}
                                        onClick={() => setSelectedCharacter(char.id)}
                                    >
                                        <span className="character-icon">
                                            {char.id === 'magnate' && '🎩'}
                                            {char.id === 'politician' && '🗳️'}
                                            {char.id === 'banker' && '💰'}
                                        </span>
                                        <span className="character-name">{char.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="form-actions">
                            <button className="btn btn-secondary" onClick={() => setMode('menu')}>
                                Zpět
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={handleJoin}
                                disabled={!playerName.trim() || roomCode.length !== 6}
                            >
                                Připojit
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
