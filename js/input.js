export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();
    this.pointer = { x: 0, y: 0, down: false, clicked: false };

    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          code
        )
      ) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        this.justPressed.add(code);
      }
      this.keys.add(code);
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    if (this.canvas) {
      const updatePos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        this.pointer.x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
        this.pointer.y = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
      };
      this.canvas.addEventListener("mousedown", (e) => {
        updatePos(e);
        this.pointer.down = true;
        this.pointer.clicked = true;
      });
      window.addEventListener("mousemove", (e) => {
        if (this.pointer.down) updatePos(e);
      });
      window.addEventListener("mouseup", () => {
        this.pointer.down = false;
      });
    }
  }

  isDown(code) {
    return this.keys.has(code);
  }

  wasJustPressed(code) {
    return this.justPressed.has(code);
  }

  endFrame() {
    this.justPressed.clear();
    this.pointer.clicked = false;
  }
}
