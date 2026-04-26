// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Game Constants
// ============================================

import { BoardField, Company, MacroCard, EventCard, CompanyTier } from './types';

// ============================================
// GAME SETTINGS
// ============================================

export const GAME_SETTINGS = {
    MIN_PLAYERS: 2,
    MAX_PLAYERS: 6,
    MAX_ROUNDS: 25,
    INTEREST_RATE: 0.10,
    STARTING_CASH: 2500,
    STARTING_HEAT: 0,
    STARTING_INFLUENCE: 0,
    STARTING_POSITION: 1,
};

// ============================================
// START FIELD
// ============================================

export const START = {
    PASS_CASH: 1500,
    LAND_CASH: 3000,
    LAND_HEAT_DOWN: 10,
};

// ============================================
// BANK
// ============================================

export const BANK = {
    LOAN_AMOUNT: 800,
    MAX_LOAN: 5000,
    HEAT_INCREASE: 5,
};

// ============================================
// POLITICS
// ============================================

export const POLITICS = {
    BRIBE_COST: 100,
    INFLUENCE_GAIN: 1,
    HEAT_DOWN: 5,
};

// ============================================
// INFLUENCE MECHANICS
// ============================================

export const INFLUENCE = {
    MIN: 1,
    MAX: 10,
    START: 5,
    JAIL_PENALTY_DIVISOR: 2,        // influence / 2 when going to jail
    GRAY_ZONE_INTEREST_BONUS: 0.10, // 10% instead of 20% for highest influence
    BANK_INTEREST_BONUS: 0.02,      // -2% from base rate for highest influence
    POLITICS_TELEPORT_HEAT: 15,     // Heat cost for teleport action
};

// ============================================
// GRAY ZONE
// ============================================

export const GRAY_ZONE = {
    LOAN_CASH: 500,
    LOAN_DEBT: 500,
    LOAN_HEAT: 15,
    LOAN_CAP: 5,
};

// ============================================
// EXCHANGE
// ============================================

export const EXCHANGE = {
    OPS_CAP: 100,
};

// ============================================
// AUDIT
// ============================================

export const AUDIT = {
    L: { FINE: 300, HEAT_DOWN: 20 },
    M: { FINE: 500, HEAT_DOWN: 25 },
    H: { FINE: 700, HEAT_RESET_TO: 20, JAIL_THRESHOLD: 70 },
};

// ============================================
// JAIL
// ============================================

export const JAIL = {
    TURNS: 3,
    POSITION: 21,  // Field ID for jail
};

// ============================================
// EMERGENCY LOAN
// ============================================

export const EMERGENCY_LOAN = {
    MULTIPLIER: 1.2,
    HEAT_INCREASE: 10,
};

// ============================================
// PLAYER LOAN DEFAULT
// ============================================

export const PLAYER_LOAN = {
    DUE_ROUNDS: 2,
    DEFAULT_HEAT: 10,
};

// ============================================
// BUYOUT
// ============================================

export const BUYOUT = {
    MIN_PRICE_MULTIPLIER: 1.0,
    MAX_PRICE_MULTIPLIER: 2.0,
    K_MAX: 10, // Maximum shares per buyout
};

// ============================================
// COMPANY TIER DEFAULTS
// ============================================

export const COMPANY_TIER_DEFAULTS: Record<CompanyTier, {
    baseSharePrice: number;
    baseMin: number;
    rent: number;
    fixedCF: number;
    operatingCost: number;
    totalShares: number;
}> = {
    SMALL: {
        baseSharePrice: 100,
        baseMin: 80,
        rent: 100,
        fixedCF: 60,
        operatingCost: 10,
        totalShares: 100,
    },
    MID: {
        baseSharePrice: 200,
        baseMin: 160,
        rent: 200,
        fixedCF: 120,
        operatingCost: 20,
        totalShares: 100,
    },
    STRATEGIC: {
        baseSharePrice: 300,
        baseMin: 240,
        rent: 300,
        fixedCF: 180,
        operatingCost: 30,
        totalShares: 100,
    },
};

// ============================================
// IPO SETTINGS
// ============================================

export const IPO_SETTINGS = {
    BID_DURATION_MS: 30000, // 30 seconds
    MIN_HYPE_FOR_RISE: 1.0, // Ratio > 1.0 means price rises
    PRICE_DROP_FLOOR: 0.5, // Max drop to 50% of base price
    MAX_PRICE_MULTIPLIER: 3.0, // Max rise to 300% of base price
};

// ============================================
// STRATEGIC COMPANY HEAT
// ============================================

export const STRATEGIC_BUY_HEAT = 5;

// ============================================
// BOARD LAYOUT (40 FIELDS)
// ============================================

export const BOARD_FIELDS: BoardField[] = [
    { id: 1, type: 'START', name: 'START' },
    { id: 2, type: 'COMPANY_SMALL', name: 'Rychlé Prachy s.r.o.', companyId: 'F1' },
    { id: 3, type: 'GRAY_ZONE', name: 'Šedá zóna' },
    { id: 4, type: 'POLITICS', name: 'Politika' },
    { id: 5, type: 'COMPANY_SMALL', name: 'Výhodné Úvěry a.s.', companyId: 'F2' },
    { id: 6, type: 'EXCHANGE', name: 'Burza' },
    { id: 7, type: 'COMPANY_MID', name: 'Stavební Magnát a.s.', companyId: 'F3' },
    { id: 8, type: 'EVENT', name: 'Událost' },
    { id: 9, type: 'COMPANY_SMALL', name: 'Noční Klub Paradise', companyId: 'F4' },
    { id: 10, type: 'BANK', name: 'Banka' },
    { id: 11, type: 'POLITICS', name: 'Politika' },
    { id: 12, type: 'COMPANY_MID', name: 'Media Group', companyId: 'F5' },
    { id: 13, type: 'GRAY_ZONE', name: 'Šedá zóna' },
    { id: 14, type: 'AUDIT_L', name: 'Audit (lehký)' },
    { id: 15, type: 'COMPANY_STRATEGIC', name: 'Energetický Holding', companyId: 'F6' },
    { id: 16, type: 'EVENT', name: 'Událost' },
    { id: 17, type: 'SAFE', name: 'Bezpečné útočiště' },
    { id: 18, type: 'POLITICS', name: 'Politika' },
    { id: 19, type: 'COMPANY_MID', name: 'Dopravní Podnik', companyId: 'F7' },
    { id: 20, type: 'EXCHANGE', name: 'Burza' },
    { id: 21, type: 'JAIL_VISIT', name: 'Vězení (návštěva)' },
    { id: 22, type: 'GRAY_ZONE', name: 'Šedá zóna' },
    { id: 23, type: 'COMPANY_SMALL', name: 'Kasino Royal', companyId: 'F8' },
    { id: 24, type: 'POLITICS', name: 'Politika' },
    { id: 25, type: 'EVENT', name: 'Událost' },
    { id: 26, type: 'COMPANY_MID', name: 'Farmaceutika Plus', companyId: 'F9' },
    { id: 27, type: 'AUDIT_H', name: 'Audit (těžký)' },
    { id: 28, type: 'COMPANY_STRATEGIC', name: 'Zbrojovka Národní', companyId: 'F10' },
    { id: 29, type: 'GRAY_ZONE', name: 'Šedá zóna' },
    { id: 30, type: 'EXCHANGE', name: 'Burza' },
    { id: 31, type: 'POLITICS', name: 'Politika' },
    { id: 32, type: 'COMPANY_SMALL', name: 'Sázková Kancelář', companyId: 'F11' },
    { id: 33, type: 'EVENT', name: 'Událost' },
    { id: 34, type: 'AUDIT_M', name: 'Audit (střední)' },
    { id: 35, type: 'COMPANY_MID', name: 'IT Solutions', companyId: 'F12' },
    { id: 36, type: 'EXCHANGE', name: 'Burza' },
    { id: 37, type: 'COMPANY_SMALL', name: 'Restaurace U Dona', companyId: 'F13' },
    { id: 38, type: 'GRAY_ZONE', name: 'Šedá zóna' },
    { id: 39, type: 'POLITICS', name: 'Politika' },
    { id: 40, type: 'AUDIT_H', name: 'Audit (těžký)' },
];

// ============================================
// INITIAL COMPANIES
// ============================================

export const INITIAL_COMPANIES: Company[] = [
    // Small (5)
    { id: 'F1', name: 'Rychlé Prachy s.r.o.', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F2', name: 'Výhodné Úvěry a.s.', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F4', name: 'Noční Klub Paradise', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F8', name: 'Kasino Royal', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F11', name: 'Sázková Kancelář', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F13', name: 'Restaurace U Dona', tier: 'SMALL', ...COMPANY_TIER_DEFAULTS.SMALL, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    // Mid (5)
    { id: 'F3', name: 'Stavební Magnát a.s.', tier: 'MID', ...COMPANY_TIER_DEFAULTS.MID, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F5', name: 'Media Group', tier: 'MID', ...COMPANY_TIER_DEFAULTS.MID, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F7', name: 'Dopravní Podnik', tier: 'MID', ...COMPANY_TIER_DEFAULTS.MID, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F9', name: 'Farmaceutika Plus', tier: 'MID', ...COMPANY_TIER_DEFAULTS.MID, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F12', name: 'IT Solutions', tier: 'MID', ...COMPANY_TIER_DEFAULTS.MID, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    // Strategic (2)
    { id: 'F6', name: 'Energetický Holding', tier: 'STRATEGIC', ...COMPANY_TIER_DEFAULTS.STRATEGIC, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
    { id: 'F10', name: 'Zbrojovka Národní', tier: 'STRATEGIC', ...COMPANY_TIER_DEFAULTS.STRATEGIC, companyAccount: 0, freezeTurns: 0, priceHistory: [] },
];

// ============================================
// MACRO DECK (12 cards)
// ============================================

export const MACRO_DECK: MacroCard[] = [
    { id: 'M1', title: 'Ekonomický Boom', description: 'Silná ekonomika, solidní výnosy.', interestRate: 0.06, equityDriftPercent: 15 },
    { id: 'M2', title: 'Stabilní Růst', description: 'Mírný růst, optimální inflace.', interestRate: 0.04, equityDriftPercent: 8 },
    { id: 'M3', title: 'Stagnace', description: 'Trhy přešlapují na místě.', interestRate: 0.03, equityDriftPercent: 0 },
    { id: 'M4', title: 'Mírná Recese', description: 'Zpomalení, sazby klesají k podpoře.', interestRate: 0.02, equityDriftPercent: -5 },
    { id: 'M5', title: 'Vážná Krize', description: 'Sazby na dně k záchraně, propad cen.', interestRate: 0.02, equityDriftPercent: -15 },
    { id: 'M6', title: 'Cenová Spirála', description: 'Vysoká inflace, sazby prudce nahoru.', interestRate: 0.12, equityDriftPercent: -8 },
    { id: 'M7', title: 'Deflační Tlak', description: 'Pád cen všeho, záporné sazby!', interestRate: -0.02, equityDriftPercent: -10 },
    { id: 'M8', title: 'Investiční Horečka', description: 'Levné peníze pumpují bublinu!', interestRate: 0.02, equityDriftPercent: 20 },
    { id: 'M9', title: 'Regulační Tlak', description: 'Nové regulace brzdí trhy.', interestRate: 0.05, equityDriftPercent: -3 },
    { id: 'M10', title: 'Daňové Úlevy', description: 'Uvolnění politiky, trh ožívá.', interestRate: 0.03, equityDriftPercent: 10 },
    { id: 'M11', title: 'Geopolitické Riziko', description: 'Nejistota a nervozita.', interestRate: 0.08, equityDriftPercent: -6 },
    { id: 'M12', title: 'Technický Průlom', description: 'Produktivita roste, boom technologií.', interestRate: 0.04, equityDriftPercent: 12 },
    { id: 'M13', title: 'Totální Deflace', description: 'Peníze nabývají na hodnotě, banky platí vám.', interestRate: -0.05, equityDriftPercent: -15 },
];

// ============================================
// EVENT DECK (25 cards)
// ============================================

export const EVENT_DECK: EventCard[] = [
    // Teleport events
    { id: 'E1', title: 'Pozvánka na Burzu', description: 'Okamžitě se přesuň na Burzu!', effectType: 'TELEPORT', effectPayload: { fieldId: 20 } },
    { id: 'E2', title: 'Předvolání do Banky', description: 'Musíš navštívit Banku.', effectType: 'TELEPORT', effectPayload: { fieldId: 10 } },
    { id: 'E3', title: 'Návrat na Start', description: 'Vrať se na Start a inkasuj bonus!', effectType: 'TELEPORT', effectPayload: { fieldId: 1, collectStart: true } },

    // Heat changes
    { id: 'E4', title: 'Skandál v Médiích', description: 'Tvoje temné praktiky vyšly najevo! Přicházíš o vliv.', effectType: 'HEAT_CHANGE', effectPayload: { amount: 20, influenceGain: -1 } },
    { id: 'E5', title: 'Dobročinná Akce', description: 'Daruj 10% hotovosti na charitu (min. 200) a vylepši si karmu.', effectType: 'HEAT_CHANGE', effectPayload: { amount: -20, cashPercentPenalty: 0.10, minCashPenalty: 200 } },
    { id: 'E6', title: 'Investigativní Reportáž', description: 'Novináři se zajímají o tvé aktivity. Pokud už máš problémy (Heat > 50), bude to bolet víc.', effectType: 'HEAT_CHANGE', effectPayload: { amount: 10, conditionalHeat: { threshold: 50, amountOverThreshold: 25 } } },
    { id: 'E7', title: 'Spin Doctor (PR)', description: 'Očisti své jméno a hoď špínu na někoho jiného! (Přenese 10 Heat na hráče dle tvého výběru).', effectType: 'HEAT_CHANGE', effectPayload: { amount: 0, heatTransfer: 10, interactive: true } },
    { id: 'E8', title: 'Whistleblower', description: 'Někdo z firmy promluvil! Heat roste a firma je vyšetřována (zmrazena na 2 kola).', effectType: 'HEAT_CHANGE', effectPayload: { amount: 15, freezeOneOfMyCompanies: 2 } },

    // Cash changes
    { id: 'E9', title: 'Neočekávané Dědictví', description: 'Vzdálený příbuzný ti odkázal jmění a portfolio.', effectType: 'CASH_CHANGE', effectPayload: { amount: 1000, gainFreeShares: 2 } },
    { id: 'E10', title: 'Soudní Spor', description: 'Zmrazení účtů! Přicházíš o 20% hotovosti a nesmíš 3 kola obchodovat na burze.', effectType: 'CASH_CHANGE', effectPayload: { amount: 0, discountPercent: 0.20, exchangeBlockTurns: 3 } },
    { id: 'E11', title: 'Úspěšný Pojistný Podvod', description: 'Tvůj risk vyšel! Peníze se sypou, ale podezření roste. (Cash x1.4, Heat +35, Vliv +1)', effectType: 'CASH_CHANGE', effectPayload: { amount: 0, multiplyCash: 1.4, heatChange: 35, influenceGain: 1 } },
    { id: 'E12', title: 'Neoprávněné Odpisy', description: 'Finanční úřad zjistil, že tvá soukromá auta vykazuješ jako "služební dodávky". (Pokuta 350 za každou vlastněnou firmu).', effectType: 'CASH_CHANGE', effectPayload: { amount: 0, perCompanyFine: 350, seizeSharePenalty: true } },

    // Company account changes
    { id: 'E13', title: 'Státní Zakázka', description: 'Veřejná soutěž! Hodíš si kostkou: 1-2 (Čistá výhra +500), 3-4 (Všimné +1000, Heat +10), 5-6 (Tunel +2000, Heat +30).', effectType: 'CASH_CHANGE', effectPayload: { amount: 0, corruptionChance: true } },
    { id: 'E14', title: 'Požár Skladu (Totálka)', description: 'Firma lehla popelem. Účet vynulován a hodnota firmy klesla o 60%.', effectType: 'COMPANY_ACCOUNT_CHANGE', effectPayload: { random: true, amount: 0, wipeAccount: true, baseValueDropPercent: 0.60 } },

    // Freeze CF
    { id: 'E15', title: 'Stávka Zaměstnanců', description: 'Odbory v tvé majoritní firmě stávkují! (Zaplať požadavky z firemního účtu [Wipe], nebo nech firmu stát 3 kola).', effectType: 'FREEZE_CF', effectPayload: { turns: 3, interactive: true, strikeLogic: true } },
    { id: 'E16', title: 'Dodavatelská Krize', description: 'Vybraná firma má problémy s dodávkami. (Freeze 3 kola, Cena -30%).', effectType: 'FREEZE_CF', effectPayload: { turns: 3, random: true, baseValueDropPercent: 0.30 } },

    // Jail
    { id: 'E17', title: 'Zatčení', description: 'Policie tě zadržela! (Zaplať kauci [20% Cash + 1000] nebo jdi do vězení na 3 kola).', effectType: 'JAIL', effectPayload: { turns: 3, interactive: true, conditionalBail: true, bailPercent: 0.20, bailFlat: 1000 } },
    { id: 'E18', title: 'Vydírání', description: 'Někdo na tebe má špínu! (Zaplať 10% cash vyděrači, nebo jdi na 3 kola do vězení).', effectType: 'JAIL', effectPayload: { turns: 3, interactive: true, ransomLogic: true, ransomPercent: 0.10 } },

    // Compliance crackdown
    { id: 'E19', title: 'Protikorupční Jednotka', description: 'Okamžitá razie! (Test: d6 + Influence >= 7). Projdeš: Heat -20. Neprojdeš: Audit x2.', effectType: 'AUDIT_RAID', effectPayload: {} },
    { id: 'E20', title: 'Amnestie', description: 'Prezident vyhlásil amnestii. Všichni propuštěni z vězení a Heat -20.', effectType: 'GLOBAL_HEAT_RESET', effectPayload: { amount: -20, releaseJail: true } },

    // More variety
    { id: 'E21', title: 'Jackpot', description: 'Vyhrál jsi v loterii! (Hoď kostkou o výhru 500 - 5000. Pozor na šestku!).', effectType: 'CASH_CHANGE', effectPayload: { jackpotLogic: true } },
    { id: 'E22', title: 'Daňová Kontrola', description: 'Finančák si na tebe posvítil. (Daň z ceny akcií: Small 10%, Mid 20%, Strat 30%).', effectType: 'CASH_CHANGE', effectPayload: { progressiveTax: true } },
    { id: 'E23', title: 'Insider Trading', description: 'Máš tajné informace! (Vyber firmu: Pump +20% nebo Dump -20%).', effectType: 'MARKET_MANIPULATION', effectPayload: { interactive: true } },
    { id: 'E24', title: 'Lobbing', description: 'Zákon na míru. (Zaplať 1000 za +3 Influence a +10 Heat).', effectType: 'LOBBYING', effectPayload: { interactive: true, price: 1000, influenceGain: 3 } },
    { id: 'E25', title: 'Ekonomická Krize', description: 'Krize drtí trh! (Akcie -70%, Účty -80%... Výjimky: Strat, Club, Casino).', effectType: 'ECONOMIC_CRISIS', effectPayload: {} },

    // Casino Blackjack cards
    { id: 'E26', title: '🎰 Kasino Royal', description: 'Zahraj si Blackjack! Vsaď kolik chceš.', effectType: 'CASINO_BLACKJACK', effectPayload: { minBetPercent: 10, maxBetPercent: 100 } },
    { id: 'E27', title: '🎰 VIP Salónek', description: 'Hra pro elitu (Min. sázka 20%). Výhra snižuje Heat o 20.', effectType: 'CASINO_BLACKJACK', effectPayload: { minBetPercent: 20, maxBetPercent: 100, winHeatReduce: 20 } },
    { id: 'E28', title: '🎰 Šťastná Ruka', description: 'První sázka (do 500) jde na účet podniku! (Free Bet).', effectType: 'CASINO_BLACKJACK', effectPayload: { minBetPercent: 0, maxBetPercent: 50, freeBetAmount: 500 } },

    // Casino Slots cards
    { id: 'E29', title: '🎰 Jednoruký Bandita', description: 'Zkus štěstí na automatech! Jackpot = 10x sázka.', effectType: 'CASINO_SLOTS', effectPayload: { minBetPercent: 10, maxBetPercent: 100 } },
    { id: 'E30', title: '🎰 Lucky Machine', description: 'Speciální automat s bonus 1.5x výhrou!', effectType: 'CASINO_SLOTS', effectPayload: { minBetPercent: 5, maxBetPercent: 50, bonusMultiplier: 1.5 } },

    // Special
    { id: 'E31', title: '⭐ Nová Hvězda', description: 'Nová firma vstupuje na trh! Spouští se IPO.', effectType: 'IPO', effectPayload: {} },
];

// ============================================
// ROOM CODE
// ============================================

export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
