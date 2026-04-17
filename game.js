const canvas = document.querySelector("#gameCanvas");
const ctx = canvas.getContext("2d");

const scoreValue = document.querySelector("#scoreValue");
const bestValue = document.querySelector("#bestValue");
const lengthValue = document.querySelector("#lengthValue");
const speedValue = document.querySelector("#speedValue");
const statusPill = document.querySelector("#statusPill");
const boardMessage = document.querySelector("#boardMessage");
const startButton = document.querySelector("#startButton");
const pauseButton = document.querySelector("#pauseButton");
const soundButton = document.querySelector("#soundButton");
const missionText = document.querySelector("#missionText");

const GRID_SIZE = 20;
const CELL_SIZE = canvas.width / GRID_SIZE;
const START_LENGTH = 5;
const DIRECTIONS = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 }
};

const assetPaths = {
  burger: "./assets/burger.svg",
  fries: "./assets/fries.svg",
  superFood: "./assets/super-food.svg"
};

const assets = Object.fromEntries(
  Object.entries(assetPaths).map(([key, src]) => {
    const image = new Image();
    image.src = src;
    return [key, image];
  })
);

let snake = [];
let direction = { x: 1, y: 0 };
let queuedDirection = { x: 1, y: 0 };
let normalFoods = [];
let superFood = null;
let particles = [];
let score = 0;
let best = Number(localStorage.getItem("snakeSnackBest") || 0);
let state = "ready";
let lastTick = 0;
let tickMs = 135;
let wrapFlash = 0;
let snackMood = "悠閒";
let audioContext = null;
let masterGain = null;
let musicGain = null;
let sfxGain = null;
let musicTimer = null;
let musicStep = 0;
let soundEnabled = localStorage.getItem("snakeSnackSound") !== "off";

bestValue.textContent = best;
updateSoundButton();
resetGame(false);
requestAnimationFrame(gameLoop);

function resetGame(shouldStart) {
  const center = Math.floor(GRID_SIZE / 2);
  snake = Array.from({ length: START_LENGTH }, (_, index) => ({
    x: center - index,
    y: center
  }));
  direction = { x: 1, y: 0 };
  queuedDirection = { x: 1, y: 0 };
  normalFoods = [];
  particles = [];
  score = 0;
  tickMs = 135;
  wrapFlash = 0;
  snackMood = "悠閒";

  normalFoods.push(createFood("burger"));
  normalFoods.push(createFood("fries"));
  superFood = createSuperFood();
  state = shouldStart ? "running" : "ready";
  lastTick = 0;
  if (shouldStart) {
    unlockAudio();
    playSound("start");
    startMusic();
  } else {
    stopMusic();
  }
  updateUi();
}

function gameLoop(timestamp) {
  if (state === "running" && timestamp - lastTick > tickMs) {
    stepGame();
    lastTick = timestamp;
  }

  updateParticles();
  drawGame();
  requestAnimationFrame(gameLoop);
}

function stepGame() {
  direction = queuedDirection;

  const oldTail = snake[snake.length - 1];
  const oldBeforeTail = snake[snake.length - 2] || oldTail;
  const rawHead = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };
  const newHead = {
    x: wrapCoordinate(rawHead.x),
    y: wrapCoordinate(rawHead.y)
  };
  const didWrap = rawHead.x !== newHead.x || rawHead.y !== newHead.y;
  const normalFoodIndex = normalFoods.findIndex((food) => sameCell(food, newHead));
  const ateSuperFood = sameCell(superFood, newHead);
  const growthAmount = ateSuperFood ? 2 : normalFoodIndex !== -1 ? 1 : 0;
  const bodyToCheck = growthAmount > 0 ? snake : snake.slice(0, -1);

  if (bodyToCheck.some((cell) => sameCell(cell, newHead))) {
    endGame();
    return;
  }

  snake.unshift(newHead);
  snake.pop();

  if (normalFoodIndex !== -1) {
    score += 10;
    playSound("bite");
    addParticles(newHead, "#e83434", 12);
    normalFoods[normalFoodIndex] = createFood(randomNormalFoodType());
  }

  if (ateSuperFood) {
    score += 30;
    playSound("super");
    addParticles(newHead, "#ffd84d", 24);
    superFood = createSuperFood();
  }

  if (growthAmount > 0) {
    appendTailSegments(growthAmount, oldTail, oldBeforeTail);
  }

  if (didWrap) {
    wrapFlash = 10;
    playSound("wrap");
    addParticles(newHead, "#4fb7e8", 16);
  }

  updateDifficulty();
  updateUi();
}

function appendTailSegments(count, tail, beforeTail) {
  const vector = tailVector(tail, beforeTail);
  let nextTail = { ...tail };

  for (let index = 0; index < count; index += 1) {
    snake.push(nextTail);
    nextTail = {
      x: wrapCoordinate(nextTail.x + vector.x),
      y: wrapCoordinate(nextTail.y + vector.y)
    };
  }
}

function tailVector(tail, beforeTail) {
  if (tail.x !== beforeTail.x) {
    const rightDistance = (tail.x - beforeTail.x + GRID_SIZE) % GRID_SIZE;
    return { x: rightDistance === 1 ? 1 : -1, y: 0 };
  }

  if (tail.y !== beforeTail.y) {
    const downDistance = (tail.y - beforeTail.y + GRID_SIZE) % GRID_SIZE;
    return { x: 0, y: downDistance === 1 ? 1 : -1 };
  }

  return { x: -direction.x, y: -direction.y };
}

function endGame() {
  state = "gameover";
  best = Math.max(best, score);
  localStorage.setItem("snakeSnackBest", String(best));
  stopMusic();
  playSound("gameover");
  addParticles(snake[0], "#2f8f46", 26);
  updateUi();
}

function updateDifficulty() {
  const level = Math.floor(score / 60);
  tickMs = Math.max(72, 135 - level * 8);

  if (tickMs <= 82) {
    snackMood = "火箭";
  } else if (tickMs <= 105) {
    snackMood = "快速";
  } else {
    snackMood = "悠閒";
  }
}

function createFood(type) {
  return {
    ...randomEmptyCell(),
    type
  };
}

function createSuperFood() {
  return {
    ...randomEmptyCell(),
    type: "superFood"
  };
}

function randomNormalFoodType() {
  return Math.random() > 0.5 ? "burger" : "fries";
}

function randomEmptyCell() {
  const blocked = new Set([
    ...snake.map(cellKey),
    ...normalFoods.map(cellKey),
    superFood ? cellKey(superFood) : ""
  ]);

  let cell;
  do {
    cell = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE)
    };
  } while (blocked.has(cellKey(cell)));

  return cell;
}

function wrapCoordinate(value) {
  return (value + GRID_SIZE) % GRID_SIZE;
}

function sameCell(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

function cellKey(cell) {
  return `${cell.x},${cell.y}`;
}

function togglePause() {
  if (state === "running") {
    state = "paused";
    stopMusic();
    playSound("pause");
  } else if (state === "paused") {
    unlockAudio();
    state = "running";
    playSound("resume");
    startMusic();
  }

  updateUi();
}

function unlockAudio() {
  if (!soundEnabled) {
    return;
  }

  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) {
    return;
  }

  if (!audioContext) {
    audioContext = new AudioCtor();
    masterGain = audioContext.createGain();
    musicGain = audioContext.createGain();
    sfxGain = audioContext.createGain();

    masterGain.gain.value = 1;
    musicGain.gain.value = 0.28;
    sfxGain.gain.value = 0.68;

    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    masterGain.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function setSoundEnabled(nextEnabled) {
  soundEnabled = nextEnabled;
  localStorage.setItem("snakeSnackSound", soundEnabled ? "on" : "off");

  if (soundEnabled) {
    unlockAudio();
    playSound("resume");
    if (state === "running") {
      startMusic();
    }
  } else {
    stopMusic();
  }

  updateSoundButton();
}

function updateSoundButton() {
  soundButton.textContent = soundEnabled ? "音效：開" : "音效：關";
  soundButton.setAttribute("aria-pressed", String(soundEnabled));
}

function startMusic() {
  if (!soundEnabled || state !== "running") {
    return;
  }

  unlockAudio();
  if (!audioContext || musicTimer) {
    return;
  }

  playMusicNote();
  musicTimer = window.setInterval(playMusicNote, 260);
}

function stopMusic() {
  if (musicTimer) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
}

function playMusicNote() {
  if (!audioContext || !soundEnabled || state !== "running") {
    return;
  }

  const melody = [392, 494, 587, 659, 587, 494, 440, 523];
  const bass = [196, 196, 247, 247, 220, 220, 262, 262];
  const now = audioContext.currentTime;
  const note = melody[musicStep % melody.length];
  const bassNote = bass[musicStep % bass.length];

  playTone(note, 0.13, "triangle", musicGain, 0.07, now);
  if (musicStep % 2 === 0) {
    playTone(bassNote, 0.16, "sine", musicGain, 0.035, now);
  }

  musicStep += 1;
}

function playSound(type) {
  if (!soundEnabled) {
    return;
  }

  unlockAudio();
  if (!audioContext) {
    return;
  }

  const now = audioContext.currentTime;

  if (type === "start") {
    playTone(523, 0.08, "triangle", sfxGain, 0.22, now);
    playTone(659, 0.1, "triangle", sfxGain, 0.2, now + 0.08);
    playTone(784, 0.12, "triangle", sfxGain, 0.18, now + 0.16);
  } else if (type === "bite") {
    playTone(760, 0.06, "square", sfxGain, 0.12, now);
    playTone(980, 0.08, "triangle", sfxGain, 0.14, now + 0.045);
  } else if (type === "super") {
    [660, 880, 990, 1320].forEach((frequency, index) => {
      playTone(frequency, 0.11, "triangle", sfxGain, 0.14, now + index * 0.055);
    });
  } else if (type === "wrap") {
    playGlide(220, 740, 0.18, "sawtooth", sfxGain, 0.1, now);
  } else if (type === "pause") {
    playTone(330, 0.08, "sine", sfxGain, 0.11, now);
    playTone(247, 0.11, "sine", sfxGain, 0.09, now + 0.08);
  } else if (type === "resume") {
    playTone(392, 0.08, "sine", sfxGain, 0.1, now);
    playTone(523, 0.1, "sine", sfxGain, 0.12, now + 0.075);
  } else if (type === "gameover") {
    playTone(220, 0.16, "triangle", sfxGain, 0.14, now);
    playTone(165, 0.22, "triangle", sfxGain, 0.12, now + 0.14);
    playTone(110, 0.28, "sine", sfxGain, 0.1, now + 0.32);
  }
}

function playTone(frequency, duration, type, output, volume, startTime) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const start = startTime ?? audioContext.currentTime;
  const end = start + duration;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.001), start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, end);

  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(start);
  oscillator.stop(end + 0.02);
}

function playGlide(startFrequency, endFrequency, duration, type, output, volume, startTime) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const start = startTime ?? audioContext.currentTime;
  const end = start + duration;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(startFrequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, end);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, end);

  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(start);
  oscillator.stop(end + 0.02);
}

function handleDirection(next) {
  const isReverse = next.x + direction.x === 0 && next.y + direction.y === 0;
  if (!isReverse) {
    queuedDirection = next;
  }
}

function updateUi() {
  scoreValue.textContent = score;
  bestValue.textContent = best;
  lengthValue.textContent = snake.length;
  speedValue.textContent = snackMood;

  if (state === "ready") {
    statusPill.textContent = "準備中";
    startButton.textContent = "開始遊戲";
    pauseButton.disabled = true;
    setBoardMessage("按 Enter", "開始點心衝刺");
  } else if (state === "running") {
    statusPill.textContent = "進行中";
    startButton.textContent = "重新開始";
    pauseButton.textContent = "暫停";
    pauseButton.disabled = false;
    hideBoardMessage();
  } else if (state === "paused") {
    statusPill.textContent = "已暫停";
    pauseButton.textContent = "繼續";
    setBoardMessage("已暫停", "按 Space 繼續遊戲");
  } else {
    statusPill.textContent = "遊戲結束";
    startButton.textContent = "再玩一次";
    pauseButton.disabled = true;
    setBoardMessage("遊戲結束", "按 Enter 重新開始");
  }

  if (snake.length >= 10) {
    missionText.textContent = "太棒了，毛毛蟲已經至少 10 格長。現在很適合錄製作業影片。";
  } else {
    missionText.textContent = "把毛毛蟲養到 10 格長，並截圖記錄吃超級食物前後，以及穿牆前後的畫面。";
  }
}

function setBoardMessage(title, subtitle) {
  boardMessage.classList.add("is-visible");
  boardMessage.innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
}

function hideBoardMessage() {
  boardMessage.classList.remove("is-visible");
}

function addParticles(cell, color, amount) {
  const center = cellCenter(cell);
  for (let index = 0; index < amount; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 3;
    particles.push({
      x: center.x,
      y: center.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 2 + Math.random() * 4,
      color,
      life: 32 + Math.random() * 18
    });
  }
}

function updateParticles() {
  particles = particles
    .map((particle) => ({
      ...particle,
      x: particle.x + particle.vx,
      y: particle.y + particle.vy,
      vy: particle.vy + 0.02,
      life: particle.life - 1
    }))
    .filter((particle) => particle.life > 0);
}

function drawGame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBoard();
  normalFoods.forEach(drawFood);
  drawFood(superFood);
  drawSnake();
  drawParticles();

  if (wrapFlash > 0) {
    drawWrapFlash();
    wrapFlash -= 1;
  }
}

function drawBoard() {
  ctx.fillStyle = "#eefbe8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let row = 0; row < GRID_SIZE; row += 1) {
    for (let column = 0; column < GRID_SIZE; column += 1) {
      if ((row + column) % 2 === 0) {
        ctx.fillStyle = "#e4f6dc";
        ctx.fillRect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
  }

  ctx.strokeStyle = "rgba(47, 143, 70, 0.15)";
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
}

function drawFood(food) {
  const image = assets[food.type];
  const inset = food.type === "superFood" ? 2 : 4;
  const x = food.x * CELL_SIZE + inset;
  const y = food.y * CELL_SIZE + inset;
  const size = CELL_SIZE - inset * 2;

  if (food.type === "superFood") {
    const center = cellCenter(food);
    const pulse = Math.sin(Date.now() / 160) * 2;
    ctx.beginPath();
    ctx.arc(center.x, center.y, CELL_SIZE * 0.55 + pulse, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 216, 77, 0.35)";
    ctx.fill();
  }

  if (image.complete) {
    ctx.drawImage(image, x, y, size, size);
  } else {
    ctx.fillStyle = food.type === "superFood" ? "#ffd84d" : "#e83434";
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSnake() {
  for (let index = snake.length - 1; index >= 0; index -= 1) {
    const segment = snake[index];
    const center = cellCenter(segment);
    const isHead = index === 0;
    const radius = isHead ? CELL_SIZE * 0.44 : CELL_SIZE * 0.38;

    ctx.save();
    ctx.shadowColor = "rgba(20, 80, 31, 0.2)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = isHead ? "#91d94f" : index % 2 === 0 ? "#66bf45" : "#7fd85a";
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (!isHead) {
      drawSegmentDetails(center, index);
    } else {
      drawCaterpillarFace(center);
    }
  }
}

function drawSegmentDetails(center, index) {
  ctx.fillStyle = "#246f36";
  ctx.beginPath();
  ctx.arc(center.x - 5, center.y - 4, 3, 0, Math.PI * 2);
  ctx.arc(center.x + 6, center.y + 4, 2.6, 0, Math.PI * 2);
  ctx.fill();

  if (index % 2 === 0) {
    ctx.strokeStyle = "#246f36";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(center.x - 9, center.y + 10);
    ctx.lineTo(center.x - 13, center.y + 16);
    ctx.moveTo(center.x + 9, center.y + 10);
    ctx.lineTo(center.x + 13, center.y + 16);
    ctx.stroke();
  }
}

function drawCaterpillarFace(center) {
  const angle = Math.atan2(direction.y, direction.x);

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);

  ctx.strokeStyle = "#246f36";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(3, -11);
  ctx.quadraticCurveTo(13, -22, 20, -14);
  ctx.moveTo(3, 11);
  ctx.quadraticCurveTo(13, 22, 20, 14);
  ctx.stroke();

  ctx.fillStyle = "#1d2a22";
  ctx.beginPath();
  ctx.arc(7, -7, 3.5, 0, Math.PI * 2);
  ctx.arc(7, 7, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(8.5, -8.2, 1.2, 0, Math.PI * 2);
  ctx.arc(8.5, 5.8, 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(232, 52, 52, 0.35)";
  ctx.beginPath();
  ctx.arc(-4, -11, 3.3, 0, Math.PI * 2);
  ctx.arc(-4, 11, 3.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#1d2a22";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(10, 0, 7, -0.7, 0.7);
  ctx.stroke();
  ctx.restore();
}

function drawParticles() {
  particles.forEach((particle) => {
    ctx.globalAlpha = Math.max(0, particle.life / 45);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawWrapFlash() {
  ctx.save();
  ctx.strokeStyle = "rgba(79, 183, 232, 0.75)";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.restore();
}

function cellCenter(cell) {
  return {
    x: cell.x * CELL_SIZE + CELL_SIZE / 2,
    y: cell.y * CELL_SIZE + CELL_SIZE / 2
  };
}

document.addEventListener("keydown", (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

  if (key === " " || key === "Spacebar") {
    event.preventDefault();
    togglePause();
    return;
  }

  if (key === "Enter") {
    event.preventDefault();
    if (state === "ready" || state === "gameover") {
      resetGame(true);
    }
    return;
  }

  if (DIRECTIONS[key]) {
    event.preventDefault();
    handleDirection(DIRECTIONS[key]);
  }
});

startButton.addEventListener("click", () => {
  resetGame(true);
});

pauseButton.addEventListener("click", togglePause);

soundButton.addEventListener("click", () => {
  setSoundEnabled(!soundEnabled);
});
