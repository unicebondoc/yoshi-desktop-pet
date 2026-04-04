class BubbleManager {
  constructor() {
    this.el = document.getElementById('bubble');
    this.bodyEl = document.getElementById('bubble-body');
    this.textEl = document.getElementById('bubble-text');
    this.historyEl = document.getElementById('bubble-history');
    this.replyHintEl = document.getElementById('bubble-reply-hint');
    this.closeEl = document.getElementById('bubble-close');
    this.formEl = document.getElementById('bubble-reply-form');
    this.inputEl = document.getElementById('bubble-reply-input');
    this.sendBtn = document.getElementById('bubble-reply-send');
    this.ttsToggleBtn = document.getElementById('bubble-tts-toggle');
    this._replyHandler = null;
    this._theme = 'rpg';
    this._history = [];
    this._voiceAudio = null;
    this._maxHistoryRows = 24;
    this._ttsEnabled = true;
    /** When false: Stardew-style speech only (no input). True: full chat UI. */
    this._chatOpen = false;
    /** Ambient bubble auto-dismiss (e.g. 30s after AI speaks by itself). */
    this._autoHideTimer = null;

    this.formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = this.inputEl.value.trim();
      if (!text || !this._replyHandler) return;
      this.inputEl.value = '';
      this._addHistory(text, 'user');
      this.sendBtn.disabled = true;
      this.sendBtn.textContent = '…';
      try {
        const reply = await this._replyHandler(text);
        if (reply) {
          const clean = this._strip(reply);
          this._addHistory(clean, 'yoshi');
          if (this._ttsEnabled && window.tyche && window.tyche.speakPetReply) {
            try {
              const b64 = await window.tyche.speakPetReply(clean);
              if (b64) this.playVoiceBase64(b64);
            } catch (_) {}
          }
        }
      } finally {
        this.sendBtn.disabled = false;
        this.sendBtn.textContent = '▶';
      }
    });

    this.inputEl.addEventListener('mousedown', () => {
      if (window.tyche && window.tyche.setFocusable) {
        window.tyche.setFocusable(true);
        requestAnimationFrame(() => this.inputEl.focus());
      }
    });

    if (this.ttsToggleBtn) {
      this.ttsToggleBtn.addEventListener('mousedown', () => {
        if (window.tyche && window.tyche.setFocusable) window.tyche.setFocusable(true);
      });
      this.ttsToggleBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = !this._ttsEnabled;
        try {
          if (window.tyche && window.tyche.setTtsEnabled) {
            const r = await window.tyche.setTtsEnabled(next);
            if (r && typeof r.ttsEnabled === 'boolean') this._ttsEnabled = r.ttsEnabled;
            else this._ttsEnabled = next;
          } else {
            this._ttsEnabled = next;
          }
        } catch (_) {
          this._ttsEnabled = next;
        }
        this._reflectTtsToggle();
        if (!this._ttsEnabled && this._voiceAudio) {
          try {
            this._voiceAudio.pause();
          } catch (_) {}
          this._voiceAudio = null;
        }
      });
    }

    this.closeEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hide();
    });

    if (this.replyHintEl) {
      this.replyHintEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openChat();
      });
    }

    if (this.bodyEl) {
      this.bodyEl.addEventListener('click', (e) => {
        if (this._chatOpen) return;
        if (e.target.closest('#bubble-close')) return;
        if (e.target.closest('#bubble-reply-hint')) return;
        this.openChat();
      });
    }
  }

  syncTtsFromSettings(on) {
    this._ttsEnabled = on !== false;
    this._reflectTtsToggle();
  }

  _reflectTtsToggle() {
    if (!this.ttsToggleBtn) return;
    const on = !!this._ttsEnabled;
    this.ttsToggleBtn.textContent = on ? '🔊' : '🔇';
    this.ttsToggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.ttsToggleBtn.setAttribute('aria-label', on ? 'Voice on' : 'Voice off');
    this.ttsToggleBtn.title = on ? 'MiniMax voice: on (click to mute)' : 'Voice: off (click to speak replies)';
    this.ttsToggleBtn.classList.toggle('bubble-tts-off', !on);
  }

  _clearAutoHideTimer() {
    if (this._autoHideTimer) {
      clearTimeout(this._autoHideTimer);
      this._autoHideTimer = null;
    }
  }

  openChat() {
    this._clearAutoHideTimer();
    if (this._chatOpen) {
      if (window.tyche && window.tyche.setFocusable) {
        window.tyche.setFocusable(true);
        requestAnimationFrame(() => this.inputEl.focus());
      }
      return;
    }
    this._chatOpen = true;
    this.el.classList.add('bubble--chat');
    if (this.replyHintEl) this.replyHintEl.hidden = true;
    if (this.historyEl) this.historyEl.hidden = false;
    if (this.formEl) this.formEl.hidden = false;
    if (window.tyche && window.tyche.setFocusable) window.tyche.setFocusable(true);
    this._renderHistory();
    requestAnimationFrame(() => {
      try {
        this.inputEl.focus();
      } catch (_) {}
    });
  }

  _applySpeechLayout() {
    this._chatOpen = false;
    this.el.classList.remove('bubble--chat');
    if (this.replyHintEl) this.replyHintEl.hidden = false;
    if (this.historyEl) {
      this.historyEl.innerHTML = '';
      this.historyEl.hidden = true;
    }
    if (this.formEl) this.formEl.hidden = true;
    if (this.textEl) this.textEl.style.display = '';
  }

  /**
   * Ambient / TTS line: Stardew-style bubble only (no text box until user taps Reply or body).
   * @param {string} text
   * @param {{ autoHideMs?: number }} [options] — if autoHideMs > 0, bubble hides after that many ms unless chat is open.
   */
  show(text, options = {}) {
    this._clearAutoHideTimer();
    const clean = this._strip(text);
    this._applySpeechLayout();
    this._addHistory(clean, 'yoshi', { speechOnly: true });
    this.el.classList.remove('hidden');
    this.el.classList.add('visible');
    this._applyTheme();
    const ms = options && typeof options.autoHideMs === 'number' ? options.autoHideMs : 0;
    if (ms > 0) {
      this._autoHideTimer = setTimeout(() => {
        this._autoHideTimer = null;
        if (!this._chatOpen && this.el.classList.contains('visible')) this.hide();
      }, ms);
    }
  }

  hide() {
    this._clearAutoHideTimer();
    this.el.classList.remove('visible');
    this.el.classList.add('hidden');
    this._chatOpen = false;
    this.el.classList.remove('bubble--chat');
    if (this.replyHintEl) this.replyHintEl.hidden = false;
    if (this.formEl) this.formEl.hidden = true;
    if (this.historyEl) {
      this.historyEl.hidden = true;
    }
    if (this._voiceAudio) {
      try {
        this._voiceAudio.pause();
      } catch (_) {}
      this._voiceAudio = null;
    }
    if (window.tyche && window.tyche.setFocusable) {
      window.tyche.setFocusable(false);
    }
  }

  hydrateFromMain(rows) {
    if (!Array.isArray(rows) || !rows.length) return;
    this._history = [];
    for (const m of rows) {
      if (!m || !m.content) continue;
      const t = String(m.content).trim();
      if (!t) continue;
      const type = m.role === 'user' ? 'user' : 'yoshi';
      this._history.push({ text: t, type });
    }
    if (this._history.length > this._maxHistoryRows) {
      this._history = this._history.slice(-this._maxHistoryRows);
    }
    if (this._chatOpen) this._renderHistory();
  }

  playVoiceBase64(base64Mp3) {
    if (!base64Mp3 || typeof base64Mp3 !== 'string') return;
    try {
      if (this._voiceAudio) {
        this._voiceAudio.pause();
        this._voiceAudio = null;
      }
      const a = new Audio(`data:audio/mpeg;base64,${base64Mp3}`);
      this._voiceAudio = a;
      a.onended = () => {
        if (this._voiceAudio === a) this._voiceAudio = null;
      };
      a.play().catch(() => {});
    } catch (_) {}
  }

  setTheme(theme) {
    this._theme = ['rpg', 'pixel', 'neon'].includes(theme) ? theme : 'rpg';
    this._applyTheme();
  }

  setReplyHandler(fn) {
    this._replyHandler = typeof fn === 'function' ? fn : null;
  }

  _strip(text) {
    let s = typeof text === 'string' ? text.trim() : '';
    if (s.startsWith('Yoshi:')) s = s.slice(6).trim();
    return s || '...';
  }

  _applyTheme() {
    this.el.classList.remove('theme-pixel', 'theme-neon');
    if (this._theme === 'pixel') this.el.classList.add('theme-pixel');
    if (this._theme === 'neon') this.el.classList.add('theme-neon');
  }

  _addHistory(text, type, opts = {}) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return;
    this._history.push({ text: clean, type });
    if (this._history.length > this._maxHistoryRows) {
      this._history = this._history.slice(-this._maxHistoryRows);
    }
    if (opts.speechOnly || !this._chatOpen) {
      if (type === 'yoshi' && this.textEl) {
        this.textEl.textContent = clean;
      }
      return;
    }
    this._renderHistory();
  }

  _renderHistory() {
    if (!this._chatOpen) return;
    this.historyEl.innerHTML = '';
    this._history.forEach((item) => {
      const row = document.createElement('div');
      row.className = `bubble-history-item ${item.type || 'yoshi'}`;
      const label = item.type === 'user' ? 'You' : 'Yoshi';
      row.textContent = `${label}: ${item.text}`;
      this.historyEl.appendChild(row);
    });
    if (this.textEl) {
      this.textEl.style.display = this._history.length > 0 ? 'none' : '';
      if (!this._history.length) this.textEl.textContent = '';
    }
    const body = document.getElementById('bubble-body');
    if (body) {
      requestAnimationFrame(() => {
        body.scrollTop = body.scrollHeight;
      });
    }
  }
}
