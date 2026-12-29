import { InputHandler } from "./input.js";
import { SoundFX } from "./audio.js";
import { GranaryGame } from "./game.js";

const canvas = document.getElementById("gameCanvas");
const hudScore = document.getElementById("hud-score");
const hudTemp = document.getElementById("hud-temp");
const hudLevel = document.getElementById("hud-level");
const hudMoves = document.getElementById("hud-moves");
const hudObjective = document.getElementById("hud-objective");
const hudConveyor = document.getElementById("hud-conveyor");
const btnHudPause = document.getElementById("btn-hud-pause");
const btnHudRestart = document.getElementById("btn-hud-restart");

const overlayStart = document.getElementById("overlay-start");
const overlayGameOver = document.getElementById("overlay-gameover");
const gameOverTitle = document.getElementById("gameover-title");
const gameOverReason = document.getElementById("gameover-reason");
const finalScore = document.getElementById("final-score");

const btnPlay = document.getElementById("btn-play");
const btnLevels = document.getElementById("btn-levels");
const btnInstructions = document.getElementById("btn-instructions");
const btnSettings = document.getElementById("btn-settings");
const btnPlayLevel = document.getElementById("btn-play-level");
const btnRestart = document.getElementById("btn-restart");
const btnGameOverMenu = document.getElementById("btn-gameover-menu");

const optSound = document.getElementById("opt-sound");
const optParticles = document.getElementById("opt-particles");
const optSpeed = document.getElementById("opt-speed");

const input = new InputHandler(canvas);
const audio = new SoundFX();

const game = new GranaryGame(canvas, input, audio, {
  onHudUpdate: ({ score, temp, level, moves, objective, conveyor, paused }) => {
    hudScore.textContent = score;
    hudTemp.textContent = `${temp}°C`;
    hudLevel.textContent = level;
    hudMoves.textContent = moves;
    hudObjective.textContent = objective;
    hudConveyor.textContent = conveyor;
    hudConveyor.className = "stat-value " + (
      conveyor === "OVERHEAT" ? "status-danger" :
      conveyor === "HIGH" || conveyor === "PAUSED" ? "status-warn" :
      "status-active"
    );
    btnHudPause.textContent = paused ? "RESUME" : "PAUSE";
  },
  onGameOver: (title, reason, score) => {
    gameOverTitle.textContent = title;
    gameOverReason.textContent = reason;
    finalScore.textContent = score;
    overlayGameOver.classList.add("active");
  },
});

function showMenuPanel(panelId) {
  document.querySelectorAll(".menu-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === panelId);
  });
}

function startSelectedShift() {
  overlayStart.classList.remove("active");
  game.start();
}

btnPlay.addEventListener("click", startSelectedShift);
btnPlayLevel.addEventListener("click", startSelectedShift);

btnLevels.addEventListener("click", () => showMenuPanel("menu-levels"));
btnInstructions.addEventListener("click", () => showMenuPanel("menu-instructions"));
btnSettings.addEventListener("click", () => showMenuPanel("menu-settings"));

document.querySelectorAll(".btn-back").forEach((btn) => {
  btn.addEventListener("click", () => showMenuPanel(btn.dataset.target));
});

document.querySelectorAll(".level-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".level-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    game.startLevel = Number(btn.dataset.level) || 1;
  });
});

optSound.addEventListener("change", () => {
  audio.enabled = optSound.checked;
});

optParticles.addEventListener("change", () => {
  game.particlesEnabled = optParticles.checked;
});

optSpeed.addEventListener("change", () => {
  game.chuteSpeed = Number(optSpeed.value) || 440;
  game.chute.speed = game.chuteSpeed;
});

btnRestart.addEventListener("click", () => {
  overlayGameOver.classList.remove("active");
  game.start();
});

btnHudPause.addEventListener("click", () => {
  game.togglePause();
});

btnHudRestart.addEventListener("click", () => {
  overlayStart.classList.remove("active");
  overlayGameOver.classList.remove("active");
  game.start();
});

btnGameOverMenu.addEventListener("click", () => {
  overlayGameOver.classList.remove("active");
  showMenuPanel("menu-main");
  overlayStart.classList.add("active");
  game.state = "start";
});

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  game.update(dt);
  game.render();
  input.endFrame();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
