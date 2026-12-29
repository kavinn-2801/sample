export class GranaryGame {
  constructor(canvas, input, audio, uiCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.input = input;
    this.audio = audio;
    this.ui = uiCallbacks;

    this.width = canvas.width;
    this.height = canvas.height;

    this.state = "start"; // start | playing | paused | gameover
    this.startLevel = 1;
    this.particlesEnabled = true;
    this.chuteSpeed = 440;
    this.reset();
  }

  reset() {
    this.score = (this.startLevel - 1) * 250;
    this.level = this.startLevel;
    this.siloLoad = 25; // 0..100
    this.temp = 28; // 20..120 °C
    this.rheostat = 0.45; // 0..1 power setting

    this.chute = {
      x: this.width / 2,
      y: this.height - 64,
      width: 110,
      height: 24,
      speed: this.chuteSpeed,
    };

    this.grains = [];
    this.particles = [];
    this.spawnTimer = 0;
    this.ventCooldown = 0;
    this.elapsed = 0;

    this.ui.onHudUpdate({
      score: this.score,
      load: Math.round(this.siloLoad),
      temp: Math.round(this.temp),
      level: this.level,
    });
  }

  start() {
    this.reset();
    this.state = "playing";
  }

  togglePause() {
    if (this.state === "playing") {
      this.state = "paused";
    } else if (this.state === "paused") {
      this.state = "playing";
    }
  }

  update(dt) {
    if (this.input.wasJustPressed("KeyP")) {
      this.togglePause();
    }

    if (this.state !== "playing") {
      return;
    }

    this.elapsed += dt;
    this.level = 1 + Math.floor(this.score / 250);

    // Chute movement
    let moveDir = 0;
    if (this.input.isDown("ArrowLeft") || this.input.isDown("KeyA")) moveDir -= 1;
    if (this.input.isDown("ArrowRight") || this.input.isDown("KeyD")) moveDir += 1;

    this.chute.x += moveDir * this.chute.speed * dt;
    const halfW = this.chute.width / 2 + 12;
    this.chute.x = Math.max(halfW, Math.min(this.width - halfW, this.chute.x));

    // Rheostat adjustment
    let rheoDir = 0;
    if (this.input.isDown("ArrowUp") || this.input.isDown("KeyW")) rheoDir += 1;
    if (this.input.isDown("ArrowDown") || this.input.isDown("KeyS")) rheoDir -= 1;
    this.rheostat = Math.max(0.1, Math.min(1.0, this.rheostat + rheoDir * 0.65 * dt));

    // Steam vent
    if (this.ventCooldown > 0) this.ventCooldown -= dt;
    if (this.input.wasJustPressed("Space") && this.ventCooldown <= 0) {
      this.temp = Math.max(20, this.temp - 18);
      this.ventCooldown = 1.6;
      this.audio.ventSteam();
      for (let i = 0; i < 16; i++) {
        this.particles.push({
          x: this.chute.x + (Math.random() - 0.5) * 60,
          y: this.chute.y - 10,
          vx: (Math.random() - 0.5) * 90,
          vy: -80 - Math.random() * 80,
          life: 0.6,
          maxLife: 0.6,
          color: "rgba(220, 235, 245, 0.8)",
          size: 4 + Math.random() * 4,
        });
      }
    }

    // Thermal & load simulation
    const heatGain = (this.rheostat * 14 - 3.5) * dt;
    this.temp = Math.max(20, this.temp + heatGain);
    this.siloLoad = Math.max(0, this.siloLoad - (2.2 + this.level * 0.3) * dt);

    // Spawn falling grain
    const spawnInterval = Math.max(0.22, 0.72 - this.level * 0.05) / (0.6 + this.rheostat);
    this.spawnTimer += dt;
    if (this.spawnTimer >= spawnInterval) {
      this.spawnTimer = 0;
      const isHot = Math.random() < 0.18 + this.level * 0.02;
      this.grains.push({
        x: 40 + Math.random() * (this.width - 80),
        y: -14,
        vy: (150 + this.level * 22) * (0.7 + this.rheostat * 0.7),
        radius: isHot ? 9 : 7,
        type: isHot ? "ember" : "grain",
      });
    }

    // Update grains
    for (let i = this.grains.length - 1; i >= 0; i--) {
      const g = this.grains[i];
      g.y += g.vy * dt;

      const hitX = Math.abs(g.x - this.chute.x) <= this.chute.width / 2 + g.radius;
      const hitY =
        g.y + g.radius >= this.chute.y - this.chute.height / 2 &&
        g.y - g.radius <= this.chute.y + this.chute.height / 2;

      if (hitX && hitY) {
        if (g.type === "grain") {
          this.score += Math.round(10 * (0.5 + this.rheostat));
          this.siloLoad = Math.min(100, this.siloLoad + 4.5);
          this.audio.catchGrain();
          this._spawnBurst(g.x, g.y, "#fbbf24");
        } else {
          this.temp += 12;
          this.audio.overheat();
          this._spawnBurst(g.x, g.y, "#ef4444");
        }
        this.grains.splice(i, 1);
        continue;
      }

      if (g.y > this.height + 20) {
        if (g.type === "grain") {
          this.siloLoad = Math.max(0, this.siloLoad - 2);
        }
        this.grains.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Check fail conditions
    if (this.temp >= 100) {
      this._triggerGameOver("RHEOSTAT OVERHEAT", "Coils exceeded 100°C. Vent steam with SPACE!");
    } else if (this.siloLoad <= 0) {
      this._triggerGameOver("SILO STARVATION", "Grain flow dropped to 0%. Catch more grain!");
    }

    this.ui.onHudUpdate({
      score: this.score,
      load: Math.round(this.siloLoad),
      temp: Math.round(this.temp),
      level: this.level,
    });
  }

  _spawnBurst(x, y, color) {
    if (!this.particlesEnabled) return;
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: (Math.random() - 0.5) * 140,
        life: 0.35,
        maxLife: 0.35,
        color,
        size: 3,
      });
    }
  }

  _triggerGameOver(title, reason) {
    this.state = "gameover";
    this.audio.overheat();
    this.ui.onGameOver(title, reason, this.score);
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    this._renderFactoryBackground(ctx);

    // Rheostat gauge on left
    this._renderGauge(24, 36, 20, 180, this.rheostat, "#f59e0b", "RHEO");
    // Temp gauge on right
    const tempNorm = Math.min(1, Math.max(0, (this.temp - 20) / 80));
    const tempColor = this.temp > 80 ? "#ef4444" : "#22c55e";
    this._renderGauge(this.width - 44, 36, 20, 180, tempNorm, tempColor, "TEMP");

    // Falling grains
    for (const g of this.grains) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2);
      ctx.fillStyle = g.type === "grain" ? "#fbbf24" : "#ef4444";
      ctx.fill();
      ctx.strokeStyle = g.type === "grain" ? "#fef3c7" : "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Chute
    const cx = this.chute.x - this.chute.width / 2;
    const cy = this.chute.y - this.chute.height / 2;
    ctx.fillStyle = "#3b2f23";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(cx, cy, this.chute.width, this.chute.height, 6);
    ctx.fill();
    ctx.stroke();

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Pause banner
    if (this.state === "paused") {
      ctx.fillStyle = "rgba(13, 11, 9, 0.7)";
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 32px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED — PRESS P TO RESUME", this.width / 2, this.height / 2);
    }
  }

  _renderGauge(x, y, w, h, ratio, color, label) {
    const ctx = this.ctx;
    ctx.fillStyle = "#1c1712";
    ctx.strokeStyle = "#6b5438";
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    const fillH = h * ratio;
    ctx.fillStyle = color;
    ctx.fillRect(x + 2, y + h - fillH + 2, w - 4, Math.max(0, fillH - 4));

    ctx.fillStyle = "#a89984";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x + w / 2, y + h + 14);
  }

  _renderFactoryBackground(ctx) {
    // Warm industrial sky/wall gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, "#1c1611");
    bgGrad.addColorStop(0.65, "#14100c");
    bgGrad.addColorStop(1, "#0b0907");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Distant factory silhouettes (silos & smokestacks)
    ctx.fillStyle = "#1f1914";
    ctx.fillRect(80, 140, 74, 340);
    ctx.beginPath();
    ctx.arc(117, 140, 37, Math.PI, 0);
    ctx.fill();

    ctx.fillRect(166, 175, 58, 305);
    ctx.beginPath();
    ctx.arc(195, 175, 29, Math.PI, 0);
    ctx.fill();

    ctx.fillRect(730, 120, 82, 360);
    ctx.beginPath();
    ctx.arc(771, 120, 41, Math.PI, 0);
    ctx.fill();

    // Smokestack
    ctx.fillRect(838, 70, 26, 410);

    // Overhead steel truss & conveyor beam
    ctx.strokeStyle = "#2e251d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 88);
    ctx.lineTo(this.width, 88);
    ctx.moveTo(0, 108);
    ctx.lineTo(this.width, 108);
    ctx.stroke();

    ctx.lineWidth = 2;
    for (let x = 0; x < this.width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 88);
      ctx.lineTo(x + 24, 108);
      ctx.lineTo(x + 48, 88);
      ctx.stroke();
    }

    // Subtle amber factory lights
    for (let x = 160; x <= 800; x += 320) {
      const glow = ctx.createRadialGradient(x, 112, 4, x, 112, 110);
      glow.addColorStop(0, "rgba(245, 158, 11, 0.16)");
      glow.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 110, 112, 220, 220);
    }

    // Factory floor
    ctx.fillStyle = "#19140f";
    ctx.fillRect(0, this.height - 32, this.width, 32);
    ctx.strokeStyle = "#4a3b2c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.height - 32);
    ctx.lineTo(this.width, this.height - 32);
    ctx.stroke();
  }
}
