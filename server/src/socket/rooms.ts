// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Room Management
// ============================================

import {
    GameState,
    Player,
    RoomInfo,
    CharacterId,
    generateRoomCode,
    generateId,
    GAME_SETTINGS,
    INITIAL_COMPANIES,
    MACRO_DECK,
    EVENT_DECK,
} from '@dostihy-dane/shared';
import { SeededRNG, generateSeed } from '../game/rng';
import { cleanupRoomDecks } from '../game/engine';
import { logger } from '../utils/logger';

// ============================================
// IN-MEMORY STORAGE
// ============================================

const rooms = new Map<string, GameState>();
const playerTokens = new Map<string, { roomCode: string; playerId: string }>();
const rngInstances = new Map<string, SeededRNG>();

// ============================================
// ROOM MANAGEMENT
// ============================================

export function createRoom(playerName: string, characterId: CharacterId): { roomCode: string; playerId: string; token: string } {
    const roomCode = generateRoomCode();
    const playerId = generateId();
    const token = generateId();
    const seed = generateSeed();

    const host: Player = {
        id: playerId,
        name: playerName,
        characterId,
        isHost: true,
        isConnected: true,
        isReady: false,
        isSpectator: false,
        cash: GAME_SETTINGS.STARTING_CASH,
        debt: 0,
        grayDebt: 0,
        heat: GAME_SETTINGS.STARTING_HEAT,
        influence: GAME_SETTINGS.STARTING_INFLUENCE,
        position: GAME_SETTINGS.STARTING_POSITION,
        jailTurns: 0,
        portfolio: {},
        portfolioCost: {},
        loans: [],
        exchangeBlockTurns: 0,
    };

    const game: GameState = {
        id: generateId(),
        roomCode,
        phase: 'LOBBY',
        roundPhase: 'MACRO',
        players: [host],
        currentPlayerIndex: 0,
        turnOrder: [playerId],
        round: 0,
        maxRounds: GAME_SETTINGS.MAX_ROUNDS,
        currentMacroCard: null,
        interestRate: 0.05,
        stateAccount: 0,
        companies: JSON.parse(JSON.stringify(INITIAL_COMPANIES)),
        macroDeckRemaining: MACRO_DECK.length,
        eventDeckRemaining: EVENT_DECK.length,
        buyoutState: null,
        auditState: null,
        paymentCrisisState: null,
        landedCompanyId: undefined,
        isExchangeVisit: false,
        teleportUsedThisTurn: false,
        isCasinoVisit: false,
        isBankVisit: false,
        canBribe: false,
        grayLoanCount: 0,
        bankLoanTaken: false,
        currentEventCard: null,
        blackjackState: null,
        slotsState: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        logs: [],
        seed,
        isAdminMode: false,
        financialHistory: [],
        dividendDeclaredThisRound: {},
        ipoState: null,
    };

    rooms.set(roomCode, game);
    playerTokens.set(token, { roomCode, playerId });
    rngInstances.set(roomCode, new SeededRNG(seed));

    logger.info(`Room ${roomCode} created by ${playerName}`);

    return { roomCode, playerId, token };
}

export function joinRoom(roomCode: string, playerName: string, characterId: CharacterId): { playerId: string; token: string } | null {
    const game = rooms.get(roomCode.toUpperCase());
    if (!game) return null;

    if (game.phase !== 'LOBBY') {
        throw new Error('Hra již běží');
    }

    if (game.players.length >= GAME_SETTINGS.MAX_PLAYERS) {
        throw new Error('Místnost je plná');
    }

    if (game.players.some(p => p.name.toLowerCase() === playerName.toLowerCase())) {
        throw new Error('Jméno je již použité');
    }

    const playerId = generateId();
    const token = generateId();

    const player: Player = {
        id: playerId,
        name: playerName,
        characterId,
        isHost: false,
        isConnected: true,
        isReady: false,
        isSpectator: false,
        cash: GAME_SETTINGS.STARTING_CASH,
        debt: 0,
        grayDebt: 0,
        heat: GAME_SETTINGS.STARTING_HEAT,
        influence: GAME_SETTINGS.STARTING_INFLUENCE,
        position: GAME_SETTINGS.STARTING_POSITION,
        jailTurns: 0,
        portfolio: {},
        portfolioCost: {},
        loans: [],
        exchangeBlockTurns: 0,
    };

    game.players.push(player);
    game.turnOrder.push(playerId);
    game.updatedAt = Date.now();

    playerTokens.set(token, { roomCode: game.roomCode, playerId });

    logger.info(`${playerName} joined room ${roomCode}`);

    return { playerId, token };
}

export function leaveRoom(roomCode: string, playerId: string): boolean {
    const game = rooms.get(roomCode);
    if (!game) return false;

    const playerIndex = game.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1) return false;

    const player = game.players[playerIndex];
    game.players.splice(playerIndex, 1);
    game.turnOrder = game.turnOrder.filter(id => id !== playerId);

    // Transfer host if needed
    if (player.isHost && game.players.length > 0) {
        game.players[0].isHost = true;
    }

    // Delete room if empty
    if (game.players.length === 0) {
        rooms.delete(roomCode);
        rngInstances.delete(roomCode);
        cleanupRoomDecks(roomCode);
        logger.info(`Room ${roomCode} deleted (empty)`);
    }

    game.updatedAt = Date.now();
    logger.info(`Player ${player.name} left room ${roomCode}`);

    return true;
}

export function setPlayerReady(roomCode: string, playerId: string, ready: boolean): boolean {
    const game = rooms.get(roomCode);
    if (!game) return false;

    const player = game.players.find(p => p.id === playerId);
    if (!player) return false;

    player.isReady = ready;
    game.updatedAt = Date.now();

    return true;
}

export function reconnectPlayer(token: string, socketId: string): { roomCode: string; playerId: string } | null {
    const info = playerTokens.get(token);
    if (!info) return null;

    const game = rooms.get(info.roomCode);
    if (!game) return null;

    const player = game.players.find(p => p.id === info.playerId);
    if (!player) return null;

    player.isConnected = true;
    game.updatedAt = Date.now();

    logger.info(`Player ${player.name} reconnected to room ${info.roomCode}`);

    return info;
}

export function disconnectPlayer(roomCode: string, playerId: string): void {
    const game = rooms.get(roomCode);
    if (!game) return;

    const player = game.players.find(p => p.id === playerId);
    if (player) {
        player.isConnected = false;
        game.updatedAt = Date.now();
    }
}

export function kickPlayer(roomCode: string, hostId: string, targetId: string): boolean {
    const game = rooms.get(roomCode);
    if (!game) return false;

    const host = game.players.find(p => p.id === hostId);
    if (!host?.isHost) return false;

    return leaveRoom(roomCode, targetId);
}

// ============================================
// GETTERS
// ============================================

export function getRoom(roomCode: string): GameState | undefined {
    return rooms.get(roomCode.toUpperCase());
}

export function getRNG(roomCode: string): SeededRNG | undefined {
    return rngInstances.get(roomCode.toUpperCase());
}

export function getRoomInfo(roomCode: string): RoomInfo | null {
    const game = rooms.get(roomCode);
    if (!game) return null;

    return {
        roomCode: game.roomCode,
        hostId: game.players.find(p => p.isHost)?.id || '',
        players: game.players.map(p => ({
            ...p,
            loanCount: p.loans.length,
        })),
        maxPlayers: GAME_SETTINGS.MAX_PLAYERS,
        minPlayers: GAME_SETTINGS.MIN_PLAYERS,
        gamePhase: game.phase,
    };
}

export function getPlayerBySocket(socketId: string, socketToPlayer: Map<string, { roomCode: string; playerId: string }>): { game: GameState; player: Player } | null {
    const info = socketToPlayer.get(socketId);
    if (!info) return null;

    const game = rooms.get(info.roomCode);
    if (!game) return null;

    const player = game.players.find(p => p.id === info.playerId);
    if (!player) return null;

    return { game, player };
}

export function canStartGame(roomCode: string): boolean {
    const game = rooms.get(roomCode);
    if (!game) return false;

    if (game.phase !== 'LOBBY') return false;
    // In admin mode, allow starting with 1 player (solo mode)
    const minPlayers = game.isAdminMode ? 1 : GAME_SETTINGS.MIN_PLAYERS;
    if (game.players.length < minPlayers) return false;
    if (!game.players.every(p => p.isReady || p.isHost)) return false;

    return true;
}

export function updateRoom(roomCode: string, updates: Partial<GameState>): void {
    const game = rooms.get(roomCode);
    if (!game) return;

    Object.assign(game, updates, { updatedAt: Date.now() });
}
