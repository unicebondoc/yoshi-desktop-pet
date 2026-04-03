// Web Audio API sound generator — dino chirps, no external files needed.

class SoundManager {
  constructor() {
    this.enabled = true;
    this._ac = null;
  }

  _ctx() {
    if (!this._ac || this._ac.state === 'closed') {
      this._ac = new AudioContext();
    }
    if (this._ac.state === 'suspended') this._ac.resume();
    return this._ac;
  }

  chirp()          { if (this.enabled) this._chirp(600, 1200, 800, 0.18, 0.24); }
  shortChirp()     { if (this.enabled) this._chirp(800, 1400, 900, 0.10, 0.20); }
  surprisedChirp() { if (this.enabled) this._chirp(500, 1500, 600, 0.22, 0.26); }
  rumble()         { if (this.enabled) this._rumble(); }

  _chirp(startHz, peakHz, endHz, dur, vol) {
    const ac = this._ctx();
    const osc    = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain   = ac.createGain();

    osc.type                = 'triangle';
    filter.type             = 'lowpass';
    filter.frequency.value  = 2200;
    filter.Q.value          = 1.4;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    const t    = ac.currentTime;
    const peak = t + dur * 0.35;

    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.linearRampToValueAtTime(peakHz, peak);
    osc.frequency.linearRampToValueAtTime(endHz, t + dur);

    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.02);
    gain.gain.setValueAtTime(vol * 0.85, peak);
    gain.gain.linearRampToValueAtTime(0, t + dur);

    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => { try { ac.close(); this._ac = null; } catch (_) {} };
  }

  _rumble() {
    const ac = this._ctx();
    const osc     = ac.createOscillator();
    const vib     = ac.createOscillator();
    const vibGain = ac.createGain();
    const gain    = ac.createGain();
    const filter  = ac.createBiquadFilter();

    vib.frequency.value  = 18;
    vibGain.gain.value   = 14;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    osc.type           = 'triangle';
    osc.frequency.value = 140;
    filter.type        = 'lowpass';
    filter.frequency.value = 500;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    const t = ac.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.1);
    gain.gain.setValueAtTime(0.06, t + 0.75);
    gain.gain.linearRampToValueAtTime(0, t + 0.95);

    vib.start(t); osc.start(t);
    osc.stop(t + 1.0); vib.stop(t + 1.0);
    osc.onended = () => { try { ac.close(); this._ac = null; } catch (_) {} };
  }
}
