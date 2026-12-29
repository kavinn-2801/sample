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
    this.movesRemaining = 25;
    this.siloLoad = 25; // 0..100
    this.temp = 28; // 20..120 °C
    this.rheostat = 0.45; // 0.1..1.0 resistance setting
    this.targetRheostat = 0.70;
    this.conveyorOffset = 0;
    this.conveyorSpeed = 60;
    this.warningTimer = 0;
    this.warningMessage = "";
    this.conveyors = [
      { x1: 200, y1: 145, x2: 420, y2: 175, dangerTimer: 0 },
      { x1: 540, y1: 175, x2: 740, y2: 135, dangerTimer: 0 },
    ];

    this.chute = {
      x: this.width / 2,
      y: this.height - 64,
      width: 110,
      height: 24,
      speed: this.chuteSpeed,
    };

    this.grains = [];
    this.particles = [];
    this.transportGrains = [];
    this.transportSpawnTimer = 0;
    this.spawnTimer = 0;
    this.ventCooldown = 0;
    this.elapsed = 0;

    this._emitHud();
  }

  _getConveyorStatus() {
    if (this.state === "paused") return "PAUSED";
    if (this.temp >= 80) return "OVERHEAT";
    if (this.rheostat >= 0.75) return "HIGH";
    return "ACTIVE";
  }

  _emitHud() {
    const levelTarget = this.level * 250;
    this.ui.onHudUpdate({
      score: this.score,
      load: Math.round(this.siloLoad),
      temp: Math.round(this.temp),
      level: this.level,
      moves: this.movesRemaining,
      objective: `${Math.min(this.score, levelTarget)}/${levelTarget}`,
      conveyor: this._getConveyorStatus(),
      paused: this.state === "paused",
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
    this._emitHud();
  }

  update(dt) {
    if (this.input.wasJustPressed("KeyP")) {
      this.togglePause();
    }

    if (this.state !== "playing") {
      return;
    }

    this.elapsed += dt;
    const prevLevel = this.level;
    this.level = 1 + Math.floor(this.score / 250);
    if (this.level > prevLevel) {
      this.movesRemaining = 25;
    }

    // Chute movement
    let moveDir = 0;
    if (this.input.isDown("ArrowLeft") || this.input.isDown("KeyA")) moveDir -= 1;
    if (this.input.isDown("ArrowRight") || this.input.isDown("KeyD")) moveDir += 1;

    this.chute.x += moveDir * this.chute.speed * dt;
    const halfW = this.chute.width / 2 + 12;
    this.chute.x = Math.max(halfW, Math.min(this.width - halfW, this.chute.x));

    // Rheostat adjustment (keyboard step + mouse click on gauge) with move budget
    if (this.movesRemaining > 0) {
      let adjusted = false;
      if (this.input.wasJustPressed("ArrowUp") || this.input.wasJustPressed("KeyW")) {
        this.rheostat = Math.min(1.0, Math.round((this.rheostat + 0.05) * 100) / 100);
        adjusted = true;
      } else if (this.input.wasJustPressed("ArrowDown") || this.input.wasJustPressed("KeyS")) {
        this.rheostat = Math.max(0.1, Math.round((this.rheostat - 0.05) * 100) / 100);
        adjusted = true;
      }

      const p = this.input.pointer;
      if (p.clicked && p.x >= 14 && p.x <= 56 && p.y >= 30 && p.y <= 222) {
        const ratio = 1 - (p.y - 36) / 180;
        this.rheostat = Math.max(0.1, Math.min(1.0, Math.round(ratio * 20) / 20));
        adjusted = true;
      }

      if (adjusted) {
        this.movesRemaining = Math.max(0, this.movesRemaining - 1);
        // Refund 1 move only on exact target match
        if (Math.abs(this.rheostat - this.targetRheostat) < 0.03) {
          this.movesRemaining += 1;
          this.audio.catchGrain();
          this.targetRheostat = Math.round((0.2 + Math.random() * 0.7) * 20) / 20;
        }
      }
    } else if (
      this.input.wasJustPressed("ArrowUp") ||
      this.input.wasJustPressed("KeyW") ||
      this.input.wasJustPressed("ArrowDown") ||
      this.input.wasJustPressed("KeyS") ||
      this.input.wasJustPressed("Space")
    ) {
      this.warningTimer = 1.4;
      this.warningMessage = "OUT OF MOVES! ADJUSTMENTS LOCKED";
    }

    // Smoothly interpolate conveyor speed from rheostat resistance
    const targetSpeed = 120 * (1.15 - this.rheostat);
    this.conveyorSpeed += (targetSpeed - this.conveyorSpeed) * Math.min(1, dt * 8);
    this.conveyorOffset = (this.conveyorOffset + this.conveyorSpeed * dt) % 32;

    // Steam vent (requires remaining moves)
    if (this.ventCooldown > 0) this.ventCooldown -= dt;
    if (this.warningTimer > 0) this.warningTimer -= dt;
    for (const c of this.conveyors) {
      if (c.dangerTimer > 0) c.dangerTimer -= dt;
    }
    if (this.input.wasJustPressed("Space") && this.ventCooldown <= 0 && this.movesRemaining > 0) {
      this.temp = Math.max(20, this.temp - 18);
      this.movesRemaining = Math.max(0, this.movesRemaining - 1);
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

      // Check collision with conveyor sections
      let hitConveyor = false;
      for (const c of this.conveyors) {
        if (this._pointToSegmentDist(g.x, g.y, c.x1, c.y1, c.x2, c.y2) <= g.radius + 8) {
          hitConveyor = true;
          if (g.type === "ember") {
            this.temp += 8;
            c.dangerTimer = 1.2;
            this.warningTimer = 1.8;
            this.warningMessage = "DANGER: EMBER HIT CONVEYOR!";
            this.audio.overheat();
            this._spawnBurst(g.x, g.y, "#ef4444");
          } else {
            this._spawnBurst(g.x, g.y, "#fbbf24");
          }
          this.grains.splice(i, 1);
          break;
        }
      }
      if (hitConveyor) continue;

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

    // Update animated transport grains (silos -> conveyor 1 -> transfer -> hopper/floor)
    this._updateTransportGrains(dt);

    // Check fail conditions
    if (this.temp >= 100) {
      this._triggerGameOver("RHEOSTAT OVERHEAT", "Coils exceeded 100°C. Vent steam with SPACE!");
    } else if (this.siloLoad <= 0) {
      this._triggerGameOver("SILO STARVATION", "Grain flow dropped to 0%. Catch more grain!");
    }

    this._emitHud();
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

    // Rheostat interactive gauge on left
    this._renderRheostatControl(24, 36, 20, 180);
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

    // Transport grains on conveyors & hoppers
    for (const tg of this.transportGrains) {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, 3, 0, Math.PI * 2);
      ctx.fill();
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

    // Visual warning banner for dangerous collisions or overheat
    if (this.warningTimer > 0 || this.temp >= 80) {
      const msg = this.warningTimer > 0 ? this.warningMessage : "WARNING: HIGH COIL TEMPERATURE!";
      ctx.fillStyle = "rgba(239, 68, 68, 0.88)";
      ctx.beginPath();
      ctx.roundRect(this.width / 2 - 190, 14, 380, 32, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(msg, this.width / 2, 35);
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

  _renderRheostatControl(x, y, w, h) {
    this._renderGauge(x, y, w, h, this.rheostat, "#f59e0b", `${Math.round(this.rheostat * 100)}Ω`);
    const ctx = this.ctx;

    // Target resistance notch (exact match refunds 1 move)
    const targetY = y + h * (1 - this.targetRheostat);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 6, targetY);
    ctx.lineTo(x + w + 6, targetY);
    ctx.stroke();

    const handleY = y + h * (1 - this.rheostat);
    ctx.fillStyle = "#fef3c7";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 4, handleY - 5, w + 8, 10, 4);
    ctx.fill();
    ctx.stroke();
  }

  _renderFactoryBackground(ctx) {
    // 1. Industrial sky & backdrop gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, "#1e242b");
    bgGrad.addColorStop(0.55, "#191512");
    bgGrad.addColorStop(1, "#0d0b09");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Terraced concrete/steel platforms (3 tiers)
    const terraces = [
      { x: 0, y: 165, w: 310, h: 16 },     // Upper-left receiving deck
      { x: 650, y: 150, w: 310, h: 16 },   // Upper-right elevator headhouse deck
      { x: 180, y: 310, w: 600, h: 14 },   // Mid-level processing catwalk
    ];
    for (const t of terraces) {
      ctx.fillStyle = "#2b2622";
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.strokeStyle = "#6b5438";
      ctx.lineWidth = 2;
      ctx.strokeRect(t.x, t.y, t.w, t.h);

      // Safety railing above each terrace
      ctx.strokeStyle = "#9ca3af";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y - 14);
      ctx.lineTo(t.x + t.w, t.y - 14);
      for (let rx = t.x + 16; rx < t.x + t.w; rx += 36) {
        ctx.moveTo(rx, t.y);
        ctx.lineTo(rx, t.y - 14);
      }
      ctx.stroke();
    }

    // 3. Grain Silos (Left & Right clusters)
    this._drawSilo(ctx, 56, 181, 66, 327, 0.72);
    this._drawSilo(ctx, 134, 210, 56, 298, 0.55);
    this._drawSilo(ctx, 742, 166, 72, 342, 0.85);
    this._drawSilo(ctx, 826, 198, 60, 310, 0.42);

    // 4. Grain Chutes (angled steel chutes feeding lower hoppers)
    this._drawChutePipe(ctx, 190, 235, 310, 310);
    this._drawChutePipe(ctx, 742, 220, 620, 310);

    // 5. Conveyor Belts (upper-left to center, and mid-tier)
    for (const c of this.conveyors) {
      this._drawConveyor(ctx, c.x1, c.y1, c.x2, c.y2, c.dangerTimer > 0);
    }

    // 6. Auger Hoppers (mid-tier & lower-tier)
    this._drawAugerHopper(ctx, 320, 324, 68, 48);
    this._drawAugerHopper(ctx, 640, 324, 68, 48);

    // 7. Warm amber industrial lighting
    for (let x = 220; x <= 740; x += 260) {
      const glow = ctx.createRadialGradient(x, 120, 4, x, 120, 130);
      glow.addColorStop(0, "rgba(245, 158, 11, 0.14)");
      glow.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 130, 120, 260, 260);
    }

    // 8. Factory floor
    ctx.fillStyle = "#19140f";
    ctx.fillRect(0, this.height - 32, this.width, 32);
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.height - 32);
    ctx.lineTo(this.width, this.height - 32);
    ctx.stroke();
  }

  _drawSilo(ctx, x, y, w, h, fillRatio) {
    // Domed roof
    ctx.fillStyle = "#4b5563";
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + w / 2, y, w / 2, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    // Silo body
    const bodyGrad = ctx.createLinearGradient(x, y, x + w, y);
    bodyGrad.addColorStop(0, "#2d2823");
    bodyGrad.addColorStop(0.4, "#524940");
    bodyGrad.addColorStop(1, "#221e1a");
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#181410";
    ctx.strokeRect(x, y, w, h);

    // Horizontal seam bands
    ctx.strokeStyle = "#29231d";
    ctx.lineWidth = 1.5;
    for (let sy = y + 36; sy < y + h - 20; sy += 36) {
      ctx.beginPath();
      ctx.moveTo(x, sy);
      ctx.lineTo(x + w, sy);
      ctx.stroke();
    }

    // Sight glass showing grain level
    const gx = x + w / 2 - 6;
    const gy = y + 28;
    const gh = Math.min(110, h - 60);
    ctx.fillStyle = "#110e0b";
    ctx.fillRect(gx, gy, 12, gh);
    ctx.fillStyle = "#f59e0b";
    const filled = gh * fillRatio;
    ctx.fillRect(gx + 2, gy + gh - filled, 8, filled);
  }

  _drawChutePipe(ctx, x1, y1, x2, y2) {
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  _drawConveyor(ctx, x1, y1, x2, y2, isDanger = false) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.hypot(x2 - x1, y2 - y1);

    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(angle);

    // Belt frame
    ctx.fillStyle = isDanger ? "#451a1a" : "#29231d";
    ctx.strokeStyle = isDanger ? "#ef4444" : "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -8, len, 16, 8);
    ctx.fill();
    ctx.stroke();

    // Moving belt cleats
    ctx.strokeStyle = "#52463a";
    ctx.lineWidth = 2;
    for (let tx = 8 + (this.conveyorOffset % 16); tx < len - 8; tx += 16) {
      ctx.beginPath();
      ctx.moveTo(tx, -7);
      ctx.lineTo(tx, 7);
      ctx.stroke();
    }

    // Rotating rollers
    const rollerAngle = (this.conveyorOffset / 32) * Math.PI * 2;
    for (let rx = 10; rx < len - 6; rx += 26) {
      ctx.fillStyle = "#9ca3af";
      ctx.beginPath();
      ctx.arc(rx, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + Math.cos(rollerAngle) * 4, Math.sin(rollerAngle) * 4);
      ctx.stroke();
    }

    // Golden grain mounds on belt (animated by conveyorOffset)
    ctx.fillStyle = "#fbbf24";
    for (let gx = 16 + this.conveyorOffset; gx < len - 14; gx += 32) {
      ctx.beginPath();
      ctx.arc(gx, -10, 5, Math.PI, 0);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawAugerHopper(ctx, cx, y, w, h) {
    // Funnel body
    ctx.fillStyle = "#3b332b";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, y);
    ctx.lineTo(cx + w / 2, y);
    ctx.lineTo(cx + 14, y + h);
    ctx.lineTo(cx - 14, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Auger screw spiral at base
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = -10; i <= 10; i += 5) {
      ctx.moveTo(cx + i - 3, y + h + 2);
      ctx.lineTo(cx + i + 3, y + h + 10);
    }
    ctx.stroke();
  }

  _updateTransportGrains(dt) {
    this.transportSpawnTimer += dt;
    const spawnRate = Math.max(0.12, 0.45 - this.conveyorSpeed * 0.002);
    if (this.transportSpawnTimer >= spawnRate && this.transportGrains.length < 40) {
      this.transportSpawnTimer = 0;
      // Spawn at start of Conveyor 1 (200, 145) -> (420, 175)
      this.transportGrains.push({
        x: 204,
        y: 135,
        vx: 0,
        vy: 0,
        stage: "belt1",
        t: 0,
      });
    }

    for (let i = this.transportGrains.length - 1; i >= 0; i--) {
      const g = this.transportGrains[i];
      if (g.stage === "belt1") {
        g.t += (this.conveyorSpeed / 222) * dt;
        g.x = 200 + g.t * 220;
        g.y = 145 + g.t * 30 - 10;
        if (g.t >= 1) {
          g.stage = "drop";
          g.vx = this.conveyorSpeed * 0.65;
          g.vy = 20;
        }
      } else if (g.stage === "drop") {
        g.vy += 320 * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;

        // Collide with mid-level terrace (x: 180..780, y: 310)
        if (g.y >= 307 && g.x >= 180 && g.x <= 780) {
          g.y = 307;
          g.vy = 0;
          g.vx *= 0.85;
          // Transfer into left auger hopper if near (320, 324)
          if (Math.abs(g.x - 320) < 34) {
            this.transportGrains.splice(i, 1);
            continue;
          }
        }

        // Collide with factory floor
        if (g.y >= this.height - 35) {
          this.transportGrains.splice(i, 1);
        }
      }
    }
  }

  _pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
}
