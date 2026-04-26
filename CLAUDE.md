# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Dostihy & Daně: Šedá zóna** — a real-time, multiplayer, browser-based economic strategy board game (40-field board, 13 companies, share trading, audits, casino, IPOs). All player-facing strings, log messages, and game terminology are **Czech** — preserve Czech text when editing UI/log messages.

The locked game design is in `docs/GAME_RULES_V1.md`. Items marked **LOCKED** there (e.g. `SharePrice = BaseSharePrice + floor(CompanyAccount / 10)`, `EXCHANGE_OPS_CAP`, buyout caps) must not be changed without rewriting that doc.

## Workspace Layout

npm workspaces monorepo (Node `>=20`, ESM, TypeScript everywhere):

- `shared/` — `@dostihy-dane/shared`: types (`types.ts`), socket event names + payloads (`events.ts`), game constants and decks (`constants.ts`, `virtualCompanies.ts`), pure helpers (`utils.ts`). Imported by both server and client. **Must be built before the server** (`server` consumes the compiled `dist/`); `client` and `vitest` resolve the source via path alias.
- `server/` — `@dostihy-dane/server`: Express + Socket.IO authoritative game server. Entry `src/index.ts`; rules in `src/game/engine.ts` (~97 KB, the heart of the system); socket dispatch in `src/socket/handler.ts` (~85 KB); in-memory room/state storage in `src/socket/rooms.ts`. Mini-games (`blackjack.ts`, `slots.ts`) and seeded RNG (`rng.ts`) live alongside the engine. Tests: `src/game/__tests__/*.test.ts` (Vitest).
- `client/` — `@dostihy-dane/client`: React 18 + Vite + Three.js (`@react-three/fiber`, `drei`) + Zustand. Three screens (`Landing`, `Lobby`, `Game`) selected by `useGameStore().currentScreen`; all server traffic flows through the singleton in `src/socket.ts`.

## Commands

Run from the repo root unless noted.

```bash
# First-time install across all workspaces
npm run install:all

# Dev (server on :3001, Vite client on :5173 with /socket.io proxy)
npm run dev               # both concurrently
npm run dev:server        # tsx watch
npm run dev:client        # vite

# Build (order matters: shared → server → client)
npm run build

# Lint / format the whole tree
npm run lint
npm run format

# Tests (server only — client has no tests)
npm test                          # vitest run
cd server && npm run test:watch   # vitest watch mode
cd server && npx vitest run src/game/__tests__/economy.test.ts   # single file
cd server && npx vitest run -t "rent"                            # by test name
```

Docker: `docker-compose up` builds `Dockerfile.server` + `Dockerfile.client` (nginx fronts the SPA, server on 3001).

## Architecture

### Authoritative server, thin client

The server owns the entire `GameState` (defined in `shared/src/types.ts`). Clients send actions via Socket.IO C2S events; the server mutates `GameState` and broadcasts the full updated state via `S2C_EVENTS.GAME_STATE`. Clients render from that state — never compute game logic locally. Event names are constants in `shared/src/events.ts` (`C2S_EVENTS`, `S2C_EVENTS`); add new events there before using them.

### State storage (in-memory, ephemeral)

`server/src/socket/rooms.ts` keeps three `Map`s: `rooms` (roomCode → GameState), `playerTokens` (token → {roomCode, playerId}), `rngInstances` (roomCode → SeededRNG). The `data/` folder and `sql.js` dependency exist but **state is currently in-memory only** — restarting the server drops every game. Reconnect works within a process via tokens stored in `localStorage` on the client (`dostihy_token`, `dostihy_playerId`, `dostihy_roomCode`).

### Determinism

Every room has a seeded RNG (`server/src/game/rng.ts`, `seedrandom`). All shuffles, dice, card draws, and audit targeting must go through the room's `SeededRNG` so games are reproducible from the seed. Decks are stored per-room in module-level `Map`s inside `engine.ts` and cleaned via `cleanupRoomDecks(roomCode)` when a room is deleted.

### Game loop (round phases)

`RoundPhase` cycles `MACRO → ECONOMY → INTEREST → TURNS → CLEANUP`. The engine drives each phase's effects (draw macro card and apply equity drift, run company CF income/cost, charge interest on debt, then iterate `turnOrder`). `currentPlayerIndex` plus `turnOrder` (player IDs) determine whose turn it is — never use array order of `players`.

### Field-effect dispatch

When a player lands on a field, `handler.ts` reads `BOARD_FIELDS[position-1].type` (`COMPANY_*`, `BANK`, `EXCHANGE`, `EVENT`, `AUDIT_*`, `GRAY_ZONE`, `POLITICS`, `SAFE`, `JAIL_VISIT`, `START`) and routes to the matching engine routine. Several short-lived per-turn flags on `GameState` gate UI affordances: `landedCompanyId`, `isExchangeVisit`, `isBankVisit`, `bankLoanTaken`, `canBribe`, `teleportUsedThisTurn`, `isCasinoVisit`, `currentEventCard`. Reset these in `CLEANUP` / `endTurn` — leaking them between turns is a common bug source.

### Sub-state machines

These nullable fields on `GameState` represent modal flows that block normal turn progression until resolved: `buyoutState`, `auditState`, `paymentCrisisState`, `ipoState`, `blackjackState`, `slotsState`. Each has its own C2S events (`BUYOUT_RESPOND`, `BLACKJACK_HIT`/`STAND`, `IPO_BID`, etc.). When adding a new modal flow, follow this pattern and remember to clear it on completion and on player disconnect.

### Logging is part of game state

`GameState.logs: LogEntry[]` and `GameState.financialHistory: FinancialRecord[]` are visible to all clients. Use `engine.addLog(game, type, playerId, message, details)` and `engine.addFinancialLog(...)` — these are how the UI shows what happened. `LogEntryType` is a closed union in `shared/src/types.ts`; add new types there.

### Money invariants

From the rules doc: `Cash`, `Debt`, `grayDebt` never go negative; `Heat` is clamped 0..100 (`clampHeat`); `Influence` clamped 0..10 (`clampInfluence`); per-company shares across all players ≤ `totalShares` (default 100). When a payment cannot be met, route through `paymentCrisisState` (offer player loans → emergency loan at 1.2× → forced liquidation) rather than allowing negative balances.

### Client state

Zustand store in `client/src/store/gameStore.ts` is the single source of truth on the client. `setGame()` replaces the whole `GameState` from S2C; UI reads via selectors (`useCurrentPlayer`, `useIsMyTurn`, `useCurrentTurnPlayer`). The store also persists `playerId`/`token`/`roomCode` to `localStorage` for reconnect. `Game.tsx` is a single 100KB+ component containing all in-game UI — when adding game UI, look there first before creating new files.

### Path aliasing for `shared`

`client/vite.config.ts` and `server/vitest.config.ts` both alias `@dostihy-dane/shared` → `../shared/src` (the source) so dev and tests skip the build step. The server's runtime `tsc` build resolves `@dostihy-dane/shared` to `../shared/dist` via the `file:../shared` workspace dep — that is why `npm run build:shared` must run first. If you add a new export to `shared`, re-export it from `shared/src/index.ts`.

## Conventions

- `cors: { origin: '*' }` and `host: true` are intentional — the project is designed to run over Hamachi/LAN for play sessions, not public deployment.
- The `data/` and `dist/` directories, plus `*.log` and `test_output.*` files in workspace roots, are run artifacts. Don't commit them; don't read them as source.
- Czech identifiers appear in some constant data (company names, event card titles). Treat them as data, not code — don't "fix" them to English.
