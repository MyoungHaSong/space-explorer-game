// Keyboard and mouse state, sampled once per frame by the active mode.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, left: false, right: false, clicked: false, rightClicked: false, wheel: 0 };

  const keyName = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);

  window.addEventListener('keydown', (e) => {
    const k = keyName(e);
    if (!held.has(k)) pressed.add(k);
    held.add(k);
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(keyName(e)));
  window.addEventListener('blur', () => {
    held.clear();
    mouse.left = mouse.right = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  canvas.addEventListener('mousedown', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    if (e.button === 0) { mouse.left = true; mouse.clicked = true; }
    if (e.button === 2) { mouse.right = true; mouse.rightClicked = true; }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    mouse.wheel += Math.sign(e.deltaY);
    e.preventDefault();
  }, { passive: false });

  return {
    mouse,
    /** True while any of the named keys is held. */
    down: (...keys) => keys.some((k) => held.has(k)),
    /** True on the frame any of the named keys went down. */
    hit: (...keys) => keys.some((k) => pressed.has(k)),
    /** Clears the per-frame edges; called at the end of every frame. */
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
      mouse.rightClicked = false;
      mouse.wheel = 0;
    },
    /** Lets scripted screenshots and tests press keys without a real keyboard. */
    simulate(key, isDown) {
      if (isDown) { if (!held.has(key)) pressed.add(key); held.add(key); } else held.delete(key);
    },
  };
}
