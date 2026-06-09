const GAME_WIDTH = 480;
const GAME_HEIGHT = 640;
const PLAYER_WIDTH = 42;
const PLAYER_HEIGHT = 46;
const ENEMY_SIZE = 38;
const BULLET_WIDTH = 6;
const BULLET_HEIGHT = 20;
const START_LIVES = 3;
const START_FIRE_COOLDOWN = 180;
const MIN_FIRE_COOLDOWN = 70;
const START_PLAYER_SPEED = 270;
const MAX_PLAYER_SPEED = 420;
const START_BULLET_COUNT = 1;
const MAX_BULLET_COUNT = 5;
const EXP_PER_KILL = 25;
const SCORE_PER_KILL = 100;

const scoreElement = document.getElementById('score');
const livesElement = document.getElementById('lives');
const levelElement = document.getElementById('level');
const expTextElement = document.getElementById('expText');
const expFillElement = document.getElementById('expFill');
const startButton = document.getElementById('startButton');
const bgmToggle = document.getElementById('bgmToggle');
const soundToggle = document.getElementById('soundToggle');
const volumeSlider = document.getElementById('volumeSlider');
const gameArea = document.getElementById('gameArea');
const playerElement = document.getElementById('player');
const overlay = document.getElementById('overlay');
const message = document.getElementById('message');
const levelUpModal = document.getElementById('levelUpModal');
const levelUpLevelElement = document.getElementById('levelUpLevel');
const upgradeButtons = document.querySelectorAll('[data-upgrade]');

const keys = new Set();
let score = 0;
let lives = START_LIVES;
let level = 1;
let exp = 0;
let expToNextLevel = 100;
let fireCooldown = START_FIRE_COOLDOWN;
let bulletCount = START_BULLET_COUNT;
let playerSpeed = START_PLAYER_SPEED;
let bullets = [];
let enemies = [];
let player = { x: 219, y: 560, width: PLAYER_WIDTH, height: PLAYER_HEIGHT };
let isPlaying = false;
let isPausedForLevelUp = false;
let animationId = null;
let lastTime = 0;
let lastShotAt = 0;
let enemySpawnTimer = 0;

let audioContext = null;
let bgmTimer = null;
let bgmStep = 0;
let masterVolume = Number(volumeSlider.value);
let isBgmEnabled = true;
let isSoundEnabled = true;

function scaleX(value) {
  return value * (gameArea.clientWidth / GAME_WIDTH);
}

function scaleY(value) {
  return value * (gameArea.clientHeight / GAME_HEIGHT);
}

function setPosition(element, entity) {
  element.style.width = `${scaleX(entity.width)}px`;
  element.style.height = `${scaleY(entity.height)}px`;
  element.style.transform = `translate(${scaleX(entity.x)}px, ${scaleY(entity.y)}px)`;
}

function updateHud() {
  scoreElement.textContent = score;
  livesElement.textContent = lives;
  levelElement.textContent = level;
  expTextElement.textContent = `${exp} / ${expToNextLevel}`;
  expFillElement.style.width = `${Math.min(100, (exp / expToNextLevel) * 100)}%`;
}

function updateAudioButtons() {
  bgmToggle.textContent = isBgmEnabled ? 'BGM ON' : 'BGM OFF';
  soundToggle.textContent = isSoundEnabled ? 'Sound ON' : 'Sound OFF';
  bgmToggle.classList.toggle('is-off', !isBgmEnabled);
  soundToggle.classList.toggle('is-off', !isSoundEnabled);
}

function resetGame() {
  score = 0;
  lives = START_LIVES;
  level = 1;
  exp = 0;
  expToNextLevel = 100;
  fireCooldown = START_FIRE_COOLDOWN;
  bulletCount = START_BULLET_COUNT;
  playerSpeed = START_PLAYER_SPEED;
  isPausedForLevelUp = false;
  bullets.forEach((bullet) => bullet.element.remove());
  enemies.forEach((enemy) => enemy.element.remove());
  bullets = [];
  enemies = [];
  player = { x: 219, y: 560, width: PLAYER_WIDTH, height: PLAYER_HEIGHT };
  enemySpawnTimer = 0;
  lastShotAt = 0;
  keys.clear();
  levelUpModal.classList.add('is-hidden');
  updateHud();
  setPosition(playerElement, player);
}

function showOverlay(text) {
  message.textContent = text;
  overlay.classList.remove('is-hidden');
}

function hideOverlay() {
  overlay.classList.add('is-hidden');
}

function ensureAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }
}

function playTone({ frequency, duration, type = 'sine', volume = 0.2, endFrequency = null, delay = 0 }) {
  if (!audioContext || masterVolume <= 0) {
    return;
  }

  const now = audioContext.currentTime + delay;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);

  if (endFrequency !== null) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * masterVolume), now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

function playNoise(duration = 0.12, volume = 0.15) {
  if (!audioContext || masterVolume <= 0) {
    return;
  }

  const sampleRate = audioContext.sampleRate;
  const buffer = audioContext.createBuffer(1, sampleRate * duration, sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }

  const source = audioContext.createBufferSource();
  const gain = audioContext.createGain();
  source.buffer = buffer;
  gain.gain.value = volume * masterVolume;
  source.connect(gain);
  gain.connect(audioContext.destination);
  source.start();
}

function playShootSound() {
  if (!isSoundEnabled) return;
  ensureAudioContext();
  playTone({ frequency: 880, endFrequency: 1320, duration: 0.07, type: 'square', volume: 0.09 });
}

function playEnemyDefeatSound() {
  if (!isSoundEnabled) return;
  ensureAudioContext();
  playNoise(0.1, 0.11);
  playTone({ frequency: 220, endFrequency: 90, duration: 0.14, type: 'sawtooth', volume: 0.08 });
}

function playLevelUpSound() {
  if (!isSoundEnabled) return;
  ensureAudioContext();
  [523, 659, 784, 1046].forEach((frequency, index) => {
    playTone({ frequency, duration: 0.13, type: 'triangle', volume: 0.1, delay: index * 0.08 });
  });
}

function playGameOverSound() {
  if (!isSoundEnabled) return;
  ensureAudioContext();
  playTone({ frequency: 196, endFrequency: 55, duration: 0.45, type: 'sawtooth', volume: 0.16 });
}

function playBgmStep() {
  if (!isBgmEnabled || !isPlaying || isPausedForLevelUp || !audioContext) {
    return;
  }

  const bass = [110, 110, 146.8, 130.8, 98, 98, 130.8, 146.8];
  const lead = [440, 523.3, 659.3, 587.3, 392, 523.3, 587.3, 659.3];
  const index = bgmStep % bass.length;
  playTone({ frequency: bass[index], duration: 0.2, type: 'triangle', volume: 0.045 });

  if (bgmStep % 2 === 0) {
    playTone({ frequency: lead[index], duration: 0.12, type: 'square', volume: 0.028 });
  }

  bgmStep += 1;
}

function startBgm() {
  ensureAudioContext();

  if (!isBgmEnabled || bgmTimer) {
    return;
  }

  playBgmStep();
  bgmTimer = setInterval(playBgmStep, 280);
}

function stopBgm() {
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

function startGame() {
  if (isPlaying) {
    return;
  }

  ensureAudioContext();
  resetGame();
  isPlaying = true;
  lastTime = performance.now();
  startButton.disabled = true;
  startButton.textContent = 'Playing';
  playerElement.classList.add('is-visible');
  gameArea.classList.add('is-running');
  hideOverlay();
  gameArea.focus();
  startBgm();
  animationId = requestAnimationFrame(gameLoop);
}

function endGame() {
  if (!isPlaying) {
    return;
  }

  isPlaying = false;
  isPausedForLevelUp = false;
  cancelAnimationFrame(animationId);
  animationId = null;
  stopBgm();
  playGameOverSound();
  startButton.disabled = false;
  startButton.textContent = 'Restart';
  playerElement.classList.remove('is-visible');
  gameArea.classList.remove('is-running');
  levelUpModal.classList.add('is-hidden');
  showOverlay(`Game Over - Score ${score}`);
}

function pauseForLevelUp() {
  isPausedForLevelUp = true;
  cancelAnimationFrame(animationId);
  animationId = null;
  stopBgm();
  keys.clear();
  gameArea.classList.remove('is-running');
  levelUpLevelElement.textContent = level;
  levelUpModal.classList.remove('is-hidden');
  playLevelUpSound();
}

function resumeAfterLevelUp() {
  if (!isPlaying) {
    return;
  }

  isPausedForLevelUp = false;
  levelUpModal.classList.add('is-hidden');
  lastTime = performance.now();
  gameArea.classList.add('is-running');
  gameArea.focus();
  startBgm();
  animationId = requestAnimationFrame(gameLoop);
}

function applyUpgrade(upgrade) {
  if (upgrade === 'fireRate') {
    fireCooldown = Math.max(MIN_FIRE_COOLDOWN, fireCooldown - 15);
  }

  if (upgrade === 'bulletCount') {
    bulletCount = Math.min(MAX_BULLET_COUNT, bulletCount + 1);
  }

  if (upgrade === 'moveSpeed') {
    playerSpeed = Math.min(MAX_PLAYER_SPEED, playerSpeed + 30);
  }

  resumeAfterLevelUp();
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function movePlayer(deltaSeconds) {
  let dx = 0;
  let dy = 0;

  if (keys.has('ArrowLeft') || keys.has('a')) dx -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) dx += 1;
  if (keys.has('ArrowUp') || keys.has('w')) dy -= 1;
  if (keys.has('ArrowDown') || keys.has('s')) dy += 1;

  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }

  player.x = clamp(player.x + dx * playerSpeed * deltaSeconds, 0, GAME_WIDTH - player.width);
  player.y = clamp(player.y + dy * playerSpeed * deltaSeconds, 0, GAME_HEIGHT - player.height);
  setPosition(playerElement, player);
}

function createBullet(x, y) {
  const element = document.createElement('div');
  element.className = 'bullet';
  gameArea.appendChild(element);

  const bullet = {
    x,
    y,
    width: BULLET_WIDTH,
    height: BULLET_HEIGHT,
    speed: 520,
    element,
  };

  bullets.push(bullet);
  setPosition(element, bullet);
}

function fireBullet(now) {
  if (!keys.has(' ') || now - lastShotAt < fireCooldown) {
    return;
  }

  lastShotAt = now;
  const spacing = 14;
  const centerX = player.x + player.width / 2 - BULLET_WIDTH / 2;
  const bulletY = player.y - BULLET_HEIGHT;

  for (let i = 0; i < bulletCount; i += 1) {
    const offset = (i - (bulletCount - 1) / 2) * spacing;
    createBullet(clamp(centerX + offset, 0, GAME_WIDTH - BULLET_WIDTH), bulletY);
  }

  playShootSound();
}

function getSpawnInterval() {
  return Math.max(350, 900 - Math.floor(score / 500) * 80);
}

function spawnEnemy() {
  const element = document.createElement('div');
  element.className = 'enemy';
  gameArea.appendChild(element);

  const enemy = {
    x: Math.random() * (GAME_WIDTH - ENEMY_SIZE),
    y: -ENEMY_SIZE,
    width: ENEMY_SIZE,
    height: ENEMY_SIZE,
    speed: 95 + Math.min(110, score / 25),
    element,
  };

  enemies.push(enemy);
  setPosition(element, enemy);
}

function moveBullets(deltaSeconds) {
  bullets.forEach((bullet) => {
    bullet.y -= bullet.speed * deltaSeconds;
    setPosition(bullet.element, bullet);
  });

  bullets = bullets.filter((bullet) => {
    const visible = bullet.y + bullet.height > 0;
    if (!visible) bullet.element.remove();
    return visible;
  });
}

function moveEnemies(deltaSeconds) {
  enemies.forEach((enemy) => {
    enemy.y += enemy.speed * deltaSeconds;
    setPosition(enemy.element, enemy);
  });

  enemies = enemies.filter((enemy) => {
    if (enemy.y <= GAME_HEIGHT) {
      return true;
    }

    enemy.element.remove();
    loseLife();
    return false;
  });
}

function rectanglesOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function loseLife() {
  if (!isPlaying || isPausedForLevelUp) {
    return;
  }

  lives -= 1;
  updateHud();

  if (lives <= 0) {
    endGame();
  }
}

function gainExperience(amount) {
  exp += amount;

  if (exp >= expToNextLevel) {
    exp -= expToNextLevel;
    level += 1;
    expToNextLevel = Math.floor(100 * level * 1.25);
    updateHud();
    pauseForLevelUp();
    return;
  }

  updateHud();
}

function handleCollisions() {
  const bulletsToRemove = new Set();
  const enemiesToRemove = new Set();
  let defeatedEnemies = 0;

  bullets.forEach((bullet) => {
    enemies.forEach((enemy) => {
      if (!bulletsToRemove.has(bullet) && !enemiesToRemove.has(enemy) && rectanglesOverlap(bullet, enemy)) {
        bulletsToRemove.add(bullet);
        enemiesToRemove.add(enemy);
        defeatedEnemies += 1;
      }
    });
  });

  bullets = bullets.filter((bullet) => {
    if (bulletsToRemove.has(bullet)) {
      bullet.element.remove();
      return false;
    }
    return true;
  });

  enemies = enemies.filter((enemy) => {
    if (enemiesToRemove.has(enemy)) {
      enemy.element.remove();
      return false;
    }
    return true;
  });

  if (defeatedEnemies > 0) {
    score += SCORE_PER_KILL * defeatedEnemies;
    playEnemyDefeatSound();
    gainExperience(EXP_PER_KILL * defeatedEnemies);
  }

  if (isPausedForLevelUp || !isPlaying) {
    return;
  }

  const collidedEnemies = new Set();
  enemies.forEach((enemy) => {
    if (rectanglesOverlap(player, enemy)) {
      collidedEnemies.add(enemy);
      loseLife();
    }
  });

  enemies = enemies.filter((enemy) => {
    if (collidedEnemies.has(enemy)) {
      enemy.element.remove();
      return false;
    }
    return true;
  });
}

function gameLoop(now) {
  if (!isPlaying || isPausedForLevelUp) {
    return;
  }

  const elapsed = now - lastTime;
  const deltaSeconds = Math.min(elapsed / 1000, 0.033);
  lastTime = now;
  enemySpawnTimer += elapsed;

  movePlayer(deltaSeconds);
  fireBullet(now);

  if (enemySpawnTimer >= getSpawnInterval()) {
    enemySpawnTimer = 0;
    spawnEnemy();
  }

  moveBullets(deltaSeconds);
  moveEnemies(deltaSeconds);

  if (!isPlaying) {
    return;
  }

  handleCollisions();

  if (isPlaying && !isPausedForLevelUp) {
    animationId = requestAnimationFrame(gameLoop);
  }
}

window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'w', 'a', 's', 'd'].includes(event.key)) {
    event.preventDefault();
    keys.add(event.key);
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.key);
});

window.addEventListener('resize', () => {
  setPosition(playerElement, player);
  bullets.forEach((bullet) => setPosition(bullet.element, bullet));
  enemies.forEach((enemy) => setPosition(enemy.element, enemy));
});

startButton.addEventListener('click', startGame);

bgmToggle.addEventListener('click', () => {
  isBgmEnabled = !isBgmEnabled;
  updateAudioButtons();

  if (isBgmEnabled && isPlaying && !isPausedForLevelUp) {
    startBgm();
  } else {
    stopBgm();
  }
});

soundToggle.addEventListener('click', () => {
  isSoundEnabled = !isSoundEnabled;
  updateAudioButtons();
});

volumeSlider.addEventListener('input', () => {
  masterVolume = Number(volumeSlider.value);
});

upgradeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    applyUpgrade(button.dataset.upgrade);
  });
});

resetGame();
updateAudioButtons();
showOverlay('Startを押して出撃');
