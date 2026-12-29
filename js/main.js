import { InputHandler } from "./input.js";
import { SoundFX } from "./audio.js";
import { GranaryGame } from "./game.js";

const canvas = document.getElementById("gameCanvas");
const hudScore = document.getElementById("hud-score");
const hudLoad = document.getElementById("hud-load");
const hudTemp = document.getElementById("hud-temp");
const hudLevel = document.getElementById("hud-level");

const overlayStart = document.getElementById("overlay-start");
const overlayGameOver = document.getElementById("overlay-gameover");
const gameOverTitle = document.getElementById("gameover-title");
const gameOverReason = document.getElementById("gameover-reason");
const finalScore = document.getElementById("final-score");

const btnStart = document.getElementById("btn-start");
const btnRestart = document.getElementById("btn-restart");

const input = new InputHandler();
const audio = new SoundFX();

const game = new GranaryGame(canvas, input, audio, {
  onHudUpdate: ({ score, load, temp, level }) => {
    hudScore.textContent = score;
    hudLoad.textContent = `${load}%`;
    hudTemp.textContent = `${temp}°C`;
    hudLevel.textContent = level;
  },
  onGameOver: (title, reason, score) => {
    gameOverTitle.textContent = title;
    gameOverReason.textContent = reason;
    finalScore.textContent = score;
    overlayGameOver.classList.add("active");
  },
});

btnStart.addEventListener("click", () => {
  overlayStart.classList.remove("active");
  game.start();
});

btnRestart.addEventListener("click", () => {
  overlayGameOver.classList.remove("active");
  game.start();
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
