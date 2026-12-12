// Input: keyboard (arrows and WASD), mouse (hold to walk toward the pointer,
// click the panel buttons), and touch (a floating joystick wherever the thumb
// lands, plus the same buttons). The world only ever sees a direction vector
// and a handful of one-shot actions, so it never cares which device sent them.

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function createInput(canvas, stage) {
  const held = new Set();
  const pressed = new Set();
  let pointer = null;      // {x, y, down, id, startX, startY, touch}
  let click = null;        // a finished click in stage coordinates

  function toStage(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * stage.width,
      y: ((event.clientY - rect.top) / rect.height) * stage.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
    if (!event.repeat) pressed.add(event.code);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (event) => {
    const p = toStage(event);
    pointer = { ...p, startX: p.x, startY: p.y, down: true, id: event.pointerId, touch: event.pointerType === 'touch' };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const p = toStage(event);
    pointer.x = p.x;
    pointer.y = p.y;
  });
  function releasePointer(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const p = toStage(event);
    const moved = Math.hypot(p.x - pointer.startX, p.y - pointer.startY);
    if (moved < 14) click = { x: p.x, y: p.y };
    pointer = null;
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', () => { pointer = null; });

  return {
    /** The wanted walking direction, normalised, or {x:0,y:0} standing still. */
    direction(playerScreen) {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const dir = KEY_DIRS[code];
        if (dir) { x += dir[0]; y += dir[1]; }
      }
      if (x === 0 && y === 0 && pointer && pointer.down) {
        // Touch steers like a joystick from where the thumb landed; the mouse
        // steers toward the cursor itself, so the keeper follows your eye.
        const from = pointer.touch ? { x: pointer.startX, y: pointer.startY } : playerScreen;
        if (from) {
          const dx = pointer.x - from.x;
          const dy = pointer.y - from.y;
          const len = Math.hypot(dx, dy);
          if (len > (pointer.touch ? 18 : 26)) { x = dx / len; y = dy / len; }
        }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    get dashHeld() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
    /** One-shot actions since the last frame: start, flare, pause, mute, restart. */
    takeActions() {
      const actions = [];
      for (const code of pressed) {
        if (code === 'Enter' || code === 'Space') actions.push('confirm');
        else if (code === 'KeyE' || code === 'KeyF') actions.push('flare');
        else if (code === 'KeyP' || code === 'Escape') actions.push('pause');
        else if (code === 'KeyM') actions.push('mute');
        else if (code === 'KeyR') actions.push('restart');
        else if (code === 'KeyH') actions.push('help');
      }
      pressed.clear();
      if (click) {
        actions.push({ type: 'click', x: click.x, y: click.y });
        click = null;
      }
      return actions;
    },
    /** Where the touch joystick is, for the renderer to draw. */
    get joystick() {
      if (!pointer || !pointer.touch || !pointer.down) return null;
      return { baseX: pointer.startX, baseY: pointer.startY, x: pointer.x, y: pointer.y };
    },
  };
}
