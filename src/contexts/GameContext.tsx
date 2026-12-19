import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { DEFAULT_GAME, isGameId, type GameId } from '../lib/games';

const GAME_STORAGE_KEY = 'arena_selected_game';

function readStoredGame(): GameId {
  if (typeof window === 'undefined') return DEFAULT_GAME;
  try {
    const raw = window.localStorage.getItem(GAME_STORAGE_KEY);
    if (isGameId(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_GAME;
}

interface GameContextValue {
  selectedGame: GameId;
  setSelectedGame: (game: GameId) => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [selectedGame, setSelectedGameState] = useState<GameId>(() => readStoredGame());

  const setSelectedGame = useCallback((next: GameId) => {
    setSelectedGameState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GAME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  return (
    <GameContext.Provider value={{ selectedGame, setSelectedGame }}>
      {children}
    </GameContext.Provider>
  );
}

export function useSelectedGame() {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error('useSelectedGame must be used inside GameProvider');
  }
  return ctx;
}
