const COLS = 10;
const ROWS = 20;
const CELL = 32;
const DAS = 160;
const ARR = 40;
const LOCK_DELAY = 500;
const BEST_KEY = "tetris-demo-best";

const COLORS = {
  I: "#3fd0d8",
  O: "#f2c14e",
  T: "#c07adf",
  S: "#73d67a",
  Z: "#ef5d5d",
  J: "#5d8ef0",
  L: "#f08a3c",
};

const SHAPES = {
  I: [
    [-1, 0],
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  O: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  T: [
    [-1, 0],
    [0, 0],
    [1, 0],
    [0, -1],
  ],
  S: [
    [0, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
  ],
  Z: [
    [-1, -1],
    [0, -1],
    [0, 0],
    [1, 0],
  ],
  J: [
    [-1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  L: [
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
};

const KICKS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-2, 0],
  [2, 0],
  [-1, -1],
  [1, -1],
  [0, 1],
];

const LINE_SCORE = [0, 100, 300, 500, 800];
const LINE_NAME = ["", "SINGLE", "DOUBLE", "TRIPLE", "TETRIS"];

const boardCanvas = document.getElementById("board");
const holdCanvas = document.getElementById("hold");
const nextCanvas = document.getElementById("next");
const boardCtx = boardCanvas.getContext("2d");
const holdCtx = holdCanvas.getContext("2d");
const nextCtx = nextCanvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const linesEl = document.getElementById("lines");
const levelEl = document.getElementById("level");
const bannerEl = document.getElementById("banner");
const overlayEl = document.getElementById("overlay");
const overlayKicker = document.getElementById("overlay-kicker");
const overlayTitle = document.getElementById("overlay-title");
const overlayBody = document.getElementById("overlay-body");
const startBtn = document.getElementById("start");

function rotateCell(x, y, dir) {
  return dir > 0 ? [-y, x] : [y, -x];
}

function gravityMs(level) {
  return Math.max(80, Math.round(1000 * Math.pow(0.82, level - 1)));
}

class Game {
  constructor() {
    this.best = Number(localStorage.getItem(BEST_KEY) || 0);
    this.reset();
    this.mode = "ready";
    this.message = "";
    this.messageTimer = 0;
  }

  reset() {
    this.board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.queue = [];
    this.bag = [];
    this.held = null;
    this.holdUsed = false;
    this.current = null;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = 0;
    this.dropMs = 0;
    this.lockMs = 0;
    this.locking = false;
    this.lockResets = 0;
    this.clearRows = [];
    this.clearMs = 0;
    this.fillQueue();
  }

  fillBag() {
    const types = Object.keys(SHAPES);
    for (let i = types.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    this.bag.push(...types);
  }

  pull() {
    if (this.bag.length === 0) this.fillBag();
    return this.bag.shift();
  }

  fillQueue() {
    while (this.queue.length < 5) this.queue.push(this.pull());
  }

  spawn(type = this.queue.shift()) {
    this.fillQueue();
    const piece = { type, x: 4, y: 1, cells: SHAPES[type].map((cell) => [...cell]) };
    this.current = piece;
    this.holdUsed = false;
    this.locking = false;
    this.lockMs = 0;
    this.lockResets = 0;
    this.dropMs = 0;
    if (this.collides(piece.cells, piece.x, piece.y)) {
      this.finish();
    }
  }

  cellsAt(cells, x, y) {
    return cells.map(([cx, cy]) => [x + cx, y + cy]);
  }

  collides(cells, x, y) {
    return this.cellsAt(cells, x, y).some(([px, py]) => {
      if (px < 0 || px >= COLS || py >= ROWS) return true;
      if (py < 0) return false;
      return this.board[py][px] !== null;
    });
  }

  move(dx, dy) {
    const piece = this.current;
    if (!piece) return false;
    if (this.collides(piece.cells, piece.x + dx, piece.y + dy)) return false;
    piece.x += dx;
    piece.y += dy;
    this.afterMotion(dy > 0);
    return true;
  }

  afterMotion(movedDown) {
    if (!this.current) return;
    const grounded = this.collides(this.current.cells, this.current.x, this.current.y + 1);
    if (!grounded) {
      this.locking = false;
      this.lockMs = 0;
      this.lockResets = 0;
      return;
    }
    if (!this.locking) {
      this.locking = true;
      this.lockMs = 0;
    }
    if (!movedDown && this.lockResets < 15) {
      this.lockMs = 0;
      this.lockResets += 1;
    }
  }

  rotate(dir) {
    const piece = this.current;
    if (!piece || piece.type === "O") return false;
    const turned = piece.cells.map(([x, y]) => rotateCell(x, y, dir));
    for (const [kx, ky] of KICKS) {
      if (!this.collides(turned, piece.x + kx, piece.y + ky)) {
        piece.cells = turned;
        piece.x += kx;
        piece.y += ky;
        this.afterMotion(false);
        return true;
      }
    }
    return false;
  }

  hold() {
    if (!this.current || this.holdUsed) return;
    const type = this.current.type;
    this.holdUsed = true;
    if (this.held) {
      const next = this.held;
      this.held = type;
      this.spawn(next);
      this.holdUsed = true;
    } else {
      this.held = type;
      this.spawn();
      this.holdUsed = true;
    }
  }

  hardDrop() {
    if (!this.current) return;
    let distance = 0;
    while (this.move(0, 1)) distance += 1;
    this.score += distance * 2;
    this.lock();
  }

  ghostY() {
    const piece = this.current;
    if (!piece) return 0;
    let y = piece.y;
    while (!this.collides(piece.cells, piece.x, y + 1)) y += 1;
    return y;
  }

  lock() {
    const piece = this.current;
    if (!piece) return;
    for (const [x, y] of this.cellsAt(piece.cells, piece.x, piece.y)) {
      if (y < 0) {
        this.finish();
        return;
      }
      this.board[y][x] = piece.type;
    }
    const rows = [];
    for (let y = 0; y < ROWS; y += 1) {
      if (this.board[y].every((cell) => cell)) rows.push(y);
    }
    this.current = null;
    this.locking = false;
    if (rows.length) {
      this.clearRows = rows;
      this.clearMs = 0;
      this.mode = "clearing";
      return;
    }
    this.combo = 0;
    this.spawn();
  }

  finishClear() {
    const clearing = new Set(this.clearRows);
    const count = clearing.size;
    this.board = this.board.filter((_, y) => !clearing.has(y));
    while (this.board.length < ROWS) this.board.unshift(Array(COLS).fill(null));
    this.combo += 1;
    let gained = LINE_SCORE[count] * this.level;
    if (this.combo > 1) gained += 50 * (this.combo - 1) * this.level;
    this.score += gained;
    this.lines += count;
    this.level = Math.floor(this.lines / 10) + 1;
    this.message = this.combo > 1 ? `${LINE_NAME[count]}  COMBO ${this.combo}` : LINE_NAME[count];
    this.messageTimer = 900;
    this.clearRows = [];
    this.mode = "playing";
    this.spawn();
  }

  finish() {
    this.mode = "over";
    this.current = null;
    if (this.score > this.best) {
      this.best = this.score;
      localStorage.setItem(BEST_KEY, String(this.best));
    }
  }

  tick(dt, input) {
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.message = "";
    }
    if (this.mode === "clearing") {
      this.clearMs += dt;
      if (this.clearMs >= 180) this.finishClear();
      return;
    }
    if (this.mode !== "playing" || !this.current) return;

    if (input.rotateCW) this.rotate(1);
    if (input.rotateCCW) this.rotate(-1);
    if (input.hold) this.hold();
    if (input.hard) this.hardDrop();
    if (this.mode !== "playing" || !this.current) return;

    this.applyShift(dt, input);

    const interval = input.soft ? 45 : gravityMs(this.level);
    this.dropMs += dt;
    if (this.dropMs >= interval) {
      this.dropMs = 0;
      if (this.move(0, 1)) {
        if (input.soft) this.score += 1;
      } else {
        this.locking = true;
      }
    }

    if (this.locking) {
      this.lockMs += dt;
      if (this.lockMs >= LOCK_DELAY) this.lock();
    }
  }

  applyShift(dt, input) {
    const dir = input.shift;
    if (!dir) {
      input.dasTimer = 0;
      input.arrTimer = 0;
      input.dasReady = false;
      input.shifted = false;
      return;
    }
    if (!input.shifted) {
      this.move(dir, 0);
      input.shifted = true;
      input.dasTimer = 0;
      input.dasReady = false;
      return;
    }
    if (!input.dasReady) {
      input.dasTimer += dt;
      if (input.dasTimer >= DAS) {
        input.dasReady = true;
        input.arrTimer = ARR;
      }
      return;
    }
    input.arrTimer += dt;
    while (input.arrTimer >= ARR) {
      input.arrTimer -= ARR;
      if (!this.move(dir, 0)) break;
    }
  }
}

const game = new Game();
const keys = new Set();
const edge = { rotateCW: false, rotateCCW: false, hold: false, hard: false };
let shiftDir = 0;
const shiftState = { shift: 0, dasTimer: 0, arrTimer: 0, dasReady: false, shifted: false };
let last = performance.now();

function showOverlay(kicker, title, body, button) {
  overlayKicker.textContent = kicker;
  overlayTitle.textContent = title;
  overlayBody.textContent = body;
  startBtn.textContent = button;
  overlayEl.classList.remove("hidden");
}

function hideOverlay() {
  overlayEl.classList.add("hidden");
}

function startGame() {
  game.reset();
  game.mode = "playing";
  game.spawn();
  hideOverlay();
}

function togglePause() {
  if (game.mode === "playing") {
    game.mode = "paused";
    showOverlay("paused", "一時停止", "P または Enter で再開", "再開");
  } else if (game.mode === "paused") {
    game.mode = "playing";
    hideOverlay();
  }
}

function pressAction(action) {
  if (game.mode === "ready" || game.mode === "over") {
    startGame();
    return;
  }
  if (action === "left") setShift(-1);
  if (action === "right") setShift(1);
  if (action === "cw") edge.rotateCW = true;
  if (action === "ccw") edge.rotateCCW = true;
  if (action === "hold") edge.hold = true;
  if (action === "soft") keys.add("soft");
  if (action === "hard") edge.hard = true;
}

function releaseAction(action) {
  if (action === "left" && shiftDir === -1) setShift(0);
  if (action === "right" && shiftDir === 1) setShift(0);
  if (action === "soft") keys.delete("soft");
}

function setShift(dir) {
  if (shiftDir !== dir) {
    shiftState.shifted = false;
    shiftState.dasReady = false;
    shiftState.dasTimer = 0;
  }
  shiftDir = dir;
  shiftState.shift = dir;
}

function onKeyDown(event) {
  const key = event.key;
  if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " ", "Spacebar"].includes(key)) {
    event.preventDefault();
  }
  if (event.repeat) return;

  if (key === "Enter") {
    if (game.mode === "ready" || game.mode === "over") startGame();
    else if (game.mode === "paused") togglePause();
    return;
  }
  if (key === "p" || key === "P" || key === "Escape") {
    if (game.mode === "playing" || game.mode === "paused") togglePause();
    return;
  }
  if (game.mode !== "playing") return;

  if (key === "ArrowLeft") setShift(-1);
  else if (key === "ArrowRight") setShift(1);
  else if (key === "ArrowDown") keys.add("soft");
  else if (key === "ArrowUp" || key === "x" || key === "X") edge.rotateCW = true;
  else if (key === "z" || key === "Z") edge.rotateCCW = true;
  else if (key === "c" || key === "C" || key === "Shift") edge.hold = true;
  else if (key === " ") edge.hard = true;
}

function onKeyUp(event) {
  if (event.key === "ArrowLeft" && shiftDir === -1) setShift(keys.has("ArrowRight") ? 1 : 0);
  if (event.key === "ArrowRight" && shiftDir === 1) setShift(keys.has("ArrowLeft") ? -1 : 0);
  keys.delete(event.key);
  if (event.key === "ArrowDown") keys.delete("soft");
}

document.addEventListener("keydown", (event) => {
  keys.add(event.key);
  onKeyDown(event);
});
document.addEventListener("keyup", onKeyUp);
startBtn.addEventListener("click", () => {
  if (game.mode === "paused") togglePause();
  else startGame();
});
boardCanvas.addEventListener("pointerdown", () => {
  if (game.mode === "ready" || game.mode === "over") startGame();
});

document.querySelectorAll(".pad button").forEach((button) => {
  const action = button.dataset.action;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    pressAction(action);
  });
  button.addEventListener("pointerup", () => releaseAction(action));
  button.addEventListener("pointerleave", () => releaseAction(action));
});

function drawCell(ctx, x, y, color, size, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(x + 2, y + 2, size - 4, 4);
  ctx.globalAlpha = 1;
}

function drawMatrix(ctx, type, originX, originY, size) {
  const cells = SHAPES[type];
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const width = (maxX - minX + 1) * size;
  const height = (Math.max(...ys) - minY + 1) * size;
  const left = originX + (ctx.canvas.width - width) / 2 - minX * size;
  const top = originY + (size * 3 - height) / 2 - minY * size;
  cells.forEach(([x, y]) => {
    drawCell(ctx, left + x * size, top + y * size, COLORS[type], size);
  });
}

function render() {
  boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
  boardCtx.fillStyle = "#0c100c";
  boardCtx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);
  boardCtx.strokeStyle = "rgba(214,255,74,0.08)";
  for (let x = 0; x <= COLS; x += 1) {
    boardCtx.beginPath();
    boardCtx.moveTo(x * CELL + 0.5, 0);
    boardCtx.lineTo(x * CELL + 0.5, ROWS * CELL);
    boardCtx.stroke();
  }
  for (let y = 0; y <= ROWS; y += 1) {
    boardCtx.beginPath();
    boardCtx.moveTo(0, y * CELL + 0.5);
    boardCtx.lineTo(COLS * CELL, y * CELL + 0.5);
    boardCtx.stroke();
  }

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const type = game.board[y][x];
      if (!type) continue;
      const flashing = game.clearRows.includes(y);
      drawCell(boardCtx, x * CELL, y * CELL, flashing ? "#f4ffe0" : COLORS[type], CELL);
    }
  }

  if (game.current && game.mode !== "over") {
    const ghost = game.ghostY();
    game.cellsAt(game.current.cells, game.current.x, ghost).forEach(([x, y]) => {
      if (y < 0) return;
      boardCtx.strokeStyle = COLORS[game.current.type];
      boardCtx.globalAlpha = 0.7;
      boardCtx.strokeRect(x * CELL + 3.5, y * CELL + 3.5, CELL - 7, CELL - 7);
      boardCtx.globalAlpha = 1;
    });
    game.cellsAt(game.current.cells, game.current.x, game.current.y).forEach(([x, y]) => {
      if (y < 0) return;
      drawCell(boardCtx, x * CELL, y * CELL, COLORS[game.current.type], CELL);
    });
  }

  holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
  if (game.held) drawMatrix(holdCtx, game.held, 0, 8, 24);

  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  game.queue.forEach((type, index) => drawMatrix(nextCtx, type, 0, index * 72, 22));

  scoreEl.textContent = game.score.toLocaleString("ja-JP");
  bestEl.textContent = game.best.toLocaleString("ja-JP");
  linesEl.textContent = String(game.lines);
  levelEl.textContent = String(game.level);
  bannerEl.textContent = game.message;

  if (game.mode === "ready") {
    showOverlay("ready", "テトリス", "Enter かクリックで開始", "スタート");
  } else if (game.mode === "over") {
    showOverlay("game over", "ゲームオーバー", `スコア ${game.score.toLocaleString("ja-JP")}`, "もう一度");
  }
}

function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  const input = {
    ...shiftState,
    soft: keys.has("soft") || keys.has("ArrowDown"),
    rotateCW: edge.rotateCW,
    rotateCCW: edge.rotateCCW,
    hold: edge.hold,
    hard: edge.hard,
  };
  edge.rotateCW = false;
  edge.rotateCCW = false;
  edge.hold = false;
  edge.hard = false;
  game.tick(dt, input);
  shiftState.dasTimer = input.dasTimer;
  shiftState.arrTimer = input.arrTimer;
  shiftState.dasReady = input.dasReady;
  shiftState.shifted = input.shifted;
  render();
  requestAnimationFrame(frame);
}

bestEl.textContent = game.best.toLocaleString("ja-JP");
showOverlay("ready", "テトリス", "Enter かクリックで開始", "スタート");
requestAnimationFrame(frame);
