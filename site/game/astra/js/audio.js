// Warm acoustic/crystalline Foley, Kirafan BGM tracks, and optional local character/boss voices.
// Strictly avoids harsh retro/chiptune waveforms: every synthesized sound uses filtered pink noise,
// gentle sine/triangle overtones, low-pass warmth, and subtle hall reverb.
const TRACKS = {
  title: '../../audio/bgm/bgm_Prologue_0.mp3',
  forest: '../../audio/bgm/bgm_battle_1_0.mp3',
  ruins: '../../audio/bgm/bgm_battle_3_0.mp3',
  water: '../../audio/bgm/bgm_battle_2_0.mp3',
  astral: '../../audio/bgm/bgm_battle_7_0.mp3',
  boss: '../../audio/bgm/bgm_battle_5_0.mp3',
  boss_warden: '../../audio/bgm/bgm_battle_5_0.mp3',
  boss_colossus: '../../audio/bgm/bgm_battle_8_0.mp3',
  boss_eclipse: '../../audio/bgm/bgm_battle_12_0.mp3',
  'boss_winter-general': '../../audio/bgm/bgm_battle_5_0.mp3',
  boss_lyre: '../../audio/bgm/bgm_battle_6_0.mp3',
  victory: '../../audio/bgm/bgm_battle_win_0.mp3',
};

const LIMITS = {
  hit: .042, crit: .05, slash: .06, finisher: .075, armor: .08,
  pickup: .065, jump: .11, land: .1, ui: .055, spell: .075, chargeReady: .25,
};

const PENTATONIC = [1, 1.122, 1.26, 1.498, 1.682, 2];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export class Sound {
  constructor({ volume = .5 } = {}) {
    this.volume = clamp(Number(volume) || 0, 0, 1);
    this.context = null;
    this.unlocked = false;
    this.destroyed = false;
    this.paused = false;
    this.voices = 0;
    this.activeSources = [];
    this.last = new Map();
    this.track = 'forest';
    this.musicElement = null;
    this.master = null;
    this.musicGain = null;
    this.reverb = null;
    this.musicSource = null;
    this.noise = null;
    this.pickupStep = 0;
    this.lastPickupAt = 0;
    this.voiceIndex = null;
    this.bossVoiceIndex = null;
    this.bossLines = null;
    this.voiceLoading = false;
    this.activeVoice = null;
    this.lastVoiceAt = new Map();
  }

  unlock() {
    if (this.destroyed) return;
    try {
      if (!this.context) {
        const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Context) return;
        const ctx = this.context = new Context();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -15;
        compressor.knee.value = 18;
        compressor.ratio.value = 4.5;
        compressor.attack.value = .005;
        compressor.release.value = .18;
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(compressor).connect(ctx.destination);

        // Warm acoustic lowpass keeps every transient smooth and pleasant, never shrill.
        const effectTone = this.effectTone = ctx.createBiquadFilter();
        effectTone.type = 'lowpass';
        effectTone.frequency.value = 5400;
        effectTone.Q.value = .35;
        effectTone.connect(this.master);

        // Subtle studio hall impulse for harps, chimes, and resonant impacts.
        this.reverb = ctx.createConvolver();
        const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * .95), ctx.sampleRate);
        for (let channel = 0; channel < 2; channel++) {
          const data = impulse.getChannelData(channel);
          let smooth = 0;
          for (let i = 0; i < data.length; i++) {
            const raw = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3.2);
            smooth = smooth * .45 + raw * .55;
            data[i] = smooth * .26;
          }
        }
        this.reverb.buffer = impulse;
        const wet = ctx.createGain();
        wet.gain.value = .19;
        this.reverb.connect(wet).connect(effectTone);

        // Smooth pink-ish noise buffer for silk whooshes, footfalls, and impact punch.
        this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const n = this.noise.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < n.length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = .997 * b0 + white * .029;
          b1 = .985 * b1 + white * .032;
          b2 = .950 * b2 + white * .048;
          n[i] = clamp((b0 + b1 + b2 + white * .09) * 1.4, -1, 1);
        }

        this.musicElement = new Audio();
        this.musicElement.loop = true;
        this.musicElement.preload = 'none';
        this.musicSource = ctx.createMediaElementSource(this.musicElement);
        this.musicGain = ctx.createGain();
        this.musicGain.gain.value = .32;
        this.musicSource.connect(this.musicGain).connect(this.master);
      }
      this.unlocked = true;
      this.context.resume().catch(() => {});
      this.music(this.track);
      this._loadVoiceManifests();
    } catch {
      // Silent mode is a valid fallback on devices without Web Audio support.
    }
  }

  _loadVoiceManifests() {
    if (this.voiceLoading || this.voiceIndex || typeof fetch !== 'function') return;
    this.voiceLoading = true;
    Promise.all([
      fetch('../../asset/rl/voices.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('../../asset/rl/bossvoices.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('../../asset/rl/bossvoice-lines.json').then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([voices, bossVoices, bossLines]) => {
      this.voiceIndex = voices || {};
      this.bossVoiceIndex = bossVoices || {};
      this.bossLines = bossLines || {};
    }).finally(() => {
      this.voiceLoading = false;
    });
  }

  setVolume(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    this.volume = clamp(parsed, 0, 1);
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, .04);
    }
    if (this.activeVoice) {
      this.activeVoice.volume = clamp(this.volume * .85, 0, 1);
    }
  }

  music(biome = 'forest') {
    this.track = Object.hasOwn(TRACKS, biome) ? biome : 'forest';
    if (!this.unlocked || !this.musicElement || this.destroyed) return;
    const src = TRACKS[this.track];
    if (this.musicElement.getAttribute('src') !== src) {
      if (this.musicGain && this.context) {
        const now = this.context.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(Math.max(.02, this.musicGain.gain.value), now);
        this.musicGain.gain.linearRampToValueAtTime(.04, now + .14);
        this.musicGain.gain.linearRampToValueAtTime(this.paused ? .09 : .32, now + .75);
      }
      this.musicElement.loop = this.track !== 'victory';
      this.musicElement.src = src;
      this.musicElement.load();
    }
    if (!this.paused) this.musicElement.play().catch(() => {});
  }

  pause(paused) {
    this.paused = Boolean(paused);
    if (!this.context) return;
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.paused ? .09 : .32, this.context.currentTime, .16);
    }
    if (!this.paused && this.unlocked && this.musicElement) this.musicElement.play().catch(() => {});
  }

  _duckMusic(duration = 1.6) {
    if (!this.musicGain || !this.context || this.paused) return;
    const now = this.context.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(.17, now, .08);
    this.musicGain.gain.setTargetAtTime(.32, now + duration, .35);
  }

  _playVoiceFile(relPath, key = 'char', cooldown = 4.5) {
    if (!this.unlocked || this.destroyed || this.volume <= 0 || !relPath || typeof Audio === 'undefined') return false;
    const now = performance.now() / 1000;
    if (now - (this.lastVoiceAt.get(key) ?? -Infinity) < cooldown) return false;
    this.lastVoiceAt.set(key, now);
    if (this.activeVoice) {
      try { this.activeVoice.pause(); } catch {}
      this.activeVoice = null;
    }
    const audio = new Audio(`../../audio/voice/${relPath}`);
    audio.volume = clamp(this.volume * .85, 0, 1);
    this.activeVoice = audio;
    this._duckMusic(1.8);
    audio.addEventListener('ended', () => { if (this.activeVoice === audio) this.activeVoice = null; }, { once: true });
    audio.play().catch(() => { if (this.activeVoice === audio) this.activeVoice = null; });
    return true;
  }

  playCharacterVoice(resourceId, category = 'ult') {
    if (!resourceId || !this.voiceIndex) return false;
    const entry = this.voiceIndex[String(resourceId)];
    if (!entry?.cues) return false;
    const files = Object.values(entry.cues);
    if (!files.length) return false;
    const pick = category === 'ult'
      ? files[Math.min(files.length - 1, Math.floor(Math.random() * Math.min(2, files.length)))]
      : files[Math.floor(Math.random() * files.length)];
    return this._playVoiceFile(pick, `char:${category}`, category === 'ult' ? 2.5 : 5.5);
  }

  playBossVoice(modelId, phase = 1) {
    if (!modelId || !this.bossVoiceIndex?.resources) return null;
    const sheet = this.bossVoiceIndex.resources[String(modelId)];
    if (!sheet) return null;
    const files = this.bossVoiceIndex.sheets?.[sheet]?.files;
    if (!files?.length) return null;
    const file = files[(phase - 1) % files.length];
    this._playVoiceFile(file, `boss:${modelId}`, 3.5);
    return this.bossLines?.[sheet]?.line || null;
  }

  _jitter(span = .05) {
    return 1 + (Math.random() * 2 - 1) * span;
  }

  _envelope(gain, start, peak, duration, attack = .006) {
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + Math.max(attack + .01, duration));
  }

  _stealIfNeeded() {
    while (this.voices >= 30 && this.activeSources.length) {
      const oldest = this.activeSources.shift();
      try { oldest.stop(); } catch {}
    }
  }

  _voice(source, gain, start, duration, reverb = false) {
    this._stealIfNeeded();
    if (this.voices >= 32) return;
    this.voices++;
    this.activeSources.push(source);
    source.connect(gain).connect(this.effectTone);
    if (reverb) gain.connect(this.reverb);
    source.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      const idx = this.activeSources.indexOf(source);
      if (idx >= 0) this.activeSources.splice(idx, 1);
      source.disconnect();
      gain.disconnect();
    };
    source.start(start);
    source.stop(start + duration + .03);
  }

  _tone(freq, endFreq, duration, amplitude, offset = 0, reverb = false, wave = 'sine', attack = .008) {
    if (!this.context) return;
    const ctx = this.context;
    const start = ctx.currentTime + offset;
    const oscillator = ctx.createOscillator();
    oscillator.type = wave === 'triangle' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(Math.max(30, freq), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + duration);
    const gain = ctx.createGain();
    this._envelope(gain, start, amplitude, duration, Math.min(attack, duration * .25));
    this._voice(oscillator, gain, start, duration, reverb);
  }

  _air(frequency, duration, amplitude, offset = 0, q = .7, endRatio = .35, reverb = false) {
    if (!this.context || !this.noise) return;
    this._stealIfNeeded();
    if (this.voices >= 32) return;
    const ctx = this.context;
    const start = ctx.currentTime + offset;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(80, frequency), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * endRatio), start + duration);
    filter.Q.value = q;
    const gain = ctx.createGain();
    this._envelope(gain, start, amplitude, duration, Math.min(.018, duration * .22));
    this.voices++;
    this.activeSources.push(noise);
    noise.connect(filter).connect(gain).connect(this.effectTone);
    if (reverb) gain.connect(this.reverb);
    noise.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      const idx = this.activeSources.indexOf(noise);
      if (idx >= 0) this.activeSources.splice(idx, 1);
      noise.disconnect(); filter.disconnect(); gain.disconnect();
    };
    noise.start(start, Math.random() * .4);
    noise.stop(start + duration + .03);
  }

  // Acoustic harp / celesta bell cluster: warm fundamental + gentle 2nd & 3rd partials.
  _chime(notes, power = 1, spacing = .052, decay = .62) {
    notes.forEach((frequency, index) => {
      const f = frequency * this._jitter(.004);
      const t = index * spacing;
      this._tone(f, f * .999, decay, .072 * power, t, true, 'sine', .004);
      this._tone(f * 2, f * 1.998, decay * .45, .016 * power, t, true, 'triangle', .003);
      this._tone(f * 3, f * 2.996, decay * .22, .005 * power, t, true, 'sine', .003);
    });
  }

  play(name, power = 1, meta = 0) {
    if (!this.unlocked || this.destroyed || !this.context || this.volume === 0) return;
    if (this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (now - (this.last.get(name) ?? -Infinity) < (LIMITS[name] ?? .1)) return;
    this.last.set(name, now);
    const p = clamp(Number(power) || 1, .15, 1.8);
    const j = this._jitter(.05);
    switch (name) {
      case 'recitalReady':
        this._chime([392,523.25],.42*p,.065,.48);break;
      case 'recitalCast': {
        const chord=[[293.66,440,587.33],[261.63,329.63,392],[349.23,523.25,698.46]][meta]||[293.66,440];
        this._air(680,.23,.12*p,0,.7,.45,true);this._chime(chord,.8*p,.045,.7);break;
      }
      case 'recitalDownbeat':
        this._tone(130.8,65.4,.45,.19*p,0,true,'sine',.015);this._air(580,.2,.12*p,0,.75,.45);break;
      case 'recitalCadence':
        this._chime([261.63,392,493.88,587.33,783.99],.75*p,.085,.85);break;
      case 'bell':
        this._chime([659.25,987.77],.42*p,.035,.4);
        this._air(750,.12,.07*p,0,.6,.4);break;
      case 'choir':
        this._chime([392,493.88,587.33,783.99],.65*p,.055,.75);
        this._air(1100,.36,.1*p,0,.55,.4,true);break;
      case 'constellation':
        this._tone(110,55,.28,.16*p,0,true,'sine',.006);
        this._chime([523.25,783.99,1046.5],.65*p,.035,.6);break;
      case 'counter':
        this._tone(145,62,.22,.22*p,0,true,'sine',.005);
        this._air(900,.18,.18*p,0,.8,.4);
        this._chime([587.33,880],.5*p,.02,.5);break;
      case 'flask':
        this._air(530,.12,.12*p,0,1.2,.7);
        this._chime([392+meta*55,783.99+meta*55],.28*p,.02,.24);break;
      case 'reaction':
        this._tone(120,48,.28,.2*p,0,true,'sine',.004);
        this._air(760,.2,.18*p,0,.65,.4,true);
        this._chime([440,659.25,880],.55*p,.03,.45);break;
      case 'slash': {
        // Airy silk blade whoosh + subtle wooden grip snap, subtly rising across combo step.
        const step = 1 + clamp(Number(meta) || 0, 0, 3) * .09;
        this._air(1750 * step * j, .14, .26 * p, 0, .85, .32);
        this._air(680 * step, .10, .12 * p, .01, 1.1, .5);
        this._tone(210 * step * j, 105, .085, .055 * p, 0, false, 'triangle', .003);
        break;
      }
      case 'finisher':
        // Weighty cleaving arc with deeper wind body and warm resonant edge.
        this._air(1400 * j, .22, .32 * p, 0, .65, .28, true);
        this._tone(165 * j, 62, .18, .18 * p, 0, false, 'sine', .004);
        this._tone(587.33 * j, 440, .14, .048 * p, .015, true, 'triangle', .004);
        break;
      case 'hit': {
        // Tactile body punch + crisp micro-transient + subtle combo pitch climb.
        const climb = 1 + Math.min(10, Number(meta) || 0) * .022;
        this._tone(138 * j, 52, .12, .26 * p, 0, false, 'sine', .002);
        this._air(1150 * climb * j, .055, .20 * p, 0, 1.2, .45);
        this._tone(490 * climb * j, 340, .065, .06 * p, 0, false, 'triangle', .002);
        break;
      }
      case 'crit':
        // Punchy warm bass thud + crisp crystalline glint — satisfying, zero harshness.
        this._tone(112 * j, 42, .22, .34 * p, 0, false, 'sine', .002);
        this._air(1650 * j, .11, .26 * p, 0, .9, .35);
        this._chime([783.99 * j, 1174.66 * j], .72 * p, .018, .38);
        break;
      case 'heavy':
        // Deep orchestral timpani thump + warm stone crackle.
        this._tone(96 * j, 38, .30, .36 * p, 0, true, 'sine', .003);
        this._tone(215 * j, 82, .16, .12 * p, 0, false, 'triangle', .003);
        this._air(920 * j, .18, .28 * p, 0, .65, .3, true);
        break;
      case 'armor':
        // Hollow muted stone/steel deflection clack.
        this._tone(340 * j, 220, .08, .13 * p, 0, false, 'triangle', .002);
        this._tone(620 * j, 510, .07, .06 * p, .005, true, 'sine', .002);
        this._air(1850 * j, .045, .14 * p, 0, 2.2, .7);
        break;
      case 'spell':
        // Ethereal harp pluck + crystalline wind shimmer.
        this._air(2200 * j, .22, .15 * p, 0, .9, .45, true);
        this._chime([587.33 * j, 880 * j, 1174.66 * j], .62 * p, .026, .42);
        break;
      case 'chargeReady':
        // Delicate bell snap signaling full spell charge.
        this._chime([1046.5, 1567.98], .5 * p, .02, .36);
        break;
      case 'dash':
        // Pure silky wind-veil swoosh (zero retro sine sweep).
        this._air(1350 * j, .22, .24 * p, 0, .65, .38, true);
        this._air(520 * j, .16, .14 * p, .02, .9, .6);
        break;
      case 'jump':
        // Soft cloth rustle + gentle wooden step push (no retro boop).
        this._air(560 * j, .11, .13 * p, 0, .8, 1.35);
        this._tone(135 * j, 175, .07, .045 * p, 0, false, 'sine', .004);
        break;
      case 'land':
        // Warm soft footfall thump.
        this._tone(98 * j, 48, .085, .10 * p, 0, false, 'sine', .002);
        this._air(340 * j, .07, .09 * p, 0, .9, .5);
        break;
      case 'hurt':
        this._tone(88 * j, 42, .24, .27 * p, 0, false, 'sine', .003);
        this._air(380 * j, .18, .20 * p, 0, .7, .4);
        break;
      case 'parry':
        // Time-crystal bell resonance + velvet sub drop.
        this._tone(155, 68, .22, .22 * p, 0, true, 'sine', .003);
        this._air(2100, .20, .14 * p, 0, 1.0, .4, true);
        this._chime([880, 1174.66, 1760], .92 * p, .028, .65);
        break;
      case 'resonance':
        // Lush Lydian harp bloom + airy starburst.
        this._tone(125, 48, .40, .26 * p, 0, true, 'sine', .005);
        this._air(1800, .38, .22 * p, 0, .7, .35, true);
        this._chime([523.25, 659.25, 783.99, 987.77, 1318.5], .95 * p, .042, .72);
        break;
      case 'ultimate':
        // Grand Kirara-Jump chord swell: deep timpani + shimmering harp cascade.
        this._air(1100, .72, .28 * p, 0, .55, .35, true);
        this._tone(68, 36, .68, .32 * p, 0, true, 'sine', .008);
        this._chime([392, 523.25, 659.25, 783.99, 1046.5, 1318.5], 1.05 * p, .062, .95);
        break;
      case 'break':
        // Boss stagger crystal shatter + heavy drop.
        this._tone(84, 34, .45, .36 * p, 0, true, 'sine', .003);
        this._air(2400, .26, .24 * p, 0, .85, .28, true);
        this._chime([659.25, 987.77, 1318.5, 1567.98], .95 * p, .032, .7);
        break;
      case 'pickup': {
        if (now - this.lastPickupAt > .9) this.pickupStep = 0;
        this.lastPickupAt = now;
        const mult = PENTATONIC[this.pickupStep % PENTATONIC.length];
        this.pickupStep++;
        this._chime([659.25 * mult, 987.77 * mult], .48 * p, .022, .35);
        break;
      }
      case 'reward':
        this._chime([523.25, 659.25, 783.99, 1046.5, 1318.5], .92 * p, .072, .85);
        break;
      case 'rest':
        this._air(1200, .4, .10 * p, 0, .7, .45, true);
        this._chime([440, 554.37, 659.25, 880], .8 * p, .09, .9);
        break;
      case 'switch':
        this._tone(240, 190, .09, .12 * p, 0, false, 'triangle', .003);
        this._chime([587.33, 880], .65 * p, .05, .5);
        break;
      case 'door':
        this._air(1450, .24, .14 * p, 0, .8, .4, true);
        this._chime([523.25, 783.99], .5 * p, .04, .45);
        break;
      case 'locked':
        this._tone(175, 120, .09, .12 * p, 0, false, 'triangle', .003);
        this._tone(145, 105, .09, .09 * p, .07, false, 'triangle', .003);
        break;
      case 'death':
        this._air(520, .42, .15 * p, 0, .7, .35, true);
        this._tone(200, 68, .38, .13 * p, 0, true, 'sine', .005);
        break;
      case 'boss':
        // Warm deep orchestral swell, majestic rather than harsh.
        this._tone(82.41, 65.41, .9, .24 * p, 0, true, 'sine', .03);
        this._tone(123.47, 98.0, .85, .11 * p, .06, true, 'triangle', .04);
        this._tone(164.81, 146.83, .8, .06 * p, .12, true, 'sine', .05);
        this._air(460, .65, .15 * p, 0, .6, .4, true);
        break;
      case 'ui':
        // Delicate warm marimba tap.
        this._tone(587.33 * j, 580 * j, .09, .048 * p, 0, true, 'sine', .003);
        this._tone(1174.66 * j, 1160 * j, .045, .012 * p, 0, true, 'triangle', .002);
        break;
    }
  }

  destroy() {
    this.destroyed = true;
    this.unlocked = false;
    if (this.activeVoice) {
      try { this.activeVoice.pause(); } catch {}
      this.activeVoice = null;
    }
    if (this.musicElement) {
      this.musicElement.pause();
      this.musicElement.removeAttribute('src');
      this.musicElement.load();
    }
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {});
    this.last.clear();
  }
}
