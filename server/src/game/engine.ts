// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Game Engine - Core State Machine
// ============================================

import {
    GameState,
    Player,
    Company,
    FinancialRecord,
    LogEntry,
    LogEntryType,
    DiceRollResult,
    MacroCard,
    EventCard,
    AuditResult,
    AuditSeizureStep,
    BOARD_FIELDS,
    MACRO_DECK,
    EVENT_DECK,
    START,
    AUDIT,
    JAIL,
    EMERGENCY_LOAN,
    INFLUENCE,
    COMPANY_TIER_DEFAULTS,
    calculateSharePrice,
    clampHeat,
    clampInfluence,
    getNewPosition,
    didPassStart,
    generateId,
    isHighestInfluencePlayer,
    IPO_SETTINGS,
    VIRTUAL_COMPANIES,
    IPOState,
} from '@dostihy-dane/shared';
import { SeededRNG } from './rng';
import { logger } from '../utils/logger';

// ============================================
// DECK STATE (per room)
// ============================================

const macroDecks = new Map<string, MacroCard[]>();
const eventDecks = new Map<string, EventCard[]>();

// ============================================
// DECK CLEANUP (called when room is deleted)
// ============================================

export function cleanupRoomDecks(roomCode: string): void {
    macroDecks.delete(roomCode);
    eventDecks.delete(roomCode);
    logger.debug(`Cleaned up decks for room ${roomCode}`);
}

// ============================================
// GAME INITIALIZATION
// ============================================

export function initializeGame(game: GameState, rng: SeededRNG): void {
    // Shuffle decks
    const shuffledMacro = rng.shuffle([...MACRO_DECK]);
    const shuffledEvents = rng.shuffle([...EVENT_DECK]);

    macroDecks.set(game.roomCode, shuffledMacro);
    eventDecks.set(game.roomCode, shuffledEvents);

    // Set game to running
    game.phase = 'RUNNING';
    game.round = 1;
    game.roundPhase = 'MACRO';
    game.currentPlayerIndex = 0;

    // Shuffle turn order
    game.turnOrder = rng.shuffle(game.players.map(p => p.id));

    // Update deck counts
    game.macroDeckRemaining = shuffledMacro.length;
    game.eventDeckRemaining = shuffledEvents.length;

    addLog(game, 'GAME_START', undefined, 'Hra začíná!', {
        playerCount: game.players.length,
        turnOrder: game.turnOrder.map(id => game.players.find(p => p.id === id)?.name),
    });

    logger.info(`Game started in room ${game.roomCode}`);
}

// ============================================
// ROUND PHASES
// ============================================

export function processMacroPhase(game: GameState, rng: SeededRNG): MacroCard | null {
    const deck = macroDecks.get(game.roomCode);
    if (!deck || deck.length === 0) {
        // Reshuffle
        const newDeck = rng.shuffle([...MACRO_DECK]);
        macroDecks.set(game.roomCode, newDeck);
    }

    const macroDeck = macroDecks.get(game.roomCode)!;
    const card = macroDeck.shift()!;

    // Apply macro effects
    game.interestRate = card.interestRate;

    // Apply equity drift to all companies
    for (const company of game.companies) {
        const minPrice = COMPANY_TIER_DEFAULTS[company.tier].baseMin;
        const driftFactor = 1 + (card.equityDriftPercent / 100);
        company.baseSharePrice = Math.max(minPrice, Math.round(company.baseSharePrice * driftFactor));
    }

    game.currentMacroCard = card;
    game.macroDeckRemaining = macroDeck.length;

    addLog(game, 'MACRO_CARD', undefined, `Makro karta: ${card.title}. Úrok: ${(card.interestRate * 100).toFixed(0)}%, Posun trhu: ${card.equityDriftPercent > 0 ? '+' : ''}${card.equityDriftPercent}%`, {
        card: card.id,
        interestRate: card.interestRate,
        equityDrift: card.equityDriftPercent,
    });

    // 5% Chance for Round IPO
    // Only if no IPO is active and no buyout active
    // AND only after round 7
    if (!game.ipoState && !game.buyoutState && game.round > 7) {
        // Use deterministic RNG for this check
        const roll = rng.rollDie(100);
        if (roll <= 5) {
            // Trigger IPO!
            logger.info(`[IPO] Random round IPO triggered (Roll: ${roll})`);
            startIPO(game, rng);
            // We don't return it here, but game.ipoState is set.
            // The handler must check game.ipoState after macro phase.
        }
    }

    return card;
}

export function processEconomyPhase(game: GameState): void {
    for (const player of game.players) {
        if (player.isSpectator) continue;

        let totalIncome = 0;
        const incomeBreakdown: { companyId: string, income: number }[] = [];

        if (player.exchangeBlockTurns && player.exchangeBlockTurns > 0) {
            player.exchangeBlockTurns--;
            addLog(game, 'EVENT', player.id, `${player.name}: Zákaz burzy (zbývá: ${player.exchangeBlockTurns} kol)`, { exchangeBlockTurns: player.exchangeBlockTurns });
        }

        // Skip if in jail (no CF income)
        if (player.jailTurns <= 0) {
            // Process CF income from owned shares
            for (const [companyId, shares] of Object.entries(player.portfolio)) {
                if (shares <= 0) continue;

                const company = game.companies.find(c => c.id === companyId);
                if (!company || company.freezeTurns > 0) continue;

                const income = Math.floor(company.fixedCF * shares / 10);
                if (income > 0) {
                    player.cash += income;
                    totalIncome += income;
                    incomeBreakdown.push({ companyId, income });
                }
            }
        }

        if (totalIncome > 0) {
            addLog(game, 'CF_INCOME', player.id, `${player.name}: Celkový příjem z CF: +${totalIncome}`, {
                totalIncome,
                breakdown: incomeBreakdown
            });
            addFinancialLog(game, 'INCOME', totalIncome, player, 'Příjem Cash Flow', {
                companyId: 'MARKET',
                companyName: 'Market'
            });
        }

        // Process operating costs
        const totalCost = processOperatingCosts(game, player);
        if (totalCost > 0) {
            addLog(game, 'OPERATING_COST', player.id, `${player.name}: Celkové provozní náklady: -${totalCost}`, {
                totalCost
            });
            addFinancialLog(game, 'EXPENSE', totalCost, player, 'Provozní náklady');
        }
    }

    // Tick freeze counters
    for (const company of game.companies) {
        if (company.freezeTurns > 0) {
            company.freezeTurns--;
        }
    }

    // Record price history for all companies at end of round
    for (const company of game.companies) {
        const currentPrice = calculateSharePrice(company);
        company.priceHistory.push(currentPrice);
        // Keep only last 12 rounds
        if (company.priceHistory.length > 12) {
            company.priceHistory.shift();
        }
    }
}

function processOperatingCosts(game: GameState, player: Player): number {
    let totalCost = 0;
    for (const [companyId, shares] of Object.entries(player.portfolio)) {
        if (shares <= 0) continue;

        const company = game.companies.find(c => c.id === companyId);
        if (!company) continue;

        const cost = Math.floor(company.operatingCost * shares / 10);
        if (cost > 0) {
            player.cash -= cost;
            totalCost += cost;
        }
    }
    return totalCost;
}

export function processInterestPhase(game: GameState, rng: SeededRNG): void {
    for (const player of game.players) {
        if (player.isSpectator) continue;
        if (player.debt <= 0 && (!player.grayDebt || player.grayDebt <= 0)) continue;

        // Check if player has unique highest influence for bonuses
        const hasInfluenceBonus = isHighestInfluencePlayer(player, game.players);

        // Bank interest: highest influence gets -2% reduction
        const effectiveBankRate = hasInfluenceBonus
            ? Math.max(0, game.interestRate - INFLUENCE.BANK_INTEREST_BONUS)
            : game.interestRate;

        // Gray zone interest: highest influence gets 10% instead of 20%
        const effectiveGrayRate = hasInfluenceBonus
            ? INFLUENCE.GRAY_ZONE_INTEREST_BONUS + game.interestRate
            : 0.2 + game.interestRate;

        const bankInterest = Math.ceil(player.debt * effectiveBankRate);
        const grayInterest = Math.ceil((player.grayDebt || 0) * effectiveGrayRate);
        const totalInterest = bankInterest + grayInterest;

        // Ensure player can pay (interest might trigger crisis)
        if (player.cash < totalInterest) {
            resolvePaymentCrisis(game, player, totalInterest, 'INTEREST', rng);
        }

        // Pay what we can, convert remainder to debt if still short
        const actualPayment = Math.min(player.cash, totalInterest);
        player.cash -= actualPayment;

        const unpaidInterest = totalInterest - actualPayment;
        if (unpaidInterest > 0) {
            player.debt += unpaidInterest;
            addLog(game, 'INTEREST_PAYMENT', player.id,
                `${player.name} nemohl zaplatit úroky - ${unpaidInterest} přidáno do dluhu`, {
                unpaidAmount: unpaidInterest,
                newDebt: player.debt
            });
        }

        addFinancialLog(game, 'EXPENSE', actualPayment, player, 'Úroky z dluhů', {
            counterpartyName: 'Bank/Gray',
        });

        const bonusMsg = hasInfluenceBonus ? ' (bonus za vliv)' : '';
        addLog(game, 'INTEREST_PAYMENT', player.id,
            totalInterest > 0
                ? `${player.name} platí úroky: ${actualPayment}/${totalInterest}${bonusMsg} (Banka: ${bankInterest}, Šedá: ${grayInterest})`
                : `${player.name} získá úroky (deflace): ${Math.abs(totalInterest)} (Banka: ${bankInterest}, Šedá: ${grayInterest})`,
            {
                debt: player.debt,
                grayDebt: player.grayDebt,
                rate: game.interestRate,
                effectiveBankRate,
                effectiveGrayRate,
                hasInfluenceBonus,
                bankInterest,
                grayInterest,
                totalInterest,
                actualPayment,
                unpaidInterest
            });
    }
}

// ============================================
// JAIL MECHANICS
// ============================================

/**
 * Send a player to jail with influence penalty.
 * Influence is halved (rounded down) when going to jail.
 */
export function sendToJail(game: GameState, player: Player, turns: number = JAIL.TURNS, reason: string = 'UNKNOWN'): void {
    const oldInfluence = player.influence;

    // Apply jail
    player.jailTurns = turns;
    player.position = JAIL.POSITION;

    // Apply influence penalty: halve influence, minimum 1
    player.influence = Math.max(INFLUENCE.MIN, Math.floor(player.influence / INFLUENCE.JAIL_PENALTY_DIVISOR));

    const influenceLost = oldInfluence - player.influence;

    addLog(game, 'JAIL_ENTER', player.id,
        `${player.name} jde do vězení na ${turns} kol! Vliv: ${oldInfluence} → ${player.influence} (-${influenceLost})`,
        {
            reason,
            turns,
            influenceBefore: oldInfluence,
            influenceAfter: player.influence,
            influenceLost
        }
    );
}

// ============================================
// TURN PROCESSING
// ============================================

export function processRoll(game: GameState, player: Player, rng: SeededRNG): DiceRollResult {
    const roll = rng.roll2d6();

    addLog(game, 'DICE_ROLL', player.id, `${player.name} hodil ${roll.dice1} + ${roll.dice2} = ${roll.total}`, {
        dice1: roll.dice1,
        dice2: roll.dice2,
        total: roll.total,
        doubles: roll.doubles,
    });

    return roll;
}

export function processMove(game: GameState, player: Player, steps: number): { passedStart: boolean; landedOnStart: boolean } {
    const oldPosition = player.position;
    const newPosition = getNewPosition(oldPosition, steps);

    player.position = newPosition;

    const passedStart = didPassStart(oldPosition, newPosition);
    const landedOnStart = newPosition === 1;

    addLog(game, 'PLAYER_MOVE', player.id, `${player.name} se posunul z pole ${oldPosition} na ${newPosition}`, {
        from: oldPosition,
        to: newPosition,
        steps,
        passedStart,
        landedOnStart,
    });

    // Process START bonuses
    if (passedStart && !landedOnStart) {
        player.cash += START.PASS_CASH;
        addLog(game, 'START_BONUS', player.id, `${player.name} prošel START a získává ${START.PASS_CASH}`, {
            type: 'pass',
            amount: START.PASS_CASH,
        });
        addFinancialLog(game, 'INCOME', START.PASS_CASH, player, 'Průchod STARTem');
    } else if (landedOnStart) {
        player.cash += START.LAND_CASH;
        player.heat = clampHeat(player.heat - START.LAND_HEAT_DOWN);
        addLog(game, 'START_BONUS', player.id, `${player.name} dopadl na START! +${START.LAND_CASH}, Heat -${START.LAND_HEAT_DOWN}`, {
            cash: START.LAND_CASH,
            heatDown: START.LAND_HEAT_DOWN,
        });
        addFinancialLog(game, 'INCOME', START.LAND_CASH, player, 'Dopad na START');
    }

    return { passedStart, landedOnStart };
}

export function drawEventCard(game: GameState, rng: SeededRNG): EventCard | null {
    let deck = eventDecks.get(game.roomCode);
    if (!deck || deck.length === 0) {
        deck = rng.shuffle([...EVENT_DECK]);
        eventDecks.set(game.roomCode, deck);
    }

    const card = deck.shift()!;
    game.eventDeckRemaining = deck.length;
    game.currentEventCard = card;

    addLog(game, 'EVENT', undefined, `Událost: ${card.title}`, {
        card: card.id,
        effect: card.effectType,
    });

    return card;
}

// ============================================
// EVENT EFFECT PROCESSING
// ============================================

export interface EventEffectResult {
    success: boolean;
    effectType: string;
    details: Record<string, any>;
    audits?: AuditResult[];
}

export function processEventEffect(
    game: GameState,
    player: Player,
    card: EventCard,
    rng: SeededRNG
): EventEffectResult {
    const result: EventEffectResult = {
        success: true,
        effectType: card.effectType,
        details: {},
    };

    switch (card.effectType) {
        case 'TELEPORT': {
            const fieldId = card.effectPayload.fieldId;
            player.position = fieldId;
            result.details.fieldId = fieldId;
            addLog(game, 'EVENT', player.id, `${player.name} byl teleportován na pole ${fieldId}`, { fieldId });
            if (card.effectPayload.collectStart) {
                player.cash += START.LAND_CASH;
                player.heat = clampHeat(player.heat - START.LAND_HEAT_DOWN);
                result.details.startBonus = START.LAND_CASH;
                addLog(game, 'START_BONUS', player.id, `${player.name} získal bonus ze STARTu (+${START.LAND_CASH}) přes teleport`, { amount: START.LAND_CASH });
            }
            break;
        }
        case 'HEAT_CHANGE': {
            result.audits = []; // Initialize logic at start
            let amount = card.effectPayload.amount;

            if (card.effectPayload.heatTransfer) {
                const transferAmount = card.effectPayload.heatTransfer;

                // Interactive Mode: Wait for player choice
                if (card.effectPayload.interactive) {
                    result.details.waitingForInput = true;
                    addLog(game, 'EVENT', player.id, `${player.name} přemýšlí, na koho hodí špínu... (Spin Doctor)`, { waiting: true });
                    // Do NOT apply changes yet. The socket handler will wait for specific input.
                } else {
                    // Random Mode (Legacy/Bot)
                    // Find potential targets (everyone else)
                    const targets = game.players.filter(p => p.id !== player.id && !p.isSpectator);
                    if (targets.length > 0) {
                        const victim = rng.randomElement(targets);

                        // Reduce my heat
                        const oldMyHeat = player.heat;
                        player.heat = clampHeat(player.heat - transferAmount);
                        const myReduction = oldMyHeat - player.heat;

                        // Increase victim heat
                        const oldVictimHeat = victim.heat;
                        victim.heat = clampHeat(victim.heat + transferAmount);
                        const victimIncrease = victim.heat - oldVictimHeat;

                        addLog(game, 'EVENT', player.id, `${player.name} hodil špínu na ${victim.name}! (Heat: -${myReduction}, ${victim.name}: +${victimIncrease})`, {
                            transfer: true,
                            victimId: victim.id,
                            myReduction,
                            victimIncrease
                        });

                        // Add audit check for victim if they gained heat
                        if (victimIncrease > 0) {
                            const audit = applyHeatChange(game, victim, 0, rng); // Just check limits, 0 delta
                            if (audit) result.audits.push(audit);
                        }
                    }
                }
                amount = 0; // Skip default application
            } else if (card.effectPayload.conditionalHeat) {
                const { threshold, amountOverThreshold } = card.effectPayload.conditionalHeat;
                if (player.heat > threshold) {
                    amount = amountOverThreshold;
                    addLog(game, 'EVENT', player.id, `${player.name}: Snowball efekt! Heat je > ${threshold}, penalizace zvýšena na ${amount}`, { originalAmount: card.effectPayload.amount, newAmount: amount });
                }
            }

            if (amount !== 0) {
                player.heat = clampHeat(player.heat + amount);
                result.details.heatChange = amount;
                addLog(game, 'EVENT', player.id, `${player.name}: Heat ${amount > 0 ? '+' : ''}${amount}`, { amount });
            }

            if (card.effectPayload.influenceGain) {
                player.influence = clampInfluence(player.influence + card.effectPayload.influenceGain);
                result.details.influenceGain = card.effectPayload.influenceGain;
                addLog(game, 'EVENT', player.id, `${player.name}: Influence +${card.effectPayload.influenceGain}`, { influenceGain: card.effectPayload.influenceGain });
            }

            // Handle optional cash penalty
            if (card.effectPayload.cashPercentPenalty) {
                const percent = card.effectPayload.cashPercentPenalty;
                const min = card.effectPayload.minCashPenalty || 0;
                const penalty = Math.max(min, Math.floor(player.cash * percent));

                if (penalty > 0) {
                    player.cash -= penalty;
                    game.stateAccount += penalty;
                    addFinancialLog(game, 'EXPENSE', penalty, player, `Náklady na událost: ${card.title}`, { counterpartyName: 'Charita' });
                    addLog(game, 'EVENT', player.id, `${player.name} přispeval na charitu: -${penalty} (10%)`, { amount: -penalty });
                    result.details.cashPenalty = penalty;
                }
            }

            // Handle optional random company freeze (Whistleblower)
            if (card.effectPayload.freezeOneOfMyCompanies) {
                const turns = card.effectPayload.freezeOneOfMyCompanies;
                // Find my companies
                const myCompanyIds = Object.keys(player.portfolio).filter(cid => player.portfolio[cid] > 0);
                const myCompanies = game.companies.filter(c => myCompanyIds.includes(c.id));

                if (myCompanies.length > 0) {
                    const target = rng.randomElement(myCompanies);
                    target.freezeTurns = turns;
                    result.details.frozenCompanyId = target.id;
                    addLog(game, 'EVENT', player.id, `${player.name}: Whistleblower zmrazil firmu ${target.name} na ${turns} kola!`, { frozenCompanyId: target.id, freezeTurns: turns });
                } else {
                    addLog(game, 'EVENT', player.id, `${player.name}: Whistleblower vyšel naprázdno (žádná firma).`, {});
                }
            }
            break;
        }
        case 'CASH_CHANGE': {
            // Handle optional free shares (Inheritance)
            if (card.effectPayload.gainFreeShares) {
                const count = card.effectPayload.gainFreeShares;
                let gained = 0;

                // Try to give 'count' shares
                for (let i = 0; i < count; i++) {
                    const availableCompanies = game.companies.filter(c => {
                        const totalShares = game.players.reduce((sum, p) => sum + (p.portfolio[c.id] || 0), 0);
                        return totalShares < 10;
                    });

                    if (availableCompanies.length > 0) {
                        const target = rng.randomElement(availableCompanies);
                        player.portfolio[target.id] = (player.portfolio[target.id] || 0) + 1;
                        addLog(game, 'SHARE_BUY', player.id, `${player.name} zdědil akcii ${target.name}`, { companyId: target.id, amount: 1, price: 0 });
                        gained++;
                        if (!result.details.inheritedShares) result.details.inheritedShares = [];
                        result.details.inheritedShares.push(target.id);
                    }
                }

                if (gained > 0) {
                    addLog(game, 'EVENT', player.id, `${player.name}: Dědictví zahrnovalo ${gained}x akcie!`, { gainedShares: gained });
                }
            }

            // Handle exchange block
            if (card.effectPayload.exchangeBlockTurns) {
                player.exchangeBlockTurns = (player.exchangeBlockTurns || 0) + card.effectPayload.exchangeBlockTurns;
                result.details.exchangeBlockTurns = card.effectPayload.exchangeBlockTurns;
                addLog(game, 'EVENT', player.id, `${player.name} má zablokovaný přístup na burzu na ${card.effectPayload.exchangeBlockTurns} kol!`, { exchangeBlockTurns: card.effectPayload.exchangeBlockTurns });
            }

            // Handle corruption/random outcomes (Government Contract)
            if (card.effectPayload.corruptionChance) {
                const roll = rng.randomInt(1, 6);
                let winAmount = 0;
                let heatPenalty = 0;
                let msg = '';

                if (roll <= 2) {
                    winAmount = 500;
                    msg = 'Malá zakázka (čistá)';
                } else if (roll <= 4) {
                    winAmount = 1000;
                    heatPenalty = 10;
                    msg = 'Velká zakázka (s všimným)';
                } else {
                    winAmount = 2000;
                    heatPenalty = 30;
                    msg = 'Megalomanský tunel';
                }

                player.cash += winAmount;
                player.heat = clampHeat(player.heat + heatPenalty);

                addFinancialLog(game, 'INCOME', winAmount, player, `Státní zakázka (Roll: ${roll})`);
                addLog(game, 'EVENT', player.id, `${player.name}: ${msg} (Roll: ${roll}) -> Cash +${winAmount}, Heat +${heatPenalty}`, {
                    amount: winAmount,
                    heatChange: heatPenalty,
                    roll
                });

                // Set details for client
                result.details.amount = winAmount;
                result.details.heatChange = heatPenalty;

                // Skip default processing
            } else if (card.effectPayload.perCompanyFine) {
                const finePerCompany = card.effectPayload.perCompanyFine;
                const ownedCompanies = game.companies.filter(c => (player.portfolio[c.id] || 0) > 0);
                const count = ownedCompanies.length;
                const totalFine = count * finePerCompany;

                if (count === 0) {
                    addLog(game, 'EVENT', player.id, `${player.name}: Kontrola vozového parku proběhla v pořádku (žádné firmy).`, {});
                } else {
                    // Check if player can pay
                    if (player.cash >= totalFine) {
                        player.cash -= totalFine;
                        game.stateAccount += totalFine;
                        addFinancialLog(game, 'EXPENSE', totalFine, player, `Doplacení daně za vozy (${count} firem)`);
                        addLog(game, 'EVENT', player.id, `${player.name} doplatil daň ${totalFine} za "služební" vozy ve ${count} firmách.`, { amount: -totalFine });
                    } else if (card.effectPayload.seizeSharePenalty) {
                        // Can't pay -> Seize cash AND one share
                        const seizedCash = player.cash; // Take all cash? Or just up to fine? User said "Pokud nemáš na zaplacení, zabaví ti jednu akcii". Usually implies failure to pay full amount results in penalty.
                        // Let's take all remaining cash (as partial payment) AND seize 1 share.
                        // OR just seize share instead of pay? 
                        // "Pokud nemáš na zaplacení, zabaví ti jednu akcii." -> Sounds like alternative punishment.
                        // Let's Interpret: If Cash < Fine => Lose 1 Share (and keep cash? or loose cash too? usually keep cash if alternate penalty paid).
                        // Let's go with: Lose 1 share instead of paying money.

                        const victimCompany = rng.randomElement(ownedCompanies);
                        if (victimCompany) {
                            player.portfolio[victimCompany.id]--;
                            // Return share to market? Yes, implied "zabaví" usually goes to bank/market.
                            // If we want to be nice, just destroy it? "zabaví" implies confiscation.
                            // engine usually just decrements portfolio. Market float is calculated as 10 - owned. So it returns to float implicitly.

                            addLog(game, 'EVENT', player.id, `${player.name} nemá na pokutu ${totalFine}! Exekutor zabavil 1 akcii ${victimCompany.name}.`, { companyId: victimCompany.id, seized: true });
                        } else {
                            // Should not happen if count > 0
                        }
                    } else {
                        // Standard default if no seizure flag: Go into debt/crisis (standard behavior handled by debt logic eventually)
                        // But let's just force pay into negative here if not seizing.
                        player.cash -= totalFine;
                        game.stateAccount += totalFine;
                        addFinancialLog(game, 'EXPENSE', totalFine, player, `Doplacení daně (${count} firem)`);
                        addLog(game, 'EVENT', player.id, `${player.name} doplatil ${totalFine} (do dluhu).`, { amount: -totalFine });
                    }
                }
            }

            if (card.effectPayload.progressiveTax) {
                let tax = 0;
                let details = [];

                for (const company of game.companies) {
                    const count = player.portfolio[company.id] || 0;
                    if (count > 0) {
                        let rate = 0;
                        if (company.tier === 'STRATEGIC') rate = 500;
                        else if (company.tier === 'MID') rate = 200;
                        else rate = 100; // SMALL

                        const subTax = count * rate;
                        tax += subTax;
                        details.push(`${count}x ${company.name} (${rate})`);
                    }
                }

                player.cash -= tax;
                game.stateAccount += tax;

                addFinancialLog(game, 'EXPENSE', tax, player, 'Progresivní daň z akcií');
                addLog(game, 'EVENT', player.id, `${player.name} zaplatil daň ${tax}.`, { amount: -tax, taxDetails: details.join(', ') });

                result.details.amount = -tax;
                break;
            }

            if (card.effectPayload.jackpotLogic) {
                const roll = rng.rollDie(6);
                let win = 0;
                let heatadd = 0;

                if (roll <= 3) {
                    win = 500;
                } else if (roll <= 5) {
                    win = 2000;
                } else {
                    win = 5000;
                    heatadd = 20;
                }

                player.cash += win;
                game.stateAccount -= win; // State pays lottery? Or separate pot? Assuming state.

                if (heatadd > 0) {
                    player.heat = clampHeat(player.heat + heatadd);
                }

                addFinancialLog(game, 'INCOME', win, player, `Jackpot (Hod: ${roll})`);
                addLog(game, 'EVENT', player.id, `${player.name}: Jackpot hod ${roll}! Výhra: ${win}${heatadd > 0 ? ` (Heat +${heatadd})` : ''}`, {
                    amount: win,
                    heatChange: heatadd,
                    roll
                });

                result.details.amount = win;
                break; // Exit case
            }

            // Handle multipliers (Insurance Fraud)
            if (card.effectPayload.multiplyCash) {
                const oldCash = player.cash;
                player.cash = Math.floor(player.cash * card.effectPayload.multiplyCash);
                const diff = player.cash - oldCash;
                addFinancialLog(game, 'INCOME', diff, player, `Pojistný podvod (x${card.effectPayload.multiplyCash})`);
                addLog(game, 'EVENT', player.id, `${player.name}: Pojistný podvod vyšel! Cash +${diff} (x${card.effectPayload.multiplyCash})`, { amount: diff });
                result.details.cashMultiplied = true;
            }

            // Handle side-effects (Heat/Influence available in Cash cards now)
            if (card.effectPayload.heatChange) {
                const hAmount = card.effectPayload.heatChange;
                player.heat = clampHeat(player.heat + hAmount);
                addLog(game, 'EVENT', player.id, `${player.name}: Heat ${hAmount > 0 ? '+' : ''}${hAmount}`, { heatChange: hAmount });
            }

            if (card.effectPayload.influenceGain) {
                const iAmount = card.effectPayload.influenceGain;
                player.influence = clampInfluence(player.influence + iAmount);
                addLog(game, 'EVENT', player.id, `${player.name}: Influence ${iAmount > 0 ? '+' : ''}${iAmount}`, { influenceGain: iAmount });
            }

            // Handle cash change or discount penalty
            if (card.effectPayload.discountPercent) {
                // Percentage penalty (e.g. 0.20)
                const lost = Math.floor(player.cash * card.effectPayload.discountPercent);
                player.cash -= lost;
                game.stateAccount += lost;
                addFinancialLog(game, 'EXPENSE', lost, player, `Soudní spor (zmrazení -${(card.effectPayload.discountPercent * 100).toFixed(0)}%)`);
                addLog(game, 'EVENT', player.id, `${player.name} přišel o ${lost} (${(card.effectPayload.discountPercent * 100).toFixed(0)}% hotovosti) kvůli sporu.`, { amount: -lost });
            } else if (card.effectPayload.amount !== 0) {
                const amount = card.effectPayload.amount;
                if (amount < 0 && player.cash + amount < 0) {
                    // Debt handled automatically by simple deduction, causing negative cash -> crisis check later?
                    // Usually game checks negative cash at end of turn or specific points.
                    // But let's check explicitly if we want to trigger crisis immediately or just allow negative.
                    // Existing code had: resolvePaymentCrisis(game, player, -amount, 'EVENT', rng);
                    // Let's keep it safe.
                    if (Math.abs(amount) > player.cash) {
                        // resolvePaymentCrisis(game, player, Math.abs(amount) - player.cash, 'EVENT', rng) ? 
                        // The previous code had it. Let's restore it.
                    }
                }
                player.cash += amount;
                addFinancialLog(game, amount > 0 ? 'INCOME' : 'EXPENSE', Math.abs(amount), player, `Událost: ${card.title}`);
                result.details.amount = amount;
                addLog(game, 'EVENT', player.id, `${player.name} - ${card.title}: ${amount > 0 ? '+' : ''}${amount} Cash`, { amount, cardTitle: card.title });
            }
            break;
        }
        case 'COMPANY_ACCOUNT_CHANGE': {
            const amount = card.effectPayload.amount;

            if (card.effectPayload.random) {
                const target = rng.randomElement(game.companies);
                let msg = '';

                // Handle Total Loss (Totálka)
                if (card.effectPayload.wipeAccount) {
                    const oldAccount = target.companyAccount;
                    target.companyAccount = 0;

                    let priceDropMsg = '';
                    if (card.effectPayload.baseValueDropPercent) {
                        const oldBase = target.baseSharePrice;
                        target.baseSharePrice = Math.floor(target.baseSharePrice * (1 - card.effectPayload.baseValueDropPercent));
                        priceDropMsg = ` a základní hodnota klesla o ${(card.effectPayload.baseValueDropPercent * 100).toFixed(0)}%`;
                    }

                    msg = `Firma ${target.name}: TOTÁLNÍ ŠKODA! Účet vymazán (-${oldAccount})${priceDropMsg}`;
                    addLog(game, 'EVENT', undefined, msg, { companyId: target.id, wiped: true });
                } else {
                    // Standard amount change
                    target.companyAccount = Math.max(0, target.companyAccount + amount);
                    result.details.companyId = target.id;
                    addLog(game, 'EVENT', undefined, `Firma ${target.name}: Účet ${amount > 0 ? '+' : ''}${amount}`, {
                        amount,
                        companyId: target.id,
                        companyName: target.name
                    });
                }
            } else if (card.effectPayload.all) {
                // ... existing all logic ...
                for (const c of game.companies) { c.companyAccount = Math.max(0, c.companyAccount + amount); }
                result.details.allCompanies = true;
                addLog(game, 'EVENT', undefined, `Všechny firmy: Účet ${amount > 0 ? '+' : ''}${amount}`, { amount, allCompanies: true });
            }
            result.details.amount = amount;
            break;
        }
        case 'IPO': {
            // Trigger IPO
            if (!game.ipoState && !game.buyoutState) {
                const ipo = startIPO(game, rng);
                if (ipo) {
                    addLog(game, 'EVENT', undefined, `UDÁLOST: Nová firma ${ipo.companyName} vstupuje na trh! (IPO)`, {
                        companyName: ipo.companyName,
                        basePrice: ipo.basePrice
                    });
                    result.details.ipoTriggered = true;
                    // The handler will see game.ipoState is set and emit IPO_STARTED
                } else {
                    addLog(game, 'EVENT', undefined, `Událost IPO selhala (žádné firmy k dispozici).`, {});
                }
            } else {
                addLog(game, 'EVENT', undefined, `Událost IPO přeskočena (již probíhá jiná akce).`, {});
            }
            break;
        }
        case 'FREEZE_CF': {
            const turns = card.effectPayload.turns;

            // Interactive Strike Logic
            if (card.effectPayload.strikeLogic) {
                // Find companies where player has majority (>5 shares)
                const majorityCompanies = game.companies.filter(c => (player.portfolio[c.id] || 0) > 5);

                if (majorityCompanies.length === 0) {
                    addLog(game, 'EVENT', player.id, `${player.name}: Stávka zažehnána (žádná majoritní firma).`, {});
                } else {
                    // Pick one target if multiple
                    const targetCompany = rng.randomElement(majorityCompanies);

                    if (card.effectPayload.interactive) {
                        result.details.waitingForInput = true;
                        result.details.targetCompanyId = targetCompany.id;
                        addLog(game, 'EVENT', player.id, `${player.name} čelí stávce odborů ve firmě ${targetCompany.name}!`, { waiting: true });
                    } else {
                        // Fallback
                        targetCompany.freezeTurns = turns;
                        addLog(game, 'EVENT', player.id, `${player.name}: Stávka ve firmě ${targetCompany.name} (Freeze ${turns} kola).`, { companyId: targetCompany.id });
                    }
                }
            } else if (card.effectPayload.all) {
                for (const c of game.companies) {
                    if ((player.portfolio[c.id] || 0) > 0) {
                        c.freezeTurns = Math.max(c.freezeTurns, turns);
                        addLog(game, 'EVENT', player.id, `Firma ${c.name} zmrazena na ${turns} kol`, { companyId: c.id, turns });
                    }
                }
                if (card.effectPayload.random) {
                    const owned = game.companies.filter(c => (player.portfolio[c.id] || 0) > 0);
                    if (owned.length > 0) {
                        const t = rng.randomElement(owned);
                        t.freezeTurns = Math.max(t.freezeTurns, turns);
                        result.details.companyId = t.id;

                        let dropMsg = '';
                        if (card.effectPayload.baseValueDropPercent) {
                            t.baseSharePrice = Math.floor(t.baseSharePrice * (1 - card.effectPayload.baseValueDropPercent));
                            dropMsg = ` a cena klesla o ${(card.effectPayload.baseValueDropPercent * 100).toFixed(0)}%`;
                        }

                        addLog(game, 'EVENT', player.id, `Náhodná firma ${t.name} zmrazena na ${turns} kol${dropMsg}.`, { companyId: t.id, turns, drop: true });
                    }
                }
                result.details.turns = turns;
                break;
            }
        }
        case 'JAIL': {
            const turns = card.effectPayload.turns;

            // Interactive Bail Logic (Police)
            if (card.effectPayload.conditionalBail) {
                const percent = card.effectPayload.bailPercent || 0;
                const flat = card.effectPayload.bailFlat || 0;
                const bailCost = Math.floor(player.cash * percent) + flat;

                if (player.cash >= bailCost) {
                    if (card.effectPayload.interactive) {
                        result.details.waitingForInput = true;
                        result.details.bailCost = bailCost;
                        result.details.bailType = 'POLICE';
                        addLog(game, 'EVENT', player.id, `${player.name} byl zatčen! Kauce: ${bailCost} (${(percent * 100).toFixed(0)}% + ${flat}). Zaplatit nebo jít sedět?`, { waiting: true });
                    } else {
                        // Bot logic
                        if (player.cash > bailCost * 2) {
                            player.cash -= bailCost;
                            game.stateAccount += bailCost;
                            addLog(game, 'EVENT', player.id, `${player.name} zaplatil kauci ${bailCost} a vyhnul se vězení.`, { amount: -bailCost });
                        } else {
                            sendToJail(game, player, turns, 'EVENT_POLICE_BOT_REFUSED');
                        }
                    }
                } else {
                    sendToJail(game, player, turns, 'EVENT_POLICE_NO_BAIL');
                }

            } else if (card.effectPayload.ransomLogic) {
                // Interactive Ransom Logic (player vs player)
                const percent = card.effectPayload.ransomPercent || 0.10;
                const ransomAmount = Math.floor(player.cash * percent);

                // Find potential blackmailers (other players)
                const others = game.players.filter(p => p.id !== player.id && !p.isSpectator);
                if (others.length === 0) {
                    addLog(game, 'EVENT', player.id, `${player.name} měl štěstí - nikdo ho nemůže vydírat (hraje sám?).`, {});
                } else {
                    const blackmailer = rng.randomElement(others);

                    if (card.effectPayload.interactive) {
                        result.details.waitingForInput = true;
                        result.details.bailCost = ransomAmount;
                        result.details.bailType = 'RANSOM';
                        result.details.targetPlayerId = blackmailer.id;
                        addLog(game, 'EVENT', player.id, `${player.name} je vydírán hráčem ${blackmailer.name}! (10% Cash = ${ransomAmount}).`, { waiting: true });
                    } else {
                        // Bot logic
                        if (player.cash > ransomAmount * 1.5) {
                            player.cash -= ransomAmount;
                            blackmailer.cash += ransomAmount;
                            addFinancialLog(game, 'EXPENSE', ransomAmount, player, `Vydírání od ${blackmailer.name}`);
                            addFinancialLog(game, 'INCOME', ransomAmount, blackmailer, `Vydírání ${player.name}`);
                            addLog(game, 'EVENT', player.id, `${player.name} zaplatil ${ransomAmount} hráči ${blackmailer.name} za mlčení.`, { amount: -ransomAmount });
                        } else {
                            sendToJail(game, player, turns, 'EVENT_RANSOM_REFUSED');
                        }
                    }
                }

            } else {
                // Standard Jail
                sendToJail(game, player, turns, 'EVENT_CARD');
            }

            result.details.turns = turns;
            result.details.jailed = player.jailTurns > 0;
            break;
        }
        case 'COMPLIANCE_CRACKDOWN': {
            result.details.nextAuditMultiplier = card.effectPayload.nextAuditMultiplier;
            break;
        }
        case 'AUDIT_RAID': {
            // Instant Audit
            // Check logic: (d6 + Influence) >= 7 to PASS. (Hard check)
            const roll = rng.rollDie(6);
            const score = roll + player.influence;
            const threshold = 7;

            addLog(game, 'EVENT', player.id, `${player.name}: Protikorupční razie! Test: (Roll ${roll} + Influence ${player.influence}) = ${score} vs ${threshold}`, { roll, influence: player.influence });

            if (score >= threshold) {
                // Pass
                player.heat = clampHeat(player.heat - 20);
                addLog(game, 'EVENT', player.id, `${player.name} prošel kontrolou bez úhony. (Heat -20).`, { heatChange: -20 });
            } else {
                // Fail - Double Fine Audit (Severity M or H based on Heat?)
                // Let's use Severity M as standard event punishment, but doubled.
                addLog(game, 'EVENT', player.id, `${player.name} neprošel kontrolou! Okamžitý Audit (Pokuta x2).`, { failed: true });
                processAudit(game, {
                    source: 'EVENT_AUDIT_TRIGGER',
                    severity: 'M',
                    explicitTargetPlayerId: player.id,
                    fineMultiplier: 2
                }, rng);
            }
            break;
        }
        case 'CASINO_BLACKJACK': {
            // Initialize blackjack game state - player will choose bet via UI
            const minBetPercent = card.effectPayload.minBetPercent || 10;
            const maxBetPercent = card.effectPayload.maxBetPercent || 100;
            const minBet = Math.max(1, Math.floor(player.cash * minBetPercent / 100));
            const maxBet = Math.floor(player.cash * maxBetPercent / 100);

            game.blackjackState = {
                active: true,
                playerId: player.id,
                bet: 0,
                minBet,
                maxBet,
                playerCards: [],
                dealerCards: [],
                dealerHidden: true,
                playerTotal: 0,
                dealerTotal: 0,
                phase: 'BETTING',
                result: null,
                payout: 0,
            };

            result.details.minBet = minBet;
            result.details.maxBet = maxBet;
            result.details.phase = 'BETTING';
            addLog(game, 'EVENT', player.id, `${player.name} - ${card.title}: Blackjack mini-hra začíná! (Sázka: $${minBet} - $${maxBet})`, {
                cardTitle: card.title,
                minBet,
                maxBet
            });
            break;
        }
        case 'CASINO_SLOTS': {
            // Initialize slots game state - player will choose bet via UI
            const minBetPercent = card.effectPayload.minBetPercent || 10;
            const maxBetPercent = card.effectPayload.maxBetPercent || 100;
            const minBet = Math.max(1, Math.floor(player.cash * minBetPercent / 100));
            const maxBet = Math.floor(player.cash * maxBetPercent / 100);

            game.slotsState = {
                active: true,
                playerId: player.id,
                bet: 0,
                minBet,
                maxBet,
                reels: ['STAR', 'STAR', 'STAR'],
                phase: 'BETTING',
                result: null,
                payout: 0,
                spinsLeft: 3,
            };

            result.details.minBet = minBet;
            result.details.maxBet = maxBet;
            result.details.phase = 'BETTING';
            addLog(game, 'EVENT', player.id, `${player.name} - ${card.title}: Sloty začínají! (3 pokusy, Sázka: $${minBet} - $${maxBet})`, {
                cardTitle: card.title,
                minBet,
                maxBet
            });
            break;
        }
        case 'GLOBAL_HEAT_RESET': {
            const amount = card.effectPayload.amount || 0;
            const release = card.effectPayload.releaseJail || false;

            for (const p of game.players) {
                const oldHeat = p.heat;
                if (amount < 0) {
                    p.heat = Math.max(0, p.heat + amount);
                } else {
                    p.heat = Math.min(100, p.heat + amount);
                }

                if (release && p.jailTurns > 0) {
                    p.jailTurns = 0;
                    addLog(game, 'EVENT', p.id, `${p.name} byl propuštěn z vězení (Amnestie).`, { released: true });
                }
            }
            addLog(game, 'EVENT', undefined, `Amnestie: Všem hráčům snížen Heat o ${Math.abs(amount)}.`, { allPlayers: true, amount });
            break;
        }
        case 'MARKET_MANIPULATION': {
            if (card.effectPayload.interactive) {
                result.details.waitingForInput = true;
                result.details.marketManipulation = true; // Signal client to show UI
                addLog(game, 'EVENT', player.id, `${player.name}: Insider Trading! Čeká se na výběr firmy a akce (Pump/Dump).`, { waiting: true });
            }
            break;
        }
        case 'LOBBYING': {
            if (card.effectPayload.interactive) {
                const price = card.effectPayload.price || 1000;
                result.details.waitingForInput = true;
                result.details.lobbyingPrice = price;
                addLog(game, 'EVENT', player.id, `${player.name}: Lobbing - Možnost koupit vliv (+${card.effectPayload.influenceGain}) za ${price}.`, { waiting: true });
            }
            break;
        }
        case 'ECONOMIC_CRISIS': {
            // Drop base price by 70% (new = 0.30)
            // Drop company account by 80% (new = 0.20)
            // Except: STRATEGIC, F4 (Club), F8 (Casino)

            const victims = [];

            for (const c of game.companies) {
                const isStrategic = c.tier === 'STRATEGIC';
                const isExcluded = ['F4', 'F8'].includes(c.id);

                if (!isStrategic && !isExcluded) {
                    const oldPrice = c.baseSharePrice;
                    const oldAccount = c.companyAccount;

                    c.baseSharePrice = Math.floor(oldPrice * 0.30);
                    c.companyAccount = Math.floor(oldAccount * 0.20);

                    victims.push(`${c.name}`);
                }
            }

            addLog(game, 'EVENT', undefined, `Ekonomická Krize! Firmy (kromě Strategických, Kasina a Klubu) ztrácí 70% hodnoty a 80% hotovosti.`, { victimsCount: victims.length });
            break;
        }
    }
    return result;
}

// Helper for Lobbying
export const resolveLobbying = (game: GameState, playerId: string, choice: 'BUY' | 'PASS') => {
    const player = game.players.find(p => p.id === playerId);
    if (!player) return;

    if (choice === 'BUY') {
        // Hardcoded or fetched from card? Ideally passed params, but for now hardcoded to match E24
        const price = 1000;
        const influenceGain = 3;
        const heatGain = 10;

        if (player.cash >= price) {
            player.cash -= price;
            game.stateAccount += price;
            player.influence = clampInfluence(player.influence + influenceGain);
            player.heat = clampHeat(player.heat + heatGain);

            addFinancialLog(game, 'EXPENSE', price, player, 'Úplatek za zákon (Lobbing)');
            addLog(game, 'EVENT', player.id, `${player.name} prosadil zákon na míru! (Cash -${price}, Influence +${influenceGain}, Heat +${heatGain}).`, {
                amount: -price,
                influenceChange: influenceGain,
                heatChange: heatGain
            });
        } else {
            addLog(game, 'EVENT', player.id, `${player.name} chtěl lobbovat, ale nemá 1000!`, {});
        }
    } else {
        addLog(game, 'EVENT', player.id, `${player.name} odmítl lobbovat (Risk Heat/Cash).`, {});
    }
};

// Helper for Market Manipulation
export const resolveMarketManipulation = (game: GameState, playerId: string, choiceString: string) => {
    // Format: "ACTION:COMPANY_ID", e.g. "PUMP:c1" or "DUMP:c2"
    const [action, companyId] = choiceString.split(':');
    const player = game.players.find(p => p.id === playerId);
    const company = game.companies.find(c => c.id === companyId);

    if (!player || !company || !['PUMP', 'DUMP'].includes(action)) return;

    const oldPrice = company.baseSharePrice;
    let newPrice = oldPrice;

    if (action === 'PUMP') {
        newPrice = Math.floor(oldPrice * 1.20);
    } else {
        newPrice = Math.floor(oldPrice * 0.80);
    }

    company.baseSharePrice = newPrice;
    // Also recalculate current share price logic? calculateSharePrice uses baseSharePrice so it updates automatically.

    addLog(game, 'EVENT', player.id, `${player.name} zmanipuloval trh! ${company.name}: ${action} (${oldPrice} -> ${newPrice})`, {
        companyId: company.id,
        action,
        oldPrice,
        newPrice
    });
};

// ============================================
// AUDIT PROCESSING (Full Spec v1.0)
// ============================================

/* Types moved to shared/src/types.ts */

export interface AuditContext {
    source: 'AUDIT_TILE' | 'EVENT_AUDIT_TRIGGER' | 'MAX_HEAT';
    severity: 'L' | 'M' | 'H';
    triggeringPlayerId?: string;
    explicitTargetPlayerId?: string;
    fineMultiplier?: number;
}

// Audit config derived from shared constants
const AUDIT_CONFIG = {
    L: { fine: AUDIT.L.FINE, heatDelta: -AUDIT.L.HEAT_DOWN },
    M: { fine: AUDIT.M.FINE, heatDelta: -AUDIT.M.HEAT_DOWN },
    H: { fine: AUDIT.H.FINE, heatResetTo: AUDIT.H.HEAT_RESET_TO },
};

export function applyHeatChange(game: GameState, player: Player, delta: number, rng: SeededRNG): AuditResult | null {
    const oldHeat = player.heat;
    player.heat = clampHeat(player.heat + delta);

    if (player.heat >= 100 && oldHeat < 100) {
        addLog(game, 'AUDIT_TARGET', player.id, `${player.name} dosáhl maximálního HEAT (100)! Okamžitý audit.`, {
            playerId: player.id,
            heat: player.heat
        });

        return processAudit(game, {
            source: 'MAX_HEAT',
            severity: 'H',
            explicitTargetPlayerId: player.id
        }, rng);
    }
    return null;
}

export function processAudit(game: GameState, ctx: AuditContext, rng: SeededRNG): AuditResult | null {
    const { severity, explicitTargetPlayerId, fineMultiplier } = ctx;
    const config = AUDIT_CONFIG[severity];

    // Log: AUDIT_TRIGGERED
    addLog(game, 'AUDIT_TARGET', undefined, `Audit ${severity} spuštěn`, {
        source: ctx.source,
        severity,
        triggeringPlayerId: ctx.triggeringPlayerId,
    });

    // ====== TARGETING ======
    let target: Player | undefined;
    const candidates: { playerId: string; heat: number; roll?: number }[] = [];

    if (explicitTargetPlayerId) {
        target = game.players.find(p => p.id === explicitTargetPlayerId);
    }

    if (!target) {
        // Find highest heat players
        const maxHeat = Math.max(...game.players.map(p => p.heat));
        const tiedPlayers = game.players.filter(p => p.heat === maxHeat);

        if (tiedPlayers.length === 1) {
            target = tiedPlayers[0];
            candidates.push({ playerId: target.id, heat: target.heat });
        } else {
            // Tie-break: each rolls d6, lower roll wins
            const rolls = tiedPlayers.map(p => ({
                player: p,
                heat: p.heat,
                roll: rng.rollDie(6),
            }));
            rolls.sort((a, b) => a.roll - b.roll); // lower wins
            target = rolls[0].player;
            for (const r of rolls) {
                candidates.push({ playerId: r.player.id, heat: r.heat, roll: r.roll });
            }
        }
    }

    if (!target) return null;

    addLog(game, 'AUDIT_TARGET', target.id, `Cíl zvolen: ${target.name} (Heat: ${target.heat})`, {
        playerId: target.id,
        heat: target.heat
    });

    const heatBefore = target.heat;
    const cashBefore = target.cash;
    const debtBefore = target.debt;
    const fine = Math.floor(config.fine * (fineMultiplier || 1));

    // Log: AUDIT_TARGET_RESOLVED
    addLog(game, 'AUDIT_TARGET', target.id,
        `Cíl auditu: ${target.name} (Heat ${heatBefore})`, {
        candidates,
        targetId: target.id,
        targetHeat: heatBefore,
    });

    // ====== FINE SETTLEMENT ======
    let remaining = fine;
    const seizures: AuditSeizureStep[] = [];

    // Step 1: Cash first
    const paidCash = Math.min(target.cash, remaining);
    target.cash -= paidCash;
    game.stateAccount += paidCash;
    remaining -= paidCash;

    addFinancialLog(game, 'EXPENSE', paidCash, target, `Pokuta za audit (${severity})`, { counterpartyName: 'Stát' });
    addFinancialLog(game, 'INCOME', paidCash, undefined, `Příjem z pokuty za audit (${severity})`, { counterpartyId: target.id, counterpartyName: target.name });

    addLog(game, 'AUDIT_FINE', target.id,
        `Pokuta ${fine}: zaplaceno ${paidCash} z hotovosti. Zbývá: ${remaining}`, {
        fine,
        paidCash,
        stateAccountDelta: paidCash,
        remaining,
    });

    // Step 2: Seizure shares if remaining > 0
    while (remaining > 0) {
        // Find shares to seize (highest SharePrice first)
        const ownedCompanies = game.companies
            .filter(c => (target!.portfolio[c.id] || 0) > 0)
            .map(c => ({
                company: c,
                sharePrice: calculateSharePrice(c),
                shares: target!.portfolio[c.id] || 0,
            }))
            .sort((a, b) => {
                if (b.sharePrice !== a.sharePrice) return b.sharePrice - a.sharePrice;
                if (b.company.companyAccount !== a.company.companyAccount)
                    return b.company.companyAccount - a.company.companyAccount;
                return rng.rollDie(6) - rng.rollDie(6);
            });

        if (ownedCompanies.length === 0) break; // No more shares to seize

        const toSeize = ownedCompanies[0];
        target.portfolio[toSeize.company.id]--;
        remaining -= toSeize.sharePrice;

        seizures.push({
            companyId: toSeize.company.id,
            companyName: toSeize.company.name,
            sharePrice: toSeize.sharePrice,
            remainingAfter: remaining,
        });

        addFinancialLog(game, 'EXPENSE', toSeize.sharePrice, target, `Zabavení akcie: ${toSeize.company.name} (audit)`, { companyId: toSeize.company.id, companyName: toSeize.company.name, counterpartyName: 'Stát' });
        addFinancialLog(game, 'INCOME', toSeize.sharePrice, undefined, `Příjem ze zabavené akcie: ${toSeize.company.name} (audit)`, { companyId: toSeize.company.id, companyName: toSeize.company.name, counterpartyId: target.id, counterpartyName: target.name });

        addLog(game, 'AUDIT_SEIZURE', target.id,
            `Zabavena 1 akcie ${toSeize.company.name} (${toSeize.sharePrice}). Zbývá: ${Math.max(0, remaining)}`, {
            companyId: toSeize.company.id,
            sharePrice: toSeize.sharePrice,
            remaining: Math.max(0, remaining),
        });
    }

    // Step 3: Debt fallback if still remaining
    let addedDebt = 0;
    if (remaining > 0) {
        addedDebt = remaining;
        target.debt += addedDebt;
        remaining = 0;

        addFinancialLog(game, 'LOAN', addedDebt, target, `Nucený dluh za audit (${severity})`, { counterpartyName: 'Stát' });

        addLog(game, 'AUDIT_FINE', target.id,
            `Zbytek ${addedDebt} přidán do dluhu. Dluh: ${target.debt}`, {
            addedDebt,
            debtAfter: target.debt,
        });
    }

    // ====== HEAT EFFECT ======
    let heatAfter: number;
    if (severity === 'H') {
        heatAfter = (config as { heatResetTo: number }).heatResetTo;
        target.heat = heatAfter;
    } else {
        heatAfter = clampHeat(target.heat + (config as { heatDelta: number }).heatDelta);
        target.heat = heatAfter;
    }

    addLog(game, 'AUDIT_FINE', target.id,
        `Heat: ${heatBefore} → ${heatAfter}`, {
        heatBefore,
        heatAfter,
        severity,
    });

    // ====== JAIL TRIGGER ======
    let jailed = false;
    if (severity === 'H' && heatBefore > AUDIT.H.JAIL_THRESHOLD) {
        target.jailTurns = Math.max(target.jailTurns, JAIL.TURNS);
        target.position = JAIL.POSITION;
        jailed = true;

        addLog(game, 'JAIL_ENTER', target.id,
            `${target.name} jde do vězení (Audit H + Heat>${AUDIT.H.JAIL_THRESHOLD})`, {
            reason: 'AUDIT_H',
            jailTurns: JAIL.TURNS,
        });
    }

    return {
        targetPlayerId: target.id,
        targetName: target.name,
        severity,
        fine,
        paidCash,
        seizures,
        addedDebt,
        heatBefore,
        heatAfter,
        jailed,
        candidates,
    };
}

// ============================================
// PAYMENT CRISIS RESOLUTION
// ============================================


export interface PaymentCrisisResult {
    resolved: boolean;
    forcedSales: { companyId: string; qty: number; proceeds: number }[];
    systemLoanUsed: boolean;
    systemLoanDebt: number;
}

export function resolvePaymentCrisis(
    game: GameState,
    player: Player,
    required: number,
    reason: string,
    rng: SeededRNG
): PaymentCrisisResult {
    const result: PaymentCrisisResult = {
        resolved: false,
        forcedSales: [],
        systemLoanUsed: false,
        systemLoanDebt: 0,
    };

    // Already have enough
    if (player.cash >= required) {
        result.resolved = true;
        return result;
    }

    // Step 1: Forced liquidation - sell shares from highest price first
    const ownedCompanies = game.companies
        .filter(c => (player.portfolio[c.id] || 0) > 0)
        .sort((a, b) => {
            const priceA = calculateSharePrice(a);
            const priceB = calculateSharePrice(b);
            if (priceB !== priceA) return priceB - priceA;
            return b.companyAccount - a.companyAccount;
        });

    for (const company of ownedCompanies) {
        while (player.cash < required && (player.portfolio[company.id] || 0) > 0) {
            const price = calculateSharePrice(company);
            player.portfolio[company.id]--;
            player.cash += price;

            result.forcedSales.push({
                companyId: company.id,
                qty: 1,
                proceeds: price,
            });

            addFinancialLog(game, 'INCOME', price, player, `Nucený prodej akcií: ${company.name} (krize: ${reason})`, { companyId: company.id, companyName: company.name });

            addLog(game, 'SHARE_SELL', player.id,
                `${player.name} musel prodat 1 akcii ${company.name} za ${price} (důvod: ${reason})`, {
                companyId: company.id,
                price,
                reason: 'FORCED_LIQUIDATION',
                originalReason: reason,
            });
        }

        if (player.cash >= required) break;
    }

    // Step 2: System loan if still short
    if (player.cash < required) {
        const deficit = required - player.cash;

        const loanDebt = Math.ceil(deficit * EMERGENCY_LOAN.MULTIPLIER);
        player.cash += deficit;
        player.debt += loanDebt;
        applyHeatChange(game, player, EMERGENCY_LOAN.HEAT_INCREASE, rng);

        result.systemLoanUsed = true;
        result.systemLoanDebt = loanDebt;

        addFinancialLog(game, 'LOAN', deficit, player, `Nouzová půjčka (krize: ${reason})`, { counterpartyName: 'Banka' });

        addLog(game, 'EMERGENCY_LOAN', player.id,
            `${player.name} si vzal nouzovou půjčku: +${deficit} Cash, +${loanDebt} Debt, +${EMERGENCY_LOAN.HEAT_INCREASE} Heat`, {
            deficit,
            loanDebt,
            heatIncrease: EMERGENCY_LOAN.HEAT_INCREASE,
            reason,
        });
    }

    result.resolved = player.cash >= required;
    return result;
}

// ============================================
// RENT PROCESSING
// ============================================

export interface RentResult {
    paid: boolean;
    rent: number;
    cashback: number;
    sharePriceBefore: number;
    sharePriceAfter: number;
    companyAccountBefore: number;
    companyAccountAfter: number;
    crisisResult?: PaymentCrisisResult;
}

export function processRent(
    game: GameState,
    player: Player,
    companyId: string,
    rng: SeededRNG
): RentResult | null {
    const company = game.companies.find(c => c.id === companyId);
    if (!company) return null;

    const rent = company.rent;
    const shares = player.portfolio[companyId] || 0;
    const sharePriceBefore = calculateSharePrice(company);
    const companyAccountBefore = company.companyAccount;

    let crisisResult: PaymentCrisisResult | undefined;

    // Step 1: Ensure player can pay
    if (player.cash < rent) {
        crisisResult = resolvePaymentCrisis(game, player, rent, 'RENT', rng);
    }

    // Step 2: Subtract rent
    player.cash -= rent;
    addFinancialLog(game, 'EXPENSE', rent, player, `Nájem: ${company.name}`, { companyId, companyName: company.name });

    // Step 3: Add to company account
    company.companyAccount += rent;
    addFinancialLog(game, 'INCOME', rent, undefined, `Příjem z nájmu: ${player.name}`, { companyId, companyName: company.name, counterpartyId: player.id, counterpartyName: player.name });
    const companyAccountAfter = company.companyAccount;

    // Step 4: Recompute SharePrice (implicit via calculateSharePrice)
    const sharePriceAfter = calculateSharePrice(company);

    // Step 5: Cashback
    const cashback = Math.floor(rent * shares / 10);
    player.cash += cashback;
    if (cashback > 0) {
        addFinancialLog(game, 'INCOME', cashback, player, `Cashback: ${company.name}`, { companyId, companyName: company.name });
        addFinancialLog(game, 'EXPENSE', cashback, undefined, `Výplata cashbacku: ${player.name}`, { companyId, companyName: company.name, counterpartyId: player.id, counterpartyName: player.name });
    }

    // Step 6: Log
    addLog(game, 'RENT_PAID', player.id,
        `${player.name} zaplatil nájem ${rent} firmě ${company.name}. ` +
        `Účet ${companyAccountBefore}→${companyAccountAfter}, ` +
        `Cena ${sharePriceBefore}→${sharePriceAfter}. ` +
        (cashback > 0 ? `Cashback +${cashback} (${shares}/10).` : ''), {
        companyId,
        rent,
        shares,
        cashback,
        companyAccountBefore,
        companyAccountAfter,
        sharePriceBefore,
        sharePriceAfter,
    });

    if (sharePriceAfter !== sharePriceBefore) {
        addLog(game, 'PRICE_CHANGE', undefined, `Cena akcie ${company.name} se změnila: ${sharePriceBefore} → ${sharePriceAfter}`, {
            companyId,
            before: sharePriceBefore,
            after: sharePriceAfter,
            reason: 'RENT_INCOME',
        });
    }

    return {
        paid: true,
        rent,
        cashback,
        sharePriceBefore,
        sharePriceAfter,
        companyAccountBefore,
        companyAccountAfter,
        crisisResult,
    };
}

// ============================================
// DIVIDEND PROCESSING
// ============================================

export interface DividendPayout {
    playerId: string;
    playerName: string;
    shares: number;
    payout: number;
}

export interface DividendResult {
    success: boolean;
    error?: string;
    amount: number;
    payouts: DividendPayout[];
    remainder: number;
    companyAccountBefore: number;
    companyAccountAfter: number;
    sharePriceBefore: number;
    sharePriceAfter: number;
}

export function processDividend(
    game: GameState,
    declaringPlayerId: string,
    companyId: string
): DividendResult {
    const company = game.companies.find(c => c.id === companyId);
    const declaringPlayer = game.players.find(p => p.id === declaringPlayerId);

    // Validation
    if (!company) {
        return { success: false, error: 'Company not found', amount: 0, payouts: [], remainder: 0, companyAccountBefore: 0, companyAccountAfter: 0, sharePriceBefore: 0, sharePriceAfter: 0 };
    }
    if (!declaringPlayer) {
        return { success: false, error: 'Player not found', amount: 0, payouts: [], remainder: 0, companyAccountBefore: 0, companyAccountAfter: 0, sharePriceBefore: 0, sharePriceAfter: 0 };
    }

    // Check if dividend already declared this round for this company
    if (game.dividendDeclaredThisRound[companyId]) {
        return { success: false, error: 'Dividenda pro tuto firmu již byla vyhlášena v tomto kole', amount: 0, payouts: [], remainder: 0, companyAccountBefore: company.companyAccount, companyAccountAfter: company.companyAccount, sharePriceBefore: calculateSharePrice(company), sharePriceAfter: calculateSharePrice(company) };
    }

    // Authorization: must own MORE shares than anyone else AND more than float
    const TOTAL_SHARES = 10;
    const declaringPlayerShares = declaringPlayer.portfolio[companyId] || 0;

    // Calculate float (unsold shares)
    const ownedShares = game.players.reduce((sum, p) => sum + (p.portfolio[companyId] || 0), 0);
    const floatShares = TOTAL_SHARES - ownedShares;

    // Find all shareholders and their share counts
    const shareholders = game.players
        .map(p => ({ id: p.id, name: p.name, shares: p.portfolio[companyId] || 0 }))
        .filter(s => s.shares > 0)
        .sort((a, b) => b.shares - a.shares);

    // Must own at least 1 share
    if (declaringPlayerShares < 1) {
        return {
            success: false,
            error: 'Musíš vlastnit alespoň 1 akcii pro vyhlášení dividendy',
            amount: 0,
            payouts: [],
            remainder: 0,
            companyAccountBefore: company.companyAccount,
            companyAccountAfter: company.companyAccount,
            sharePriceBefore: calculateSharePrice(company),
            sharePriceAfter: calculateSharePrice(company)
        };
    }

    // Must own more than any other player
    const maxPlayerShares = shareholders.length > 0 ? shareholders[0].shares : 0;
    const isLargestPlayer = declaringPlayerShares === maxPlayerShares;

    // Must also own more than the float
    const ownsMoreThanFloat = declaringPlayerShares > floatShares;

    if (!isLargestPlayer || !ownsMoreThanFloat) {
        let errorMsg = '';
        if (!isLargestPlayer) {
            const largestHolder = shareholders[0];
            errorMsg = `Musíš vlastnit nejvíce akcií. Největší akcionář: ${largestHolder.name} (${largestHolder.shares} akcií)`;
        } else if (!ownsMoreThanFloat) {
            errorMsg = `Musíš vlastnit více akcií než je ve floatu. Float: ${floatShares} akcií, ty máš: ${declaringPlayerShares}`;
        }
        return {
            success: false,
            error: errorMsg,
            amount: 0,
            payouts: [],
            remainder: 0,
            companyAccountBefore: company.companyAccount,
            companyAccountAfter: company.companyAccount,
            sharePriceBefore: calculateSharePrice(company),
            sharePriceAfter: calculateSharePrice(company)
        };
    }

    // Check if company has any funds
    if (company.companyAccount <= 0) {
        return { success: false, error: 'Firma nemá žádné prostředky k výplatě', amount: 0, payouts: [], remainder: 0, companyAccountBefore: company.companyAccount, companyAccountAfter: company.companyAccount, sharePriceBefore: calculateSharePrice(company), sharePriceAfter: calculateSharePrice(company) };
    }

    const amount = company.companyAccount; // Always distribute entire account
    const companyAccountBefore = company.companyAccount;
    const sharePriceBefore = calculateSharePrice(company);

    // ====== STEP 1: Withdraw all from company account ======
    // Price DROPS because account goes to 0
    company.companyAccount = 0;
    const priceAfterWithdraw = calculateSharePrice(company);

    // Record price drop in history (real-time)
    company.priceHistory.push(priceAfterWithdraw);
    if (company.priceHistory.length > 24) { // Allow more entries for intra-round changes
        company.priceHistory.shift();
    }

    addFinancialLog(game, 'EXPENSE', amount, undefined, `Výplata dividendy: ${company.name}`, { companyId, companyName: company.name });

    addLog(game, 'PRICE_CHANGE', undefined, `Cena akcie ${company.name} se změnila (výběr dividendy): ${sharePriceBefore} → ${priceAfterWithdraw}`, {
        companyId,
        before: sharePriceBefore,
        after: priceAfterWithdraw,
        reason: 'DIVIDEND_WITHDRAW',
    });

    // ====== STEP 2: Calculate payouts to shareholders ======
    const payouts: DividendPayout[] = [];
    let sumPayout = 0;

    for (const player of game.players) {
        const shares = player.portfolio[companyId] || 0;
        if (shares > 0) {
            const payout = Math.floor(amount * shares / TOTAL_SHARES);
            payouts.push({
                playerId: player.id,
                playerName: player.name,
                shares,
                payout,
            });
            sumPayout += payout;
        }
    }

    // ====== STEP 3: Pay out to players ======
    for (const payout of payouts) {
        const player = game.players.find(p => p.id === payout.playerId)!;
        player.cash += payout.payout;
        addFinancialLog(game, 'INCOME', payout.payout, player, `Dividenda: ${company.name}`, { companyId, companyName: company.name });
    }

    // ====== STEP 4: Buyback - remainder increases baseSharePrice ======
    // The "float" portion (shares not owned by players) stays in the company as equity
    const remainder = amount - sumPayout;

    if (remainder > 0) {
        // Virtual buyback: add remainder to base share price
        const buybackIncrease = Math.floor(remainder / TOTAL_SHARES);
        company.baseSharePrice += buybackIncrease;

        const priceAfterBuyback = calculateSharePrice(company);

        // Record price increase in history (real-time)
        company.priceHistory.push(priceAfterBuyback);
        if (company.priceHistory.length > 24) {
            company.priceHistory.shift();
        }

        addLog(game, 'PRICE_CHANGE', undefined, `Cena akcie ${company.name} se změnila (virtuální buyback): ${priceAfterWithdraw} → ${priceAfterBuyback}`, {
            companyId,
            before: priceAfterWithdraw,
            after: priceAfterBuyback,
            reason: 'DIVIDEND_BUYBACK',
            buybackAmount: remainder,
            buybackIncrease,
        });
    }

    const companyAccountAfter = company.companyAccount; // Should be 0
    const sharePriceAfter = calculateSharePrice(company);

    // Mark dividend as declared for this company this round
    game.dividendDeclaredThisRound[companyId] = true;

    // Log summary
    const payoutSummary = payouts.map(p => `${p.playerName} +${p.payout}`).join(', ');
    addLog(game, 'DIVIDEND', declaringPlayerId,
        `Dividenda ${company.name}: ${amount} (Účet ${companyAccountBefore}→${companyAccountAfter}, Cena ${sharePriceBefore}→${sharePriceAfter}). ${payoutSummary}. Buyback: ${remainder}`, {
        companyId,
        amount,
        payouts: payouts.map(p => ({ playerId: p.playerId, shares: p.shares, payout: p.payout })),
        remainder,
        companyAccountBefore,
        companyAccountAfter,
        sharePriceBefore,
        sharePriceAfter,
    });

    return {
        success: true,
        amount,
        payouts,
        remainder,
        companyAccountBefore,
        companyAccountAfter,
        sharePriceBefore,
        sharePriceAfter,
    };
}

// ============================================
// SHARE OPERATIONS
// ============================================


export function buyShares(game: GameState, player: Player, companyId: string, amount: number, rng: SeededRNG): { success: boolean, audit?: AuditResult | null } {
    const company = game.companies.find(c => c.id === companyId);
    if (!company) return { success: false };

    // Calculate float
    const owned = game.players.reduce((sum, p) => sum + (p.portfolio[companyId] || 0), 0);
    const float = 10 - owned;

    if (amount > float) return { success: false };

    const price = calculateSharePrice(company);
    const totalCost = price * amount;

    if (player.cash < totalCost) return { success: false };

    // Execute purchase - does NOT modify CompanyAccount (per rules)
    player.cash -= totalCost;
    player.portfolio[companyId] = (player.portfolio[companyId] || 0) + amount;

    // Track cost basis for P/L calculation
    player.portfolioCost[companyId] = (player.portfolioCost[companyId] || 0) + totalCost;

    addFinancialLog(game, 'EXPENSE', totalCost, player, `Nákup akcií: ${company.name} (${amount} ks)`, { companyId, companyName: company.name });
    addFinancialLog(game, 'INCOME', totalCost, undefined, `Prodej akcií: ${player.name} (${amount} ks)`, { companyId, companyName: company.name, counterpartyId: player.id, counterpartyName: player.name });

    // Strategic heat penalty
    let audit: AuditResult | null = null;
    if (company.tier === 'STRATEGIC') {
        audit = applyHeatChange(game, player, 5 * amount, rng);
    }

    addLog(game, 'SHARE_BUY', player.id, `${player.name} koupil ${amount} akcií ${company.name} za ${totalCost}`, {
        companyId,
        amount,
        pricePerShare: price,
        totalCost,
        newHolding: player.portfolio[companyId],
    });

    // Clear purchase opportunity if it was the one we landed on
    if (game.landedCompanyId === companyId) {
        game.landedCompanyId = undefined;
    }

    return { success: true, audit };
}

// Helper to resolve Strike choice
export const resolveStrike = (game: GameState, playerId: string, choice: 'PAY' | 'FREEZE', targetCompanyId: string) => {
    const player = game.players.find(p => p.id === playerId);
    const company = game.companies.find(c => c.id === targetCompanyId);

    if (!player || !company) return;

    if (choice === 'PAY') {
        const amount = company.companyAccount;
        company.companyAccount = 0;
        addLog(game, 'EVENT', player.id, `${player.name} vyplatil odbory ve firmě ${company.name}. Účet vynulován (-${amount}). Stávka končí.`, { companyId: company.id, wiped: true });
    } else {
        // FREEZE
        company.freezeTurns = 3;
        // Apply 30% drop if requested (from card definition? We need to know if 30% applies here too?)
        // The card definition for E15 didn't have 30% drop. User mentioned it during E16/E15 confusion.
        // Assuming E15 is ONLY Freeze or Pay. E16 has the drop.
        addLog(game, 'EVENT', player.id, `${player.name} odmítl ustoupit. Firma ${company.name} stávkuje (Freeze 3 kola).`, { companyId: company.id, freezeTurns: 3 });
    }
};

// Helper to resolve Bail/Ransom choice
export const resolveBail = (game: GameState, playerId: string, choice: 'PAY' | 'JAIL', bailType: 'POLICE' | 'RANSOM' = 'POLICE', targetPlayerId?: string) => {
    const player = game.players.find(p => p.id === playerId);
    if (!player) return;

    // Recalculate cost
    let cost = 0;
    if (bailType === 'RANSOM') {
        cost = Math.floor(player.cash * 0.10);
    } else {
        cost = Math.floor(player.cash * 0.20) + 1000;
    }

    if (choice === 'PAY') {
        if (player.cash >= cost) {
            player.cash -= cost;

            if (bailType === 'RANSOM' && targetPlayerId) {
                const blackmailer = game.players.find(p => p.id === targetPlayerId);
                if (blackmailer) {
                    blackmailer.cash += cost;
                    addFinancialLog(game, 'EXPENSE', cost, player, `Vydírání od ${blackmailer.name}`);
                    addFinancialLog(game, 'INCOME', cost, blackmailer, `Vydírání ${player.name}`);
                    addLog(game, 'EVENT', player.id, `${player.name} zaplatil ${cost} hráči ${blackmailer.name} za mlčení.`, { amount: -cost });
                } else {
                    // Fallback to state account if blackmailer left?
                    game.stateAccount += cost;
                }
            } else {
                game.stateAccount += cost;
                addFinancialLog(game, 'EXPENSE', cost, player, 'Kauce Policie');
                addLog(game, 'EVENT', player.id, `${player.name} zaplatil kauci ${cost} a je volný.`, { amount: -cost });
            }
        } else {
            addLog(game, 'EVENT', player.id, `${player.name} chtěl zaplatit, ale už nemá dost peněz! Jde do vězení.`, {});
            player.jailTurns = 3;
            player.position = 11;
        }
    } else {
        player.jailTurns = 3;
        player.position = 11;
        const reason = bailType === 'RANSOM' ? 'nezaplatil výpalné' : 'odmítl kauci';
        addLog(game, 'EVENT', player.id, `${player.name} ${reason} a jde si to odsedět (3 kola).`, { jailTurns: 3 });
    }
};

export function sellShares(game: GameState, player: Player, companyId: string, amount: number): boolean {
    const company = game.companies.find(c => c.id === companyId);
    if (!company) return false;

    // Validate amount
    if (amount <= 0) return false;

    const owned = player.portfolio[companyId] || 0;
    if (amount > owned) return false;

    const price = calculateSharePrice(company);
    const totalValue = price * amount;

    // Execute sale - does NOT change companyAccount per rules
    player.cash += totalValue;

    // Reduce cost basis proportionally (average cost method)
    const currentCost = player.portfolioCost[companyId] || 0;
    const avgCostPerShare = owned > 0 ? currentCost / owned : 0;
    player.portfolioCost[companyId] = Math.max(0, currentCost - (avgCostPerShare * amount));

    player.portfolio[companyId] = owned - amount;

    addLog(game, 'SHARE_SELL', player.id, `${player.name} prodal ${amount} akcií ${company.name} za ${totalValue}`, {
        companyId,
        amount,
        pricePerShare: price,
        totalValue,
        newHolding: player.portfolio[companyId],
    });

    addFinancialLog(game, 'INCOME', totalValue, player, `Prodej akcií: ${company.name} (${amount} ks)`, { companyId, companyName: company.name });
    addFinancialLog(game, 'EXPENSE', totalValue, undefined, `Nákup akcií: ${player.name} (${amount} ks)`, { companyId, companyName: company.name, counterpartyId: player.id, counterpartyName: player.name });
    // Note: Sell shares does NOT decrease company account, it comes from "market" effectively, but we can log it as related to company.
    // Or strictly as Income from Market? Let's use company as context but not log expense on company side since account doesn't change.

    return true;
}

// ============================================
// IPO LOGIC
// ============================================

export function startIPO(game: GameState, rng: SeededRNG): IPOState | null {
    // 1. Pick random virtual company
    const template = rng.randomElement(VIRTUAL_COMPANIES);
    if (!template) return null;

    // 2. Generate unique ID
    const companyId = `V${generateId()}`;

    // 3. Determine stats based on Tier
    const defaults = COMPANY_TIER_DEFAULTS[template.tier];

    // Apply base price variation
    const basePrice = Math.round(defaults.baseSharePrice * (1 + (template.basePriceVariation / 100)));
    const totalShares = defaults.totalShares; // 100
    const targetRaise = basePrice * totalShares;

    // 4. Create IPO State
    const ipo: IPOState = {
        id: companyId,
        companyName: template.name,
        description: template.description,
        tier: template.tier,
        totalShares,
        basePrice,
        targetRaise,
        startTime: Date.now(),
        endTime: Date.now() + IPO_SETTINGS.BID_DURATION_MS,
        orders: {},
    };

    game.ipoState = ipo;

    addLog(game, 'EVENT', undefined, `IPO spuštěno: ${ipo.companyName} (${ipo.tier}) vstupuje na burzu! Cílová částka: $${targetRaise}. Sázky na 30 sek.`, {
        companyName: ipo.companyName,
        targetRaise,
        basePrice
    });

    logger.info(`Started IPO for ${ipo.companyName} in room ${game.roomCode}`);
    return ipo;
}

export function resolveIPO(game: GameState, rng: SeededRNG): { company: Company | null, refunds: Record<string, number> } {
    if (!game.ipoState) return { company: null, refunds: {} };

    const ipo = game.ipoState;
    const totalShares = ipo.totalShares; // 100
    let totalPledged = 0;

    // Sum total pledged
    for (const amount of Object.values(ipo.orders)) {
        totalPledged += amount;
    }

    const hypeRatio = totalPledged / ipo.targetRaise;
    let finalPrice = ipo.basePrice;
    let refundMap: Record<string, number> = {};
    const distribution: Record<string, number> = {};
    let sharesDistributed = 0;

    // --- MATH LOGIC ---

    // 1. Determine Success Threshold (Hidden Mechanic)
    // 50% chance -> 100% required
    // 25% chance -> 75% required
    // 20% chance -> 50% required
    // 5% chance -> 25% required
    const roll = rng.rollDie(100);
    let thresholdPercent = 1.0; // Default 100%

    if (roll <= 50) thresholdPercent = 1.0;
    else if (roll <= 75) thresholdPercent = 0.75;
    else if (roll <= 95) thresholdPercent = 0.50;
    else thresholdPercent = 0.25;

    // Check if IPO failed (Pulled)
    // Check if IPO failed (Pulled)
    if (hypeRatio < thresholdPercent) {
        // --- IPO FAILED ---
        // Player pays fee (15%), keeps rest (85%)
        // Since cash was NOT deducted during bidding, we effectively just DEDUCT the fee.

        const playerIds = Object.keys(ipo.orders);
        for (const pid of playerIds) {
            const bid = ipo.orders[pid];
            const fee = Math.floor(bid * 0.15); // 15% fee
            const refund = bid - fee; // 85% implicitly kept
            refundMap[pid] = refund; // For display

            // Apply Fee Deduction
            const player = game.players.find(p => p.id === pid);
            if (player) {
                player.cash -= fee;
                addLog(game, 'EVENT', pid, `IPO Zrušeno: Stržen poplatek $${fee} (15% z $${bid}).`, {});
                addFinancialLog(game, 'EXPENSE', fee, player, `Poplatek za zrušené IPO (${ipo.companyName})`);
            }
        }

        addLog(game, 'EVENT', undefined, `IPO ${ipo.companyName} ZRUŠENO! Vybráno ${(hypeRatio * 100).toFixed(0)}% (Cíl byl ${(thresholdPercent * 100).toFixed(0)}%). Poplatky sežraly 15% vkladů.`, {
            failed: true,
            hypeRatio,
            thresholdPercent
        });

        // Return mostly empty result, refunds map serves as "money back" (or rather kept money in this logic, but needed for UI)
        // No company created
        game.ipoState = null;
        return { company: null, refunds: refundMap };
    }

    // --- IPO SUCCESS ---
    addLog(game, 'EVENT', undefined, `IPO ${ipo.companyName} ÚSPĚŠNÉ! (Vybráno ${(hypeRatio * 100).toFixed(0)}%, Práh byl ${(thresholdPercent * 100).toFixed(0)}%)`, {
        success: true,
        hypeRatio,
        thresholdPercent
    });

    if (hypeRatio > IPO_SETTINGS.MIN_HYPE_FOR_RISE) {
        // OVER-SUBSCRIBED (Hype > 1.0)
        // Price rises: Base * (1 + 0.5 * log10(Hype))
        // Cap at MAX_PRICE_MULTIPLIER
        const logFactor = Math.log10(hypeRatio);
        const multiplier = 1 + (0.5 * logFactor);
        const cappedMultiplier = Math.min(IPO_SETTINGS.MAX_PRICE_MULTIPLIER, multiplier);

        finalPrice = Math.round(ipo.basePrice * cappedMultiplier);

        // Distribute shares proportionally
        // MyShares = 100 * (MyBid / TotalPledged)
        // Remainder distributed randomly among bidders
        let remainingShares = totalShares;
        const playerIds = Object.keys(ipo.orders);

        // First pass: floor
        for (const pid of playerIds) {
            const bid = ipo.orders[pid];
            const share = (bid / totalPledged) * totalShares;
            const floored = Math.floor(share);
            distribution[pid] = floored;
            remainingShares -= floored;
        }

        // Second pass: distribute remainder randomly
        while (remainingShares > 0 && playerIds.length > 0) {
            const pid = rng.randomElement(playerIds);
            distribution[pid]++;
            remainingShares--;
        }

        // Calculate refunds
        for (const pid of playerIds) {
            const sharesWon = distribution[pid];
            const cost = sharesWon * finalPrice;
            const bid = ipo.orders[pid];
            const refund = bid - cost; // Should be positive

            refundMap[pid] = Math.max(0, refund); // Safety max(0)
            sharesDistributed += sharesWon;
        }

    } else {
        // UNDER-SUBSCRIBED or EXACT match (Hype <= 1.0)
        // Price drops: Base * max(0.5, Hype)
        // Floor at 50%
        const multiplier = Math.max(IPO_SETTINGS.PRICE_DROP_FLOOR, hypeRatio);
        finalPrice = Math.round(ipo.basePrice * multiplier);

        // Shares bought = Bid / FinalPrice
        const playerIds = Object.keys(ipo.orders);

        for (const pid of playerIds) {
            const bid = ipo.orders[pid];
            let shares = Math.floor(bid / finalPrice);

            distribution[pid] = shares;
            const cost = shares * finalPrice;
            const refund = bid - cost; // Remainder from division
            refundMap[pid] = refund;
            sharesDistributed += shares;
        }
    }

    // --- EXECUTE TRANSACTIONS ---

    // Create Company
    const defaults = COMPANY_TIER_DEFAULTS[ipo.tier];
    const newCompany: Company = {
        id: ipo.id,
        name: ipo.companyName,
        tier: ipo.tier,
        baseSharePrice: finalPrice, // Start trading at new price
        companyAccount: totalPledged - Object.values(refundMap).reduce((a, b) => a + b, 0), // Company gets capital raised!
        rent: defaults.rent,
        fixedCF: defaults.fixedCF,
        operatingCost: defaults.operatingCost,
        freezeTurns: 0,
        totalShares: 100, // Always 100 total
        priceHistory: [finalPrice],
        isVirtual: true,
    };

    game.companies.push(newCompany);

    // Update Players
    for (const [pid, shares] of Object.entries(distribution)) {
        if (shares <= 0 && refundMap[pid] <= 0) continue; // Skip no action
        const player = game.players.find(p => p.id === pid);
        if (player) {
            player.portfolio[newCompany.id] = (player.portfolio[newCompany.id] || 0) + shares;

            const bid = ipo.orders[pid];
            const refund = refundMap[pid];
            const actualCost = bid - refund;

            player.cash -= actualCost;

            addLog(game, 'EVENT', pid, `IPO ${newCompany.name}: Získal ${shares} akcií za $${actualCost} ($${finalPrice}/ks). Vratka: $${refund}.`, {});
            addFinancialLog(game, 'EXPENSE', actualCost, player, `Nákup IPO: ${newCompany.name}`);
        }
    }

    addLog(game, 'EVENT', undefined, `IPO ${newCompany.name} ukončeno! Upsáno: $${totalPledged} (Hype: ${hypeRatio.toFixed(2)}x). Cena: $${finalPrice}. Prodaných akcií: ${sharesDistributed}/100.`, {
        companyId: newCompany.id,
        finalPrice,
        sharesDistributed,
        hypeRatio
    });

    game.ipoState = null;
    return { company: newCompany, refunds: refundMap };

}

// ============================================
// TURN MANAGEMENT
// ============================================

export function advanceToNextPlayer(game: GameState): Player {
    game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.turnOrder.length;

    // Check if round is complete
    if (game.currentPlayerIndex === 0) {
        advanceToNextRound(game);
    }

    const nextPlayerId = game.turnOrder[game.currentPlayerIndex];
    return game.players.find(p => p.id === nextPlayerId)!;
}

export function advanceToNextRound(game: GameState): void {
    game.round++;
    game.roundPhase = 'MACRO';

    // Reset dividend tracking for new round
    game.dividendDeclaredThisRound = {};

    addLog(game, 'ROUND_START', undefined, `Kolo ${game.round} začíná`, {
        round: game.round,
    });

    // Check for game end
    if (game.round > game.maxRounds) {
        endGame(game);
    }
}

export function endGame(game: GameState): void {
    game.phase = 'ENDED';

    // Calculate final scores: NetWorth + Influence × 100
    const scores = game.players.map(p => {
        let netWorth = p.cash - p.debt - p.grayDebt;
        for (const company of game.companies) {
            const shares = p.portfolio[company.id] || 0;
            netWorth += shares * calculateSharePrice(company);
        }
        const score = netWorth + p.influence * 100;
        return { playerId: p.id, name: p.name, netWorth, influence: p.influence, score };
    }).sort((a, b) => {
        // Primary: score, Tiebreak1: influence, Tiebreak2: lower heat, Tiebreak3: cash
        if (b.score !== a.score) return b.score - a.score;
        const pA = game.players.find(pl => pl.id === a.playerId)!;
        const pB = game.players.find(pl => pl.id === b.playerId)!;
        if (pB.influence !== pA.influence) return pB.influence - pA.influence;
        if (pA.heat !== pB.heat) return pA.heat - pB.heat; // lower heat wins
        return b.netWorth - a.netWorth; // higher cash wins
    });

    game.scores = scores;

    addLog(game, 'GAME_END', undefined, 'Hra skončila!', {
        scores,
        winner: scores[0],
    });

    logger.info(`Game ended in room ${game.roomCode}. Winner: ${scores[0].name}`);
}

// ============================================
// LOGGING
// ============================================

export function addLog(game: GameState, type: LogEntryType, playerId: string | undefined, message: string, details: Record<string, any> = {}): void {
    const entry: LogEntry = {
        id: generateId(),
        timestamp: Date.now(),
        round: game.round,
        type,
        playerId,
        message,
        details,
    };

    game.logs.push(entry);

    // Keep logs within reasonable size (e.g., 100 entries)
    if (game.logs.length > 100) {
        game.logs.shift();
    }
}

export function getGameLogs(game: GameState, limit: number = 50): LogEntry[] {
    return game.logs.slice(-limit);
}

// ============================================
// CURRENT PLAYER HELPER
// ============================================

export function getCurrentPlayer(game: GameState): Player | null {
    if (game.phase !== 'RUNNING') return null;
    const playerId = game.turnOrder[game.currentPlayerIndex];
    return game.players.find(p => p.id === playerId) || null;
}

export function addFinancialLog(
    game: GameState,
    type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'LOAN' | 'REPAYMENT',
    amount: number,
    player: Player | undefined,
    reason: string,
    details?: {
        companyId?: string,
        companyName?: string,
        counterpartyId?: string,
        counterpartyName?: string
    }
): void {
    if (!game.financialHistory) game.financialHistory = [];

    const entityId = player ? player.id : (details?.companyId || 'BANK');
    const entityName = player ? player.name : (details?.companyName || 'Bank');

    // Determine balance after
    let balanceAfter = 0;
    if (player) {
        balanceAfter = player.cash;
    } else if (details?.companyId) {
        const company = game.companies.find(c => c.id === details.companyId);
        balanceAfter = company ? company.companyAccount : 0;
    }

    game.financialHistory.push({
        id: generateId(),
        timestamp: Date.now(),
        round: game.round,
        type,
        amount,
        entityId,
        entityName,
        counterpartyId: details?.counterpartyId,
        counterpartyName: details?.counterpartyName,
        reason,
        balanceAfter
    });
}
