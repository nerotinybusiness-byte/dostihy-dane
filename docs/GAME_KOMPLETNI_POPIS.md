# 🎲 DOSTIHY & DANĚ: ŠEDÁ ZÓNA — KOMPLETNÍ POPIS HRY

> Ultradetailní popis aktuální implementace hry (kódu i pravidel). Doplňuje a upřesňuje `GAME_RULES_V1.md` — kde jsou rozdíly mezi designem a kódem, je to označeno ⚠.
>
> Hra: cynická multiplayerová ekonomická strategie pro 2–6 hráčů v prohlížeči. Server (Node + Express + Socket.IO) drží autoritativní in-memory stav, klient (React + Three.js + Zustand) je tenký renderer. Vše česky a tematicky odkazuje k „šedé zóně" 90. let.

---

## 0. FILOZOFIE

- „Vyhrává největší hajzl, ale pravidla jsou férová." Cynický motiv = závodní simulace dluhové ekonomiky, podplácení, audit-evasion a burzovní manipulace.
- **Bez eliminace.** I při totálním krachu pokračuješ — jedeš na dluh, prodáváš podíly, sedíš ve vězení.
- Server je **autoritativní**: klient posílá pouze `intent` (akce), server validuje, mutuje stav a posílá zpět celý `GameState` všem.
- Hra je deterministická — každá místnost má vlastní `seed` a Mulberry32 PRNG. Stejná seedová posloupnost = stejné kostky, kary, audity, sloty.

---

## 1. POSTAVY A LOBBY

Tři archetypy (jen kosmetika, nemají herní efekt):

| `characterId` | Téma |
|---|---|
| `magnate` | Magnát |
| `politician` | Politik |
| `banker` | Bankéř |

### Lobby workflow

1. **Create Room** → vygeneruje se 6-znakový kód (alfabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, žádné `0/O/I/1`).
2. Klient dostane `playerId` + `token` (uloží se do `localStorage` pro reconnect).
3. Další hráči se přidávají přes `JOIN_ROOM` (max 6 hráčů, min 2 mimo admin mód).
4. Každý hráč musí nastavit `READY = true`, host startuje hru přes `START_GAME`.
5. **Admin mode**: host může zapnout přepínačem (`DEV_TOGGLE_ADMIN`); v něm:
   - Stačí 1 hráč ke startu (solo testing).
   - Lze přidávat cash, házet konkrétní kostky, taháních konkrétní event karty, spustit IPO.

### Reconnect

- Klient si pamatuje `dostihy_token`, `dostihy_playerId`, `dostihy_roomCode` v `localStorage`.
- Po obnovení stránky/odpojení se pokusí o `RECONNECT` — server smapuje `token → roomCode + playerId` a hráč skočí do běžící hry.
- ⚠ **Stav je in-memory** (`Map` v `rooms.ts`) — restart serveru = ztracené hry. SQLite závislost je nainstalovaná, ale nepoužitá.

---

## 2. POČÁTEČNÍ STAV HRÁČE

```
cash       = 2500    // Hotovost
debt       = 0       // Bankovní dluh
grayDebt   = 0       // Šedý (vysoký úrok) dluh
heat       = 0       // 0..100, riziko auditu
influence  = 0       // 0..10, politický vliv
position   = 1       // Pole na desce (1..40), START
jailTurns  = 0       // 0 = volný
portfolio          = {}    // companyId → 0..10 akcií
portfolioCost      = {}    // companyId → kupní cena (avg-cost basis pro P/L)
loans              = []    // půjčky mezi hráči (přijaté tímto hráčem)
exchangeBlockTurns = 0     // ban z burzy (z eventu Soudní spor)
```

**Globální nastavení:**

- `MAX_ROUNDS = 25` (definitivní konec)
- `MIN/MAX_PLAYERS = 2/6`
- `INTEREST_RATE` je dynamický (mění makro karty, default `0.05`)

---

## 3. DESKA — 40 polí

Pole jsou v okruhu 1→40→1, pohyb po směru hodin.

| # | Typ | Jméno |
|--|---|---|
| 1 | START | START |
| 2 | F1 SMALL | Rychlé Prachy s.r.o. |
| 3 | GRAY_ZONE | Šedá zóna |
| 4 | POLITICS | Politika |
| 5 | F2 SMALL | Výhodné Úvěry a.s. |
| 6 | EXCHANGE | Burza |
| 7 | F3 MID | Stavební Magnát a.s. |
| 8 | EVENT | Událost |
| 9 | F4 SMALL | Noční Klub Paradise |
| 10 | BANK | Banka |
| 11 | POLITICS | Politika |
| 12 | F5 MID | Media Group |
| 13 | GRAY_ZONE | Šedá zóna |
| 14 | AUDIT_L | Audit (lehký) |
| 15 | F6 STRATEGIC | Energetický Holding |
| 16 | EVENT | Událost |
| 17 | SAFE | Bezpečné útočiště |
| 18 | POLITICS | Politika |
| 19 | F7 MID | Dopravní Podnik |
| 20 | EXCHANGE | Burza |
| 21 | JAIL_VISIT | Vězení (návštěva) |
| 22 | GRAY_ZONE | Šedá zóna |
| 23 | F8 SMALL | Kasino Royal |
| 24 | POLITICS | Politika |
| 25 | EVENT | Událost |
| 26 | F9 MID | Farmaceutika Plus |
| 27 | AUDIT_H | Audit (těžký) |
| 28 | F10 STRATEGIC | Zbrojovka Národní |
| 29 | GRAY_ZONE | Šedá zóna |
| 30 | EXCHANGE | Burza |
| 31 | POLITICS | Politika |
| 32 | F11 SMALL | Sázková Kancelář |
| 33 | EVENT | Událost |
| 34 | AUDIT_M | Audit (střední) |
| 35 | F12 MID | IT Solutions |
| 36 | EXCHANGE | Burza |
| 37 | F13 SMALL | Restaurace U Dona |
| 38 | GRAY_ZONE | Šedá zóna |
| 39 | POLITICS | Politika |
| 40 | AUDIT_H | Audit (těžký) |

⚠ Layout v dokumentu pravidel se v jednom místě liší od kódu (na poli 6 je v kódu Burza, v `GAME_RULES_V1.md` je tam Audit_L). **Závazný je `BOARD_FIELDS` v `shared/src/constants.ts`**.

---

## 4. FIRMY (PODNIKY)

13 startovních firem + až libovolné virtuální firmy z IPO.

### Tier defaults (každá firma má `totalShares = 100` akcií)

| Tier | BasePrice | BaseMin | Rent | FixedCF | OperatingCost |
|---|---|---|---|---|---|
| SMALL | 100 | 80 | 100 | 60 | 10 |
| MID | 200 | 160 | 200 | 120 | 20 |
| STRATEGIC | 300 | 240 | 300 | 180 | 30 |

> ⚠ Pravidlový dokument říká FixedCF Small=20/Mid=40/Strat=60, ale **kód má 60/120/180** — kód je závazný.

### Vzorec ceny akcie (LOCKED)

```
SharePrice = BaseSharePrice + floor(CompanyAccount / 10)
```

- `BaseSharePrice` mění **makro drift** (každé kolo) a některé eventy (Insider Trading, Požár, Krize).
- `CompanyAccount` mění **rent** (každý nájem který do firmy přitéká), **dividendy** (vyplácení = pokles), **prohry v kasinu/slotech** (jdou do účtu F8).
- **Nákup/prodej akcií NEMĚNÍ `CompanyAccount`** — peníze tečou jen mezi hráči a „trhem", ne firmě.

### Seznam startovních firem

- **Small (6 ks):** F1 Rychlé Prachy, F2 Výhodné Úvěry, F4 Noční Klub Paradise, F8 Kasino Royal, F11 Sázková Kancelář, F13 Restaurace U Dona _(pravidla říkají 5, kód má 6)._
- **Mid (5 ks):** F3 Stavební Magnát, F5 Media Group, F7 Dopravní Podnik, F9 Farmaceutika Plus, F12 IT Solutions.
- **Strategic (2 ks):** F6 Energetický Holding, F10 Zbrojovka Národní.

Speciální chování:

- **F8 Kasino Royal** je „dům" mini-her — všechny prohry v Blackjacku a Slotech jdou do `companyAccount` F8 (= roste cena akcie F8). Akcionáři F8 tedy parazitují na všech hráčích, kteří hrají hazard.
- **F4 Noční Klub** + **F8 Kasino** + **STRATEGIC** firmy = imunní vůči Ekonomické krizi (E25).
- **STRATEGIC nákup penalizace (LOCKED):** každá zakoupená akcie strategic-tier firmy přidává `Heat += 5 × amount`. Na buyout to platí taky.

### Float

```
Float = totalShares (100) - Σ shares všech hráčů
```

Pokud `Float > 0`, lze koupit z floatu za `SharePrice`. Pokud `Float == 0` → potřeba **buyout** (= výkupní nabídka existujícím akcionářům).

---

## 5. KOLO — 5 fází (LOCKED pořadí)

```
MACRO → ECONOMY → INTEREST → TURNS → CLEANUP
```

### Fáze A — MACRO

1. Server vytáhne 1 kartu z 13-kartového MAKRO decku (deterministicky míchaného `SeededRNG`). Když dojde, deck se promíchá znovu.
2. `game.interestRate = card.interestRate` (může být i **záporná**, deflace).
3. Pro každou firmu:
   ```
   newBase = max(tier.baseMin, round(baseSharePrice * (1 + drift/100)))
   ```
   Drift mění jen `BaseSharePrice`, ne `CompanyAccount`.
4. **5% šance na náhodné IPO** (pouze od 8. kola dál a pokud zrovna neprobíhá jiné IPO/buyout).

#### Makro deck (13 karet)

| ID | Titul | Úrok | Drift |
|---|---|---|---|
| M1 | Ekonomický Boom | 6% | +15% |
| M2 | Stabilní Růst | 4% | +8% |
| M3 | Stagnace | 3% | 0% |
| M4 | Mírná Recese | 2% | -5% |
| M5 | Vážná Krize | 2% | -15% |
| M6 | Cenová Spirála | 12% | -8% |
| M7 | Deflační Tlak | **-2%** | -10% |
| M8 | Investiční Horečka | 2% | +20% |
| M9 | Regulační Tlak | 5% | -3% |
| M10 | Daňové Úlevy | 3% | +10% |
| M11 | Geopolitické Riziko | 8% | -6% |
| M12 | Technický Průlom | 4% | +12% |
| M13 | Totální Deflace | **-5%** | -15% |

> **Záporné úroky** = banky platí dlužníkům! Při M7/M13 se ti `debt` v podstatě „splácí" — server stále aplikuje vzorec, ale výsledek je negativní (přijem). Klient to logguje jako „Hráč získá úroky (deflace)".

### Fáze B — ECONOMY

Pro každého hráče:

- Tikne se `exchangeBlockTurns--`.
- **Pokud není ve vězení** (`jailTurns == 0`):
  - `CFIncome = Σ floor(company.fixedCF × shares / 10)` — peníze z firem, které **nejsou freezed**.
  - `cash += CFIncome`
- **Provozní náklady (vždy, i ve vězení):**
  - `cost = Σ floor(company.operatingCost × shares / 10)`
  - `cash -= cost` (může jít do mínusu — ale pak zpravidla v Interest fázi se spustí krize).

Na konci Economy fáze:

- Každé firmě tikne `freezeTurns--`.
- Aktuální `SharePrice` se zapíše do `priceHistory` (max 12 kol nazpět; 24 v případě intra-round změn z dividend).

### Fáze C — INTEREST

Pro každého hráče s `debt > 0` nebo `grayDebt > 0`:

- **Bonus za nejvyšší vliv** (jen pokud má **unikátně** nejvyšší `influence`, žádná shoda):
  - Banka: efektivní sazba = `max(0, interestRate - 0.02)` (-2 p.b.)
  - Šedý úrok: `0.10 + interestRate` místo `0.20 + interestRate` (-10 p.b.)
- `bankInterest = ceil(debt × effectiveBankRate)`
- `grayInterest = ceil(grayDebt × effectiveGrayRate)`
- Pokud `cash < total` → spustí se **Payment Crisis** (viz §11).
- Co nezvládne zaplatit, padá do `debt` (úroky se kapitalizují).

### Fáze D — TURNS

Hráči po jednom v `turnOrder` (zamíchaném na začátku hry).

#### D0. Vězení

Pokud `jailTurns > 0`:

- Hráč nehraje (nehází, nehýbe se).
- `jailTurns--`.
- Pokud klesne na 0 → propuštění (vyemituje se `JAIL_RELEASE`).
- Tah končí.

#### D1. Normální tah

1. **Roll dice** (`ROLL_DICE` event): 2d6.
2. **Pohyb**: `newPos = ((oldPos + steps - 1) mod 40) + 1`.
3. **START průchod**:
   - Průchod přes pole 1 (ne dopad): `cash += 1500`.
   - Dopad přesně na 1: `cash += 3000` a `heat -= 10`.
4. Zpracuj efekt cílového pole (viz §6).
5. Tah pokračuje, dokud hráč nezmáčkne `END_TURN` — některé akce (nákup, prodej, dividenda, půjčka) si vyžadují akce před koncem.

#### Tahové flagy (ukládají se do `GameState`, čistí se na konci tahu)

- `landedCompanyId` — když dopadl na firmu, smí na ni koupit akcie (i když `Float > 0`).
- `isExchangeVisit` — burza, povolen prodej a dividenda.
- `isBankVisit` — povoleno vzít/splatit bankovní úvěr.
- `isCasinoVisit` — F8 dopad → výběr mezi BlackJack/Slots.
- `canBribe` — politika, smí zaplatit úplatek nebo (pokud má unikátně nejvyšší vliv) teleportovat soupeře.
- `bankLoanTaken` — true po vzetí 1× úvěru, brání druhému.
- `grayLoanCount` — počítá šedé půjčky (cap 5 za KOLO, ne za tah!).
- `teleportUsedThisTurn` — politika-teleport jen 1× za tah.
- `currentEventCard` — drží aktivní event card (pro interaktivní eventy).
- `blackjackState`, `slotsState`, `ipoState`, `buyoutState`, `auditState`, `paymentCrisisState` — modální sub-stavy.

### Fáze E — CLEANUP

- `Heat` clamp do `[0, 100]`.
- `Influence` clamp do `[0, 10]`.
- `freezeTurns--` u firem.
- `dividendDeclaredThisRound = {}` reset (každá firma smí dividendu max 1× za kolo).
- Log kola.

---

## 6. POLE — DETAILNÍ MECHANIKY

### 6.1 START (#1)

| Událost | Efekt |
|---|---|
| Průchod | `cash += 1500` |
| Dopad | `cash += 3000`, `heat -= 10` |

### 6.2 PODNIK (firma)

**Kdy hráč dopadne, server provede:**

**1) Rent payment**

- `rent = company.rent` (100/200/300 podle tieru)
- Pokud `cash < rent` → Payment Crisis na `rent`.
- `cash -= rent` → `companyAccount += rent`.
- Tím se **automaticky** zvýší `SharePrice` (vzorec).

**2) Cashback (LOCKED varianta B)**

- `cashback = floor(rent × shares / 10)` (kde `shares` = kolik vlastním z této firmy z `totalShares=100`, ale dělí se 10 → tj. v praxi `floor(rent × shares / 10)` = vlastník 10/100 dostane 100% renty zpět).

> ⚠ **Pozor na nesoulad:** vzorec dělí 10, ne 100 — tj. cashback de-facto škáluje s vlastněnými „desítkami akcií", což znamená že kdo má 10/100 dostává 100% renty zpět, kdo má 100/100 dostává 1000% (× 10). Pravidla mluví o `shares 0..10`, ale kód dnes používá `totalShares = 100`. **Toto je živá nesrovnalost v kódu — efektivně mocný cashback exploit pro velké pozice.**

**3) Buy / Buyout (volitelné)**

- Pokud `Float > 0` → `BUY_SHARES` event, hráč může koupit za `SharePrice × amount`.
- Strategic tier: `heat += 5 × amount` (= případně audit pokud `heat ≥ 100`).

### 6.3 ŠEDÁ ZÓNA

Hráč může:

- **Take Gray Loan** (`TAKE_GRAY_LOAN`):
  - `cash += 500`, `grayDebt += 500`, `heat += 15`.
  - Cap **5 půjček za kolo** (`grayLoanCount`, čistí se v end-turn).
- **Repay Gray Loan** (`REPAY_GRAY_LOAN`): splaceno bez poplatku, ale úroky pravidelně (20% + interestRate, nebo 10% s vlivem).
- **Trade s jiným hráčem** (`PROPOSE_TRADE` / `RESPOND_TRADE`) — ⚠ _v aktuálním buildu **NEIMPLEMENTOVÁNO** v handleru, ačkoli C2S event existuje a UI je připraveno._

### 6.4 BANKA (#10)

- **Take Bank Loan** — vlastní vstupní formulář (custom částka, max **5000**):
  - `cash += amount`, `debt += amount`, `heat += 5`.
  - Max 1× za návštěvu (`bankLoanTaken`).
- **Repay Bank Loan** — splatí jistinu + jednorázový úrok `floor(amount × effectiveRate)`:
  - Sazba je aktuální `interestRate` (nebo `-0.02` s vlivem).
  - `heat -= 5` při splacení.

### 6.5 POLITIKA (políčka 4, 11, 18, 24, 31, 39)

- **Pay Bribe** (`PAY_POLITICS_BRIBE`):
  - Cost `100`, `influence += 1`, `heat -= 5`.
  - Max 1× za tah (`canBribe = false`).
- **Politics Teleport** (`POLITICS_TELEPORT`) — **jen pro hráče s unikátně nejvyšším vlivem!**
  - Cíl: jakýkoli soupeř + jedno ze 4 polí Událost (8, 16, 25, 33).
  - Cíl bude **přesunut** a **vytáhne event** — útočník nese důsledky tím, že `heat += 15`.
  - Max 1× za tah.

### 6.6 AUDIT — `L` / `M` / `H`

#### Targeting (LOCKED)

1. Cíl = hráč s **nejvyšším Heat** v celé místnosti.
2. Tie-break (více lidí má stejně Heat): každý hodí d6, **kdo hodí níž, je cíl**. (Server zaznamenává hody do `candidates`.)

#### Severity

| Sev | Fine | Heat efekt | Vězení |
|---|---|---|---|
| L | 300 | -20 | — |
| M | 500 | -25 | — |
| H | 700 | reset na 20 | pokud `heatBefore > 70` → 3 kola |

#### Fine settlement (LOCKED: cash → akcie → dluh)

1. **Cash first:** `paid = min(cash, fine)`, `cash -= paid`, `stateAccount += paid`.
2. **Akcie:** dokud `remaining > 0` a má akcie:
   - Vybere se firma s **nejvyšším `SharePrice`** (tie-break: vyšší `companyAccount`, dále d6 vs d6).
   - 1 akcie zabavena → `remaining -= sharePrice`. Akcie zmizí (vrací se do floatu, lze ji tedy zase koupit z trhu).
   - Pokud zabavená cena je vyšší než `remaining`, přebytek se nevrací.
3. **Dluh:** zbytek se hodí do `debt`.

#### Heat aplikace

- L/M: `heat = clamp(heat + heatDelta)` (delta záporné).
- H: `heat = 20` (reset).

#### Trigger zdroje auditu

- `AUDIT_TILE` — dopad na pole.
- `MAX_HEAT` — hráč překročí 100 Heat (okamžitý audit H).
- `EVENT_AUDIT_TRIGGER` — spuštěno z eventu (např. E19 Protikorupční jednotka).

### 6.7 UDÁLOST (políčka 8, 16, 25, 33)

Server vytáhne 1 kartu z 31-kartového EVENT decku. Karty jsou rozsáhlé — viz §10.

### 6.8 SAFE (#17, #30)

Nic se neděje. Bezpečné pole.

### 6.9 VĚZENÍ — návštěva (#21)

- Pokud sem dopadnu standardně: nic. Je to jen „parking".
- Do vězení se dostávám přes audit H (Heat > 70), event (E17 Zatčení, E18 Vydírání), případně dopadne-li karta JAIL.
- **Vězení (skutečné): `position = 21`, `jailTurns = 3`** + **influence se PŮLÍ** (`floor(influence/2)`, min 1).
- Ve vězení (3 kola):
  - Nehraju tah.
  - **`CFIncome = 0`** (LOCKED)
  - Operating costs **stále tečou**.
  - Úroky **stále tečou**.
  - Půjčky mezi hráči se vymáhají.
  - Forced liquidation funguje.

### 6.10 BURZA (#6, #20, #30, #36)

Nejdůležitější pole. Otevírá **exchange session** s `EXCHANGE_OPS_CAP = 5/100` operacemi (LOCKED, kód má 100, pravidla 5 — nesoulad).

Operace:

- **BUY** — koupit z floatu za `SharePrice`.
- **SELL** — prodat za `SharePrice`. Cost basis se snižuje proporčně (avg-cost method) pro tracking P/L.
- **DIVIDEND** — vyhlásit dividendu pro firmu (podmínky níž).
- **BUYOUT START** — výkupní nabídka (chybí v handleru).
- **EXCHANGE_DONE** — uzavřít session.

#### Dividenda — pravidla (přísnější než v `GAME_RULES_V1.md`!)

Hráč smí vyhlásit dividendu pouze pokud:

1. Vlastní **alespoň 1 akcii** dané firmy.
2. Je **největším akcionářem** (víc akcií než kterýkoli jiný hráč).
3. Vlastní **víc akcií než float** (= drží majoritu nad volně obchodovatelnými).
4. Firma má `companyAccount > 0`.
5. Pro tuto firmu **ještě nebyla** v tomto kole dividenda vyhlášena (`dividendDeclaredThisRound[companyId] === false`).

**Mechanika výplaty (sleduje vzorec, ale s twistem „buyback"):**

1. Vyplatí se **CELÝ** `companyAccount` (`amount = companyAccount`).
2. `companyAccount = 0` → cena akcie **klesne** (zaznamená se do `priceHistory` real-time).
3. Pro každého akcionáře: `payout_i = floor(amount × shares_i / 10)`.
   ⚠ I tady je nesoulad mezi `totalShares=100` v defaultu a děličem 10 v dividendě — ovlivní matematiku.
4. **Buyback (zbytek po roundingu)**: `remainder = amount - Σpayouts`. Tento zbytek se **virtuálně použije na buyback** = `baseSharePrice += floor(remainder / 10)`. Cena se tím opět vrátí o kus zpět nahoru.

Tím tedy dividenda **odčerpá hotovost firmy, vyplatí akcionáře a zbytek převede do trvalé valuace** (zvýšení base price). Velmi mocný nástroj pro většinového vlastníka.

### 6.11 KASINO (F8 Pole #23)

Když dopadne na F8, vyskočí **`isCasinoVisit = true`** a hráč si vybere `BLACKJACK` nebo `SLOTS` přes `CASINO_SELECT_GAME` (mimo standardní eventy E26-E30).

---

## 7. NÁKUP, PRODEJ, BUYOUT

### Nákup

- Z floatu za `sharePrice = baseSharePrice + floor(companyAccount/10)`.
- Pouze když:
  - dopadl na firmu (`landedCompanyId === companyId`), nebo
  - je na burze (`isExchangeVisit === true`).
- Strategic firma: `heat += 5 × amount` → může spustit MAX_HEAT audit H.
- `portfolioCost[companyId] += totalCost` (pro výpočet zisků/ztrát).

### Prodej

- Pouze na burze (`isExchangeVisit === true`).
- Cena = `sharePrice`.
- `portfolioCost` se sníží proporčně dle průměrné ceny.
- `companyAccount` se NEMĚNÍ.

### Buyout (LOCKED)

> ⚠ **Aktuálně NEIMPLEMENTOVÁNO v socket handleru**, ačkoli `BuyoutState`, eventy `EXCHANGE_BUYOUT_START`, `BUYOUT_RESPOND` a UI struktury existují.

Pravidla (pro budoucí implementaci):

- Kupující zvolí firmu, počet `k` akcií a `OfferPrice`.
- `SharePrice ≤ OfferPrice ≤ 2 × SharePrice` (LOCKED max 200%).
- Ostatní hráči dostávají v pevném pořadí (po směru hodin od kupujícího) možnost prodat 0 nebo 1 akcii.
- Za každou prodanou: kupující platí `OfferPrice`, prodejce dostává cash, `k--`.
- Buyout končí když: `k = 0`, projde celý stůl, nebo kupující nemá dost cash. Půjčky během buyoutu nejsou možné.

---

## 8. PŮJČKY — TŘI VRSTVY

| Typ | Limit | Náklady | Heat | Vlastnosti |
|---|---|---|---|---|
| Banka | 5000 (1× za návštěvu) | aktuální `interestRate` | +5 (-5 při splacení) | Standardní. Vliv-bonus: -2% sazba. |
| Šedá zóna | 500/půjčka, 5/kolo | 20% + interestRate | +15 | Gray debt. Vliv-bonus: 10% místo 20%. |
| Player loan | dohoda | dohoda (`fee`) | — | Splatné za 2 kola; nesplacené → ztráta nejdražší akcie + případně Heat +10. |

⚠ Player loan má strukturu v `types.ts` (`PlayerLoan`), ale **handler ji aktuálně neimplementuje** — chybí C2S handlery `OFFER_LOAN` / `ACCEPT_LOAN`. Definováno, ale nepoužitelné v této verzi.

---

## 9. EVENT KARTY — KOMPLETNÍ KATALOG (31 karet)

Když dopadnu na pole UDÁLOST, server vytáhne 1 kartu (deterministicky míchaný deck). Když dojde, znovu zamíchá.

### Teleporty

| ID | Titul | Efekt |
|---|---|---|
| E1 | Pozvánka na Burzu | Přesun na pole 20 |
| E2 | Předvolání do Banky | Přesun na pole 10 |
| E3 | Návrat na Start | Přesun na 1 + bonus 3000 + heat -10 |

### Heat změny

| ID | Titul | Mechanika |
|---|---|---|
| E4 | Skandál v Médiích | Heat +20, Influence -1 |
| E5 | Dobročinná Akce | Heat -20, ztráta `max(200, 10% cash)` |
| E6 | Investigativní Reportáž | Heat +10, ale pokud Heat > 50 pak +25 (snowball) |
| E7 | Spin Doctor (PR) | **Interaktivní** — vyber soupeře, přenes 10 Heat na něj |
| E8 | Whistleblower | Heat +15 + náhodná tvoje firma freeze 2 kola |

### Cash změny

| ID | Titul | Mechanika |
|---|---|---|
| E9 | Neočekávané Dědictví | Cash +1000 + 2 free akcie (náhodné firmy s floatem >0) |
| E10 | Soudní Spor | Cash -20%, **3 kola zákaz burzy** (`exchangeBlockTurns`) |
| E11 | Úspěšný Pojistný Podvod | Cash × 1.4, Heat +35, Influence +1 |
| E12 | Neoprávněné Odpisy | Pokuta 350 za každou vlastněnou firmu; pokud nemá → zabavení 1 akcie |
| E13 | Státní Zakázka | d6 výhra: 1-2 = +500 čistých, 3-4 = +1000 + Heat +10, 5-6 = +2000 + Heat +30 |
| E21 | Jackpot | d6: 1-3 = +500, 4-5 = +2000, 6 = +5000 + Heat +20 |
| E22 | Daňová Kontrola | Daň podle tieru: Small 100/akcie, Mid 200, Strategic 500 |

### Firmy / cena

| ID | Titul | Mechanika |
|---|---|---|
| E14 | Požár Skladu (Totálka) | Náhodné firmě: account = 0, baseSharePrice ×0.4 (-60%) |
| E15 | Stávka Zaměstnanců | **Interaktivní** — pokud máš majoritu (>50% akcií): zaplať z účtu firmy nebo freeze 3 kola |
| E16 | Dodavatelská Krize | Náhodná tvoje firma: freeze 3 + cena ×0.7 (-30%) |
| E23 | Insider Trading | **Interaktivní** — vyber firmu: PUMP (+20% baseSharePrice) nebo DUMP (-20%) |
| E25 | Ekonomická Krize | Všechny ne-Strategic, ne-F4, ne-F8: baseSharePrice ×0.30, account ×0.20 |

### Vězení

| ID | Titul | Mechanika |
|---|---|---|
| E17 | Zatčení | **Interaktivní** — kauce `20% cash + 1000` nebo 3 kola vězení |
| E18 | Vydírání | **Interaktivní** — zaplať 10% cash náhodnému soupeři, nebo 3 kola vězení (peníze jdou soupeři, ne státu) |

### Audit

| ID | Titul | Mechanika |
|---|---|---|
| E19 | Protikorupční Jednotka | (d6 + Influence) ≥ 7 → Heat -20; jinak Audit M ×2 fine |
| E20 | Amnestie | Všem hráčům Heat -20, propuštění z vězení |

### Politika

| ID | Titul | Mechanika |
|---|---|---|
| E24 | Lobbing | **Interaktivní** — buy: -1000 cash + Influence +3 + Heat +10 |

### Speciální

| ID | Titul | Mechanika |
|---|---|---|
| E31 | Nová Hvězda (IPO) | Spustí IPO náhodné virtuální firmy (jen pokud žádné neběží) |

### Kasino karty (přicházejí přes pole UDÁLOST)

| ID | Titul | Min/Max sázka | Specialita |
|---|---|---|---|
| E26 | Kasino Royal | 10% / 100% cash | — |
| E27 | VIP Salónek | 20% / 100% | Výhra → Heat -20 |
| E28 | Šťastná Ruka | 0% / 50% | First bet do 500 zdarma (Free Bet) |
| E29 | Jednoruký Bandita | 10% / 100% | Slot, jackpot 10× |
| E30 | Lucky Machine | 5% / 50% | Slot s bonus multiplierem 1.5× |

---

## 10. KASINO — DVĚ MINI-HRY

### 10.1 Blackjack (52-card deck, dealer pravidlo: hit until ≥17)

**Fáze:** `BETTING → PLAYER_TURN → DEALER_TURN → RESULT`

- Hráč nastaví sázku v rozsahu min/max.
- Server zamíchá deck (`SeededRNG`), rozdá 2+2 karty.
- Hodnoty: 2-10 face, J/Q/K = 10, A = 11, automaticky downgrade na 1 pokud bust.
- **Natural Blackjack** = hned 21 ze 2 karet (`A + 10/J/Q/K`).

**Akce hráče:**

- HIT → další karta. Pokud > 21 = BUST, payout = 0.
- STAND → dealer si dohraje (do ≥17).

**Payouts:**

| Výsledek | Payout |
|---|---|
| BLACKJACK | 2.5 × bet |
| WIN | 2 × bet |
| PUSH | 1 × bet (vrácení) |
| LOSE / BUST | 0 (peníze jdou do `F8.companyAccount`) |

**Bonusy z karet:**

- E27 VIP: výhra (≠ push) → Heat -20.
- E28 Free Bet: bet ≤ 500 zdarma (cost = max(0, bet - 500)).

### 10.2 Slots — 3 válce

**Symboly + váhy:** SEVEN(5), BAR(10), CHERRY(20), BELL(20), LEMON(25), STAR(20).

**Payouty (× sázka):**

| Výsledek | Multiplier |
|---|---|
| JACKPOT (7-7-7) | 10× |
| TRIPLE_BAR | 5× |
| TRIPLE_CHERRY | 3× |
| TRIPLE_BELL | 3× |
| TRIPLE_LEMON | 2× |
| ANY_TRIPLE (3× STAR) | 1.5× |
| TWO_SEVENS | 1.5× |
| TWO_CHERRIES (poz. 1+2) | 1× (vrácení sázky) |
| LOSE | 0 |

- **3 spiny za session** (`spinsLeft`).
- E30 Lucky Machine: výhra ×1.5 (`bonusMultiplier`).
- Prohra → peníze jdou do `F8.companyAccount`.

---

## 11. PAYMENT CRISIS — KRIZE NÁROVNÁNÍ

Spustí se vždycky když hráč musí povinně zaplatit (`rent`, `operatingCost`, `interest`, `fine`, …) a `cash < required`.

**Aktuální implementace v kódu:** _Pravidla počítají i s krokem 1 (loan offers od soupeřů), ale handler tu část neimplementuje. Reálně se vykoná Krok 1 = Forced liquidation, Krok 2 = System loan._

### Krok 1: Forced liquidation

- Server prodá hráčovy akcie: **od nejvyšší `SharePrice` dolů**, tie-break `companyAccount`.
- Po každé prodané akcii kontroluje, jestli už má dost.
- Cena = aktuální `SharePrice` (firma sama nedostává nic, jde to jako income hráči).

### Krok 2: System loan (LOCKED penalty)

Pokud po liquidaci stále chybí:

- `deficit = required - cash`
- `loanDebt = ceil(deficit × 1.2)` → `debt += loanDebt`
- `cash += deficit`
- `heat += 10` (může spustit MAX_HEAT → kaskádový audit H!)

### „Fake payment" (LOCKED rámec, ale v kódu neimplementováno)

Pravidla počítají s dobrovolným defaultem (`heat +15`, multiplier 1.3 místo 1.2). V současném enginu chybí endpoint i logika.

---

## 12. IPO — VEŘEJNÁ NABÍDKA

Trigger:

1. **Macro fáze, kolo > 7**: 5% šance.
2. **Event card E31** „Nová Hvězda".
3. **Admin** přes `DEV_START_IPO`.

### Průběh (30 sekund okno)

1. Server vybere náhodnou virtuální firmu z `VIRTUAL_COMPANIES`:
   - StreamFlix, NanoChip Corp, Banana Computers, CryptoScam Ltd., AI Solutions, BioPlyn a.s., RetroMóda, EcoPlast, Těžba & Syn, Rohlík v Kapse, FitLife Gym, CheapAir, InstaFame Agency.
   - Každá má `tier` a `basePriceVariation` (-40% až +50%).
2. Vypočte se `basePrice = round(tierDefault.basePrice × (1 + variation/100))`.
3. `targetRaise = basePrice × 100` (vždy 100 akcií).
4. **Hráči 30 sekund podávají bidy** (`IPO_BID amount`):
   - Bid = kolik z hotovosti chci dát do upsání.
   - Cash se neodečítá hned (až při resolve).
   - Server průběžně emituje `IPO_UPDATE { totalPledged }` (jen agregát, individuální bidy jsou tajné).

### Resolve (po 30 s)

Server hodí d100 a určí **skrytý práh úspěchu**:

| Roll | Threshold |
|---|---|
| 1-50 (50%) | 100% targetu |
| 51-75 (25%) | 75% targetu |
| 76-95 (20%) | 50% targetu |
| 96-100 (5%) | 25% targetu |

#### Pokud `hypeRatio < threshold` → IPO ZRUŠENO

- Každému bidderovi se strhne **15% poplatek** z bidu (de-facto 85% si ponechal).
- Žádná firma nevznikla.

#### Pokud `hypeRatio ≥ threshold` → ÚSPĚCH

- **Over-subscribed (`hype > 1.0`)**: cena ROSTE.
  - `multiplier = min(3.0, 1 + 0.5 × log10(hype))` (cap 300%).
  - `finalPrice = round(basePrice × multiplier)`.
  - **Distribuce akcií proporčně:** každý dostane `floor(100 × bid/totalPledged)` akcií, zbytek se rozdá náhodně mezi biddery (deterministicky `SeededRNG`).
  - Refund = `bid - shares × finalPrice`.
- **Under-subscribed (`hype ≤ 1.0`)**: cena KLESÁ.
  - `multiplier = max(0.5, hype)` (floor 50%).
  - `finalPrice = round(basePrice × multiplier)`.
  - Každý bidder dostává `floor(bid / finalPrice)` akcií, refund = remainder.

**Vytvoří se nová firma** s `isVirtual: true`, parametry tieru defaults, `companyAccount = totalPledged - sumRefunds` (kapitál do firmy!), `priceHistory = [finalPrice]`. Firma se okamžitě připojí na desku jako součást burzy (ale nemá pole, je dostupná jen na burze).

---

## 13. POLITIKA VLIVU (`influence`)

- 0..10, default 0.
- Získání: politické úplatky, eventy E11/E24, dědictví.
- Ztráta: vězení (půlí se), event E4.

**Bonus za UNIKÁTNĚ nejvyšší vliv (žádný tie):**

- Bankovní úrok: -2 p.b.
- Šedý úrok: 10% místo 20% (-10 p.b.) — výrazné.
- Politics teleport: smí přesunout soupeře na pole UDÁLOST za cenu Heat +15.

Pokud má více hráčů stejný nejvyšší vliv = **NIKDO** nedostává bonus (politika musí mít jasného leadera).

---

## 14. HEAT — SYSTÉM TLAKU

Heat je hlavní rizikový metr. Roste při:

- Bankovní úvěr (+5), splacení (-5).
- Šedá půjčka (+15).
- Strategic akcie nákup (+5/akcie).
- Rentable cash transfery / pojistné podvody / lobbing / vězení v politickém teleportu.
- Eventy E4/E6/E8/E11.
- Emergency loan (+10).

Klesá:

- Audit (-20/-25/reset20).
- Dopad na START (-10).
- Politický úplatek (-5).
- Splacení banky (-5).
- E5 Dobročinná akce, E20 Amnestie, E27 Blackjack VIP, E7 Spin Doctor.

**Důsledky:**

- Nejvyšší Heat = primární cíl auditů.
- `heat ≥ 100` → **okamžitý audit H** (MAX_HEAT trigger). Pokud heat byl > 70 → automatické **vězení** + ztráta majetku.

---

## 15. SCORING (LOCKED) — KONEC HRY

Hra končí po `round > maxRounds` (defaultně 25).

```
NetWorth = cash - debt - grayDebt + Σ(shares × SharePrice)
Score    = NetWorth + Influence × 100
```

### Tie-break (v pořadí)

1. Vyšší `Influence`
2. **Nižší `Heat`**
3. Vyšší `NetWorth`

> ⚠ Pravidla říkají „vyšší Cash" jako třetí tie-break, ale kód používá `NetWorth`. Drobný nesoulad.

---

## 16. SOCKET PROTOCOL — KOMUNIKACE KLIENT/SERVER

### Klient → Server (`C2S_EVENTS`)

- **Místnost:** `create_room`, `join_room`, `leave_room`, `set_ready`, `start_game`, `kick_player`, `reconnect`.
- **Tah:** `roll_dice`, `end_turn`.
- **Pole:** `buy_shares`, `skip_buy`, `take_bank_loan`, `repay_bank_loan`, `skip_bank`, `pay_politics_bribe`, `politics_teleport`, `skip_politics`, `take_gray_loan`, `repay_gray_loan`.
- **Burza:** `exchange_buy`, `exchange_sell`, `exchange_dividend`, `exchange_buyout_start` ⚠*, `exchange_done` ⚠*.
- **Buyout:** `buyout_respond` ⚠*.
- **Trade/Loan:** `propose_trade`, `respond_trade`, `offer_loan`, `accept_loan`, `decline_loan` ⚠*.
- **Eventy:** `event_choice` (interaktivní eventy).
- **Chat:** `chat_message` ⚠*.
- **Dev/Admin:** `dev_add_cash`, `dev_set_heat` ⚠*, `dev_teleport` ⚠*, `dev_roll_dice`, `dev_toggle_admin`, `dev_draw_event`, `dev_start_ipo`.
- **Mini-hry:** `blackjack_start/hit/stand/decline`, `slots_start/spin/decline`, `casino_select_game`.
- **IPO:** `ipo_bid`.
- **Ostatní:** `ping`, `leave_game`.

⚠* = event je **definovaný v `events.ts`**, ale **handler v `socket/handler.ts` ho neimplementuje** v současném buildu.

### Server → Klient (`S2C_EVENTS`)

- Connection: `connected`, `disconnected`, `error`.
- Místnost: `room_created`, `room_joined`, `room_left`, `player_joined`, `player_left`, `player_ready`, `player_kicked`.
- Game state: `game_starting` (3s countdown), `game_state` (full state snapshot), `game_ended`.
- Round: `round_start`, `macro_card`, `economy_update`, `interest_update`.
- Tah: `turn_start`, `dice_result`, `player_moved`, `start_bonus`.
- Pole: `field_effect`, `rent_paid`, `cashback`.
- Akcie: `shares_bought`, `shares_sold`.
- Audit: `audit_target`, `audit_fine`, `audit_seizure`, `audit_completed`.
- Vězení: `jail_enter`, `jail_turn_skip`, `jail_release`.
- Eventy: `event_card`, `event_resolved`.
- Dividenda: `dividend_paid`.
- BlackJack: `blackjack_state`, `blackjack_result`.
- Slots: `slots_state`, `slots_result`.
- Payment crisis: `payment_crisis`, `loan_offer`, `loan_accepted`, `emergency_loan`, `forced_liquidation`, `payment_resolved`.
- IPO: `ipo_started`, `ipo_update`, `ipo_ended`.
- Politika: `politics_bribed`, `politics_teleport_result`.
- Logy: `log_entry`.
- Chat/PING: `chat_message`, `pong`.

Server po **každé** akci typicky emituje **plný `game_state` snapshot** všem v místnosti (nikoli diff). Klient ho v `gameStore.setGame()` rovnou nahradí.

---

## 17. AUDIT LOG — TRANSPARENCE

Server udržuje **dva paralelní logy** v `GameState`:

### `logs: LogEntry[]` (max 100 záznamů)

```
{ id, timestamp, round, type, playerId?, message, details }
```

Typy: GAME_START, ROUND_START, MACRO_CARD, DICE_ROLL, PLAYER_MOVE, START_BONUS, RENT_PAID, CASHBACK, SHARE_BUY/SELL, BUYOUT_*, DIVIDEND, BANK_LOAN, GRAY_LOAN, POLITICS_BRIBE, AUDIT_*, JAIL_*, EVENT, TRADE, PLAYER_LOAN, EMERGENCY_LOAN, FORCED_LIQUIDATION, CF_INCOME, OPERATING_COST, INTEREST_PAYMENT, PRICE_CHANGE, GAME_END.

### `financialHistory: FinancialRecord[]` (admin/debug)

```
{ id, timestamp, round, type, amount, entityId, entityName,
  counterpartyId?, counterpartyName?, reason, balanceAfter }
```

Typy: INCOME, EXPENSE, TRANSFER, LOAN, REPAYMENT.

Tyto logy jsou **veřejné** (synchronizované s každým game_state) → každý hráč vidí finanční toky všech ostatních. To je principiální designové rozhodnutí — „všechno důležité je veřejné" včetně Heat, Influence, Cash, Debt všech hráčů.

---

## 18. UI — KLIENT

Tři obrazovky (`gameStore.currentScreen`):

### `landing`

- Vstup jména, výběr postavy, „Create Room" / „Join Room".

### `lobby`

- Vidíš seznam hráčů, jejich `ready` status, room code (sdílí se přes Hamachi/LAN).
- Host smí kickout.
- Toggle Admin Mode (kód: dev cheaty).
- Start Game (deaktivovaný, dokud nejsou všichni ready).

### `game` (`Game.tsx`, ~106 KB jednoho souboru)

Vše dohromady:

- **3D deska** (`@react-three/fiber` + `drei`) — 40 polí v okruhu, žetony hráčů, kostka.
- **Side panely:** info o všech hráčích, jejich majetek, Heat, Influence, dluh.
- **Akční panel:** kostka, dostupné akce dle aktuálního pole/flagu (Buy, Bank Loan, Bribe, Gray Loan, End Turn, …).
- **Burza panel:** seznam firem s grafem ceny (`priceHistory`), Buy/Sell/Dividend tlačítka.
- **Modální okna:**
  - `BlackjackModal` (BlackjackModal.tsx)
  - `SlotsModal` (SlotsModal.tsx)
  - `IPOModal` (IPOModal.tsx) — bidding form a real-time `totalPledged` ukazatel
  - `EventChoiceModal` (EventChoiceModal.tsx) — pro interaktivní eventy (Spin Doctor, Strike, Bail, Insider, Lobbing)
- **Log feed** (poslední X záznamů z `game.logs`).
- **Toasts** (krátké notifikace) — `Toast` z `gameStore`.

Stav klienta = jeden Zustand store (`gameStore.ts`):

- Connection: `isConnected`, `socketId`.
- Identity: `playerId`, `playerToken`, `playerName`, `characterId`.
- Room: `roomCode`, `isHost`.
- Screen: `currentScreen`.
- Game: `game` (kompletní `GameState`), `diceResult`, `isRolling`, `currentMacroCard`, `currentEventCard`, `activeEventDetails`, `ipoTotalPledged`.
- UI: `toasts[]`.

**Selektory**: `useCurrentPlayer`, `useIsMyTurn`, `useCurrentTurnPlayer`.

---

## 19. ADMIN MODE — DEV CHEATY

Když host zapne Admin Mode (`DEV_TOGGLE_ADMIN`), získá tyto extra akce:

- `DEV_ADD_CASH` — libovolnému hráči přidat cash.
- `DEV_ROLL_DICE` — místo 2d6 může zadat konkrétní hodnoty.
- `DEV_DRAW_EVENT` — vytáhnout konkrétní event card podle ID.
- `DEV_START_IPO` — okamžitě spustit IPO náhodné virtuální firmy.
- Min 1 hráč ke startu (solo testing).
- `DEV_SET_HEAT` a `DEV_TELEPORT` jsou definované v `events.ts`, ale **handler je neimplementuje**.

---

## 20. STAV IMPLEMENTACE — CO CHYBÍ / CO HRAJE

### ✅ Plně funkční

- Tah, kostka, pohyb po desce, START bonusy.
- Nájem firem + cashback.
- Nákup akcií (z floatu i na burze) + Strategic heat penalty.
- Prodej akcií (jen na burze).
- Banka — vzít/splatit půjčku, custom amount, max 5000.
- Politika — úplatek + teleport (jen pro highest influence).
- Šedá zóna — vzít/splatit šedou půjčku, cap 5/kolo.
- Audit (L/M/H) — targeting, settlement (cash → akcie → dluh), heat efekt, vězení trigger.
- Vězení — vstup, automatic skip, propuštění, ztráta vlivu.
- Dividenda — s buyback mechanikou.
- Eventy — všech 31 karet, většina interaktivních + autonomních. Card-by-card logika v engine.
- Blackjack mini-hra (E26/E27/E28 + casino F8 visit).
- Slots mini-hra (E29/E30 + casino F8 visit).
- IPO — bidding window 30s, hidden threshold, hype-based pricing, refunds.
- Macro fáze, Economy, Interest.
- Influence bonusy (banka -2%, šedá zóna -10 p.b.).
- Reconnect přes token.
- Admin mode (cash/dice/event/IPO).
- Final scoring (s tie-breaky).
- Strike/Spin Doctor/Bail/Lobbing/Market Manipulation interactive flow.

### ⚠ Chybějící v aktuálním buildu

- **Buyout** (full mechanism) — eventy `EXCHANGE_BUYOUT_START` a `BUYOUT_RESPOND` nemají handler.
- **Trade** mezi hráči (`PROPOSE_TRADE`, `RESPOND_TRADE`).
- **Player loans** (`OFFER_LOAN`, `ACCEPT_LOAN`, `DECLINE_LOAN`) — typy existují, handler ne. Tedy ani „Krok 1" v Payment Crisis.
- **Chat** (`CHAT_MESSAGE`).
- **Fake payment** (dobrovolný default, LOCKED rámec v pravidlech).
- **Persistence** — vše in-memory, restart = ztráta her. (sql.js installovaný, ale unused.)
- Některé dev cheaty (`DEV_SET_HEAT`, `DEV_TELEPORT`).

### 📊 Známé nesoulady kód vs. dokument

| Téma | Kód | `GAME_RULES_V1.md` |
|---|---|---|
| `MAX_ROUNDS` | 25 | 8 |
| `EXCHANGE_OPS_CAP` | 100 | 5 |
| `START_PASS_CASH` | 1500 | 150 |
| `START_LAND_CASH` | 3000 | 300 |
| `totalShares` | 100 | 10 |
| Layout pole #6 | Burza | Audit_L |
| FixedCF Small/Mid/Strat | 60/120/180 | 20/40/60 |
| Tie-break #3 | NetWorth | Cash |
| Cashback dělitel | 10 | 10 (= mocnost s `totalShares=100`) |

Tyto nesoulady reálně **mění balanc**: ekonomika je v kódu cca 10× větší než v pravidlech. Pravidla zjevně jsou starší design draft, kód je „v1 prototyp", parametry se ladí.

---

## 21. RYCHLÝ CHEAT SHEET PRO HRÁČE

### Strategie startu (defaults: 2500 cash)

- 1. kolo: typicky vyhodit kostkou, dostat se na burzu nebo firmu.
- Levné Small akcie (100/ks): 5+ akcií = jistota cashbacku, base CF +30/kolo.
- **POZOR Strategic**: 5 Heat za akcii. Pět akcií = +25 Heat → půlka cesty k auditu.

### Money flow čipu

1. Kupuj firmy se SMALL renty co nejdřív (cashback chrání před nájmem dalších hráčů).
2. Vyhrazené pole = nasypat dividendy z firmy s cashem na účtu (např. F8 Kasino, kam tečou cashprohry).
3. Šedá půjčka jen v krizi (15 Heat = drahé).
4. Když máš nejvyšší vliv: zatáhni teleport soupeře na zlý event.

### Heat management

- Drž `heat < 50` aby Investigativní Reportáž (E6) nezdvojnásobila.
- Drž `heat < 70` aby Audit H neposlal do vězení.
- Drž `heat < 100` aby nespadl MAX_HEAT.
- Když vyletí: politiku úplatek (-5), audit L/M dobrovolně absolvuj (cíl, pokud máš nejvyš), START dopad (-10), event Amnestie/Charita.

### Když máš málo cash

1. Prodej akcie.
2. Vezmi bankovní úvěr (max 5k, 1×/visit, jen na poli #10).
3. Šedá půjčka (15 heat za 500).
4. Pokud nestačí na povinnou platbu → forced liquidation + emergency loan @ 1.2×.

### Konec hry

- Score = (cash - debt - grayDebt) + Σ(shares × price) + influence × 100.
- Influence × 100 = brutální. 10 vlivu = +1000 score = ~10 akcií SMALL navíc.
- Tie: vyšší vliv > nižší Heat > vyšší NetWorth.
