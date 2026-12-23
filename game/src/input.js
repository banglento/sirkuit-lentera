// Keyboard + mouse input. Driving keys are held state; menu keys and clicks
// are queued as one-shot actions the main loop drains each frame.

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const mouse = { x: 0, y: 0, down: false, clicked: false };

  const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'];

  window.addEventListener('keydown', (e) => {
    if (DRIVE_KEYS.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    if (e.code === 'Enter') actions.push('confirm');
    if (e.code === 'KeyE' || e.code === 'ControlLeft' || e.code === 'ControlRight') actions.push('useItem');
    if (e.code === 'KeyP' || e.code === 'Escape') actions.push('pause');
    if (e.code === 'KeyR') actions.push('restart');
    if (e.code === 'KeyM') actions.push('mute');
    actions.push('anyKey');
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  }
  canvas.addEventListener('mousemove', toCanvas);
  canvas.addEventListener('mousedown', (e) => {
    toCanvas(e);
    mouse.down = true;
    mouse.clicked = true;
    actions.push('click');
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  return {
    mouse,
    actions,
    drainActions() {
      const out = actions.slice();
      actions.length = 0;
      mouse.clicked = false;
      return out;
    },
    // Current driving input for the player kart.
    drive() {
      const up = held.has('ArrowUp') || held.has('KeyW');
      const down = held.has('ArrowDown') || held.has('KeyS');
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      return {
        throttle: up ? 1 : down ? -1 : 0,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        drift: held.has('Space') || held.has('ShiftLeft') || held.has('ShiftRight'),
      };
    },
  };
}
