// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Main App Component
// ============================================


import { useGameStore } from './store/gameStore';
import Landing from './pages/Landing';
import Lobby from './pages/Lobby';
import Game from './pages/Game';

function App() {
    const { currentScreen } = useGameStore();

    return (
        <div className="app">
            {currentScreen === 'landing' && <Landing />}
            {currentScreen === 'lobby' && <Lobby />}
            {currentScreen === 'game' && <Game />}
        </div>
    );
}

export default App;
