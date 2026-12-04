"use client";

import { useEffect, useRef, useState, useCallback } from "react";

const SIZE = 16;
const TICK_MS = 120;
const SECRET = "snake";

type Point = { x: number; y: number };
type Dir = { x: number; y: number };

function randomFood(snake: Point[]): Point {
  while (true) {
    const p = {
      x: Math.floor(Math.random() * SIZE),
      y: Math.floor(Math.random() * SIZE),
    };
    if (!snake.some((s) => s.x === p.x && s.y === p.y)) return p;
  }
}

function freshGame() {
  const snake = [
    { x: 8, y: 8 },
    { x: 7, y: 8 },
    { x: 6, y: 8 },
  ];
  return { snake, food: randomFood(snake), dir: { x: 1, y: 0 } as Dir };
}

export default function SnakeGame() {
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState(freshGame);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);
  const [best, setBest] = useState(0);
  const typed = useRef("");
  const nextDir = useRef<Dir | null>(null);

  // Listen for the secret word anywhere on the page, except inside text boxes
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (open) {
        if (e.key === "Escape") setOpen(false);
        return;
      }
      if (inField || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1) return;

      typed.current = (typed.current + e.key.toLowerCase()).slice(-SECRET.length);
      if (typed.current === SECRET) {
        typed.current = "";
        setGame(freshGame());
        setScore(0);
        setOver(false);
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const turn = useCallback((dx: number, dy: number) => {
    setGame((g) => {
      // Stop the snake turning straight back into itself
      if (g.dir.x + dx === 0 && g.dir.y + dy === 0) return g;
      nextDir.current = { x: dx, y: dy };
      return g;
    });
  }, []);

  // Arrow keys while the game is open
  useEffect(() => {
    if (!open) return;
    function onArrow(e: KeyboardEvent) {
      const map: Record<string, [number, number]> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      };
      const d = map[e.key];
      if (d) {
        e.preventDefault();
        turn(d[0], d[1]);
      }
    }
    window.addEventListener("keydown", onArrow);
    return () => window.removeEventListener("keydown", onArrow);
  }, [open, turn]);

  // The game loop
  useEffect(() => {
    if (!open || over) return;
    const id = setInterval(() => {
      setGame((g) => {
        const dir = nextDir.current ?? g.dir;
        nextDir.current = null;

        const head = {
          x: g.snake[0].x + dir.x,
          y: g.snake[0].y + dir.y,
        };

        const hitWall =
          head.x < 0 || head.y < 0 || head.x >= SIZE || head.y >= SIZE;
        const hitSelf = g.snake.some((s) => s.x === head.x && s.y === head.y);

        if (hitWall || hitSelf) {
          setOver(true);
          return g;
        }

        const ate = head.x === g.food.x && head.y === g.food.y;
        const snake = [head, ...g.snake];
        if (!ate) snake.pop();

        if (ate) {
          setScore((s) => {
            const next = s + 1;
            setBest((b) => Math.max(b, next));
            return next;
          });
        }

        return {
          snake,
          food: ate ? randomFood(snake) : g.food,
          dir,
        };
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [open, over]);

  if (!open) return null;

  const cells = Array.from({ length: SIZE * SIZE }, (_, i) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    const isHead = game.snake[0].x === x && game.snake[0].y === y;
    const isBody = game.snake.some((s) => s.x === x && s.y === y);
    const isFood = game.food.x === x && game.food.y === y;
    return (
      <div
        key={i}
        className={`aspect-square rounded-[3px] ${
          isHead
            ? "bg-[#d97757]"
            : isBody
            ? "bg-[#d97757]/60"
            : isFood
            ? "bg-[#4f86ff]"
            : "bg-white/5"
        }`}
      />
    );
  });

  const pad = (dx: number, dy: number, label: string) => (
    <button
      type="button"
      onClick={() => turn(dx, dy)}
      className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/10 bg-[#30302e] text-lg transition hover:bg-white/10"
      aria-label={label}
    >
      {label}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-white/10 bg-[#1f1e1d] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex w-full items-center justify-between">
          <p className="font-semibold">🐍 Snake</p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[#9b9a95] hover:text-white"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="flex w-full justify-between text-sm text-[#c2c0b6]">
          <span>Score: {score}</span>
          <span>Best: {best}</span>
        </div>

        <div
          className="grid w-full gap-[2px] rounded-lg bg-black/40 p-2"
          style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}
        >
          {cells}
        </div>

        {over ? (
          <div className="flex flex-col items-center gap-2">
            <p className="text-sm text-[#e8a085]">Game over</p>
            <button
              type="button"
              onClick={() => {
                setGame(freshGame());
                setScore(0);
                setOver(false);
              }}
              className="btn-primary"
            >
              Play again
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted">Arrow keys or the buttons below</p>
        )}

        <div className="grid grid-cols-3 gap-2 sm:hidden">
          <span />
          {pad(0, -1, "▲")}
          <span />
          {pad(-1, 0, "◀")}
          {pad(0, 1, "▼")}
          {pad(1, 0, "▶")}
        </div>
        <div className="hidden grid-cols-3 gap-2 sm:grid">
          <span />
          {pad(0, -1, "▲")}
          <span />
          {pad(-1, 0, "◀")}
          {pad(0, 1, "▼")}
          {pad(1, 0, "▶")}
        </div>
      </div>
    </div>
  );
}
