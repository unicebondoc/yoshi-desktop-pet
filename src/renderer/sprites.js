// Yoshi pixel sprite — FRONT-FACING, 20x20 grid, scale 5, 120x120 canvas
// Perfectly symmetric, clean round dino, no visible saddle from front.

const P = {
  '.': null,
  k: '#1a2a1a',
  G: '#47cc5c',
  H: '#7aee8e',
  D: '#2d9940',
  W: '#ffffff',
  B: '#101828',
  R: '#e84444',
  O: '#e89840',
  Y: '#ffd860',
  p: '#f06888',
  e: '#f0f8ec',
  s: '#58c850',
};

const SCALE = 5;
const GRID  = 20;
const PAD_X = 10;
const PAD_Y = 10;

function render(rows, bobY = 0) {
  const c = document.createElement('canvas');
  c.width = 120;
  c.height = 120;
  const ctx = c.getContext('2d');
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let col = 0; col < GRID; col++) {
      const ch = row[col] || '.';
      const color = P[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(PAD_X + col * SCALE, PAD_Y + r * SCALE + bobY, SCALE, SCALE);
    }
  }
  return c;
}

// All rows are perfectly symmetric around the vertical center (between cols 9-10).

const HEAD_TOP = [
  '....................',
  '........kkkk........',
  '......kkHHHHkk......',
  '.....kHGGGGGGHk.....',
];

const FACE_OPEN = [
  '....kGWWWGGWWWGk....',
  '....kGWBWGGWBWGk....',
  '....kGGGGGGGGGGk....',
  '.....kGGGGGGGGk.....',
  '......kGGDDGGk......',
];

const FACE_BLINK = [
  '....kGGGGGGGGGGk....',
  '....kGGkkGGkkGGk....',
  '....kGGGGGGGGGGk....',
  '.....kGGGGGGGGk.....',
  '......kGGDDGGk......',
];

const FACE_TALK = [
  '....kGWWWGGWWWGk....',
  '....kGWBWGGWBWGk....',
  '....kGGGGGGGGGGk....',
  '.....kGGGGGGGGk.....',
  '......kGGppGGk......',
];

const FACE_SURPRISE = [
  '....kWWWWGGWWWWk....',
  '....kWBBWGGWBBWk....',
  '....kGGGGGGGGGGk....',
  '.....kGGGGGGGGk.....',
  '......kGGDDGGk......',
];

const FACE_HAPPY = [
  '....kGGGGGGGGGGk....',
  '....kGHkkGGkkHGk....',
  '....kGGGGGGGGGGk....',
  '.....kGGGGGGGGk.....',
  '......kGGHHGGk......',
];

const BODY = [
  '......kkGGGGkk......',
  '.....kGGGGGGGGk.....',
  '....kGGGGGGGGGGk....',
  '....kGGGWWWWGGGk....',
  '.....kGGWWWWGGk.....',
  '.....kGGGGGGGGk.....',
  '......kGGGGGGk......',
];

const BODY_WAVE = [
  '......kkGGGGkk......',
  '.....kGGGGGGGGk.....',
  '..kGGkGGGGGGGGkGGk..',
  '....kGGGWWWWGGGk....',
  '.....kGGWWWWGGk.....',
  '.....kGGGGGGGGk.....',
  '......kGGGGGGk......',
];

const LEGS_STAND = [
  '......kGk..kGk......',
  '.....kOOk..kOOk.....',
  '.....kOYk..kYOk.....',
  '......kk....kk......',
];

const LEGS_WALK_A = [
  '.......kGkkGk.......',
  '......kOOkkOOk......',
  '......kOYkkYOk......',
  '.......kk..kk.......',
];

const LEGS_WALK_B = [
  '.....kGk....kGk.....',
  '....kOOk....kOOk....',
  '....kOYk....kYOk....',
  '.....kk......kk.....',
];

const F = {
  stand:   [...HEAD_TOP, ...FACE_OPEN,     ...BODY,      ...LEGS_STAND],
  blink:   [...HEAD_TOP, ...FACE_BLINK,    ...BODY,      ...LEGS_STAND],
  talk:    [...HEAD_TOP, ...FACE_TALK,     ...BODY,      ...LEGS_STAND],
  walkA:   [...HEAD_TOP, ...FACE_OPEN,     ...BODY,      ...LEGS_WALK_A],
  walkB:   [...HEAD_TOP, ...FACE_OPEN,     ...BODY,      ...LEGS_WALK_B],
  reactA:  [...HEAD_TOP, ...FACE_SURPRISE, ...BODY,      ...LEGS_STAND],
  happy:   [...HEAD_TOP, ...FACE_HAPPY,    ...BODY,      ...LEGS_STAND],
  waveA:   [...HEAD_TOP, ...FACE_OPEN,     ...BODY_WAVE, ...LEGS_STAND],
  waveB:   [...HEAD_TOP, ...FACE_HAPPY,    ...BODY_WAVE, ...LEGS_STAND],

  eggA: [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '.......kkkkkk.......',
    '.....kkeeeeeekk.....',
    '....keeeeeeeeeek....',
    '...keeeessseseek....',
    '...keeessssssseek...',
    '...keeessseseeeek...',
    '....keeeeeeeeeek....',
    '.....kkeeeeeekk.....',
    '.......kkkkkk.......',
    '....................',
  ],

  eggB: [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '......kkkkkk........',
    '....kkeeeeeekk......',
    '...keeeeeeeeeek.....',
    '..keeeessseseek.....',
    '..keeessssssseek....',
    '..keeessseseeeek....',
    '...keeeeeeeeeek.....',
    '....kkeeeeeekk......',
    '......kkkkkk........',
    '....................',
  ],
};

class SpriteManager {
  constructor(_style = 'classic') {
    this.frames = {};
    this._build();
  }

  getFrame(state, index) {
    const arr = this.frames[state] || this.frames.idle;
    return arr[index % arr.length];
  }

  frameCount(state) {
    return (this.frames[state] || this.frames.idle).length;
  }

  setStyle(_s) {}
  static styleNames() { return ['classic']; }

  _build() {
    const s0 = render(F.stand, 0);
    const s1 = render(F.stand, -1);
    const bl = render(F.blink, 0);
    this.frames.idle = [
      s0, s0, s1, s0,
      s0, s0, s1, s0,
      s0, s0, s0, s1,
      s0, s0, s0, s0,
      s0, s0, s1, s0,
      s0, s0, s0, bl,
    ];

    this.frames.walking = [
      render(F.walkA, -2),
      render(F.stand, 0),
      render(F.walkB, -2),
      render(F.stand, 0),
    ];

    this.frames.sleeping = [
      render(F.eggA, 0),
      render(F.eggB, 0),
    ];

    this.frames.talking = [
      render(F.talk, 0),
      render(F.stand, 0),
      render(F.talk, -1),
      render(F.stand, 0),
    ];

    this.frames.reacting = [
      render(F.reactA, 0),
      render(F.reactA, -6),
      render(F.reactA, -2),
    ];

    this.frames.petting = [
      render(F.happy, 0),
      render(F.happy, -2),
      render(F.happy, 0),
      render(F.happy, -2),
    ];

    this.frames.tricking = [
      render(F.waveA, -2),
      render(F.waveB, -1),
      render(F.waveA, -3),
      render(F.waveB, 0),
    ];

    this.frames.jumping = [
      render(F.reactA, 0),
      render(F.happy, 0),
      render(F.waveA, 0),
      render(F.stand, 0),
    ];
  }
}
