// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Zustand Game Store
// ============================================

import { create } from 'zustand';
import {
    GameState,
    Player,
    LogEntry,
    MacroCard,
    EventCard,
    DiceRollResult,
    CharacterId,
} from '@dostihy-dane/shared';

export type Screen = 'landing' | 'lobby' | 'game';

interface Toast {
    id: string;
    message: string;
    type: 'info' | 'success' | 'error';
}

interface GameStore {
    // Connection state
    isConnected: boolean;
    socketId: string | null;

    // Player state
    playerId: string | null;
    playerToken: string | null;
    playerName: string;
    characterId: CharacterId;

    // Room state
    roomCode: string | null;
    isHost: boolean;

    // Screen state
    currentScreen: Screen;

    // Game state
    game: GameState | null;

    // UI state
    diceResult: DiceRollResult | null;
    isRolling: boolean;
    currentMacroCard: MacroCard | null;
    currentEventCard: EventCard | null;
    activeEventDetails: any | null; // For interactive events
    ipoTotalPledged: number;
    toasts: Toast[];

    // Actions
    setConnected: (connected: boolean, socketId?: string) => void;
    setPlayerInfo: (playerId: string, token: string) => void;
    setPlayerName: (name: string) => void;
    setCharacterId: (id: CharacterId) => void;
    setRoomCode: (code: string | null) => void;
    setIsHost: (isHost: boolean) => void;
    setScreen: (screen: Screen) => void;
    setGame: (game: GameState) => void;
    updatePlayer: (playerId: string, updates: Partial<Player>) => void;
    setDiceResult: (result: DiceRollResult | null) => void;
    setIsRolling: (rolling: boolean) => void;
    setMacroCard: (card: MacroCard | null) => void;
    setEventCard: (card: EventCard | null) => void;
    setActiveEventDetails: (details: any | null) => void;
    setIpoTotalPledged: (amount: number) => void;
    addLog: (log: LogEntry) => void;
    addToast: (message: string, type: Toast['type']) => void;
    removeToast: (id: string) => void;
    reset: () => void;
}

const initialState = {
    isConnected: false,
    socketId: null,
    playerId: null,
    playerToken: null,
    playerName: '',
    characterId: 'magnate' as CharacterId,
    roomCode: null,
    isHost: false,
    currentScreen: 'landing' as Screen,
    game: null,
    diceResult: null,
    isRolling: false,
    currentMacroCard: null,
    currentEventCard: null,
    activeEventDetails: null,
    ipoTotalPledged: 0,
    toasts: [],
};

export const useGameStore = create<GameStore>((set, get) => ({
    ...initialState,

    setConnected: (connected, socketId) => set({
        isConnected: connected,
        socketId: socketId || null
    }),

    setActiveEventDetails: (details) => set({ activeEventDetails: details }),

    setIpoTotalPledged: (amount) => set({ ipoTotalPledged: amount }),

    setPlayerInfo: (playerId, token) => {
        set({ playerId, playerToken: token });
        // Store in localStorage for reconnect
        localStorage.setItem('dostihy_playerId', playerId);
        localStorage.setItem('dostihy_token', token);
    },

    setPlayerName: (name) => set({ playerName: name }),

    setCharacterId: (id) => set({ characterId: id }),

    setRoomCode: (code) => {
        set({ roomCode: code });
        if (code) {
            localStorage.setItem('dostihy_roomCode', code);
        } else {
            localStorage.removeItem('dostihy_roomCode');
        }
    },

    setIsHost: (isHost) => set({ isHost }),

    setScreen: (screen) => set({ currentScreen: screen }),

    setGame: (game) => {
        const { game: previousGame } = get();
        // Reset local UI state when turn changes
        if (previousGame && previousGame.currentPlayerIndex !== game.currentPlayerIndex) {
            set({ diceResult: null, isRolling: false });
        }
        set({ game });
    },

    updatePlayer: (playerId, updates) => {
        const { game } = get();
        if (!game) return;

        const playerIndex = game.players.findIndex(p => p.id === playerId);
        if (playerIndex === -1) return;

        const updatedPlayers = [...game.players];
        updatedPlayers[playerIndex] = { ...updatedPlayers[playerIndex], ...updates };

        set({ game: { ...game, players: updatedPlayers } });
    },

    setDiceResult: (result) => set({ diceResult: result }),

    setIsRolling: (rolling) => set({ isRolling: rolling }),

    setMacroCard: (card) => set({ currentMacroCard: card }),

    setEventCard: (card) => set({ currentEventCard: card }),

    addLog: (log) => {
        // This is now primarily for immediate visual feedback if needed, 
        // but since logs are in GameState, they will sync automatically.
        // We'll update the game object directly if it exists.
        const { game } = get();
        if (game) {
            const updatedLogs = [...game.logs, log].slice(-100);
            set({ game: { ...game, logs: updatedLogs } });
        }
    },

    addToast: (message, type) => {
        const id = Date.now().toString();
        const { toasts } = get();
        set({ toasts: [...toasts, { id, message, type }] });

        // Auto-remove after 3 seconds
        setTimeout(() => {
            get().removeToast(id);
        }, 3000);
    },

    removeToast: (id) => {
        const { toasts } = get();
        set({ toasts: toasts.filter(t => t.id !== id) });
    },

    reset: () => {
        localStorage.removeItem('dostihy_playerId');
        localStorage.removeItem('dostihy_token');
        localStorage.removeItem('dostihy_roomCode');
        set(initialState);
    },
}));

// Selectors
export const useCurrentPlayer = () => {
    const { game, playerId } = useGameStore();
    if (!game || !playerId) return null;
    return game.players.find(p => p.id === playerId) || null;
};

export const useIsMyTurn = () => {
    const { game, playerId } = useGameStore();
    if (!game || !playerId || game.phase !== 'RUNNING') return false;
    const currentPlayerId = game.turnOrder[game.currentPlayerIndex];
    return currentPlayerId === playerId;
};

export const useCurrentTurnPlayer = () => {
    const { game } = useGameStore();
    if (!game || game.phase !== 'RUNNING') return null;
    const playerId = game.turnOrder[game.currentPlayerIndex];
    return game.players.find(p => p.id === playerId) || null;
};
