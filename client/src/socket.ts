// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Socket.IO Client
// ============================================

import { io, Socket } from 'socket.io-client';
import {
    C2S_EVENTS,
    S2C_EVENTS,
    CharacterId,
} from '@dostihy-dane/shared';
import { useGameStore } from './store/gameStore';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || `http://${window.location.hostname}:3001`;

class SocketClient {
    private socket: Socket | null = null;
    private reconnectAttempts = 0;
    private maxReconnectAttempts = 5;

    connect(): void {
        if (this.socket?.connected) return;

        this.socket = io(SERVER_URL, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionAttempts: this.maxReconnectAttempts,
            reconnectionDelay: 1000,
        });

        this.setupEventListeners();
    }

    disconnect(): void {
        this.socket?.disconnect();
        this.socket = null;
    }

    private setupEventListeners(): void {
        if (!this.socket) return;

        const store = useGameStore.getState();

        // Connection events
        this.socket.on('connect', () => {
            console.log('Connected to server');
            store.setConnected(true, this.socket?.id);
            this.reconnectAttempts = 0;

            // Try to reconnect to existing game
            const token = localStorage.getItem('dostihy_token');
            const roomCode = localStorage.getItem('dostihy_roomCode');
            if (token && roomCode) {
                this.reconnect(roomCode, localStorage.getItem('dostihy_playerId') || '', token);
            }
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
            store.setConnected(false);
        });

        this.socket.on('connect_error', (error) => {
            console.error('Connection error:', error);
            this.reconnectAttempts++;
            if (this.reconnectAttempts >= this.maxReconnectAttempts) {
                store.addToast('Nelze se připojit k serveru', 'error');
            }
        });

        // Game events
        this.socket.on(S2C_EVENTS.CONNECTED, (data) => {
            console.log('Server acknowledged connection:', data.socketId);
        });

        this.socket.on(S2C_EVENTS.ERROR, (data) => {
            console.error('Server error:', data.message);
            store.addToast(data.message, 'error');
        });

        this.socket.on(S2C_EVENTS.ROOM_CREATED, (data) => {
            store.setRoomCode(data.roomCode);
            store.setPlayerInfo(data.playerId, data.token);
            store.setIsHost(true);
            store.setGame(data.game);
            store.setScreen('lobby');
            store.addToast(`Místnost ${data.roomCode} vytvořena`, 'success');
        });

        this.socket.on(S2C_EVENTS.ROOM_JOINED, (data) => {
            store.setRoomCode(data.roomCode);
            store.setPlayerInfo(data.playerId, data.token);
            store.setGame(data.game);

            // Check if this player is host
            const player = data.game?.players.find((p: any) => p.id === data.playerId);
            store.setIsHost(player?.isHost || false);

            if (data.game?.phase === 'RUNNING') {
                store.setScreen('game');
            } else {
                store.setScreen('lobby');
            }

            store.addToast('Připojeno do místnosti', 'success');
        });

        this.socket.on(S2C_EVENTS.PLAYER_JOINED, (data) => {
            const game = useGameStore.getState().game;
            if (!game) return;

            // Add new player to game
            const updatedPlayers = [...game.players];
            if (!updatedPlayers.find(p => p.id === data.player.id)) {
                updatedPlayers.push(data.player);
            }

            store.setGame({ ...game, players: updatedPlayers });

            if (!data.reconnected) {
                store.addToast(`${data.player.name} se připojil`, 'info');
            }
        });

        this.socket.on(S2C_EVENTS.PLAYER_LEFT, (data) => {
            const game = useGameStore.getState().game;
            if (!game) return;

            const player = game.players.find(p => p.id === data.playerId);
            if (player) {
                store.addToast(`${player.name} odešel`, 'info');
            }

            const updatedPlayers = game.players.filter(p => p.id !== data.playerId);
            store.setGame({ ...game, players: updatedPlayers });
        });

        this.socket.on(S2C_EVENTS.PLAYER_READY, (data) => {
            store.updatePlayer(data.playerId, { isReady: data.ready });
        });

        this.socket.on(S2C_EVENTS.PLAYER_KICKED, (data) => {
            const { playerId } = useGameStore.getState();
            if (data.playerId === playerId) {
                store.reset();
                store.addToast('Byl jsi vyhozen z místnosti', 'error');
            }
        });

        this.socket.on(S2C_EVENTS.GAME_STARTING, (data) => {
            store.addToast(`Hra začíná za ${data.countdown}...`, 'info');
        });

        this.socket.on(S2C_EVENTS.GAME_STATE, (data) => {
            store.setGame(data.game);
            if (data.game.phase === 'RUNNING') {
                store.setScreen('game');
            }
        });


        this.socket.on(S2C_EVENTS.MACRO_CARD, (data) => {
            store.setMacroCard(data.card);
            store.addToast(`Makro: ${data.card.title}`, 'info');
        });

        this.socket.on(S2C_EVENTS.EVENT_CARD, (data) => {
            store.setEventCard(data.card);
            if (data.effectResult && data.effectResult.details && data.effectResult.details.waitingForInput) {
                store.setActiveEventDetails({ card: data.card, details: data.effectResult.details });
            }
        });

        this.socket.on(S2C_EVENTS.EVENT_RESOLVED, () => {
            store.setActiveEventDetails(null);
        });

        this.socket.on(S2C_EVENTS.TURN_START, (data) => {
            const game = useGameStore.getState().game;
            const player = game?.players.find(p => p.id === data.playerId);
            const isMyTurn = data.playerId === useGameStore.getState().playerId;

            if (isMyTurn) {
                store.addToast('Jsi na tahu!', 'info');
            } else if (player) {
                store.addToast(`${player.name} je na tahu`, 'info');
            }
        });

        this.socket.on(S2C_EVENTS.DICE_RESULT, (data) => {
            store.setDiceResult(data);
            store.setIsRolling(false);
        });

        this.socket.on(S2C_EVENTS.PLAYER_MOVED, (data) => {
            store.updatePlayer(data.playerId, { position: data.to });
        });

        this.socket.on(S2C_EVENTS.START_BONUS, (data) => {
            const type = data.type === 'land' ? 'dopadl na START' : 'prošel START';
            store.addToast(`+${data.amount} (${type})`, 'success');
        });

        this.socket.on(S2C_EVENTS.BANK_LOAN_TAKEN, (data) => {
            store.addToast(`Bankovní půjčka: +${data.amount}`, 'info');
        });

        this.socket.on(S2C_EVENTS.POLITICS_BRIBED, (_data) => {
            store.addToast(`Úplatek: Influence +1`, 'info');
        });

        this.socket.on(S2C_EVENTS.GRAY_LOAN_TAKEN, (data) => {
            store.addToast(`Šedá půjčka: +${data.cash}, Heat +${data.heat}`, 'info');
        });

        this.socket.on(S2C_EVENTS.GAME_ENDED, (_data) => {
            store.addToast('Hra skončila!', 'info');
        });

        this.socket.on(S2C_EVENTS.JAIL_ENTER, (_data) => {
            store.addToast('Jdeš do vězení!', 'error');
        });

        this.socket.on(S2C_EVENTS.JAIL_TURN_SKIP, (data) => {
            store.addToast(`Ve vězení: ${data.remainingTurns} kol zbývá`, 'info');
        });

        this.socket.on(S2C_EVENTS.JAIL_RELEASE, () => {
            store.addToast('Propuštěn z vězení!', 'success');
        });

        this.socket.on(S2C_EVENTS.LOG_ENTRY, (data) => {
            store.addLog(data.entry);
        });

        // Blackjack events
        this.socket.on(S2C_EVENTS.BLACKJACK_RESULT, (data: { result: string; bet: number; payout: number }) => {
            const resultTexts: Record<string, string> = {
                BLACKJACK: 'Blackjack! 🎉',
                WIN: 'Výhra! ✅',
                PUSH: 'Remíza 🤝',
                LOSE: 'Prohra ❌',
                BUST: 'Přetaženo! 💥',
            };
            const resultText = resultTexts[data.result] || data.result;

            if (data.payout > 0) {
                store.addToast(`${resultText} +$${data.payout}`, 'success');
            } else {
                store.addToast(`${resultText} -$${data.bet}`, 'error');
            }
        });

        this.socket.on(S2C_EVENTS.LEFT_GAME, () => {
            store.reset();
            localStorage.removeItem('dostihy_token');
            localStorage.removeItem('dostihy_roomCode');
            localStorage.removeItem('dostihy_playerId');
            store.setScreen('landing');
            store.addToast('Opustil jsi hru', 'info');
        });

        // ========================================
        // IPO EVENTS
        // ========================================
        this.socket.on(S2C_EVENTS.IPO_STARTED, (data) => {
            store.setGame(useGameStore.getState().game ? { ...useGameStore.getState().game!, ipoState: data.ipoState } : null as any);
            store.addToast(`IPO Spuštěno: ${data.ipoState.companyName}!`, 'info');
        });

        this.socket.on(S2C_EVENTS.IPO_UPDATE, (data) => {
            store.setIpoTotalPledged(data.totalPledged);
        });

        this.socket.on(S2C_EVENTS.IPO_ENDED, (data) => {
            if (data.results.company) {
                store.addToast(`IPO ${data.results.company.name} úspěšné!`, 'success');
            } else {
                store.addToast(`IPO Zrušeno! (Nedostatek zájmu). Poplatek 15% stržen.`, 'error');
            }
            // Game state update usually follows via S2C_GAME_STATE, but we can reset pledged here
            store.setIpoTotalPledged(0);
        });
    }

    // ========================================
    // CLIENT -> SERVER METHODS
    // ========================================

    createRoom(playerName: string, characterId: CharacterId): void {
        this.socket?.emit(C2S_EVENTS.CREATE_ROOM, { playerName, characterId });
    }

    joinRoom(roomCode: string, playerName: string, characterId: CharacterId): void {
        this.socket?.emit(C2S_EVENTS.JOIN_ROOM, { roomCode: roomCode.toUpperCase(), playerName, characterId });
    }

    leaveRoom(): void {
        this.socket?.emit(C2S_EVENTS.LEAVE_ROOM);
        useGameStore.getState().reset();
    }

    setReady(ready: boolean): void {
        this.socket?.emit(C2S_EVENTS.SET_READY, { ready });
    }

    startGame(): void {
        this.socket?.emit(C2S_EVENTS.START_GAME);
    }

    kickPlayer(playerId: string): void {
        this.socket?.emit(C2S_EVENTS.KICK_PLAYER, { playerId });
    }

    reconnect(roomCode: string, playerId: string, token: string): void {
        this.socket?.emit(C2S_EVENTS.RECONNECT, { roomCode, playerId, token });
    }

    rollDice(): void {
        useGameStore.getState().setIsRolling(true);
        this.socket?.emit(C2S_EVENTS.ROLL_DICE);
    }

    buyShares(companyId: string, amount: number): void {
        this.socket?.emit(C2S_EVENTS.BUY_SHARES, { companyId, amount });
    }

    sellShares(companyId: string, amount: number): void {
        this.socket?.emit(C2S_EVENTS.EXCHANGE_SELL, { companyId, amount });
    }

    endTurn(): void {
        this.socket?.emit(C2S_EVENTS.END_TURN);
        useGameStore.getState().setDiceResult(null);
    }

    takeBankLoan(amount?: number): void {
        this.socket?.emit(C2S_EVENTS.TAKE_BANK_LOAN, { amount });
    }

    payPoliticsBribe(): void {
        this.socket?.emit(C2S_EVENTS.PAY_POLITICS_BRIBE);
    }

    politicsTeleport(targetPlayerId: string, targetFieldId: number): void {
        this.socket?.emit(C2S_EVENTS.POLITICS_TELEPORT, { targetPlayerId, targetFieldId });
    }

    takeGrayLoan(): void {
        this.socket?.emit(C2S_EVENTS.TAKE_GRAY_LOAN);
    }

    declareDividend(companyId: string): void {
        this.socket?.emit(C2S_EVENTS.EXCHANGE_DIVIDEND, { companyId });
    }

    ping(): void {
        this.socket?.emit(C2S_EVENTS.PING);
    }

    // Admin mode methods
    devToggleAdmin(): void {
        this.socket?.emit(C2S_EVENTS.DEV_TOGGLE_ADMIN);
    }

    devRollDice(die1: number, die2: number): void {
        useGameStore.getState().setIsRolling(true);
        this.socket?.emit(C2S_EVENTS.DEV_ROLL_DICE, { die1, die2 });
    }

    // Blackjack methods
    blackjackStart(bet: number): void {
        this.socket?.emit(C2S_EVENTS.BLACKJACK_START, { bet });
    }

    blackjackHit(): void {
        this.socket?.emit(C2S_EVENTS.BLACKJACK_HIT);
    }

    blackjackStand(): void {
        this.socket?.emit(C2S_EVENTS.BLACKJACK_STAND);
    }

    blackjackDecline(): void {
        this.socket?.emit(C2S_EVENTS.BLACKJACK_DECLINE);
    }

    // Slots methods
    slotsStart(bet: number): void {
        this.socket?.emit(C2S_EVENTS.SLOTS_START, { bet });
    }

    slotsSpin(): void {
        this.socket?.emit(C2S_EVENTS.SLOTS_SPIN);
    }

    slotsDecline(): void {
        this.socket?.emit(C2S_EVENTS.SLOTS_DECLINE);
    }

    // Admin: Draw specific event card
    devDrawEvent(eventId: string): void {
        this.socket?.emit(C2S_EVENTS.DEV_DRAW_EVENT, { eventId });
    }

    // Admin: Leave game (Force)
    leaveGame(): void {
        this.socket?.emit(C2S_EVENTS.LEAVE_GAME);
    }

    // Admin: Add cash
    devAddCash(playerId: string, amount: number): void {
        this.socket?.emit(C2S_EVENTS.DEV_ADD_CASH, { playerId, amount });
    }

    // Casino Choice
    casinoSelectGame(choice: 'BLACKJACK' | 'SLOTS'): void {
        this.socket?.emit(C2S_EVENTS.CASINO_SELECT_GAME, { choice });
    }

    // Interactive Event Choice
    eventChoice(choice: string, targetId?: string): void {
        this.socket?.emit(C2S_EVENTS.EVENT_CHOICE, { choice, targetId });
    }

    // Bank


    repayBankLoan(amount: number): void {
        this.socket?.emit(C2S_EVENTS.REPAY_BANK_LOAN, { amount });
    }

    // IPO
    bidIPO(amount: number): void {
        this.socket?.emit(C2S_EVENTS.IPO_BID, { amount });
    }

    devStartIPO(): void {
        this.socket?.emit(C2S_EVENTS.DEV_START_IPO);
    }
}

export const socketClient = new SocketClient();
