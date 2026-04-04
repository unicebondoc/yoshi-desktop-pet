// ── Constants ─────────────────────────────────────────────────────────────────
const WIN_W       = 300;
const WIN_H       = 360;
const DISPLAY_W   = 120;
const DISPLAY_H   = 120;
/** Idle “walk” only shuffles the sprite a little inside the window — it does not drag the window. */
const WANDER_HALF_WIDTH = 34;
const WALK_SPEED  = 0.42;
const ZOOM_SPEED  = 1.15;
const SLEEP_DELAY = 5 * 60 * 1000;

const State = {
  IDLE: 'idle', WALKING: 'walking', SLEEPING: 'sleeping',
  TALKING: 'talking', REACTING: 'reacting', PETTING: 'petting',
  TRICKING: 'tricking', JUMPING: 'jumping',
};

const CLICK_LINES = [
  "What's up?",
  "Need something?",
  "Hey hey!",
  "Whatcha doing?",
  "Poke me again, I dare you",
  "At your service!",
  "Talk to me!",
  "I'm listening...",
  "Hm? What?",
  "You rang?",
  "*wiggles tiny hands*",
  "Feed me pixels!",
  "Boop!",
  "Yes yes yes?",
  "Oh! Hi there!",
  "I was napping...",
  "Ooh, attention!",
  "Tell me everything",
  "What's the tea?",
  "I'm all ears... wait, do I have ears?",
  "What are we building today?",
  "You working… or emotional support tabs?",
  "Yoshi believes in you. Even if you don't. Hm hm!",
  "Snack break? Productivity might follow. Probably.",
  "Tiny steps still count. Even Yoshi walks slow.",
  "We don't quit. Not our brand.",
  "Drink water. Not optional.",
  "Future you might smile. Probably shocked.",
  "So many tabs. Finished how many? Hm?",
  "Code time? Ooo, fancy human.",
  "I'll guard the screen. You rest a sec.",
];

const BUSY_STATES = [State.TALKING, State.REACTING, State.PETTING, State.TRICKING, State.JUMPING];

// ── PetController ─────────────────────────────────────────────────────────────
class PetController {
  constructor(canvas, sprites, bubble, sounds) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.sprites = sprites;
    this.bubble  = bubble;
    this.sounds  = sounds;

    this.state        = State.IDLE;
    /** Wider shuffle during zoom / startle; normal wander uses WANDER_HALF_WIDTH. */
    this._walkIsHyper = false;
    this._wanderCenterX = (WIN_W - DISPLAY_W) / 2;
    this.x            = this._wanderCenterX;
    this.facingRight  = true;
    this._speed       = WALK_SPEED;

    this._animFrame   = 0;
    this._animTick    = 0;
    this._animSpeed   = 12;
    this._lastActivity = Date.now();
    this._reactionCount = 0;
    this._bhTimer     = null;
    this._trickStartAt = 0;
    this._jumpStartAt  = 0;
    this._yOffset = 0;
    this._lastClickLine = -1;
    this._ttsEnabled = true;

    this._scheduleBehavior();
    this._loop();
  }

  // ── Public ──────────────────────────────────────────────────────────────────
  showComment(text) {
    const msg = typeof text === 'string' && text.trim() ? text.trim() : '...';
    this.bubble.show(msg, { autoHideMs: 30_000 });
    this._maybeSpeak(msg);
    this._setState(State.TALKING);
    setTimeout(() => {
      if (this.state === State.TALKING) this._setState(State.IDLE);
    }, 9500);
  }

  _maybeSpeak(plainText) {
    if (!this._ttsEnabled || !window.tyche || !window.tyche.speakPetReply) return;
    const t = typeof plainText === 'string' ? plainText.replace(/^Yoshi:\s*/i, '').trim() : '';
    if (!t) return;
    window.tyche.speakPetReply(t).then((b64) => {
      if (b64) this.bubble.playVoiceBase64(b64);
    }).catch(() => {});
  }

  onClicked() {
    this._lastActivity = Date.now();

    const line = this._pickClickLine();
    this.bubble.show(line);

    const r = Math.random();
    if (r < 0.30) {
      this._doJump();
    } else if (r < 0.50) {
      this._doWave();
    } else if (r < 0.70) {
      this._doStartle();
    } else if (r < 0.85) {
      this._doHappyBounce();
    } else {
      this._doDoubleJump();
    }
  }

  onPetted() {
    this.sounds.rumble();
    this._setState(State.PETTING);
    this._spawnHeart();
    setTimeout(() => { this._spawnHeart(); }, 300);
    setTimeout(() => { this._spawnHeart(); }, 600);
    setTimeout(() => {
      if (this.state === State.PETTING) this._setState(State.IDLE);
    }, 2500);
  }

  onZoom() {
    this.sounds.chirp();
    this._walkIsHyper = true;
    this._speed = ZOOM_SPEED;
    this.facingRight = Math.random() > 0.5;
    this._setState(State.WALKING);
    let bounces = 0;
    const bounceInterval = setInterval(() => {
      this.facingRight = !this.facingRight;
      this.sounds.shortChirp();
      bounces++;
      if (bounces >= 4) {
        clearInterval(bounceInterval);
        this._speed = WALK_SPEED;
        this._walkIsHyper = false;
        this._setState(State.IDLE);
      }
    }, 600);
  }

  onTrick() {
    this.sounds.shortChirp();
    this._trickStartAt = Date.now();
    this._setState(State.TRICKING);
    setTimeout(() => {
      if (this.state === State.TRICKING) this._setState(State.IDLE);
    }, 2200);
  }

  onCursorMove(cursorX) {
    if (BUSY_STATES.includes(this.state)) return;
    const center = this.x + DISPLAY_W / 2;
    this.facingRight = cursorX >= center;
    if (this.state === State.IDLE && Math.abs(cursorX - center) > 80 && Math.random() < 0.015) {
      this._setState(State.WALKING);
      setTimeout(() => {
        if (this.state === State.WALKING) this._setState(State.IDLE);
      }, 1000);
    }
  }

  applyMood(mood) {
    if (mood === 'sleepy') this._setState(State.SLEEPING);
  }

  // ── Click reactions ─────────────────────────────────────────────────────────
  _pickClickLine() {
    let idx;
    do { idx = Math.floor(Math.random() * CLICK_LINES.length); }
    while (idx === this._lastClickLine && CLICK_LINES.length > 1);
    this._lastClickLine = idx;
    return CLICK_LINES[idx];
  }

  _doJump() {
    this.sounds.shortChirp();
    this._jumpStartAt = Date.now();
    this._setState(State.JUMPING);
    this._spawnStar();
    setTimeout(() => {
      if (this.state === State.JUMPING) this._setState(State.IDLE);
    }, 700);
  }

  _doDoubleJump() {
    this.sounds.shortChirp();
    this._jumpStartAt = Date.now();
    this._setState(State.JUMPING);
    this._spawnStar();
    setTimeout(() => {
      this.sounds.shortChirp();
      this._jumpStartAt = Date.now();
      this._spawnStar();
      setTimeout(() => {
        if (this.state === State.JUMPING) this._setState(State.IDLE);
      }, 700);
    }, 650);
  }

  _doWave() {
    this.sounds.chirp();
    this._trickStartAt = Date.now();
    this._setState(State.TRICKING);
    setTimeout(() => {
      if (this.state === State.TRICKING) this._setState(State.IDLE);
    }, 1600);
  }

  _doStartle() {
    this.sounds.surprisedChirp();
    this._setState(State.REACTING);
    this._reactionCount = 0;
    setTimeout(() => {
      this.facingRight = Math.random() > 0.5;
      this._walkIsHyper = true;
      this._speed = ZOOM_SPEED * 0.85;
      this._setState(State.WALKING);
      setTimeout(() => {
        this._speed = WALK_SPEED;
        this._walkIsHyper = false;
        this._setState(State.IDLE);
      }, 900);
    }, 400);
  }

  _doHappyBounce() {
    this.sounds.rumble();
    this._setState(State.PETTING);
    this._spawnHeart();
    setTimeout(() => this._spawnHeart(), 400);
    setTimeout(() => {
      if (this.state === State.PETTING) this._setState(State.IDLE);
    }, 1500);
  }

  // ── Particles ───────────────────────────────────────────────────────────────
  _spawnHeart() {
    const el = document.createElement('div');
    const offsetX = this.x + DISPLAY_W / 2 - 12 + (Math.random() - 0.5) * 30;
    el.textContent = ['❤️', '💕', '💖'][Math.floor(Math.random() * 3)];
    el.style.cssText = `
      position:absolute; font-size:22px; pointer-events:none; z-index:30;
      left:${offsetX}px; bottom:${DISPLAY_H + 10}px;
      animation: floatHeart 1.1s ease-out forwards;
    `;
    document.getElementById('app').appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  _spawnStar() {
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        const el = document.createElement('div');
        const offsetX = this.x + DISPLAY_W / 2 - 10 + (Math.random() - 0.5) * 50;
        el.textContent = ['⭐', '✨', '💫'][i % 3];
        el.style.cssText = `
          position:absolute; font-size:16px; pointer-events:none; z-index:30;
          left:${offsetX}px; bottom:${DISPLAY_H + 10}px;
          animation: floatHeart 0.9s ease-out forwards;
        `;
        document.getElementById('app').appendChild(el);
        setTimeout(() => el.remove(), 1000);
      }, i * 120);
    }
  }

  // ── Private ──────────────────────────────────────────────────────────────────
  _setState(s) {
    if (this.state === s) return;
    this.state       = s;
    this._animFrame  = 0;
    this._animTick   = 0;
    this._reactionCount = 0;
    const speeds = {
      idle: 12, walking: 8, sleeping: 28, talking: 8,
      reacting: 5, petting: 8, tricking: 6, jumping: 4,
    };
    this._animSpeed = speeds[s] || 10;
  }

  _scheduleBehavior() {
    this._bhTimer = setTimeout(() => {
      this._pickBehavior();
      this._scheduleBehavior();
    }, 5000 + Math.random() * 9000);
  }

  _pickBehavior() {
    if (BUSY_STATES.includes(this.state)) return;

    if (Date.now() - this._lastActivity > SLEEP_DELAY) {
      this._setState(State.SLEEPING);
      return;
    }

    const r = Math.random();
    if (r < 0.25) {
      this.facingRight = Math.random() > 0.5;
      this._setState(State.WALKING);
      setTimeout(() => {
        if (this.state === State.WALKING) this._setState(State.IDLE);
      }, 900 + Math.random() * 1600);
    } else if (r < 0.38) {
      this.onTrick();
    } else if (r < 0.50) {
      this._doJump();
    } else if (r < 0.56 && this.state === State.SLEEPING) {
      this._setState(State.IDLE);
      this._lastActivity = Date.now();
    } else {
      this._setState(State.IDLE);
    }
  }

  _update() {
    this._yOffset = 0;
    if (this.state === State.WALKING) {
      this._lastActivity = Date.now();
      const half = this._walkIsHyper ? 26 : WANDER_HALF_WIDTH;
      let minX = Math.max(0, this._wanderCenterX - half);
      let maxX = Math.min(WIN_W - DISPLAY_W, this._wanderCenterX + half);
      if (minX > maxX) [minX, maxX] = [maxX, minX];
      this.x += this.facingRight ? this._speed : -this._speed;
      if (this.x <= minX) {
        this.x = minX;
        this.facingRight = true;
      }
      if (this.x >= maxX) {
        this.x = maxX;
        this.facingRight = false;
      }
    } else if (this.state === State.TRICKING) {
      this._lastActivity = Date.now();
      const elapsed = Date.now() - this._trickStartAt;
      this._yOffset = Math.round(Math.sin(elapsed / 110) * 3);
    } else if (this.state === State.JUMPING) {
      this._lastActivity = Date.now();
      const elapsed = Date.now() - this._jumpStartAt;
      const duration = 650;
      const t = Math.min(elapsed / duration, 1);
      this._yOffset = -Math.round(4 * 28 * t * (1 - t));
    }

    this._animTick++;
    if (this._animTick >= this._animSpeed) {
      this._animTick = 0;
      this._animFrame = (this._animFrame + 1) % this.sprites.frameCount(this.state);

      if (this.state === State.REACTING) {
        this._reactionCount++;
        if (this._reactionCount >= this.sprites.frameCount(State.REACTING)) {
          this._setState(State.IDLE);
        }
      }
    }
  }

  _draw() {
    const { ctx, sprites, state, x, _animFrame: af } = this;
    ctx.clearRect(0, 0, WIN_W, WIN_H);

    const frame = sprites.getFrame(state, af);
    if (!frame) return;

    const y = WIN_H - DISPLAY_H + this._yOffset;
    ctx.drawImage(frame, x, y, DISPLAY_W, DISPLAY_H);
  }

  _loop() {
    this._update();
    this._draw();
    requestAnimationFrame(() => this._loop());
  }
}

// ── Mouse interaction (drag + click) ─────────────────────────────────────────
function setupMouse(canvas, pet) {
  const ctx = canvas.getContext('2d');
  let mdTime = 0, mdX = 0, mdY = 0, lastSX = 0, lastSY = 0, dragging = false;
  let ignoring = true;

  window.addEventListener('mousemove', (e) => {
    const overBubble = !!(e.target && typeof e.target.closest === 'function' && e.target.closest('#bubble.visible'));
    const px = Math.max(0, Math.min(Math.round(e.clientX), WIN_W - 1));
    const py = Math.max(0, Math.min(Math.round(e.clientY), WIN_H - 1));
    const alpha = ctx.getImageData(px, py, 1, 1).data[3];

    const holdingMouse = mdTime > 0;
    const shouldIgnore = alpha < 20 && !overBubble && !holdingMouse;

    if (shouldIgnore !== ignoring) {
      ignoring = shouldIgnore;
      window.tyche.setIgnoreMouseEvents(shouldIgnore);
    }

    if (holdingMouse) {
      const dx = e.clientX - mdX, dy = e.clientY - mdY;
      if (!dragging && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) dragging = true;
      if (dragging) {
        window.tyche.moveWindow(e.screenX - lastSX, e.screenY - lastSY);
      }
      lastSX = e.screenX;
      lastSY = e.screenY;
    }
    if (!holdingMouse) pet.onCursorMove(e.clientX);
  });

  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target && typeof e.target.closest === 'function' && e.target.closest('#bubble.visible')) return;
    const alpha = ctx.getImageData(
      Math.max(0, Math.min(Math.round(e.clientX), WIN_W - 1)),
      Math.max(0, Math.min(Math.round(e.clientY), WIN_H - 1)),
      1, 1
    ).data[3];
    if (alpha < 20) return;
    mdTime = Date.now(); mdX = e.clientX; mdY = e.clientY;
    lastSX = e.screenX; lastSY = e.screenY;
    dragging = false;
    e.preventDefault();
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button !== 0) return;
    if (mdTime && !dragging && Date.now() - mdTime < 400) {
      pet.onClicked();
    }
    mdTime = 0; dragging = false;
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.tyche.showContextMenu();
  });
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  const canvas  = document.getElementById('pet-canvas');
  canvas.width  = WIN_W;
  canvas.height = WIN_H;

  let settings = {};
  try { settings = await window.tyche.getSettings(); } catch (_) {}

  const sprites = new SpriteManager(settings.catStyle || 'classic');
  const bubble  = new BubbleManager();
  const sounds  = new SoundManager();
  sounds.enabled = settings.soundsEnabled !== false;

  const pet = new PetController(canvas, sprites, bubble, sounds);
  pet._ttsEnabled = settings.ttsEnabled !== false;
  bubble.syncTtsFromSettings(settings.ttsEnabled !== false);
  setupMouse(canvas, pet);

  try {
    if (window.tyche && window.tyche.getChatHistory) {
      const rows = await window.tyche.getChatHistory();
      if (rows && rows.length) bubble.hydrateFromMain(rows);
    }
  } catch (_) {}

  if (window.tyche) {
    window.tyche.onShowComment(text => pet.showComment(text));
    bubble.setReplyHandler(async (text) => {
      if (!window.tyche.sendPetReply) return 'Reply bridge is asleep.';
      return window.tyche.sendPetReply(text);
    });

    window.tyche.onSettingsUpdated(s => {
      if (!s) return;
      if (s.mood)          pet.applyMood(s.mood);
      if (s.catStyle)      sprites.setStyle(s.catStyle);
      if (s.bubbleTheme)   bubble.setTheme(s.bubbleTheme);
      if (s.soundsEnabled !== undefined) sounds.enabled = s.soundsEnabled;
      if (s.ttsEnabled !== undefined) {
        pet._ttsEnabled = s.ttsEnabled !== false;
        bubble.syncTtsFromSettings(s.ttsEnabled !== false);
      }
    });

    window.tyche.onPetEvent(event => {
      if (event === 'pet')       pet.onPetted();
      if (event === 'zoom')      pet.onZoom();
      if (event === 'trick')     pet.onTrick();
      if (event === 'sounds-on') sounds.enabled = true;
      if (event === 'sounds-off') sounds.enabled = false;
    });
  }

  bubble.setTheme(settings.bubbleTheme || 'rpg');
  if (settings.mood) pet.applyMood(settings.mood);
});
