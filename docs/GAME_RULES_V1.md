# DOSTIHY & DANĚ: ŠEDÁ ZÓNA — PRAVIDLA + TECH SPEC (v1.0 LOCKED)

> [!IMPORTANT]
> Tento dokument je **uzamčená verze pravidel**. Položky označené jako **LOCKED** se nesmí měnit bez revize celého systému.

---

## 0) Filozofie hry

- Hra je **cynická simulace**: "vyhrává největší hajzl", ale pravidla jsou férová (stejná pro všechny).
- Tah hráče musí být rychlý, ale ekonomika má být hluboká:
  - **Cashflow** (FixedCF) vs **náklady** (OperatingCost)
  - **Dluh** (Debt) a makro úroky
  - **Heat** jako veřejné riziko
  - **Burza** jako místo, kde se dělají velké peníze
  - **Šedá zóna** jako jediné místo pro "dohody"
- **Žádná eliminace.** Když dojdeš na dno, jedeš na dluh, prodáváš podíly, padáš do vězení. Ale hraješ dál.

---

## 1) Komponenty

### 1.1 Deska

- **40 polí** v okruhu (1–40), pohyb po směru hodin
- **Start** je pole #1
- Typy polí: `START`, `PODNIK` (firma), `ŠEDÁ ZÓNA`, `BURZA`, `BANKA`, `POLITIKA`, `AUDIT`, `UDÁLOST`, `SAFE`, `VĚZENÍ` (návštěva)

### 1.2 Firmy (podniky)

- **13 firem**: F1–F13
- Každá firma má **10 akcií** (podíly 0/10 až 10/10)

### 1.3 Karty

V1.0 je struktura zamčená, obsah může být placeholder:

| Deck | Struktura karty |
|------|-----------------|
| **MAKRO** | `InterestRate`, `EquityDriftStep` |
| **EVENT** | Události (teleport, freeze CF, Heat, zásahy) |

### 1.4 Banka a stát

- **Banka** existuje jako pole (půjčka) + systém dluhu (Debt)
- **Stát** existuje jako účet `StateAccount` (peněžní "void", nic nemizí)

---

## 2) Proměnné (stav)

### 2.1 Stav hráče (`PlayerState`)

| Proměnná | Typ | Popis |
|----------|-----|-------|
| `Cash` 💰 | integer, >= 0 | Hotovost |
| `Debt` 📉 | integer, >= 0 | Dluh |
| `Heat` ⚠️ | integer, 0..100 | Veřejné riziko |
| `Influence` 🎩 | integer, 0..10 | Politický vliv |
| `Position` | 1..40 | Pozice na desce |
| `JailTurns` | integer, >= 0 | Zbývající kola ve vězení |
| `Portfolio` | map companyId -> shares (0..10) | Akcie firem |
| `PlayerLoans[]` | seznam | Půjčky mezi hráči |

#### Invarianty

- `Cash` nikdy nesmí jít do mínusu
- `Debt` nikdy nesmí jít do mínusu
- `Heat` se po každé větší akci ořízne do 0..100
- `Influence` se ořízne do 0..10
- Pro každou firmu platí: součet shares všech hráčů <= 10

### 2.2 Stav firmy (`CompanyState`)

| Proměnná | Typ | Popis |
|----------|-----|-------|
| `TotalShares` | = 10 | Celkový počet akcií |
| `Tier` | `Small` \| `Mid` \| `Strategic` | Tier firmy |
| `BaseSharePrice` | integer | Základní cena akcie |
| `CompanyAccount` 🧾 | integer, >= 0 | Účet firmy |
| `SharePrice` 📈 | integer (odvozené) | Aktuální cena akcie |
| `Rent` | integer | Nájem |
| `FixedCF` | integer | Fixní cashflow |
| `OperatingCost` | integer | Provozní náklady |
| `FreezeTurns` | integer, >= 0 | Zamrazení CF (pokud >0, FixedCF = 0) |

### 2.3 Cena akcie (LOCKED vzorec)

```
SharePrice = BaseSharePrice + floor(CompanyAccount / 10)
```

> [!CAUTION]
> Makro drift nikdy nemění `CompanyAccount`. Mění jen `BaseSharePrice`.

---

## 3) Konstanty pravidel

Tyto proměnné si později doladíš číselně, chování zůstává:

| Konstanta | Výchozí hodnota | Poznámka |
|-----------|-----------------|----------|
| `START_PASS_CASH` | 150 | |
| `START_LAND_CASH` | 300 | |
| `START_LAND_HEAT_DOWN` | 10 | |
| `POLITICS_BRIBE_COST` | 100 | |
| `POLITICS_HEAT_DOWN` | 5 | |
| `BANK_LOAN_AMOUNT` | 800 | |
| `BANK_LOAN_HEAT_UP` | 5 | |
| `BANK_LOAN_ONCE_PER_VISIT` | true | |
| `EMERGENCY_SYSTEM_PENALTY` | 1.2 | **LOCKED** |
| `EMERGENCY_SYSTEM_HEAT_UP` | 10 | **LOCKED** |
| `EXCHANGE_OPS_CAP` | 5 | **LOCKED** |
| `BUYOUT_PRICE_MIN` | 1.0 × SharePrice | |
| `BUYOUT_PRICE_MAX` | 2.0 × SharePrice | **LOCKED** cap 200% |

---

## 4) Parametry firem (baseline pro prototyp)

| Tier | BaseSharePrice | Rent | FixedCF | OperatingCost |
|------|----------------|------|---------|---------------|
| Small | 100 | 100 | 20 | 10 |
| Mid | 200 | 200 | 40 | 20 |
| Strategic | 300 | 300 | 60 | 30 |

> [!WARNING]
> **Strategic extra risk (LOCKED):**
> Při nákupu jakéhokoli podílu ve Strategic: `Heat += 5`
> (Pro buyout to platí taky, protože to je nákup.)

---

## 5) Kolo (Round) — přesná sekvence

Každé kolo má fáze A–E. **Nic se nepřeskakuje.**

```mermaid
flowchart LR
    A[Fáze A: MAKRO] --> B[Fáze B: CASHFLOW & NÁKLADY]
    B --> C[Fáze C: ÚROKY]
    C --> D[Fáze D: TAHY HRÁČŮ]
    D --> E[Fáze E: ÚKLID]
```

### Fáze A — MAKRO (globální)

1. Otoč 1 kartu z MAKRO decku:
   - `InterestRate` (např. 2%–10%)
   - `EquityDriftStep` (např. -10..+15)
2. Nastav `BaseInterestRate = InterestRate`
3. Aplikuj drift na všechny firmy:
   - `BaseSharePrice = max(BaseMin, BaseSharePrice + EquityDriftStep)`
   - BaseMin může být placeholder (Small 80, Mid 160, Strategic 240)

> Drift mění valuaci (cenu), ne hotovost firmy.

### Fáze B — FIREMNÍ CASHFLOW & NÁKLADY

Pro každého hráče:

#### B1) FixedCF income

- Pokud `JailTurns > 0` → `CFIncome = 0` **(LOCKED)**
- Jinak pro každou firmu:
  - pokud `FreezeTurns > 0` → FixedCF se počítá jako 0
  - jinak: `CFIncome += floor(FixedCF * shares/10)`
- `Cash += CFIncome`

#### B2) Operating costs

- Pro každou firmu: `Cost += floor(OperatingCost * shares/10)`
- Hráč musí zaplatit Cost:
  - pokud `Cash >= Cost` → odečti
  - pokud ne → spusť **Platební nouzi** (sekce 9)

### Fáze C — ÚROKY

Pro každého hráče:

- `InterestDue = ceil(Debt * BaseInterestRate)`
- Zaplatí `InterestDue`, nebo platební nouze

### Fáze D — TAHY HRÁČŮ (po jednom)

#### D0) Vězení check

- Pokud `JailTurns > 0`:
  - hráč neprovádí tah (nehází, nehýbe se)
  - `JailTurns -= 1`
  - konec "tahu"

#### D1) Normální tah

1. Hoď 2d6 → `Move`
2. Pohyb o `Move` polí
3. **START průchod:**
   - pokud hráč překročí START (pole #1), dostane `START_PASS_CASH`
4. Dopadne na cílové pole → vyhodnoť efekt pole (sekce 6)
5. Konec tahu

### Fáze E — ÚKLID

- `Heat = clamp(Heat, 0, 100)`
- `Influence = clamp(Influence, 0, 10)`
- Sniž `FreezeTurns` u firem o 1, pokud >0
- Logni kolo (audit log)

---

## 6) Pole na desce — konkrétní mechaniky

### 6.1 START (pole #1)

| Událost | Efekt |
|---------|-------|
| Průchod (pass) | `Cash += START_PASS_CASH` |
| Dopad (land) | `Cash += START_LAND_CASH`, `Heat -= START_LAND_HEAT_DOWN` |

### 6.2 PODNIK (firma)

Když dopadneš na firmu:

**Step 1: Rent payment**
- Hráč musí zaplatit `Rent` (pokud ne → platební nouze)
- `CompanyAccount += Rent`
- Přepočti `SharePrice`

**Step 2: Cashback (LOCKED varianta B)**
- Pokud hráč vlastní `s` akcií (0..10):
  - `Cashback = floor(Rent * s / 10)`
  - `Cash += Cashback`
- Efektivní nájem = `Rent - Cashback`
- Cashback je okamžitý a je před dalšími akcemi

**Step 3: Buy / Buyout (volitelně)**
- Hráč může koupit podíly (viz sekce 7 a 8)
- Strategic: každý nákup podílu → `Heat += 5`

### 6.3 ŠEDÁ ZÓNA

Při dopadu si vybereš:

**A) Trade mezi hráči (LOCKED)**
- Trade je okamžitý settlement:
  - jen Cash a Shares (podíly)
  - žádné "sliby", žádné budoucí závazky
- Dluh (Debt) je nepřevoditelný

**B) Grey loan**
- `Cash += 500` (placeholder)
- `Debt += 500`
- `Heat += 15`

> Nouzové půjčky od hráčů při neschopnosti platit jsou výjimka (sekce 9), ale to je "emergency", ne trade.

### 6.4 BANKA

Při dopadu:
- hráč může vzít úvěr:
  - `Cash += BANK_LOAN_AMOUNT`
  - `Debt += BANK_LOAN_AMOUNT`
  - `Heat += BANK_LOAN_HEAT_UP`
- max 1× za návštěvu (flag na tah)

### 6.5 POLITIKA (úplatek)

Při dopadu:
- hráč může zaplatit `POLITICS_BRIBE_COST`:
  - pokud nemá → platební nouze
  - po zaplacení:
    - `Influence += 1`
    - `Heat -= POLITICS_HEAT_DOWN`
- pokud nezaplatí: nic

### 6.6 AUDIT

> [!CAUTION]
> Audit pole vždy spouští postih na **cílového hráče**, ne "toho kdo stojí na auditu".

**Targeting (LOCKED):**
- Cíl = hráč s nejvyšším Heat
- Pokud je shoda:
  - všichni tied hodí d6
  - kdo hodí méně, je cíl **(LOCKED)**

**Severity (placeholder podle typu pole):**

| Typ | Fine | HeatDown | Extra |
|-----|------|----------|-------|
| Audit L | 300 | 20 | — |
| Audit M | 500 | 25 | — |
| Audit H | 700 | reset na 20 | vězení trigger |

**Vězení trigger (doporučený default):**
- Audit H: pokud cíl měl `Heat > 70` v momentu targetingu → `JailTurns = 3`

**Fine settlement (LOCKED pořadí: cash → akcie → zbytek)**
- viz sekce 10

### 6.7 UDÁLOST

- Táhni 1 kartu z EVENT decku a aplikuj
- Doporučené typy eventů:
  - teleport na burzu
  - freeze CF firmám
  - Heat +/- (skandál / krytí)
  - zásah do CompanyAccount nebo StateAccount

### 6.8 SAFE

- Nic se neděje

### 6.9 VĚZENÍ (návštěva na desce)

- Je to jen "parking" pole. Samotné dopadnutí nic nedělá.
- Do vězení se dostaneš přes audit/event.

---

## 7) Burza — obchodování + dividendy + buyout

### 7.1 Exchange session

Exchange se spustí jen když hráč dopadne na BURZU.
Hráč má `EXCHANGE_OPS_CAP = 5` operací.

### 7.2 Co je "operace"

Za 1 operaci se počítá:
- **BUY** jedné firmy (libovolný počet akcií v jedné transakci)
- **SELL** jedné firmy (libovolný počet akcií v jedné transakci)
- **BUYOUT** offer (1 nabídka)
- **DIVIDEND** declaration (pro 1 firmu)

### 7.3 BUY/SELL

- **BUY:** hráč koupí akcie za aktuální `SharePrice` (musí být dostupný float, nebo buyout)
- **SELL:** hráč prodá akcie za `SharePrice` a zvýší si Cash
- Na burze může prodávat kdokoliv, ale aktivní je hráč na tahu

### 7.4 Dividendy (jen na burze, z účtu firmy)

Hráč může vyhlásit dividendu pro firmu:
1. zvolí částku `D`, kde `0 < D <= CompanyAccount`
2. `CompanyAccount -= D`
3. každý akcionář dostane: `Payout_i = floor(D * shares_i / 10)`
4. zbytek z rounding zůstane ve firmě:
   - `R = D - sum(Payout_i)`
   - `CompanyAccount += R`
5. přepočet `SharePrice`

> Dividendy nevytváří peníze. Přesouvají hotovost z účtu firmy hráčům.

---

## 8) Akcie: float, nákup na firmě, buyout

### 8.1 Float

```
Float = 10 - sum(shares všech hráčů)
```

### 8.2 Normální nákup

- Pokud `Float > 0`, může hráč koupit akcie z floatu za `SharePrice`
- Pokud `Float == 0`, normální nákup nejde → buyout

### 8.3 Buyout (PODNIK i BURZA)

> [!IMPORTANT]
> Buyout je veřejná výkupní nabídka. Je to "market mechanism", ne šedá zóna trade.

**Parametry nabídky:**
- Kupující zvolí:
  - firmu
  - počet akcií `k` (doporučeno 1–2)
  - cenu `OfferPrice`
- Cena musí splnit:
  - `SharePrice <= OfferPrice <= 2 * SharePrice` **(LOCKED)**

**Průběh (deterministický):**
1. Offer se vyhlásí
2. Ostatní hráči dostanou šanci prodat v pevném pořadí:
   - od hráče po levici kupujícího, po směru hodin, jedna smyčka
3. Každý hráč v pořadí může prodat 0 nebo 1 akcii
4. Za každou prodanou akcii:
   - kupující zaplatí `OfferPrice` prodejci
   - akcie se převede
   - `k -= 1`
5. Konec: `k == 0` nebo se dojde celý stůl nebo kupující už nemá cash

**Cash pravidlo (LOCKED):**
- Když kupující nemá cash na další akcii → buyout končí
- Během buyoutu nelze "přibrat půjčku"

---

## 9) Platební nouze — kdykoli nemáš na povinnou platbu

Spustí se, když hráč musí zaplatit (Rent, OperatingCost, InterestDue, Fine, atd.) a `Cash < Required`.

```mermaid
flowchart TD
    A[Cash < Required] --> B{Nouzová půjčka od hráčů?}
    B -->|Ano| C[Pokryto]
    B -->|Ne / Nestačí| D{Systémová půjčka}
    D --> E[Debt += ceil(Deficit * 1.2)]
    E --> F[Cash += Deficit, Heat += 10]
    F --> G{Stále problém?}
    G -->|Ano| H[Forced liquidation]
    G -->|Ne| C
```

### 9.1 Krok 1: Nouzová půjčka od hráčů (emergency)

- Hráč oznámí deficit `Deficit = Required - Cash`
- Ostatní mohou půjčit (i mimo šedou zónu, ale pouze v tomto emergency okně)
- Půjčka je standardizovaná:

```typescript
PlayerLoan = { 
  lenderId, 
  principal, 
  fee, 
  dueRound = currentRound + 2 
}
```

### 9.2 Krok 2: Nouzová systémová půjčka (LOCKED)

Použije se jen pokud hráči nepůjčí dost a hráč stále nemá na Required:

- `Debt += ceil(Deficit * 1.2)`
- `Cash += Deficit`
- `Heat += 10`
- okamžitě zaplatí Required

### 9.3 Krok 3: Forced liquidation

Pokud je pořád problém:
- systém automaticky prodává akcie hráče "na burze" za `SharePrice`:
  - prodává se od nejvyšší `SharePrice`
  - tie: vyšší `CompanyAccount`
  - tie: d6
- dokud se nepokryje Required nebo nejsou akcie

### 9.4 Nesplacení PlayerLoan (vymahatelnost)

V `dueRound`, pokud dlužník nesplatí `principal + fee`:
- `Heat += 10`
- automaticky se převede 1 nejdražší akcie dlužníka věřiteli
- pokud dlužník nemá akcie:
  - `Debt += principal + fee` (přepad do bankovního dluhu)

---

## 10) Pokuty a konfiskace (LOCKED: cash → akcie → dluh)

Když audit uloží Fine cílovému hráči:

### Krok 1: Cash first
- `PaidCash = min(Cash, Fine)`
- `Cash -= PaidCash`
- `StateAccount += PaidCash`
- `Remaining = Fine - PaidCash`

### Krok 2: Akcie (pokud Remaining > 0)
- zabavují se akcie oběti v pořadí nejvyšší `SharePrice`
- za každou zabavenou akcii:
  - `Remaining -= SharePrice`
  - akcie jde do floatu (odemyká trh)
- pokud Remaining klesne pod 0, přebytek se nevrací

### Krok 3: Dluh (pokud stále Remaining > 0)
- `Debt += Remaining`
- (volitelně tvrdší): `Heat += 10`

---

## 11) "Fake payment" (dobrovolný default)

Fake payment existuje a je to "cook" volba.

**LOCKED rámec:**
- Fake payment jde vyvolat jen v momentu povinné platby
- Když ho hráč vyvolá:
  - okamžitě `Heat += 15` (placeholder)
  - nouzová systémová půjčka má penalizaci **1.3** místo 1.2 (placeholder)
- pak běží standardní nouzová sekvence

---

## 12) Vězení (LOCKED)

Když hráč dostane `JailTurns = 3`:

**3 kola:**
- nehraje tah (nehází, nehýbe)
- nedostává FixedCF (`CFIncome = 0`)
- **ale:**
  - úroky běží
  - náklady běží
  - půjčky mezi hráči se vymáhají
  - forced liquidation funguje automaticky

> Akcie hráči rostou/padají normálně makrem, protože `BaseSharePrice` je globální.

---

## 13) Konec hry a skóre (LOCKED logika)

Hra trvá `TOTAL_ROUNDS = 8` (placeholder).

### Final scoring

```
NetWorth = Cash + Σ(shares × SharePrice) - Debt - (nesplacené PlayerLoans)
Score = NetWorth + Influence × 100
```

### Tie-break (v pořadí)
1. vyšší Influence
2. nižší Heat
3. vyšší Cash

> Majetek je očištěný o dluh.

---

## 14) Board layout (v1.0)

| # | Typ | Poznámka |
|---|-----|----------|
| 1 | START | |
| 2 | Small F1 | |
| 3 | Šedá zóna | |
| 4 | Politika | |
| 5 | Small F2 | |
| 6 | Audit L | |
| 7 | Mid F3 | |
| 8 | Událost | |
| 9 | Small F4 | |
| 10 | Banka | |
| 11 | Politika | |
| 12 | Mid F5 | |
| 13 | Šedá zóna | |
| 14 | Audit M | |
| 15 | Strategic F6 | |
| 16 | Událost | |
| 17 | Safe | |
| 18 | Politika | |
| 19 | Mid F7 | |
| 20 | Burza | |
| 21 | Vězení (návštěva) | |
| 22 | Šedá zóna | |
| 23 | Small F8 | |
| 24 | Politika | |
| 25 | Událost | |
| 26 | Mid F9 | |
| 27 | Audit H | |
| 28 | Strategic F10 | |
| 29 | Šedá zóna | |
| 30 | Safe | |
| 31 | Politika | |
| 32 | Small F11 | |
| 33 | Událost | |
| 34 | Audit M | |
| 35 | Mid F12 | |
| 36 | Burza | |
| 37 | Small F13 | |
| 38 | Šedá zóna | |
| 39 | Politika | |
| 40 | Audit H | |

---

## 15) Game-dev přesah: jak to postavit bez bolesti

### 15.1 Server-autorita (nutnost)

**Klient posílá jen "intent":**
- `rollDice`
- `chooseAction` (politicsPay, takeBankLoan, greyLoan, tradeOffer…)
- `exchangeOp` (buy, sell, buyout, dividend)
- `resolveEventChoice` (pokud karta dává volbu)

**Server:**
- drží jedinou pravdu o stavu
- validuje pravidla (cash, capy, vězení, fáze)
- generuje audit log

### 15.2 Doporučené datové modely

```typescript
interface GameState {
  round: number;
  phase: Phase;
  activePlayerId: string;
  macroCard: MacroCard;
  stateAccount: number;
  companies: CompanyState[];
  players: PlayerState[];
  decks: DeckState;
}

interface PlayerState {
  cash: number;
  debt: number;
  heat: number;
  influence: number;
  pos: number;
  jailTurns: number;
  portfolio: Map<CompanyId, number>;
  playerLoans: PlayerLoan[];
}

interface CompanyState {
  tier: 'Small' | 'Mid' | 'Strategic';
  basePrice: number;
  account: number;
  rent: number;
  fixedCF: number;
  opCost: number;
  freezeTurns: number;
}

interface DeckState {
  drawPile: Card[];
  discard: Card[];
}
```

### 15.3 Audit log (UX + debug)

Každá akce musí vracet "effects":
- kdo → co zaplatil → kam to šlo
- změny `CompanyAccount` / `BaseSharePrice` / `SharePrice`
- forced liquidation krok za krokem

> Bez toho bude online verze působit jako bugfest.

### 15.4 UX pravidlo: všechno důležité je veřejné

- ✅ Heat všech hráčů
- ✅ Influence všech hráčů
- ✅ SharePrice a CompanyAccount všech firem
- ✅ StateAccount
- ✅ Dluh hráčů (doporučeno)

---

## 16) Co ještě není "obsah", ale pravidla už to unesou

Mechanicky už to drží i bez nich (s placeholdery). Chybí doplnit obsahové balíčky:

| Balíček | Popis |
|---------|-------|
| **F1–F13 tabulka** | Jména + tier + parametry firem |
| **MAKRO deck** | Kombinace úrok + drift (min. 20 karet) |
| **EVENT deck** | Min. 25 karet, včetně teleport na burzu a freeze |

---

## Appendix A: Shrnutí LOCKED pravidel

| Pravidlo | Sekce |
|----------|-------|
| SharePrice vzorec | 2.3 |
| Emergency system penalty 1.2 | 3, 9.2 |
| Emergency system heat +10 | 3, 9.2 |
| Exchange ops cap = 5 | 3, 7.1 |
| Buyout price max 200% | 3, 8.3 |
| CFIncome = 0 při JailTurns > 0 | 5 (B1) |
| Cashback varianta B | 6.2 |
| Trade jen Cash + Shares | 6.3 |
| Audit targeting (highest Heat, d6 tiebreak) | 6.6 |
| Fine settlement: cash → akcie → dluh | 10 |
| Buyout cash pravidlo | 8.3 |
| Vězení mechanika | 12 |
| Scoring logika | 13 |
