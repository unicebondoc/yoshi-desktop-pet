class BubbleManager {
  constructor() {
    this.el = document.getElementById('bubble');
    this.textEl = document.getElementById('bubble-text');
    this.historyEl = document.getElementById('bubble-history');
    this.closeEl = document.getElementById('bubble-close');
    this.formEl = document.getElementById('bubble-reply-form');
    this.inputEl = document.getElementById('bubble-reply-input');
    this.sendBtn = document.getElementById('bubble-reply-send');
    this._timer = null;
    this._replyHandler = null;
    this._theme = 'rpg';
    this._history = [];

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
          this.textEl.textContent = clean;
          this._addHistory(clean, 'yoshi');
        }
        this._restartTimer();
      } finally {
        this.sendBtn.disabled = false;
        this.sendBtn.textContent = '▶';
      }
    });

    this.inputEl.addEventListener('focus', () => {
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    });
    this.inputEl.addEventListener('blur', () => this._restartTimer());

    this.inputEl.addEventListener('mousedown', () => {
      if (window.tyche && window.tyche.setFocusable) {
        window.tyche.setFocusable(true);
        requestAnimationFrame(() => this.inputEl.focus());
      }
    });

    this.closeEl.addEventListener('click', () => this.hide());
  }

  show(text) {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    const clean = this._strip(text);
    this.textEl.textContent = clean;
    this._history = [];
    this._renderHistory();
    this.el.classList.remove('hidden');
    this.el.classList.add('visible');
    this._applyTheme();
    this._restartTimer();
  }

  hide() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    this.el.classList.remove('visible');
    this.el.classList.add('hidden');
    if (window.tyche && window.tyche.setFocusable) {
      window.tyche.setFocusable(false);
    }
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

  _restartTimer() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    this._timer = setTimeout(() => this.hide(), 20000);
  }

  _addHistory(text, type) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return;
    this._history.push({ text: clean, type });
    if (this._history.length > 6) this._history = this._history.slice(-6);
    this._renderHistory();
  }

  _renderHistory() {
    this.historyEl.innerHTML = '';
    this._history.forEach((item) => {
      const row = document.createElement('div');
      row.className = `bubble-history-item ${item.type || 'yoshi'}`;
      const label = item.type === 'user' ? 'You' : 'Yoshi';
      row.textContent = `${label}: ${item.text}`;
      this.historyEl.appendChild(row);
    });
  }
}
