// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Shared Types
// ============================================

// ============================================
// ENUMS
// ============================================

export type GamePhase = 'LOBBY' | 'RUNNING' | 'ENDED';

export type RoundPhase =
    | 'MACRO'      // Draw macro card, apply drift
    | 'ECONOMY'    // Company CF income & costs
    | 'INTEREST'   // Pay interest on debt
    | 'TURNS'      // Players take turns
    | 'CLEANUP';   // End of round cleanup

export type FieldType =
    | 'START'
    | 'COMPANY_SMALL'
    | 'COMPANY_MID'
    | 'COMPANY_STRATEGIC'
    | 'GRAY_ZONE'
    | 'POLITICS'
    | 'AUDIT_L'
    | 'AUDIT_M'
    | 'AUDIT_H'
    | 'BANK'
    | 'EXCHANGE'
    | 'EVENT'
    | 'SAFE'
    | 'JAIL_VISIT';

export type CompanyTier = 'SMALL' | 'MID' | 'STRATEGIC';

export type CharacterId = 'magnate' | 'politician' | 'banker';

// ============================================
// BOARD FIELD
// ============================================

export interface BoardField {
    id: number;              // 1..40
    type: FieldType;
    name: string;
    companyId?: string;      // For company fields
}

// ============================================
// COMPANY
// ============================================

export interface Company {
    id: string;
    name: string;
    tier: CompanyTier;
    baseSharePrice: number;
    companyAccount: number;
    rent: number;
    fixedCF: number;
    operatingCost: number;
    freezeTurns: number;     // 0 = not frozen
    totalShares: number;     // Total shares issued (default 100)
    priceHistory: number[];  // Share price history per round
    isVirtual?: boolean;     // If true, company is not on the board (IPO only)
}

// ============================================
// PLAYER LOAN
// ============================================

export interface PlayerLoan {
    id: string;
    lenderId: string;
    borrowerId: string;
    principal: number;
    fee: number;
    dueRound: number;
}

// ============================================
// PLAYER
// ============================================

export interface Player {
    id: string;
    name: string;
    characterId: CharacterId;
    isHost: boolean;
    isConnected: boolean;
    isReady: boolean;
    isSpectator: boolean;

    // Game state
    cash: number;
    debt: number;
    grayDebt: number;
    heat: number;           // 0..100
    influence: number;      // 0..10
    position: number;       // 1..40
    jailTurns: number;      // 0 = not in jail

    // Portfolio: companyId -> shares (0..10)
    portfolio: Record<string, number>;

    // Portfolio cost basis: companyId -> total cost paid for all shares
    portfolioCost: Record<string, number>;

    // Loans given to this player
    loans: PlayerLoan[];

    // Status effects
    exchangeBlockTurns: number; // 0 = allowed to trade
}

export type PlayerPublic = Omit<Player, 'loans'> & {
    loanCount: number;
};

// ============================================
// MACRO CARD
// ============================================

export interface MacroCard {
    id: string;
    title: string;
    description: string;
    interestRate: number;      // e.g., 0.02 = 2%
    equityDriftPercent: number; // e.g., -10 to +15 (%)
}

// ============================================
// EVENT CARD
// ============================================

export type EventEffectType =
    | 'TELEPORT'
    | 'FREEZE_CF'
    | 'HEAT_CHANGE'
    | 'CASH_CHANGE'
    | 'COMPANY_ACCOUNT_CHANGE'
    | 'JAIL'
    | 'COMPLIANCE_CRACKDOWN'
    | 'CASINO_BLACKJACK'
    | 'CASINO_SLOTS'
    | 'AUDIT_RAID'
    | 'GLOBAL_HEAT_RESET'
    | 'MARKET_MANIPULATION'
    | 'LOBBYING'
    | 'ECONOMIC_CRISIS'
    | 'IPO';

export interface EventCard {
    id: string;
    title: string;
    description: string;
    effectType: EventEffectType;
    effectPayload: Record<string, any>;
}

// ============================================
// BLACKJACK (CASINO)
// ============================================

export type BlackjackCardSuit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type BlackjackCardRank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';

export interface BlackjackCard {
    suit: BlackjackCardSuit;
    rank: BlackjackCardRank;
}

export type BlackjackPhase = 'BETTING' | 'PLAYER_TURN' | 'DEALER_TURN' | 'RESULT';
export type BlackjackResult = 'WIN' | 'BLACKJACK' | 'PUSH' | 'LOSE' | 'BUST' | null;

export interface BlackjackState {
    active: boolean;
    playerId: string;
    bet: number;
    minBet: number;
    maxBet: number;
    playerCards: BlackjackCard[];
    dealerCards: BlackjackCard[];
    dealerHidden: boolean;
    playerTotal: number;
    dealerTotal: number;
    phase: BlackjackPhase;
    result: BlackjackResult;
    payout: number;
}

// ============================================
// SLOTS (CASINO)
// ============================================

export type SlotSymbol = 'SEVEN' | 'BAR' | 'CHERRY' | 'BELL' | 'LEMON' | 'STAR';
export type SlotsPhase = 'BETTING' | 'SPINNING' | 'RESULT';
export type SlotsResult = 'JACKPOT' | 'TRIPLE_BAR' | 'TRIPLE_CHERRY' | 'TRIPLE_BELL' |
    'TRIPLE_LEMON' | 'ANY_TRIPLE' | 'TWO_SEVENS' | 'TWO_CHERRIES' | 'LOSE' | null;

export interface SlotsState {
    active: boolean;
    playerId: string;
    bet: number;
    minBet: number;
    maxBet: number;
    reels: [SlotSymbol, SlotSymbol, SlotSymbol];
    phase: SlotsPhase;
    result: SlotsResult;
    payout: number;
    spinsLeft: number;
}

// ============================================
// BUYOUT STATE
// ============================================

export interface BuyoutState {
    active: boolean;
    buyerId: string;
    companyId: string;
    offerPrice: number;
    targetShares: number;
    purchasedShares: number;
    currentSellerIndex: number;
    sellerOrder: string[];     // Player IDs in order
    responses: Record<string, boolean | null>; // null = pending
}

// ============================================
// AUDIT STATE
// ============================================

export interface AuditState {
    active: boolean;
    level: 'L' | 'M' | 'H';
    targetPlayerId: string;
    fine: number;
    paidCash: number;
    seizedShares: { companyId: string; count: number }[];
    remainingDebt: number;
    jailTriggered: boolean;
}

// ============================================
// PAYMENT CRISIS STATE
// ============================================

export interface PaymentCrisisState {
    active: boolean;
    playerId: string;
    amountDue: number;
    reason: string;
    loanOffers: { lenderId: string; amount: number; fee: number }[];
    acceptedLoans: string[];
    emergencyLoanUsed: boolean;
    forcedLiquidation: { companyId: string; shares: number; amount: number }[];
}

// ============================================
// IPO STATE
// ============================================

export interface IPOState {
    id: string;
    companyName: string;
    description: string;
    tier: CompanyTier;
    totalShares: number;      // Always 100
    basePrice: number;        // Startovací cena
    targetRaise: number;      // totalShares * basePrice
    startTime: number;
    endTime: number;          // Timestamp konce
    orders: Record<string, number>; // playerId -> cash amount
}

// ============================================
// GAME STATE
// ============================================

export interface GameState {
    id: string;
    roomCode: string;
    phase: GamePhase;
    roundPhase: RoundPhase;

    // Players
    players: Player[];
    currentPlayerIndex: number;
    turnOrder: string[];       // Player IDs

    // Round tracking
    round: number;
    maxRounds: number;

    // Economy
    currentMacroCard: MacroCard | null;
    interestRate: number;
    stateAccount: number;      // Where fines go

    // Companies
    companies: Company[];

    // Decks
    macroDeckRemaining: number;
    eventDeckRemaining: number;

    // Active states
    buyoutState: BuyoutState | null;
    auditState: AuditState | null;
    paymentCrisisState: PaymentCrisisState | null;
    ipoState: IPOState | null;
    landedCompanyId?: string; // Track company field landed on for purchase opportunity

    // Exchange state (for current player on exchange)
    isExchangeVisit: boolean;

    // Teleport state (for current player on politics)
    teleportUsedThisTurn: boolean;

    // Casino state (for current player on F8)
    isCasinoVisit?: boolean;

    // Politics state (for current player on politics)
    canBribe: boolean;

    // Gray Zone state (for current player)
    grayLoanCount: number;

    // Bank state (for current player)
    isBankVisit: boolean;
    bankLoanTaken: boolean;

    // Current event card (if on event field)
    currentEventCard: EventCard | null;

    // Blackjack game state (for casino events)
    blackjackState: BlackjackState | null;

    // Slots game state (for casino events)
    slotsState: SlotsState | null;

    // Timestamps
    createdAt: number;
    updatedAt: number;

    // Logs
    logs: LogEntry[];

    // RNG seed for determinism
    seed: string;

    // Final Scores
    scores?: GameScore[];

    // Admin/Debug mode
    isAdminMode?: boolean;

    // Financial History (Admin)
    financialHistory: FinancialRecord[];

    // Dividend tracking (per company, per round)
    dividendDeclaredThisRound: Record<string, boolean>;
}

export interface FinancialRecord {
    id: string;
    timestamp: number;
    round: number;
    type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'LOAN' | 'REPAYMENT';
    amount: number;
    entityId: string; // Player ID or Company ID
    entityName: string;
    counterpartyId?: string;
    counterpartyName?: string;
    reason: string;
    balanceAfter: number; // Cash balance for players, Account balance for companies
}

export interface GameScore {
    playerId: string;
    name: string;
    netWorth: number;
    influence: number;
    score: number;
}

// ============================================
// AUDIT
// ============================================

export interface AuditSeizureStep {
    companyId: string;
    companyName: string;
    sharePrice: number;
    remainingAfter: number;
}

export interface AuditResult {
    targetPlayerId: string;
    targetName: string;
    severity: 'L' | 'M' | 'H';
    fine: number;
    // Settlement breakdown
    paidCash: number;
    seizures: AuditSeizureStep[];
    addedDebt: number;
    // Heat
    heatBefore: number;
    heatAfter: number;
    // Jail
    jailed: boolean;
    // Targeting info
    candidates: { playerId: string; heat: number; roll?: number }[];
}

// ============================================
// DICE ROLL RESULT
// ============================================

export interface DiceRollResult {
    dice1: number;
    dice2: number;
    total: number;
    doubles: boolean;
}

// ============================================
// LOG ENTRY
// ============================================

export type LogEntryType =
    | 'GAME_START'
    | 'ROUND_START'
    | 'MACRO_CARD'
    | 'DICE_ROLL'
    | 'PLAYER_MOVE'
    | 'START_BONUS'
    | 'RENT_PAID'
    | 'CASHBACK'
    | 'SHARE_BUY'
    | 'SHARE_SELL'
    | 'BUYOUT_START'
    | 'BUYOUT_OFFER'
    | 'BUYOUT_END'
    | 'DIVIDEND'
    | 'BANK_LOAN'
    | 'GRAY_LOAN'
    | 'POLITICS_BRIBE'
    | 'AUDIT_TARGET'
    | 'AUDIT_FINE'
    | 'AUDIT_SEIZURE'
    | 'JAIL_ENTER'
    | 'JAIL_RELEASE'
    | 'JAIL_TURN_SKIP'
    | 'EVENT'
    | 'TRADE'
    | 'PLAYER_LOAN'
    | 'EMERGENCY_LOAN'
    | 'FORCED_LIQUIDATION'
    | 'CF_INCOME'
    | 'OPERATING_COST'
    | 'INTEREST_PAYMENT'
    | 'PRICE_CHANGE'
    | 'GAME_END';


export interface LogEntry {
    id: string;
    timestamp: number;
    round: number;
    type: LogEntryType;
    playerId?: string;
    message: string;
    details: Record<string, any>;
}

// ============================================
// ROOM INFO (for lobby)
// ============================================

export interface RoomInfo {
    roomCode: string;
    hostId: string;
    players: PlayerPublic[];
    maxPlayers: number;
    minPlayers: number;
    gamePhase: GamePhase;
}
