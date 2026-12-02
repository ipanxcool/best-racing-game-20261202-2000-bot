// Keyboard and mouse input. Arrows and WASD drive, Space brakes, Enter or a click confirms
// (start the race, restart after the finish). The pointer's position is kept so the title and
// finish screens can offer clickable buttons.

export const ACTION_CONFIRM = 1;

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'brake',
};

export function createInput(canvas) {
  const keys = { up: false, down: false, left: false, right: false, brake: false };
  let confirmQueued = false;
  const pointer = { x: 0, y: 0, clicked: false };

  function onKeyDown(event) {
    const action = KEYMAP[event.code];
    if (action) {
      keys[action] = true;
      event.preventDefault();
    }
    if (event.code === 'Enter' || event.code === 'Space') confirmQueued = true;
  }

  function onKeyUp(event) {
    const action = KEYMAP[event.code];
    if (action) keys[action] = false;
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    pointer.clicked = true;
    confirmQueued = true;
  }

  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);

  return {
    /** The player's drive input for this frame: throttle, brake and steer in -1..1. */
    drive() {
      return {
        throttle: keys.up ? 1 : 0,
        brake: keys.down || keys.brake ? 1 : 0,
        steer: (keys.left ? -1 : 0) + (keys.right ? 1 : 0),
      };
    },
    /** Take and clear any queued confirm (Enter, Space or click) since the last call. */
    takeConfirm() {
      const value = confirmQueued;
      confirmQueued = false;
      pointer.clicked = false;
      return value;
    },
    /** The pointer's current position in CSS pixels, for hover states on buttons. */
    pointer() {
      return { x: pointer.x, y: pointer.y };
    },
  };
}
