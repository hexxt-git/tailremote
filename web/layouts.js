const WASD = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
const ARROWS = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];

const key = (code, name) => ({ type: 'key', code, name });
const click = (button, name) => ({ type: 'click', button, name });
const KEYBOARD = { type: 'keyboard' };
const ESCAPE = key('Escape');
const BACK = { type: 'combo', code: 'BracketLeft', art: 'previous', label: 'controls.back' };
const FORWARD = { type: 'combo', code: 'BracketRight', art: 'next', label: 'controls.forward' };

/**
 * On-screen controls by what they are for. Every variant lists `[anchor, x, y, size, control]`:
 * `left` and `right` measure x from that edge of the picture, `center` from its middle to the
 * control's middle, y goes up from the bottom, and `side` hangs in the middle of the right edge.
 * `size` is a number or `[width, height]`. `game` layouts hold keys down and turn a drag on the
 * picture into camera movement when `look` is set.
 */
export const LAYOUTS = {
  desktop: {
    mouse: { page: true },
    thumbs: {
      controls: [
        ['left', 0, 0, 56, KEYBOARD],
        ['right', 104, 0, [68, 92], { ...click(0), shape: 'startHalf' }],
        ['right', 73, 0, [26, 92], { type: 'wheel' }],
        ['right', 0, 0, [68, 92], { ...click(2), shape: 'endHalf' }],
      ],
    },
    stick: {
      controls: [
        ['left', 0, 0, 120, { type: 'pointerStick' }],
        ['left', 0, 134, 48, KEYBOARD],
        ['right', 60, 0, 64, click(0)],
        ['right', 0, 40, 56, click(2)],
        ['right', 0, 110, 84, { type: 'scrollStick' }],
      ],
    },
    spaces: {
      mac: true,
      controls: [
        ['center', -108, 0, [64, 52], { type: 'space', direction: 'left' }],
        ['center', -38, 0, [64, 52], { type: 'space', direction: 'up' }],
        ['center', 32, 0, [64, 52], { type: 'space', direction: 'right' }],
        ['center', 98, 0, 52, KEYBOARD],
      ],
    },
    minimal: { controls: [['right', 0, 0, 56, KEYBOARD]] },
  },

  reading: {
    strip: {
      controls: [
        ['side', 0, 0, [34, 176], { type: 'wheel' }],
        ['left', 0, 0, 52, BACK],
        ['left', 60, 0, 52, FORWARD],
        ['right', 60, 0, 52, click(2)],
        ['right', 0, 0, 52, KEYBOARD],
      ],
    },
    pages: {
      controls: [
        ['left', 0, 0, 52, BACK],
        ['left', 60, 0, 52, FORWARD],
        ['left', 0, 62, 52, KEYBOARD],
        ['left', 60, 62, 52, click(2)],
        ['right', 0, 0, 80, { ...key('PageDown'), art: 'down' }],
        ['right', 10, 92, 60, { ...key('PageUp'), art: 'up' }],
      ],
    },
  },

  shooter: {
    drag: {
      game: true,
      look: true,
      controls: [
        ['left', 0, 0, 124, { type: 'keyStick', keys: WASD, edge: 'ShiftLeft' }],
        ['left', 0, 138, 42, ESCAPE],
        ['left', 50, 138, 42, KEYBOARD],
        ['right', 62, 44, 76, click(0, 'fire')],
        ['right', 0, 66, 56, click(2, 'aim')],
        ['right', 0, 0, 58, key('Space', 'jump')],
        ['right', 144, 0, 48, key('KeyC', 'crouch')],
        ['right', 146, 62, 48, key('KeyR', 'reload')],
        ['right', 0, 132, 48, key('KeyE', 'use')],
        ['right', 106, 130, 42, key('Digit1')],
        ['right', 58, 130, 42, key('Digit2')],
      ],
    },
    sticks: {
      game: true,
      look: true,
      controls: [
        ['left', 0, 0, 124, { type: 'keyStick', keys: WASD, edge: 'ShiftLeft' }],
        ['left', 0, 138, 42, ESCAPE],
        ['left', 50, 138, 42, KEYBOARD],
        ['right', 0, 0, 112, { type: 'lookStick' }],
        ['right', 120, 0, 66, click(0, 'fire')],
        ['right', 122, 74, 56, click(2, 'aim')],
        ['right', 60, 120, 54, key('Space', 'jump')],
        ['right', 0, 120, 48, key('KeyR', 'reload')],
        ['right', 122, 138, 46, key('KeyC', 'crouch')],
        ['right', 0, 176, 44, key('KeyE', 'use')],
        ['right', 98, 188, 40, key('Digit1')],
        ['right', 52, 182, 40, key('Digit2')],
      ],
    },
    blocks: {
      game: true,
      look: true,
      controls: [
        // Holding Control would sprint too, but macOS turns Control with a click into a right
        // click, and Control with Space into the input language switch.
        ['left', 0, 0, 124, { type: 'keyStick', keys: WASD, edge: 'doubleTap' }],
        ['left', 0, 138, 42, ESCAPE],
        ['left', 50, 138, 42, KEYBOARD],
        ['right', 62, 42, 70, click(0, 'mine')],
        ['right', 0, 68, 56, click(2, 'place')],
        ['right', 0, 0, 60, key('Space', 'jump')],
        ['right', 144, 0, 48, key('ShiftLeft', 'sneak')],
        ['right', 146, 58, [32, 100], { type: 'wheel' }],
        ['right', 0, 134, 48, key('KeyE', 'items')],
        ['right', 58, 122, 44, key('KeyQ', 'drop')],
      ],
    },
  },

  platformer: {
    arrows: {
      game: true,
      controls: [
        ['left', 0, 0, 140, { type: 'keyPad', keys: ARROWS }],
        ['left', 0, 154, 42, ESCAPE],
        ['left', 50, 154, 42, KEYBOARD],
        ['right', 124, 0, 58, key('KeyZ')],
        ['right', 62, 22, 58, key('KeyX')],
        ['right', 0, 44, 58, key('KeyC')],
        ['right', 62, 92, 58, key('Space', 'jump')],
      ],
    },
    wasd: {
      game: true,
      controls: [
        ['left', 0, 0, 124, { type: 'keyStick', keys: WASD }],
        ['left', 0, 138, 42, ESCAPE],
        ['left', 50, 138, 42, KEYBOARD],
        ['right', 124, 0, 58, key('KeyJ')],
        ['right', 62, 22, 58, key('KeyK')],
        ['right', 0, 44, 58, key('KeyL')],
        ['right', 62, 92, 58, key('Space', 'jump')],
      ],
    },
    retro: {
      game: true,
      controls: [
        ['left', 0, 0, 140, { type: 'keyPad', keys: ARROWS }],
        ['left', 0, 154, 42, ESCAPE],
        ['left', 50, 154, 42, KEYBOARD],
        ['right', 54, 0, 54, key('KeyZ')],
        ['right', 0, 50, 54, key('KeyX')],
        ['right', 108, 50, 54, key('KeyA')],
        ['right', 54, 100, 54, key('KeyS')],
        ['right', 0, 166, [70, 34], key('Enter', 'start')],
        ['right', 80, 166, [70, 34], key('ShiftLeft', 'select')],
      ],
    },
  },

  strategy: {
    abilities: {
      game: true,
      controls: [
        ['left', 0, 0, 40, KEYBOARD],
        ['left', 0, 48, 40, ESCAPE],
        ['left', 0, 96, 40, key('Tab')],
        ['center', -93, 0, 56, key('KeyQ')],
        ['center', -31, 0, 56, key('KeyW')],
        ['center', 31, 0, 56, key('KeyE')],
        ['center', 93, 0, 56, key('KeyR')],
        ['center', -96, 64, 42, key('KeyD')],
        ['center', -48, 64, 42, key('KeyF')],
        ['center', 0, 64, 42, key('Digit1')],
        ['center', 48, 64, 42, key('Digit2')],
        ['center', 96, 64, 42, key('Digit3')],
        ['right', 0, 0, 40, key('KeyB')],
        ['right', 0, 114, 64, click(2, 'move')],
      ],
    },
    groups: {
      game: true,
      controls: [
        ['left', 0, 0, 40, KEYBOARD],
        ['left', 0, 48, 40, ESCAPE],
        ['left', 0, 104, 108, { type: 'keyPad', keys: ARROWS }],
        ...[1, 2, 3, 4, 5].map((n) => ['center', (n - 3) * 50, 0, 44, key('Digit' + n)]),
        ['center', -100, 52, 44, key('ShiftLeft')],
        ['center', -50, 52, 44, key('ControlLeft')],
        ['center', 0, 52, 44, key('KeyA', 'attack')],
        ['center', 50, 52, 44, key('KeyS', 'stop')],
        ['center', 100, 52, 44, key('KeyH', 'hold')],
        ['right', 0, 104, 64, click(2, 'move')],
      ],
    },
  },

  racing: {
    pedals: {
      game: true,
      controls: [
        ['left', 0, 0, 76, { ...key('ArrowLeft'), art: 'previous' }],
        ['left', 84, 0, 76, { ...key('ArrowRight'), art: 'next' }],
        ['left', 0, 90, 42, ESCAPE],
        ['left', 50, 90, 42, KEYBOARD],
        ['right', 0, 0, [68, 104], { ...key('ArrowUp', 'gas'), art: 'up', shape: 'pedal' }],
        ['right', 78, 0, [68, 76], { ...key('ArrowDown', 'brake'), art: 'down', shape: 'pedal' }],
        ['right', 0, 116, 54, key('Space', 'drift')],
        ['right', 64, 116, 54, key('ShiftLeft', 'boost')],
      ],
    },
    stick: {
      game: true,
      controls: [
        ['left', 0, 0, 124, { type: 'keyStick', keys: [null, 'KeyA', null, 'KeyD'] }],
        ['left', 0, 138, 42, ESCAPE],
        ['left', 50, 138, 42, KEYBOARD],
        ['right', 0, 0, [68, 104], { ...key('KeyW', 'gas'), shape: 'pedal' }],
        ['right', 78, 0, [68, 76], { ...key('KeyS', 'brake'), shape: 'pedal' }],
        ['right', 0, 116, 54, key('Space', 'drift')],
        ['right', 64, 116, 54, key('ShiftLeft', 'boost')],
      ],
    },
  },

  media: {
    player: {
      controls: [
        ['left', 0, 0, 48, KEYBOARD],
        ['center', -74, 0, 56, { ...key('ArrowLeft'), art: 'rewind' }],
        ['center', 0, 0, 72, { ...key('Space'), art: 'play' }],
        ['center', 74, 0, 56, { ...key('ArrowRight'), art: 'skip' }],
        ['right', 0, 58, 48, { ...key('ArrowUp'), art: 'louder' }],
        ['right', 0, 0, 48, { ...key('ArrowDown'), art: 'quieter' }],
        ['right', 0, 116, 48, { ...key('KeyF'), art: 'full' }],
      ],
    },
    slides: {
      controls: [
        ['left', 0, 0, 92, { ...key('ArrowLeft'), art: 'previous' }],
        ['right', 0, 0, 92, { ...key('ArrowRight'), art: 'next' }],
        ['center', -26, 0, 44, ESCAPE],
        ['center', 26, 0, 44, KEYBOARD],
      ],
    },
  },
};

export const LAYOUT_IDS = Object.entries(LAYOUTS).flatMap(([group, variants]) => Object.keys(variants).map((name) => `${group}.${name}`));

export function layoutOf(id) {
  const [group, name] = id.split('.');
  return LAYOUTS[group][name];
}

/** Where a control sits in a picture area of `width` by `height`, measured from its top left. */
export function place([anchor, x, y, size], { width, height, margin = 14, mirror = false }) {
  const [w, h] = Array.isArray(size) ? size : [size, size];
  if (anchor === 'side') return { x: mirror ? 6 : width - 6 - w, y: (height - h) / 2, w, h };
  const top = height - margin - y - h;
  if (anchor === 'center') return { x: width / 2 + x - w / 2, y: top, w, h };
  const atLeft = (anchor === 'left') !== mirror;
  return { x: atLeft ? margin + x : width - margin - x - w, y: top, w, h };
}

/** Controls any layout can have on top of its own: where they would rather go, and in which size. */
export const EXTRAS = {
  spacesStick: { side: 'left', sizes: [52], control: { type: 'spaces' }, like: ['spaces', 'space'], mac: true },
  rightClick: { side: 'right', sizes: [52], control: click(2), like: ['click2'] },
  scrollWheel: { side: 'right', sizes: [[34, 150], [34, 110], [34, 76]], control: { type: 'wheel' }, like: ['wheel', 'scrollStick'] },
  talkButton: { side: 'left', sizes: [52, 44], control: { type: 'talk' }, like: ['talk'] },
};
/** Above the keyboard button of the page's own mouse. */
const PAGE_TALK = ['center', 135, 72, 46, EXTRAS.talkButton.control];

/** Whether an extra adds something: the page's own mouse and some layouts already have it. */
export function takesExtra(id, name) {
  const { page, controls = [] } = layoutOf(id);
  const { like } = EXTRAS[name];
  if (page) return ['spacesStick', 'talkButton'].includes(name);
  return !controls.some(([, , , , { type, button }]) => like.includes(type) || like.includes(type + button));
}

const SMALLEST = { width: 360, height: 320 };
const MARGIN = 14;
const TOOLBAR = 40;
const APART = 6;
const STEP = 2;

/** The free spot closest to the corner, on the smallest screen: larger ones only add room. */
function findSpot({ side, sizes, control }, taken) {
  // The centre stays put when the sides are swapped, so both ways round have to fit.
  const views = [false, true].map((mirror) => ({
    mirror,
    boxes: taken.map((other) => {
      const box = place(other, { ...SMALLEST, mirror });
      return other[0] === 'side' ? { ...box, y: 0, h: SMALLEST.height } : box;
    }),
  }));
  const isFree = (spot) => views.every(({ mirror, boxes }) => {
    const box = place(spot, { ...SMALLEST, mirror });
    return box.y >= TOOLBAR && box.x >= MARGIN && box.x + box.w <= SMALLEST.width - MARGIN &&
      boxes.every((b) => box.x + box.w + APART <= b.x || b.x + b.w + APART <= box.x ||
        box.y + box.h + APART <= b.y || b.y + b.h + APART <= box.y);
  });
  for (const size of sizes) {
    let best = null;
    for (const anchor of [side, side === 'left' ? 'right' : 'left']) {
      for (let y = 0; y < SMALLEST.height; y += STEP) {
        for (let x = 0; x < SMALLEST.width / 2; x += STEP) {
          const cost = x + y + (anchor === side ? 0 : 60);
          if (best && cost >= best.cost) break;
          const spot = [anchor, x, y, size, control];
          if (isFree(spot)) best = { spot, cost };
        }
      }
    }
    if (best) return best.spot;
  }
  return null;
}

/** A layout's controls with the wanted extras fitted in. */
export function controlsOf(id, extras = []) {
  const controls = [...layoutOf(id).controls ?? []];
  if (layoutOf(id).page) return extras.includes('talkButton') ? [PAGE_TALK] : [];
  for (const name of Object.keys(EXTRAS)) {
    if (!extras.includes(name) || !takesExtra(id, name)) continue;
    const spot = findSpot(EXTRAS[name], controls);
    if (spot) controls.push(spot);
  }
  return controls;
}

/** Which keys a stick or pad pushed to `dx, dy` holds: one, or two on a diagonal. */
export function pushedKeys([up, left, down, right], dx, dy, deadZone) {
  if (Math.hypot(dx, dy) < deadZone) return [];
  const octant = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const keys = [];
  if (up || down) {
    if ([-3, -2, -1].includes(octant)) keys.push(up);
    if ([1, 2, 3].includes(octant)) keys.push(down);
  }
  if (up || down ? [-1, 0, 1].includes(octant) : dx > 0) keys.push(right);
  if (up || down ? [3, 4, -4, -3].includes(octant) : dx < 0) keys.push(left);
  return keys.filter(Boolean);
}
