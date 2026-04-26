// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Virtual Companies for IPO
// ============================================

import { CompanyTier } from './types';

export interface VirtualCompanyTemplate {
    name: string;
    description: string;
    tier: CompanyTier;
    basePriceVariation: number; // Percent +/- from default tier price
}

export const VIRTUAL_COMPANIES: VirtualCompanyTemplate[] = [
    // Tech & Modern
    { name: 'StreamFlix', description: 'Revoluční streamovací platforma (všichni ji sdílí, nikdo neplatí).', tier: 'MID', basePriceVariation: 20 },
    { name: 'NanoChip Corp', description: 'Výrobce čipů do vakcín (nebo do toustovačů, nikdo neví).', tier: 'STRATEGIC', basePriceVariation: 10 },
    { name: 'Banana Computers', description: 'Předražená elektronika pro hipstery.', tier: 'STRATEGIC', basePriceVariation: 30 },
    { name: 'CryptoScam Ltd.', description: 'Prý nová digitální měna... nebo jen Ponzi?', tier: 'SMALL', basePriceVariation: -40 },
    { name: 'AI Solutions', description: 'Generujeme texty, obrázky a občas i pravdu.', tier: 'MID', basePriceVariation: 50 },

    // Industrial & Classic
    { name: 'BioPlyn a.s.', description: 'Zpracování odpadu na energii (a zápach).', tier: 'MID', basePriceVariation: 0 },
    { name: 'RetroMóda', description: 'Prodáváme oblečení po babičce za cenu designu.', tier: 'SMALL', basePriceVariation: 10 },
    { name: 'EcoPlast', description: 'Ekologická výroba plastových brček zabalených v plastu.', tier: 'SMALL', basePriceVariation: -10 },
    { name: 'Těžba & Syn', description: 'Ropný vrt na zahradě každého souseda.', tier: 'STRATEGIC', basePriceVariation: 0 },

    // Services
    { name: 'Rohlík v Kapse', description: 'Dovoz potravin dronem přímo do úst.', tier: 'MID', basePriceVariation: 15 },
    { name: 'FitLife Gym', description: 'Fitko, kam chodíte jen v lednu, ale platíte celý rok.', tier: 'SMALL', basePriceVariation: 5 },
    { name: 'CheapAir', description: 'Aerolinky kde platíte extra i za kyslík.', tier: 'MID', basePriceVariation: -20 },
    { name: 'InstaFame Agency', description: 'Prodáváme sledující a falešné lajky.', tier: 'SMALL', basePriceVariation: 40 },
];
