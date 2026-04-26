// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Socket.IO Event Handlers
// ============================================

import { Server as SocketIOServer, Socket } from 'socket.io';

import {
    C2S_EVENTS,
    S2C_EVENTS,
    CreateRoomPayload,
    JoinRoomPayload,
    ReconnectPayload,
    BuySharesPayload,
    DividendPayload,
    TakeBankLoanPayload,
    PoliticsTeleportPayload,
    BOARD_FIELDS,
    BANK,
    POLITICS,
    GRAY_ZONE,
    EXCHANGE,
    INFLUENCE,
    clampHeat,
    clampInfluence,
    calculateSharePrice,
    Player,
    GameState,
    EVENT_DECK,
    JAIL,
    isHighestInfluencePlayer,
    IPO_SETTINGS,
    IPOBidPayload,
} from '@dostihy-dane/shared';
import * as rooms from './rooms';
import * as engine from '../game/engine';
import { logger } from '../utils/logger';
import * as blackjack from '../game/blackjack';
import * as slots from '../game/slots';

// Socket -> Player mapping
const socketToPlayer = new Map<string, { roomCode: string; playerId: string }>();

// ============================================
// BLACKJACK RESULT HELPER
// ============================================

function processBlackjackResult(game: GameState, player: Player, roomCode: string, io: SocketIOServer): void {
    if (!game.blackjackState || !game.blackjackState.result) return;

    const state = game.blackjackState;
    const bet = state.bet;
    const payout = state.payout;
    const result = state.result;

    // Payload check
    const payload = game.currentEventCard?.effectPayload || {};
    const winHeatReduce = payload.winHeatReduce || 0;

    // Process payout
    if (payout > 0) {
        player.cash += payout;
        engine.addFinancialLog(game, 'INCOME', payout, player, `Výhra v Blackjacku (${result})`);

        let extraMsg = '';
        if (winHeatReduce > 0 && payout > bet) {
            // Winning hand (not just push)
            player.heat = clampHeat(player.heat - winHeatReduce);
            extraMsg = ` (Heat -${winHeatReduce})`;
        }

        engine.addLog(game, 'EVENT', player.id, `${player.name} vyhrál ${payout} (${result})${extraMsg}.`, {
            result,
            payout,
            heatChange: (extraMsg ? -winHeatReduce : 0)
        });
    } else {
        // Loss - money goes to Kasino Royal (F8)
        const casino = game.companies.find(c => c.id === 'F8');
        if (casino) {
            casino.companyAccount += bet;
            engine.addFinancialLog(game, 'INCOME', bet, undefined, `Prohra v Blackjacku: ${player.name}`, {
                companyId: 'F8',
                companyName: casino.name,
                counterpartyId: player.id,
                counterpartyName: player.name,
            });
            const newPrice = calculateSharePrice(casino);
            engine.addLog(game, 'EVENT', player.id, `${player.name} ${result === 'BUST' ? 'přetáhl!' : 'prohrál.'} $${bet} jde do účtu ${casino.name}. Nová cena: $${newPrice}`, {
                result,
                bet,
                companyId: 'F8',
                newCompanyAccount: casino.companyAccount,
                newSharePrice: newPrice,
            });
        } else {
            engine.addLog(game, 'EVENT', player.id, `${player.name} ${result === 'BUST' ? 'přetáhl!' : 'prohrál.'} Ztráta: $${bet}`, {
                result,
                bet,
            });
        }
    }

    // Emit result
    io.to(roomCode).emit(S2C_EVENTS.BLACKJACK_RESULT, {
        playerId: player.id,
        result,
        bet,
        payout,
        playerTotal: state.playerTotal,
        dealerTotal: state.dealerTotal,
    });

    // Clear blackjack state - NO! Keep it until user closes the modal
    // game.blackjackState = null;
}

export function setupSocketHandlers(io: SocketIOServer): void {
    io.on('connection', (socket: Socket) => {
        logger.debug(`Client connected: ${socket.id}`);

        socket.emit(S2C_EVENTS.CONNECTED, { socketId: socket.id });

        // ========================================
        // ROOM MANAGEMENT
        // ========================================

        socket.on(C2S_EVENTS.CREATE_ROOM, (data: CreateRoomPayload) => {
            try {
                const result = rooms.createRoom(data.playerName, data.characterId as any);

                socket.join(result.roomCode);
                socketToPlayer.set(socket.id, { roomCode: result.roomCode, playerId: result.playerId });

                socket.emit(S2C_EVENTS.ROOM_CREATED, {
                    roomCode: result.roomCode,
                    playerId: result.playerId,
                    token: result.token,
                    game: rooms.getRoom(result.roomCode),
                });

                logger.info(`Room ${result.roomCode} created`);
            } catch (error: any) {
                socket.emit(S2C_EVENTS.ERROR, { message: error.message });
            }
        });

        socket.on(C2S_EVENTS.JOIN_ROOM, (data: JoinRoomPayload) => {
            try {
                const result = rooms.joinRoom(data.roomCode, data.playerName, data.characterId as any);
                if (!result) {
                    socket.emit(S2C_EVENTS.ERROR, { message: 'Místnost nenalezena' });
                    return;
                }

                socket.join(data.roomCode.toUpperCase());
                socketToPlayer.set(socket.id, { roomCode: data.roomCode.toUpperCase(), playerId: result.playerId });

                const game = rooms.getRoom(data.roomCode);

                socket.emit(S2C_EVENTS.ROOM_JOINED, {
                    roomCode: data.roomCode.toUpperCase(),
                    playerId: result.playerId,
                    token: result.token,
                    game,
                });

                // Notify others
                socket.to(data.roomCode.toUpperCase()).emit(S2C_EVENTS.PLAYER_JOINED, {
                    player: game?.players.find(p => p.id === result.playerId),
                });

                logger.info(`Player joined room ${data.roomCode}`);
            } catch (error: any) {
                socket.emit(S2C_EVENTS.ERROR, { message: error.message });
            }
        });

        socket.on(C2S_EVENTS.LEAVE_ROOM, () => {
            handleLeave(socket, io);
        });

        socket.on(C2S_EVENTS.SET_READY, (data: { ready: boolean }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const success = rooms.setPlayerReady(info.roomCode, info.playerId, data.ready);
            if (success) {
                io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_READY, {
                    playerId: info.playerId,
                    ready: data.ready,
                });
            }
        });

        socket.on(C2S_EVENTS.START_GAME, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player?.isHost) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Pouze hostitel může spustit hru' });
                return;
            }

            if (!rooms.canStartGame(info.roomCode)) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Není možné spustit hru - zkontrolujte počet hráčů a připravenost' });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            // Initialize game
            engine.initializeGame(game, rng);

            // Process first macro phase
            const macroCard = engine.processMacroPhase(game, rng);

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STARTING, { countdown: 3 });

            setTimeout(() => {
                io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                io.to(info.roomCode).emit(S2C_EVENTS.MACRO_CARD, { card: macroCard });
                io.to(info.roomCode).emit(S2C_EVENTS.TURN_START, {
                    playerId: game.turnOrder[game.currentPlayerIndex],
                });
            }, 3000);
        });

        socket.on(C2S_EVENTS.KICK_PLAYER, (data: { playerId: string }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            if (rooms.kickPlayer(info.roomCode, info.playerId, data.playerId)) {
                io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_KICKED, { playerId: data.playerId });
            }
        });

        // ========================================
        // RECONNECT
        // ========================================

        socket.on(C2S_EVENTS.RECONNECT, (data: ReconnectPayload) => {
            const result = rooms.reconnectPlayer(data.token, socket.id);
            if (!result) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze se znovu připojit' });
                return;
            }

            socket.join(result.roomCode);
            socketToPlayer.set(socket.id, result);

            const game = rooms.getRoom(result.roomCode);

            socket.emit(S2C_EVENTS.ROOM_JOINED, {
                roomCode: result.roomCode,
                playerId: result.playerId,
                token: data.token,
                game,
            });

            socket.to(result.roomCode).emit(S2C_EVENTS.PLAYER_JOINED, {
                player: game?.players.find(p => p.id === result.playerId),
                reconnected: true,
            });
        });

        // ========================================
        // GAME ACTIONS
        // ========================================

        socket.on(C2S_EVENTS.ROLL_DICE, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na tahu' });
                return;
            }

            // Check if in jail
            if (currentPlayer.jailTurns > 0) {
                currentPlayer.jailTurns--;
                io.to(info.roomCode).emit(S2C_EVENTS.JAIL_TURN_SKIP, {
                    playerId: currentPlayer.id,
                    remainingTurns: currentPlayer.jailTurns,
                });

                if (currentPlayer.jailTurns === 0) {
                    io.to(info.roomCode).emit(S2C_EVENTS.JAIL_RELEASE, {
                        playerId: currentPlayer.id,
                    });
                }

                // End turn
                const nextPlayer = engine.advanceToNextPlayer(game);
                io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                io.to(info.roomCode).emit(S2C_EVENTS.TURN_START, { playerId: nextPlayer.id });
                return;
            }

            // Roll dice
            const roll = engine.processRoll(game, currentPlayer, rng);
            io.to(info.roomCode).emit(S2C_EVENTS.DICE_RESULT, {
                playerId: currentPlayer.id,
                ...roll,
            });

            // Move player
            const moveResult = engine.processMove(game, currentPlayer, roll.total);
            io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_MOVED, {
                playerId: currentPlayer.id,
                from: currentPlayer.position - roll.total,
                to: currentPlayer.position,
                passedStart: moveResult.passedStart,
            });

            if (moveResult.passedStart || moveResult.landedOnStart) {
                io.to(info.roomCode).emit(S2C_EVENTS.START_BONUS, {
                    playerId: currentPlayer.id,
                    type: moveResult.landedOnStart ? 'land' : 'pass',
                    amount: moveResult.landedOnStart ? 300 : 150,
                });
            }

            // Process field effect
            const field = BOARD_FIELDS[currentPlayer.position - 1];

            // Set landedCompanyId, isExchangeVisit or canBribe for purchase/action opportunity
            game.isExchangeVisit = false;
            game.isCasinoVisit = false;
            game.isBankVisit = false;
            game.canBribe = false;
            game.landedCompanyId = undefined;

            if (field.type === 'COMPANY_SMALL' || field.type === 'COMPANY_MID' || field.type === 'COMPANY_STRATEGIC') {
                game.landedCompanyId = field.companyId;
                // Check for Casino F8
                if (field.companyId === 'F8') {
                    game.isCasinoVisit = true;
                }
            } else if (field.type === 'EXCHANGE') {
                game.isExchangeVisit = true;
            } else if (field.type === 'BANK') {
                game.isBankVisit = true;
            } else if (field.type === 'POLITICS') {
                game.canBribe = true;
            }

            io.to(info.roomCode).emit(S2C_EVENTS.FIELD_EFFECT, {
                playerId: currentPlayer.id,
                field,
            });

            // Process RENT on company fields
            if (field.type === 'COMPANY_SMALL' || field.type === 'COMPANY_MID' || field.type === 'COMPANY_STRATEGIC') {
                const companyId = field.companyId;
                if (companyId) {
                    const rng = rooms.getRNG(info.roomCode);
                    const rentResult = rng ? engine.processRent(game, currentPlayer, companyId, rng) : null;
                    if (rentResult) {
                        io.to(info.roomCode).emit(S2C_EVENTS.RENT_PAID, {
                            playerId: currentPlayer.id,
                            companyId,
                            rent: rentResult.rent,
                            cashback: rentResult.cashback,
                            sharePriceBefore: rentResult.sharePriceBefore,
                            sharePriceAfter: rentResult.sharePriceAfter,
                            crisis: rentResult.crisisResult,
                        });
                    }
                }
            }

            // Process AUDIT on audit fields
            if (field.type === 'AUDIT_L' || field.type === 'AUDIT_M' || field.type === 'AUDIT_H') {
                const severity = field.type === 'AUDIT_L' ? 'L' : field.type === 'AUDIT_M' ? 'M' : 'H';
                const auditResult = engine.processAudit(game, {
                    source: 'AUDIT_TILE',
                    severity,
                    triggeringPlayerId: currentPlayer.id,
                }, rng);

                if (auditResult) {
                    io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, {
                        targetPlayerId: auditResult.targetPlayerId,
                        targetName: auditResult.targetName,
                        severity: auditResult.severity,
                        fine: auditResult.fine,
                        paidCash: auditResult.paidCash,
                        seizures: auditResult.seizures,
                        addedDebt: auditResult.addedDebt,
                        heatBefore: auditResult.heatBefore,
                        heatAfter: auditResult.heatAfter,
                        jailed: auditResult.jailed,
                    });
                }
            }

            // Process EVENT on event fields
            if (field.type === 'EVENT') {
                const eventCard = engine.drawEventCard(game, rng);
                if (eventCard) {
                    const effectResult = engine.processEventEffect(game, currentPlayer, eventCard, rng);
                    io.to(info.roomCode).emit(S2C_EVENTS.EVENT_CARD, {
                        playerId: currentPlayer.id,
                        card: eventCard,
                        effectResult,
                    });

                    if (effectResult.audits && effectResult.audits.length > 0) {
                        for (const audit of effectResult.audits) {
                            io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
                        }
                    }

                    // Check if IPO was triggered by event
                    if (game.ipoState && game.currentEventCard?.effectType === 'IPO') {
                        io.to(info.roomCode).emit(S2C_EVENTS.IPO_STARTED, { ipoState: game.ipoState });

                        // Schedule resolution
                        setTimeout(() => {
                            const result = engine.resolveIPO(game, rng);
                            io.to(info.roomCode).emit(S2C_EVENTS.IPO_ENDED, {
                                results: result,
                                newCompany: result.company
                            });
                            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                        }, IPO_SETTINGS.BID_DURATION_MS);
                    }
                }
            }

            // Send updated game state
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.BUY_SHARES, (data: BuySharesPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Buy can only happen if:
            // 1. It's the company they landed on
            // 2. Or they are in an Exchange Visit (Burza)
            const isExchange = game.isExchangeVisit;

            if (game.landedCompanyId !== data.companyId && !isExchange) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Na tuto firmu nemáte nákupní příležitost' });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            const result = engine.buyShares(game, player, data.companyId, data.amount, rng);
            if (!result.success) return;

            const company = game.companies.find(c => c.id === data.companyId);
            io.to(info.roomCode).emit(S2C_EVENTS.SHARES_BOUGHT, {
                playerId: player.id,
                companyId: data.companyId,
                amount: data.amount,
                price: calculateSharePrice(company!),
            });

            if (result.audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, result.audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ==== Sell Shares (Exchange only) ====
        socket.on(C2S_EVENTS.EXCHANGE_SELL, (data: { companyId: string; amount: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Sell can only happen on Exchange (Burza)
            if (!game.isExchangeVisit) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Prodej akcií je možný pouze na Burze' });
                return;
            }

            const success = engine.sellShares(game, player, data.companyId, data.amount);
            if (!success) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Prodej se nezdařil (nemáte dostatek akcií?)' });
                return;
            }

            const company = game.companies.find(c => c.id === data.companyId);
            io.to(info.roomCode).emit(S2C_EVENTS.SHARES_SOLD, {
                playerId: player.id,
                companyId: data.companyId,
                amount: data.amount,
                price: calculateSharePrice(company!),
            });

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.END_TURN, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na tahu' });
                return;
            }

            // Clear opportunities
            game.landedCompanyId = undefined;
            game.isExchangeVisit = false;
            game.isCasinoVisit = false;
            game.canBribe = false;
            game.grayLoanCount = 0;
            game.bankLoanTaken = false;
            game.isBankVisit = false;

            // Advance to next player with Jail check
            let nextPlayer = engine.advanceToNextPlayer(game);

            // Auto-skip players in jail
            while (nextPlayer.jailTurns > 0) {
                nextPlayer.jailTurns--;

                engine.addLog(game, 'JAIL_TURN_SKIP', nextPlayer.id, `${nextPlayer.name} je ve vězení. Zbývá kol: ${nextPlayer.jailTurns}.`, {
                    playerId: nextPlayer.id,
                    remainingTurns: nextPlayer.jailTurns
                });

                io.to(info.roomCode).emit(S2C_EVENTS.JAIL_TURN_SKIP, {
                    playerId: nextPlayer.id,
                    remainingTurns: nextPlayer.jailTurns
                });

                if (nextPlayer.jailTurns > 0) {
                    // Still in jail, skip to next
                    nextPlayer = engine.advanceToNextPlayer(game);
                } else {
                    // Released, can play now!
                    engine.addLog(game, 'JAIL_RELEASE', nextPlayer.id, `${nextPlayer.name} byl propuštěn z vězení!`, {
                        playerId: nextPlayer.id
                    });
                    io.to(info.roomCode).emit(S2C_EVENTS.JAIL_RELEASE, { playerId: nextPlayer.id });
                    break; // Exit loop, this player starts turn
                }
            }

            // Clear purchase opportunity
            game.landedCompanyId = undefined;
            game.isExchangeVisit = false;

            // Check if new round started
            if (game.currentPlayerIndex === 0 && game.phase === 'RUNNING') {
                const rng = rooms.getRNG(info.roomCode);
                if (rng) {
                    // Process economy phase
                    engine.processEconomyPhase(game);
                    io.to(info.roomCode).emit(S2C_EVENTS.ECONOMY_UPDATE, { game });

                    // Process interest phase
                    engine.processInterestPhase(game, rng);
                    io.to(info.roomCode).emit(S2C_EVENTS.INTEREST_UPDATE, { game });

                    // Process new macro card
                    const macroCard = engine.processMacroPhase(game, rng);
                    io.to(info.roomCode).emit(S2C_EVENTS.ROUND_START, { round: game.round });
                    io.to(info.roomCode).emit(S2C_EVENTS.ROUND_START, { round: game.round });
                    io.to(info.roomCode).emit(S2C_EVENTS.MACRO_CARD, { card: macroCard });

                    // Check if IPO was triggered by 5% chance in macro phase
                    if (game.ipoState) {
                        io.to(info.roomCode).emit(S2C_EVENTS.IPO_STARTED, { ipoState: game.ipoState });
                        // Schedule resolution
                        setTimeout(() => {
                            const result = engine.resolveIPO(game, rng);
                            io.to(info.roomCode).emit(S2C_EVENTS.IPO_ENDED, {
                                results: result,
                                newCompany: result.company
                            });
                            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                        }, IPO_SETTINGS.BID_DURATION_MS);
                    }
                }
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });

            if (game.phase === 'RUNNING') {
                io.to(info.roomCode).emit(S2C_EVENTS.TURN_START, { playerId: nextPlayer.id });
            } else if (game.phase === 'ENDED') {
                io.to(info.roomCode).emit(S2C_EVENTS.GAME_ENDED, {
                    logs: engine.getGameLogs(game),
                });
            }
        });

        // ========================================
        // FIELD SPECIFIC ACTIONS
        // ========================================

        socket.on(C2S_EVENTS.TAKE_BANK_LOAN, (data: TakeBankLoanPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.isBankVisit) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na políčku Banka (musíte tam hodit)' });
                return;
            }

            // Check if loan already taken this turn
            if (game.bankLoanTaken) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Bankovní půjčku lze vzít pouze jednou za tah' });
                return;
            }

            // Validate amount
            const amount = data.amount;
            if (!amount || amount <= 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Neplatná částka půjčky' });
                return;
            }
            if (amount > BANK.MAX_LOAN) {
                socket.emit(S2C_EVENTS.ERROR, { message: `Maximální půjčka je ${BANK.MAX_LOAN}` });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            player.cash += amount;
            player.debt += amount;
            game.bankLoanTaken = true; // Mark loan as taken
            const audit = engine.applyHeatChange(game, player, BANK.HEAT_INCREASE, rng);

            engine.addFinancialLog(game, 'LOAN', amount, player, 'Bankovní půjčka', { counterpartyName: 'Banka' });

            engine.addLog(game, 'BANK_LOAN', player.id, `${player.name} si vzal bankovní půjčku ${amount}. Dluh: ${player.debt}, Heat +${BANK.HEAT_INCREASE}`, {
                amount: amount,
                newDebt: player.debt,
                newHeat: player.heat
            });

            io.to(info.roomCode).emit(S2C_EVENTS.BANK_LOAN_TAKEN, {
                playerId: player.id,
                amount: amount,
                newCash: player.cash,
                newDebt: player.debt,
                newHeat: player.heat,
            });


            if (audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.REPAY_BANK_LOAN, (data: { amount: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.isBankVisit) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na políčku Banka' });
                return;
            }

            const amount = data.amount;
            if (!amount || amount <= 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Neplatná částka' });
                return;
            }
            if (amount > player.debt) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemůžete splatit více, než dlužíte' });
                return;
            }

            // Apply influence bonus - highest influence player gets reduced rate
            const hasInfluenceBonus = isHighestInfluencePlayer(player, game.players);
            const effectiveRate = hasInfluenceBonus
                ? Math.max(0, game.interestRate - INFLUENCE.BANK_INTEREST_BONUS)
                : game.interestRate;

            const interest = Math.floor(amount * effectiveRate);
            const totalCost = amount + interest;

            if (player.cash < totalCost) {
                socket.emit(S2C_EVENTS.ERROR, { message: `Nemáte dostatek peněz na splacení (Cena: ${totalCost})` });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            player.cash -= totalCost;
            player.debt -= amount;

            // Heat reduction: fixed -5
            const audit = engine.applyHeatChange(game, player, -5, rng);

            engine.addFinancialLog(game, 'REPAYMENT', amount, player, 'Splacení bankovní půjčky (jistina)', { counterpartyName: 'Banka' });
            engine.addFinancialLog(game, 'EXPENSE', interest, player, 'Splacení bankovní půjčky (úrok)', { counterpartyName: 'Banka' });

            const bonusNote = hasInfluenceBonus ? ` [Vliv bonus: snížený úrok]` : '';
            engine.addLog(game, 'BANK_LOAN', player.id, `${player.name} splatil bankovní půjčku ${amount}. Cena: ${totalCost} (Úrok ${interest})${bonusNote}, Heat -5`, {
                repaidAmount: amount,
                totalCost,
                newDebt: player.debt,
                newHeat: player.heat,
                hasInfluenceBonus
            });

            if (audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.PAY_POLITICS_BRIBE, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            const field = BOARD_FIELDS[player.position - 1];
            if (field.type !== 'POLITICS') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na políčku Politika' });
                return;
            }

            if (!game.canBribe) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Úplatek již byl v tomto kole zaplacen' });
                return;
            }

            if (player.cash < POLITICS.BRIBE_COST) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte dost peněz' });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            player.cash -= POLITICS.BRIBE_COST;
            player.influence = clampInfluence(player.influence + POLITICS.INFLUENCE_GAIN);
            const audit = engine.applyHeatChange(game, player, -POLITICS.HEAT_DOWN, rng);
            game.canBribe = false;

            engine.addFinancialLog(game, 'EXPENSE', POLITICS.BRIBE_COST, player, 'Politický úplatek', { counterpartyName: 'Politika' });

            engine.addLog(game, 'POLITICS_BRIBE', player.id, `${player.name} zaplatil úplatek ${POLITICS.BRIBE_COST}. Influence +${POLITICS.INFLUENCE_GAIN}, Heat -${POLITICS.HEAT_DOWN}`, {
                cost: POLITICS.BRIBE_COST,
                newInfluence: player.influence,
                newHeat: player.heat
            });

            io.to(info.roomCode).emit(S2C_EVENTS.POLITICS_BRIBED, {
                playerId: player.id,
                cost: POLITICS.BRIBE_COST,
                newInfluence: player.influence,
                newHeat: player.heat,
            });

            if (audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ==== POLITICS TELEPORT (highest influence only) ====
        socket.on(C2S_EVENTS.POLITICS_TELEPORT, (data: PoliticsTeleportPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            const field = BOARD_FIELDS[player.position - 1];
            if (field.type !== 'POLITICS') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na políčku Politika' });
                return;
            }

            // Check if player has unique highest influence
            if (!isHighestInfluencePlayer(player, game.players)) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Pouze hráč s nejvyšším vlivem může použít teleport' });
                return;
            }

            // Check if teleport already used this turn
            if (game.teleportUsedThisTurn) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Teleport lze použít pouze jednou za tah' });
                return;
            }

            // Validate target player
            const targetPlayer = game.players.find(p => p.id === data.targetPlayerId);
            if (!targetPlayer || targetPlayer.isSpectator) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Neplatný cílový hráč' });
                return;
            }

            // Validate target field is an Event field (8, 16, 25, 33)
            const eventFields = [8, 16, 25, 33];
            if (!eventFields.includes(data.targetFieldId)) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Teleport je možný pouze na políčka Událost' });
                return;
            }

            // Apply Heat penalty to the user
            const audit = engine.applyHeatChange(game, player, INFLUENCE.POLITICS_TELEPORT_HEAT, rng);

            // Move target player
            const oldPosition = targetPlayer.position;
            targetPlayer.position = data.targetFieldId;

            engine.addLog(game, 'EVENT', player.id,
                `${player.name} použil svůj vliv a teleportoval ${targetPlayer.name} z pole ${oldPosition} na Událost (${data.targetFieldId}). Heat +${INFLUENCE.POLITICS_TELEPORT_HEAT}`,
                {
                    teleport: true,
                    actorId: player.id,
                    targetPlayerId: targetPlayer.id,
                    fromField: oldPosition,
                    toField: data.targetFieldId,
                    heatCost: INFLUENCE.POLITICS_TELEPORT_HEAT
                }
            );

            // Draw and process event card for target player
            const eventCard = engine.drawEventCard(game, rng);
            if (eventCard) {
                const effectResult = engine.processEventEffect(game, targetPlayer, eventCard, rng);
                io.to(info.roomCode).emit(S2C_EVENTS.EVENT_CARD, {
                    playerId: targetPlayer.id,
                    card: eventCard,
                    effectResult,
                });

                if (effectResult.audits && effectResult.audits.length > 0) {
                    for (const a of effectResult.audits) {
                        io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, a);
                    }
                }
            }

            // Emit teleport result
            io.to(info.roomCode).emit(S2C_EVENTS.POLITICS_TELEPORT_RESULT, {
                actorId: player.id,
                targetPlayerId: targetPlayer.id,
                targetFieldId: data.targetFieldId,
                heatCost: INFLUENCE.POLITICS_TELEPORT_HEAT,
            });

            // Mark teleport as used this turn
            game.teleportUsedThisTurn = true;

            if (audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.TAKE_GRAY_LOAN, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            const field = BOARD_FIELDS[player.position - 1];
            if (field.type !== 'GRAY_ZONE') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste v Šedé zóně' });
                return;
            }

            if (game.grayLoanCount >= GRAY_ZONE.LOAN_CAP) {
                socket.emit(S2C_EVENTS.ERROR, { message: `Limit půjček (${GRAY_ZONE.LOAN_CAP}) pro toto kolo vyčerpán.` });
                return;
            }

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            player.cash += GRAY_ZONE.LOAN_CASH;
            player.grayDebt += GRAY_ZONE.LOAN_DEBT;
            game.grayLoanCount++;
            const audit = engine.applyHeatChange(game, player, GRAY_ZONE.LOAN_HEAT, rng);

            engine.addFinancialLog(game, 'LOAN', GRAY_ZONE.LOAN_CASH, player, 'Šedá půjčka', { counterpartyName: 'Šedá zóna' });
            engine.addFinancialLog(game, 'LOAN', GRAY_ZONE.LOAN_DEBT - GRAY_ZONE.LOAN_CASH, player, 'Šedá půjčka (poplatek/navýšení dluhu)', { counterpartyName: 'Šedá zóna' });

            engine.addLog(game, 'GRAY_LOAN', player.id, `${player.name} využil šedou zónu: +${GRAY_ZONE.LOAN_CASH} Cash, +${GRAY_ZONE.LOAN_DEBT} Dluh, +${GRAY_ZONE.LOAN_HEAT} Heat`, {
                cash: GRAY_ZONE.LOAN_CASH,
                debt: GRAY_ZONE.LOAN_DEBT,
                heat: GRAY_ZONE.LOAN_HEAT
            });

            io.to(info.roomCode).emit(S2C_EVENTS.GRAY_LOAN_TAKEN, {
                playerId: player.id,
                cash: GRAY_ZONE.LOAN_CASH,
                debt: GRAY_ZONE.LOAN_DEBT,
                heat: GRAY_ZONE.LOAN_HEAT,
            });

            if (audit) {
                io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.REPAY_GRAY_LOAN, (data: { amount: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            const field = BOARD_FIELDS[player.position - 1];
            if (field.type !== 'GRAY_ZONE') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste v Šedé zóně' });
                return;
            }

            const amount = data.amount;
            if (!amount || amount <= 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Neplatná částka' });
                return;
            }
            if (amount > player.grayDebt) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemůžete splatit více, než dlužíte v šedé zóně' });
                return;
            }

            if (player.cash < amount) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte dostatek peněz' });
                return;
            }

            player.cash -= amount;
            player.grayDebt -= amount;

            engine.addFinancialLog(game, 'REPAYMENT', amount, player, 'Splacení šedé půjčky', { counterpartyName: 'Šedá zóna' });

            engine.addLog(game, 'GRAY_LOAN', player.id, `${player.name} splatil šedou půjčku ${amount}`, {
                repaidAmount: amount,
                newGrayDebt: player.grayDebt,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ========================================
        // EXCHANGE ACTIONS
        // ========================================

        socket.on(C2S_EVENTS.EXCHANGE_DIVIDEND, (data: DividendPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na tahu' });
                return;
            }

            // Check if on EXCHANGE field
            const field = BOARD_FIELDS[player.position - 1];
            if (field.type !== 'EXCHANGE') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Musíte být na Burze' });
                return;
            }

            // Check if in jail
            if (player.jailTurns > 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze z vězení' });
                return;
            }

            const result = engine.processDividend(game, player.id, data.companyId);
            if (!result.success) {
                socket.emit(S2C_EVENTS.ERROR, { message: result.error || 'Nelze vyplatit dividendu' });
                return;
            }

            io.to(info.roomCode).emit(S2C_EVENTS.DIVIDEND_PAID, {
                playerId: player.id,
                companyId: data.companyId,
                amount: result.amount,
                payouts: result.payouts,
                remainder: result.remainder,
                sharePriceBefore: result.sharePriceBefore,
                sharePriceAfter: result.sharePriceAfter,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ========================================
        // PING/PONG
        // ========================================

        socket.on(C2S_EVENTS.PING, () => {
            socket.emit(S2C_EVENTS.PONG, { timestamp: Date.now() });
        });

        // ========================================
        // ADMIN MODE HANDLERS
        // ========================================

        socket.on(C2S_EVENTS.DEV_TOGGLE_ADMIN, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player?.isHost) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Pouze host může zapnout admin mód' });
                return;
            }

            game.isAdminMode = !game.isAdminMode;
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.DEV_ROLL_DICE, (data: { die1: number; die2: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            // Only works in admin mode
            if (!game.isAdminMode) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Admin mód není aktivní' });
                return;
            }

            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na tahu' });
                return;
            }

            // Validate dice values
            const die1 = Math.min(6, Math.max(1, data.die1 || 1));
            const die2 = Math.min(6, Math.max(1, data.die2 || 1));
            const total = die1 + die2;

            // Process movement like normal dice roll
            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            const moveResult = engine.processMove(game, currentPlayer, total);

            io.to(info.roomCode).emit(S2C_EVENTS.DICE_RESULT, {
                playerId: currentPlayer.id,
                dice1: die1,
                dice2: die2,
                total,
                doubles: die1 === die2,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_MOVED, {
                playerId: currentPlayer.id,
                from: currentPlayer.position - total,
                to: currentPlayer.position,
                passedStart: moveResult.passedStart,
            });

            if (moveResult.passedStart || moveResult.landedOnStart) {
                io.to(info.roomCode).emit(S2C_EVENTS.START_BONUS, {
                    playerId: currentPlayer.id,
                    type: moveResult.landedOnStart ? 'land' : 'pass',
                    amount: moveResult.landedOnStart ? 300 : 150,
                });
            }

            // Process field effect (same as normal roll)
            const field = BOARD_FIELDS[currentPlayer.position - 1];

            game.isExchangeVisit = false;
            game.isCasinoVisit = false;
            game.isBankVisit = false;
            game.canBribe = false;
            game.landedCompanyId = undefined;

            if (field.type === 'COMPANY_SMALL' || field.type === 'COMPANY_MID' || field.type === 'COMPANY_STRATEGIC') {
                game.landedCompanyId = field.companyId;
                if (field.companyId === 'F8') {
                    game.isCasinoVisit = true;
                }
            } else if (field.type === 'EXCHANGE') {
                game.isExchangeVisit = true;
            } else if (field.type === 'BANK') {
                game.isBankVisit = true;
            } else if (field.type === 'POLITICS') {
                game.canBribe = true;
            }

            io.to(info.roomCode).emit(S2C_EVENTS.FIELD_EFFECT, {
                playerId: currentPlayer.id,
                field,
            });

            // Process rent if company
            if (field.type === 'COMPANY_SMALL' || field.type === 'COMPANY_MID' || field.type === 'COMPANY_STRATEGIC') {
                const companyId = field.companyId;
                if (companyId) {
                    const rentResult = engine.processRent(game, currentPlayer, companyId, rng);
                    if (rentResult) {
                        io.to(info.roomCode).emit(S2C_EVENTS.RENT_PAID, {
                            playerId: currentPlayer.id,
                            companyId,
                            rent: rentResult.rent,
                            cashback: rentResult.cashback,
                            sharePriceBefore: rentResult.sharePriceBefore,
                            sharePriceAfter: rentResult.sharePriceAfter,
                            crisis: rentResult.crisisResult,
                        });
                    }
                }
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // Admin: Draw specific event card
        socket.on(C2S_EVENTS.DEV_DRAW_EVENT, (data: { eventId: string }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            // Only works in admin mode
            if (!game.isAdminMode) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Admin mód není aktivní' });
                return;
            }

            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste na tahu' });
                return;
            }

            // Find the specific event card
            const eventCard = EVENT_DECK.find((c) => c.id === data.eventId);

            if (!eventCard) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Karta nenalezena' });
                return;
            }

            // Set as current event card
            game.currentEventCard = eventCard;

            // Process the effect
            const effectResult = engine.processEventEffect(game, currentPlayer, eventCard, rng);

            // If teleported, we need to update board state logic (e.g. isExchangeVisit)
            if (effectResult.effectType === 'TELEPORT') {
                const targetFieldId = effectResult.details.fieldId; // or currentPlayer.position
                if (targetFieldId) {
                    const field = BOARD_FIELDS[targetFieldId - 1];

                    // Reset flags
                    game.isExchangeVisit = false;
                    game.landedCompanyId = undefined;

                    if (field.type === 'EXCHANGE') {
                        game.isExchangeVisit = true;
                    } else if (field.type === 'BANK') {
                        game.isBankVisit = true;
                    } else if (field.type === 'COMPANY_SMALL' || field.type === 'COMPANY_MID' || field.type === 'COMPANY_STRATEGIC') {
                        game.landedCompanyId = field.companyId;
                    }

                    // Note: We are strictly simulating the "arrival" logic here for Admin event.
                    // We aren't calculating rent (yet) or emitting FIELD_EFFECT, but GAME_STATE will carry these flags.
                }
            }

            engine.addLog(game, 'EVENT', currentPlayer.id, `[ADMIN] ${currentPlayer.name} vytáhl kartu: ${eventCard.title}`, {
                cardId: eventCard.id,
                admin: true,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.EVENT_CARD, {
                playerId: currentPlayer.id,
                card: eventCard,
                effectResult,
            });

            if (effectResult.audits && effectResult.audits.length > 0) {
                for (const audit of effectResult.audits) {
                    io.to(info.roomCode).emit(S2C_EVENTS.AUDIT_COMPLETED, audit);
                }
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // Admin: Add cash
        socket.on(C2S_EVENTS.DEV_ADD_CASH, (data: { playerId: string; amount: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            // Only works in admin mode
            if (!game.isAdminMode) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Admin mód není aktivní' });
                return;
            }

            const targetPlayer = game.players.find(p => p.id === data.playerId);
            if (!targetPlayer) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Hráč nenalezen' });
                return;
            }

            const amount = Number(data.amount);
            if (isNaN(amount)) return;

            targetPlayer.cash += amount;

            engine.addFinancialLog(game, amount >= 0 ? 'INCOME' : 'EXPENSE', Math.abs(amount), targetPlayer, 'Admin příkaz - Změna hotovosti');
            engine.addLog(game, 'EVENT', info.playerId, `[ADMIN] Přidal $${amount} hráči ${targetPlayer.name}`, {
                admin: true,
                targetPlayerId: targetPlayer.id,
                amount,
                newBalance: targetPlayer.cash
            });

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
            socket.emit(S2C_EVENTS.LOG_ENTRY, { entry: { type: 'INFO', text: `Přidáno $${amount} hráči ${targetPlayer.name}` } });
        });


        // ========================================
        // EVENT CHOICES (Interactive Events)
        // ========================================

        socket.on(C2S_EVENTS.EVENT_CHOICE, (data: { choice: string; targetId?: string }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // SECURITY: Only the current player can respond to event choices
            const currentPlayer = engine.getCurrentPlayer(game);
            if (!currentPlayer || currentPlayer.id !== player.id) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Pouze hráč na tahu může reagovat na událost' });
                return;
            }

            const card = game.currentEventCard;
            if (!card || !card.effectPayload.interactive) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Žádná interaktivní událost' });
                return;
            }

            // --- JAIL (Zatčení / Vydírání) ---
            if (card.effectType === 'JAIL') {
                if (data.choice === 'PAY') {
                    // Calculate cost again to be safe
                    const percent = card.effectPayload.bailPercent || card.effectPayload.ransomPercent || 0;
                    const flat = card.effectPayload.bailFlat || 0;
                    const cost = Math.floor(player.cash * percent) + flat;

                    if (player.cash >= cost) {
                        player.cash -= cost;
                        game.stateAccount += cost; // Or to extortionist? "Vydírání" -> implies disappear.
                        engine.addFinancialLog(game, 'EXPENSE', cost, player, card.title);
                        engine.addLog(game, 'EVENT', player.id, `${player.name} zaplatil ${cost} a vyhnul se vězení.`, { amount: -cost });
                    } else {
                        socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte dostatek peněz na zaplacení' });
                        return;
                    }
                } else if (data.choice === 'JAIL') {
                    const turns = card.effectPayload.turns || 3;
                    engine.sendToJail(game, player, turns, 'EVENT_PLAYER_CHOSE_JAIL');
                    io.to(info.roomCode).emit(S2C_EVENTS.JAIL_ENTER, { playerId: player.id });
                }
            }
            // --- FREEZE_CF (Stávka) ---
            else if (card.effectType === 'FREEZE_CF') {
                // We need to know WHICH company was targeted.
                // Engine doesn't store "pending target" on game state easily unless we added it to `game.pendingEventTarget`.
                // BUT, `processEventEffect` returned processed details. We didn't save them in GameState.
                // We must re-determine or find the company.
                // For "Strike", it targets a major company.
                // Let's rely on the client sending `targetId` OR pick the same logic again (deterministically if possible, or just re-pick if random).
                // Actually, `processEventEffect` log said "čelí stávce odborů ve firmě X".
                // We can check the LAST log for the target company ID? Hacky.
                // Better: The client received `effectResult.details.targetCompanyId`. Client should send it back if needed.
                // Let's accept `targetId` from client `data`.
                const targetCompanyId = data.targetId;
                const company = game.companies.find(c => c.id === targetCompanyId);

                if (!company) {
                    socket.emit(S2C_EVENTS.ERROR, { message: 'Neznámá firma pro stávku' });
                    return;
                }

                if (data.choice === 'PAY') {
                    // Wipe account
                    const cost = company.companyAccount;
                    company.companyAccount = 0;
                    engine.addFinancialLog(game, 'EXPENSE', cost, undefined, `Stávka - vyplacení požadavků`, { companyId: company.id, companyName: company.name });
                    engine.addLog(game, 'EVENT', player.id, `${player.name} zaplatil požadavky odborů z účtu firmy ${company.name} (-${cost}).`, { amount: -cost, companyId: company.id });
                } else if (data.choice === 'FREEZE') {
                    const turns = card.effectPayload.turns || 3;
                    company.freezeTurns = turns;
                    engine.addLog(game, 'EVENT', player.id, `${player.name} neustoupil! Firma ${company.name} stávkuje (${turns} kola).`, { companyId: company.id, turns });
                }
            }
            // --- HEAT_CHANGE (Spin Doctor) ---
            else if (card.effectType === 'HEAT_CHANGE' && card.effectPayload.heatTransfer) {
                const targetId = data.targetId;
                const target = game.players.find(p => p.id === targetId);
                if (!target) {
                    socket.emit(S2C_EVENTS.ERROR, { message: 'Neplatný cíl' });
                    return;
                }

                const transferAmount = card.effectPayload.heatTransfer;
                // Reduce my heat
                const oldMyHeat = player.heat;
                player.heat = clampHeat(player.heat - transferAmount);
                const myReduction = oldMyHeat - player.heat;

                // Increase victim heat
                const oldVictimHeat = target.heat;
                target.heat = clampHeat(target.heat + transferAmount);
                const victimIncrease = target.heat - oldVictimHeat;

                engine.addLog(game, 'EVENT', player.id, `${player.name} hodil špínu na ${target.name}! (Heat: -${myReduction}, ${target.name}: +${victimIncrease})`, {
                    transfer: true,
                    victimId: target.id,
                    myReduction,
                    victimIncrease
                });
            }

            // Clear event card or mark resolved?
            // Usually we assume event is done.
            game.currentEventCard = null; // Clear it so it doesn't trigger again?
            // Or keep it for reference?
            // `engine` doesn't strictly require clearing it, but for `isInteractive` check preventing double submit, we should.
            // Actually, `game.currentEventCard` is just the card definition.
            // We should ideally have `game.activeEvent = null`.
            // For now, clearing `currentEventCard` is safe if we are done. (It was drawn from deck).

            io.to(info.roomCode).emit(S2C_EVENTS.EVENT_RESOLVED, { playerId: player.id });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.BLACKJACK_START, (data: { bet: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Validate blackjack state is active and in betting phase
            if (!game.blackjackState || game.blackjackState.phase !== 'BETTING') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Blackjack není aktivní' });
                return;
            }

            if (game.blackjackState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            // Check card payload
            const payload = game.currentEventCard?.effectPayload || {};
            const freeBetLimit = payload.freeBetAmount || 0;

            // Validate bet
            const bet = data.bet;
            if (bet < game.blackjackState.minBet || bet > game.blackjackState.maxBet) {
                socket.emit(S2C_EVENTS.ERROR, { message: `Sázka musí být mezi ${game.blackjackState.minBet} a ${game.blackjackState.maxBet}` });
                return;
            }

            // Calculate actual cost
            const cost = Math.max(0, bet - freeBetLimit);

            if (player.cash < cost) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte dostatek peněz na sázku' });
                return;
            }

            // Deduct bet cost from player
            if (cost > 0) {
                player.cash -= cost;
                engine.addFinancialLog(game, 'EXPENSE', cost, player, 'Sázka v Blackjacku');
            } else if (freeBetLimit > 0) {
                engine.addLog(game, 'EVENT', player.id, `${player.name} využil Free Bet (Sázka ${bet} zdarma).`, { freeBet: true });
            }

            // Use blackjack functions
            const newState = blackjack.startBlackjackRound(game.blackjackState, bet, rng);
            game.blackjackState = newState;

            engine.addLog(game, 'EVENT', player.id, `${player.name} vsadil $${bet}. Karty: ${blackjack.getCardDisplay(newState.playerCards[0])} ${blackjack.getCardDisplay(newState.playerCards[1])} = ${newState.playerTotal}`, {
                bet,
                playerCards: newState.playerCards,
                playerTotal: newState.playerTotal,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.BLACKJACK_STATE, { state: game.blackjackState });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });

            // If immediate result (blackjack), process it
            if (game.blackjackState.result) {
                processBlackjackResult(game, player, info.roomCode, io);
            }
        });

        socket.on(C2S_EVENTS.BLACKJACK_HIT, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.blackjackState || game.blackjackState.phase !== 'PLAYER_TURN') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze tahat kartu' });
                return;
            }

            if (game.blackjackState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            const newState = blackjack.playerHit(game.blackjackState, rng);
            game.blackjackState = newState;

            const lastCard = newState.playerCards[newState.playerCards.length - 1];
            engine.addLog(game, 'EVENT', player.id, `${player.name} vytáhl ${blackjack.getCardDisplay(lastCard)}. Celkem: ${newState.playerTotal}`, {
                playerCards: newState.playerCards,
                playerTotal: newState.playerTotal,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.BLACKJACK_STATE, { state: game.blackjackState });

            // Check for bust or result
            if (game.blackjackState.result) {
                processBlackjackResult(game, player, info.roomCode, io);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.BLACKJACK_STAND, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.blackjackState || game.blackjackState.phase !== 'PLAYER_TURN') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze stát' });
                return;
            }

            if (game.blackjackState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            const newState = blackjack.playerStand(game.blackjackState, rng);
            game.blackjackState = newState;

            engine.addLog(game, 'EVENT', player.id, `${player.name} stojí na ${newState.playerTotal}. Dealer: ${newState.dealerCards.map(blackjack.getCardDisplay).join(' ')} = ${newState.dealerTotal}`, {
                playerTotal: newState.playerTotal,
                dealerCards: newState.dealerCards,
                dealerTotal: newState.dealerTotal,
            });

            io.to(info.roomCode).emit(S2C_EVENTS.BLACKJACK_STATE, { state: game.blackjackState });

            // Process result
            if (game.blackjackState.result) {
                processBlackjackResult(game, player, info.roomCode, io);
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.BLACKJACK_DECLINE, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.blackjackState || (game.blackjackState.phase !== 'BETTING' && game.blackjackState.phase !== 'RESULT')) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze odmítnout hru' });
                return;
            }

            if (game.blackjackState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            engine.addLog(game, 'EVENT', player.id, `${player.name} odmítl hrát Blackjack`, {});

            game.blackjackState = null;
            io.to(info.roomCode).emit(S2C_EVENTS.BLACKJACK_STATE, { state: null });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ========================================
        // SLOTS HANDLERS
        // ========================================

        socket.on(C2S_EVENTS.SLOTS_START, (data: { bet: number }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Validate slots state is active and in betting phase (or result phase if re-spinning)
            if (!game.slotsState || (game.slotsState.phase !== 'BETTING' && game.slotsState.phase !== 'RESULT')) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Sloty nejsou aktivní' });
                return;
            }

            // If coming from RESULT, ensure spins left
            if (game.slotsState.phase === 'RESULT' && game.slotsState.spinsLeft <= 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte již žádné pokusy' });
                return;
            }

            if (game.slotsState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            // Validate bet
            const bet = data.bet;
            if (bet < game.slotsState.minBet || bet > game.slotsState.maxBet) {
                socket.emit(S2C_EVENTS.ERROR, { message: `Sázka musí být mezi ${game.slotsState.minBet} a ${game.slotsState.maxBet}` });
                return;
            }

            if (player.cash < bet) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte dostatek peněz na sázku' });
                return;
            }

            // Deduct bet from player
            player.cash -= bet;
            engine.addFinancialLog(game, 'EXPENSE', bet, player, 'Sázka na sloty');

            // Update state to spinning (UI will animate)
            game.slotsState.bet = bet;
            game.slotsState.phase = 'SPINNING';

            engine.addLog(game, 'EVENT', player.id, `${player.name} vsadil $${bet} na sloty.`, { bet });

            io.to(info.roomCode).emit(S2C_EVENTS.SLOTS_STATE, { state: game.slotsState });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.SLOTS_SPIN, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Validate slots state
            if (!game.slotsState || game.slotsState.phase !== 'SPINNING') {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze spustit válce' });
                return;
            }

            if (game.slotsState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            if (game.slotsState.spinsLeft <= 0) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nemáte již žádné pokusy' });
                return;
            }

            // DEBUG LOG
            console.log(`[SLOTS] Processing spin for player ${player.name} (Spins left: ${game.slotsState.spinsLeft})`);

            const bonusMultiplier = game.currentEventCard?.effectPayload?.bonusMultiplier || 1;

            // Process spin
            const newState = slots.processSpin(game.slotsState, rng, bonusMultiplier);
            game.slotsState = newState;

            // DEBUG LOG
            console.log(`[SLOTS] Spin result: ${newState.result}, Payout: ${newState.payout}, Remaining: ${newState.spinsLeft}`);

            // Process payout
            if (newState.payout > 0) {
                player.cash += newState.payout;
                engine.addFinancialLog(game, 'INCOME', newState.payout, player, `Výhra na sloty (${newState.result})`);
                engine.addLog(game, 'EVENT', player.id, `${player.name} vyhrál $${newState.payout}! (${newState.result}: ${slots.SYMBOL_DISPLAY[newState.reels[0]]}${slots.SYMBOL_DISPLAY[newState.reels[1]]}${slots.SYMBOL_DISPLAY[newState.reels[2]]})`, {
                    result: newState.result,
                    payout: newState.payout,
                    reels: newState.reels,
                });
            } else {
                // Loss goes to Kasino Royal (F8)
                const casino = game.companies.find(c => c.id === 'F8');
                if (casino) {
                    casino.companyAccount += newState.bet;
                    engine.addFinancialLog(game, 'INCOME', newState.bet, undefined, `Prohra na sloty: ${player.name}`, {
                        companyId: 'F8',
                        companyName: casino.name,
                        counterpartyId: player.id,
                        counterpartyName: player.name,
                    });
                }
                engine.addLog(game, 'EVENT', player.id, `${player.name} prohrál na sloty. (${slots.SYMBOL_DISPLAY[newState.reels[0]]}${slots.SYMBOL_DISPLAY[newState.reels[1]]}${slots.SYMBOL_DISPLAY[newState.reels[2]]})`, {
                    result: 'LOSE',
                    reels: newState.reels,
                });
            }

            io.to(info.roomCode).emit(S2C_EVENTS.SLOTS_RESULT, {
                playerId: player.id,
                result: newState.result,
                reels: newState.reels,
                payout: newState.payout,
                bet: newState.bet,
            });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        socket.on(C2S_EVENTS.SLOTS_DECLINE, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.slotsState || (game.slotsState.phase !== 'BETTING' && game.slotsState.phase !== 'RESULT')) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nelze odmítnout hru' });
                return;
            }

            if (game.slotsState.playerId !== info.playerId) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Tato hra není pro vás' });
                return;
            }

            engine.addLog(game, 'EVENT', player.id, `${player.name} ukončil sloty.`, {});

            game.slotsState = null;
            io.to(info.roomCode).emit(S2C_EVENTS.SLOTS_STATE, { state: null });
            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });

        // ========================================
        // CASINO SELECTION (F8)
        // ========================================

        socket.on(C2S_EVENTS.CASINO_SELECT_GAME, (data: { choice: 'BLACKJACK' | 'SLOTS' }) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            const rng = rooms.getRNG(info.roomCode);
            if (!game || !rng) return;

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            if (!game.isCasinoVisit) {
                socket.emit(S2C_EVENTS.ERROR, { message: 'Nejste v Kasinu (F8)' });
                return;
            }

            if (data.choice === 'BLACKJACK') {
                // Initialize default Blackjack logic (standard stakes)
                // Min 10% of cash, Max 100% of cash (as per Event E26 defaults roughly, or simplified)
                game.blackjackState = blackjack.createBlackjackState(
                    player.id,
                    player.cash,
                    10, // Min percent
                    100 // Max percent
                );
                // Clear the visit flag so modal closes and game starts
                game.isCasinoVisit = false;

                io.to(info.roomCode).emit(S2C_EVENTS.BLACKJACK_STATE, { state: game.blackjackState });
            } else if (data.choice === 'SLOTS') {
                // Initialize default Slots logic
                game.slotsState = slots.createSlotsState(
                    player.id,
                    player.cash,
                    10, // Min percent
                    100 // Max percent
                );
                // Clear the visit flag
                game.isCasinoVisit = false;

                io.to(info.roomCode).emit(S2C_EVENTS.SLOTS_STATE, { state: game.slotsState });
            } else {
                // SKIP or invalid choice
                game.isCasinoVisit = false;
            }

            io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
        });


        // ========================================
        // LEAVE GAME (Admin)
        // ========================================


        // ========================================
        // IPO EVENTS
        // ========================================

        socket.on(C2S_EVENTS.IPO_BID, (data: IPOBidPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game || !game.ipoState) {
                // IPO not active
                return;
            }

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Validate Cash
            const amount = data.amount;
            if (amount < 0 || amount > player.cash) {
                // Optionally emit error
                return;
            }

            // Record Bid
            game.ipoState.orders[player.id] = amount;

            // Calculate total pledged for live update (hide individuals)
            const totalPledged = Object.values(game.ipoState.orders).reduce((a, b) => a + b, 0);

            io.to(info.roomCode).emit(S2C_EVENTS.IPO_UPDATE, { totalPledged });
        });

        socket.on(C2S_EVENTS.DEV_START_IPO, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            // Only host or admin
            const player = game.players.find(p => p.id === info.playerId);
            if (!player?.isHost && !game.isAdminMode) return;

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            const ipo = engine.startIPO(game, rng);
            if (ipo) {
                io.to(info.roomCode).emit(S2C_EVENTS.IPO_STARTED, { ipoState: ipo });
                io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game }); // Update phase/state

                // Schedule resolution
                setTimeout(() => {
                    const result = engine.resolveIPO(game, rng);
                    io.to(info.roomCode).emit(S2C_EVENTS.IPO_ENDED, {
                        results: result,
                        newCompany: result.company
                    });
                    io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                }, IPO_SETTINGS.BID_DURATION_MS);
            }
        });


        // ========================================
        // IPO EVENTS
        // ========================================

        socket.on(C2S_EVENTS.IPO_BID, (data: IPOBidPayload) => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game || !game.ipoState) {
                // IPO not active
                return;
            }

            const player = game.players.find(p => p.id === info.playerId);
            if (!player) return;

            // Validate Cash
            const amount = data.amount;
            if (amount < 0 || amount > player.cash) {
                // Optionally emit error
                return;
            }

            // Record Bid
            game.ipoState.orders[player.id] = amount;

            // Calculate total pledged for live update (hide individuals)
            const totalPledged = Object.values(game.ipoState.orders).reduce((a, b) => a + b, 0);

            io.to(info.roomCode).emit(S2C_EVENTS.IPO_UPDATE, { totalPledged });
        });

        socket.on(C2S_EVENTS.DEV_START_IPO, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            const game = rooms.getRoom(info.roomCode);
            if (!game) return;

            // Only host or admin
            const player = game.players.find(p => p.id === info.playerId);
            if (!player?.isHost && !game.isAdminMode) return;

            const rng = rooms.getRNG(info.roomCode);
            if (!rng) return;

            const ipo = engine.startIPO(game, rng);
            if (ipo) {
                io.to(info.roomCode).emit(S2C_EVENTS.IPO_STARTED, { ipoState: ipo });
                io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game }); // Update phase/state

                // Schedule resolution
                setTimeout(() => {
                    const result = engine.resolveIPO(game, rng);
                    io.to(info.roomCode).emit(S2C_EVENTS.IPO_ENDED, {
                        results: result,
                        newCompany: result.company
                    });
                    io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                }, IPO_SETTINGS.BID_DURATION_MS);
            }
        });

        socket.on(C2S_EVENTS.LEAVE_GAME, () => {
            const info = socketToPlayer.get(socket.id);
            if (!info) return;

            // Use rooms.leaveRoom which completely removes player
            // This is "force leave" behavior even during game
            const success = rooms.leaveRoom(info.roomCode, info.playerId);

            if (success) {
                // Notify player so they can redirect
                socket.emit(S2C_EVENTS.LEFT_GAME, {});

                // Notify others
                io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_LEFT, {
                    playerId: info.playerId,
                    leftDuringGame: true,
                });

                // Update game state for others if room still exists
                const game = rooms.getRoom(info.roomCode);
                if (game) {
                    io.to(info.roomCode).emit(S2C_EVENTS.GAME_STATE, { game });
                }

                // Cleanup socket
                socket.leave(info.roomCode);
                socketToPlayer.delete(socket.id);

                logger.info(`Player ${info.playerId} force left game via admin`);
            }
        });

        // ========================================
        // DISCONNECT
        // ========================================

        socket.on('disconnect', () => {
            handleLeave(socket, io);
            logger.debug(`Client disconnected: ${socket.id}`);
        });
    });
}

function handleLeave(socket: Socket, io: SocketIOServer): void {
    const info = socketToPlayer.get(socket.id);
    if (!info) return;

    const game = rooms.getRoom(info.roomCode);
    if (!game) return;

    const player = game.players.find(p => p.id === info.playerId);

    if (game.phase === 'LOBBY') {
        // Remove player completely in lobby
        rooms.leaveRoom(info.roomCode, info.playerId);
        io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_LEFT, {
            playerId: info.playerId,
            leftDuringGame: false,
        });
    } else {
        // Just mark as disconnected during game
        rooms.disconnectPlayer(info.roomCode, info.playerId);
        io.to(info.roomCode).emit(S2C_EVENTS.PLAYER_LEFT, {
            playerId: info.playerId,
            leftDuringGame: true,
        });
    }

    socket.leave(info.roomCode);
    socketToPlayer.delete(socket.id);
}
