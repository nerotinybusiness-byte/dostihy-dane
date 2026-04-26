// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Socket.IO Events
// ============================================

// ============================================
// CLIENT -> SERVER EVENTS
// ============================================

export const C2S_EVENTS = {
    // Room management
    CREATE_ROOM: 'create_room',
    JOIN_ROOM: 'join_room',
    LEAVE_ROOM: 'leave_room',
    SET_READY: 'set_ready',
    START_GAME: 'start_game',
    KICK_PLAYER: 'kick_player',

    // Reconnect
    RECONNECT: 'reconnect',

    // Game actions
    ROLL_DICE: 'roll_dice',
    END_TURN: 'end_turn',

    // Field actions
    BUY_SHARES: 'buy_shares',
    SKIP_BUY: 'skip_buy',
    TAKE_BANK_LOAN: 'take_bank_loan',
    REPAY_BANK_LOAN: 'repay_bank_loan',
    SKIP_BANK: 'skip_bank',
    PAY_POLITICS_BRIBE: 'pay_politics_bribe',
    SKIP_POLITICS: 'skip_politics',
    TAKE_GRAY_LOAN: 'take_gray_loan',
    REPAY_GRAY_LOAN: 'repay_gray_loan',

    // Exchange actions
    EXCHANGE_BUY: 'exchange_buy',
    EXCHANGE_SELL: 'exchange_sell',
    EXCHANGE_DIVIDEND: 'exchange_dividend',
    EXCHANGE_BUYOUT_START: 'exchange_buyout_start',
    EXCHANGE_DONE: 'exchange_done',

    // Buyout response
    BUYOUT_RESPOND: 'buyout_respond',

    // Trade (gray zone)
    PROPOSE_TRADE: 'propose_trade',
    RESPOND_TRADE: 'respond_trade',

    // Player loan
    OFFER_LOAN: 'offer_loan',
    ACCEPT_LOAN: 'accept_loan',
    DECLINE_LOAN: 'decline_loan',

    // Event response
    EVENT_CHOICE: 'event_choice',

    // Chat
    CHAT_MESSAGE: 'chat_message',

    // Dev/Host cheats
    DEV_ADD_CASH: 'dev_add_cash',
    DEV_SET_HEAT: 'dev_set_heat',
    DEV_TELEPORT: 'dev_teleport',
    DEV_ROLL_DICE: 'dev_roll_dice',
    DEV_TOGGLE_ADMIN: 'dev_toggle_admin',
    DEV_DRAW_EVENT: 'dev_draw_event',
    DEV_START_IPO: 'dev_start_ipo',
    LEAVE_GAME: 'leave_game',

    // Blackjack
    BLACKJACK_START: 'blackjack_start',
    BLACKJACK_HIT: 'blackjack_hit',
    BLACKJACK_STAND: 'blackjack_stand',
    BLACKJACK_DECLINE: 'blackjack_decline',

    // Slots
    SLOTS_START: 'slots_start',
    SLOTS_SPIN: 'slots_spin',
    SLOTS_DECLINE: 'slots_decline',

    // Casino Choice (from F8)
    CASINO_SELECT_GAME: 'casino_select_game',

    // Ping
    PING: 'ping',

    // Influence mechanics
    POLITICS_TELEPORT: 'politics_teleport',

    // IPO
    IPO_BID: 'ipo_bid',

} as const;



// ============================================
// SERVER -> CLIENT EVENTS
// ============================================

export const S2C_EVENTS = {
    // Connection
    CONNECTED: 'connected',
    DISCONNECTED: 'disconnected',
    ERROR: 'error',

    // Room events
    ROOM_CREATED: 'room_created',
    ROOM_JOINED: 'room_joined',
    ROOM_LEFT: 'room_left',
    PLAYER_JOINED: 'player_joined',
    PLAYER_LEFT: 'player_left',
    PLAYER_READY: 'player_ready',
    PLAYER_KICKED: 'player_kicked',

    // Game state
    GAME_STARTING: 'game_starting',
    GAME_STATE: 'game_state',
    GAME_ENDED: 'game_ended',

    // Round updates
    ROUND_START: 'round_start',
    MACRO_CARD: 'macro_card',
    ECONOMY_UPDATE: 'economy_update',
    INTEREST_UPDATE: 'interest_update',

    // Turn updates
    TURN_START: 'turn_start',
    DICE_RESULT: 'dice_result',
    PLAYER_MOVED: 'player_moved',
    START_BONUS: 'start_bonus',

    // Field effects
    FIELD_EFFECT: 'field_effect',
    RENT_PAID: 'rent_paid',
    CASHBACK: 'cashback',

    // Share updates
    SHARES_BOUGHT: 'shares_bought',
    SHARES_SOLD: 'shares_sold',

    // Bank
    BANK_LOAN_TAKEN: 'bank_loan_taken',

    // Politics
    POLITICS_BRIBED: 'politics_bribed',

    // Gray zone
    GRAY_LOAN_TAKEN: 'gray_loan_taken',
    TRADE_PROPOSED: 'trade_proposed',
    TRADE_COMPLETED: 'trade_completed',

    // Exchange
    EXCHANGE_OPENED: 'exchange_opened',
    DIVIDEND_PAID: 'dividend_paid',

    // Buyout
    BUYOUT_STARTED: 'buyout_started',
    BUYOUT_OFFER_RECEIVED: 'buyout_offer_received',
    BUYOUT_RESPONSE: 'buyout_response',
    BUYOUT_COMPLETED: 'buyout_completed',

    // Audit
    AUDIT_TARGET: 'audit_target',
    AUDIT_FINE: 'audit_fine',
    AUDIT_SEIZURE: 'audit_seizure',
    AUDIT_COMPLETED: 'audit_completed',

    // Jail
    JAIL_ENTER: 'jail_enter',
    JAIL_TURN_SKIP: 'jail_turn_skip',
    JAIL_RELEASE: 'jail_release',

    // Event
    EVENT_CARD: 'event_card',
    EVENT_RESOLVED: 'event_resolved',

    // Blackjack
    BLACKJACK_STATE: 'blackjack_state',
    BLACKJACK_RESULT: 'blackjack_result',

    // Slots
    SLOTS_STATE: 'slots_state',
    SLOTS_RESULT: 'slots_result',

    LEFT_GAME: 'left_game',

    // Payment crisis
    PAYMENT_CRISIS: 'payment_crisis',
    LOAN_OFFER: 'loan_offer',
    LOAN_ACCEPTED: 'loan_accepted',
    EMERGENCY_LOAN: 'emergency_loan',
    MARKET_MANIPULATION: 'game:market_manipulation',
    RESOLVE_EVENT_CHOICE: 'game:resolve_event_choice',
    FORCED_LIQUIDATION: 'forced_liquidation',
    PAYMENT_RESOLVED: 'payment_resolved',

    // Log
    LOG_ENTRY: 'log_entry',

    // Chat
    CHAT_MESSAGE: 'chat_message',

    // Pong
    PONG: 'pong',

    // Influence mechanics
    POLITICS_TELEPORT_RESULT: 'politics_teleport_result',

    // IPO
    IPO_STARTED: 'ipo_started',
    IPO_UPDATE: 'ipo_update',
    IPO_ENDED: 'ipo_ended',
} as const;

// ============================================
// EVENT PAYLOAD TYPES
// ============================================

export interface CreateRoomPayload {
    playerName: string;
    characterId: string;
}

export interface JoinRoomPayload {
    roomCode: string;
    playerName: string;
    characterId: string;
}

export interface ReconnectPayload {
    roomCode: string;
    playerId: string;
    token: string;
}

export interface BuySharesPayload {
    companyId: string;
    amount: number;
}

export interface SellSharesPayload {
    companyId: string;
    amount: number;
}

export interface DividendPayload {
    companyId: string;
}

export interface BuyoutStartPayload {
    companyId: string;
    offerPrice: number;
    targetShares: number;
}

export interface BuyoutRespondPayload {
    sell: boolean;
}

export interface TradeProposalPayload {
    targetPlayerId: string;
    offerCash: number;
    offerShares: { companyId: string; amount: number }[];
    requestCash: number;
    requestShares: { companyId: string; amount: number }[];
}

export interface LoanOfferPayload {
    borrowerId: string;
    principal: number;
    fee: number;
}

export interface TakeBankLoanPayload {
    amount: number;
}

export interface EventChoicePayload {
    choice: string;
}

export interface ChatMessagePayload {
    message: string;
}

export interface DevAddCashPayload {
    playerId: string;
    amount: number;
}

export interface DevSetHeatPayload {
    playerId: string;
    heat: number;
}

export interface DevTeleportPayload {
    playerId: string;
    fieldId: number;
}

export interface BlackjackStartPayload {
    bet: number;
}

export interface PoliticsTeleportPayload {
    targetPlayerId: string;
    targetFieldId: number; // Event field: 8, 16, 25, or 33
}

export interface IPOBidPayload {
    amount: number;
}

