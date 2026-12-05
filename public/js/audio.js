/**
 * IdolSynthAudio
 * Multi-layered Web Audio API J-Pop / Idol synthesizer:
 * - 16th-note (1/16) lookahead arrangement scheduler
 * - Filtered dual-oscillator lead vocal synth with vibrato & bell shimmer
 * - Voiced 7th/add9 pad chords, section-aware octave bass, and crystal arpeggiator
 * - Noise-buffer drum kit (punchy kick, clap/snare, closed/open hi-hats, snare rolls, crash cymbal)
 * - 4-bar Chorus preview player for the setlist & prep screen
 */

const MIDI_A4 = 69;
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - MIDI_A4) / 12);
}

export class IdolSynthAudio {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this._noiseBuffer = null;

    this.volume = 0.72;
    this.muted = false;

    this._songPlaying = false;
    this._songStartCtxTime = 0;
    this._songStartPerfMs = 0;
    this._clockMode = "ctx"; // "ctx" (AudioContext clock) | "perf" (performance.now fallback)
    this._scheduledUntilStep16 = -1;
    this._schedulerTimer = null;
    this._activeSong = null;

    // Preview & custom AudioBuffer playback state
    this._previewTimer = null;
    this._previewStopTimeout = null;
    this._previewSongId = null;
    this._previewBufferSource = null;
    this._customBufferSource = null;
  }

  async decodeAudioFile(arrayBuffer) {
    const ctx = this.ensureContext();
    return ctx.decodeAudioData(arrayBuffer);
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: "interactive" });

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 3.5;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.gain.value = 0.62;
      this.sfxGain.gain.value = 0.78;
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.musicGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this._noiseBuffer = this._createNoiseBuffer(0.6);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {
        // Autoplay policy: will resume on next user gesture.
      });
    }
    return this.ctx;
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** True when the AudioContext exists and is actually producing sound. */
  isRunning() {
    return Boolean(this.ctx && this.ctx.state === "running");
  }

  /**
   * Monotonic clock in milliseconds. Uses the audio hardware clock when the
   * AudioContext is running, otherwise performance.now().
   */
  getClockMs() {
    return this.isRunning() ? this.ctx.currentTime * 1000 : performance.now();
  }

  clockSource() {
    return this.isRunning() ? "audio" : "performance";
  }

  scheduleMetronomeClick(atClockMs, accent = false) {
    if (!this.isRunning()) return;
    const when = Math.max(this.ctx.currentTime, atClockMs / 1000);
    this._scheduleClick(when, accent ? 1318.5 : 880, this.sfxGain);
  }

  getBaseLatencyMs() {
    if (!this.ctx) return 0;
    const lat = (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0);
    return lat * 1000;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  playUiClick(kind = "tap") {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === "confirm") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(698.46, now);
      osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.055);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.075);
    }
  }

  playHitSfx(judgement, isClover = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (judgement === "MISS") {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.linearRampToValueAtTime(120, now + 0.1);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (isClover) {
      // Sparkling clover tambourine + major-9th bell arpeggio!
      const notes = [76, 79, 83, 88, 91];
      notes.forEach((midi, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        const t = now + idx * 0.026;
        osc.frequency.setValueAtTime(midiToFreq(midi), t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain).connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.17);
      });
      this._playHat(now, false, 0.05, this.sfxGain);
      return;
    }

    // Crisp idol tambourine/chime tap SFX
    const freq = judgement === "PERFECT" ? 1174.66 : judgement === "GREAT" ? 987.77 : 783.99;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.35, now + 0.04);
    gain.gain.setValueAtTime(judgement === "PERFECT" ? 0.14 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);

    if (judgement === "PERFECT") {
      this._playHat(now, false, 0.032, this.sfxGain);
    }
  }

  playSkillChime(partnerColor = "haruka") {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const chord =
      partnerColor === "haruka"
        ? [72, 76, 79, 84, 88]
        : partnerColor === "airi"
          ? [74, 78, 81, 86, 90]
          : [71, 76, 79, 83, 88];

    chord.forEach((m, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      const t = now + idx * 0.038;
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      gain.gain.setValueAtTime(0.17, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * Plays a 4-bar Chorus preview snippet in the Prep / Setlist UI.
   * Toggles off if the same song is already previewing.
   */
  playPreview(song) {
    if (this._previewSongId === song.id) {
      this.stopPreview();
      return false;
    }
    this.stopPreview();
    if (this._songPlaying) return false;

    const ctx = this.ensureContext();

    // Custom decoded AudioBuffer preview (plays 8.5s slice from MIR-detected Chorus!)
    if (song.audioBuffer) {
      const startSec = Math.max(
        0,
        Math.min(Math.max(0, song.audioBuffer.duration - 2), song.previewStartSec || 0),
      );
      const playDur = Math.min(8.5, Math.max(1.0, song.audioBuffer.duration - startSec));
      const src = ctx.createBufferSource();
      const envGain = ctx.createGain();
      src.buffer = song.audioBuffer;
      const now = ctx.currentTime + 0.03;
      envGain.gain.setValueAtTime(0.001, now);
      envGain.gain.linearRampToValueAtTime(0.85, now + 0.25);
      envGain.gain.setValueAtTime(0.85, now + Math.max(0.3, playDur - 0.45));
      envGain.gain.exponentialRampToValueAtTime(0.001, now + playDur);
      src.connect(envGain).connect(this.musicGain);
      src.start(now, startSec, playDur + 0.05);
      this._previewBufferSource = src;
      this._previewSongId = song.id;
      this._previewStopTimeout = window.setTimeout(
        () => {
          this._previewSongId = null;
          this._previewBufferSource = null;
        },
        Math.ceil(playDur * 1000) + 120,
      );
      return true;
    }

    const startBar = song.previewStartBar || 0;
    const previewBars = song.arrangement.slice(startBar, startBar + 4);
    if (previewBars.length === 0) return false;

    this._previewSongId = song.id;
    const secPer16th = 60 / song.bpm / 4;
    const totalSteps = previewBars.length * 16;
    const startCtx = ctx.currentTime + 0.06;
    let scheduled = -1;

    const previewSongProxy = {
      ...song,
      arrangement: previewBars,
    };

    const tick = () => {
      if (!this._previewSongId || !this.isRunning()) return;
      const elapsedSec = this.ctx.currentTime - startCtx;
      const target = Math.min(totalSteps - 1, Math.floor((elapsedSec + 0.25) / secPer16th));
      while (scheduled < target) {
        scheduled += 1;
        const when = startCtx + scheduled * secPer16th;
        if (when >= this.ctx.currentTime - 0.02) {
          this._scheduleArrangementStep(previewSongProxy, scheduled, when, secPer16th);
        }
      }
      if (scheduled >= totalSteps - 1) {
        clearInterval(this._previewTimer);
        this._previewTimer = null;
      }
    };

    tick();
    this._previewTimer = window.setInterval(tick, 70);
    this._previewStopTimeout = window.setTimeout(
      () => {
        this._previewSongId = null;
      },
      Math.ceil(totalSteps * secPer16th * 1000) + 250,
    );
    return true;
  }

  stopPreview() {
    this._previewSongId = null;
    if (this._previewBufferSource) {
      try {
        this._previewBufferSource.stop();
        this._previewBufferSource.disconnect();
      } catch {
        // Already stopped
      }
      this._previewBufferSource = null;
    }
    if (this._previewTimer) {
      clearInterval(this._previewTimer);
      this._previewTimer = null;
    }
    if (this._previewStopTimeout) {
      clearTimeout(this._previewStopTimeout);
      this._previewStopTimeout = null;
    }
  }

  isPreviewing(songId) {
    return this._previewSongId === songId;
  }

  /**
   * Starts the full multi-section idol synthesizer synchronized to the song clock.
   */
  startSong(song, leadInMs = 1800) {
    const ctx = this.ensureContext();
    this.stopPreview();
    this.stopSong();

    this._activeSong = song;
    this._songPlaying = true;
    this._songStartCtxTime = ctx.currentTime + leadInMs / 1000;
    this._songStartPerfMs = performance.now() + leadInMs;
    this._clockMode = this.isRunning() ? "ctx" : "perf";
    this._scheduledUntilStep16 = -1;

    // Schedule count-in clicks before beat 0
    if (this._clockMode === "ctx") {
      const secPerBeat = 60 / song.bpm;
      for (let i = -4; i < 0; i += 1) {
        const t = this._songStartCtxTime + i * secPerBeat;
        if (t >= ctx.currentTime) {
          this._scheduleClick(t, i === -1 ? 1046.5 : 783.99);
        }
      }
    }

    // Custom decoded AudioBuffer track: sample-accurate hardware start at songTime = 0ms
    if (song.audioBuffer) {
      if (this._clockMode === "ctx") {
        this._startCustomBufferAt(this._songStartCtxTime, 0);
      }
      return;
    }

    this._schedulerTimer = window.setInterval(() => this._runScheduler(), 60);
  }

  _startCustomBufferAt(whenCtxSec, offsetSec = 0) {
    if (!this._activeSong?.audioBuffer || !this.ctx) return;
    if (this._customBufferSource) {
      try {
        this._customBufferSource.stop();
        this._customBufferSource.disconnect();
      } catch {
        // ignore
      }
    }
    const src = this.ctx.createBufferSource();
    const trackGain = this.ctx.createGain();
    src.buffer = this._activeSong.audioBuffer;
    trackGain.gain.value = 0.88;
    src.connect(trackGain).connect(this.musicGain);
    src.start(Math.max(this.ctx.currentTime, whenCtxSec), Math.max(0, offsetSec));
    this._customBufferSource = src;
  }

  getSongTimeMs() {
    if (!this._songPlaying) return 0;
    const running = this.isRunning();

    if (this._clockMode === "ctx") {
      if (running) return (this.ctx.currentTime - this._songStartCtxTime) * 1000;
      const songMs = this.ctx ? (this.ctx.currentTime - this._songStartCtxTime) * 1000 : 0;
      this._songStartPerfMs = performance.now() - songMs;
      this._clockMode = "perf";
      return songMs;
    }

    const perfSongMs = performance.now() - this._songStartPerfMs;
    if (running) {
      this._songStartCtxTime = this.ctx.currentTime - perfSongMs / 1000;
      this._clockMode = "ctx";
      if (this._activeSong?.audioBuffer && !this._customBufferSource) {
        if (perfSongMs < 0) {
          this._startCustomBufferAt(this.ctx.currentTime - perfSongMs / 1000, 0);
        } else {
          this._startCustomBufferAt(this.ctx.currentTime, perfSongMs / 1000);
        }
      }
    }
    return perfSongMs;
  }

  stopSong() {
    this._songPlaying = false;
    if (this._customBufferSource) {
      try {
        this._customBufferSource.stop();
        this._customBufferSource.disconnect();
      } catch {
        // Already stopped
      }
      this._customBufferSource = null;
    }
    if (this._schedulerTimer) {
      clearInterval(this._schedulerTimer);
      this._schedulerTimer = null;
    }
    this._activeSong = null;
  }

  _scheduleClick(when, freq, destination = null) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.14, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
    osc.connect(gain).connect(destination || this.musicGain);
    osc.start(when);
    osc.stop(when + 0.09);
  }

  _runScheduler() {
    if (!this._songPlaying || !this._activeSong || !this.ctx) return;
    if (this._clockMode !== "ctx" || !this.isRunning()) {
      this.getSongTimeMs();
      if (this._clockMode !== "ctx") return;
    }

    const song = this._activeSong;
    const secPer16th = 60 / song.bpm / 4;
    const totalSteps16 = song.arrangement
      ? song.arrangement.length * 16
      : Math.floor(song.durationMs / 1000 / secPer16th);

    const lookAheadSec = 0.24;
    const currentSongSec = this.ctx.currentTime - this._songStartCtxTime;
    const targetStep16 = Math.min(
      totalSteps16 - 1,
      Math.floor((currentSongSec + lookAheadSec) / secPer16th),
    );

    let step16 = Math.max(0, this._scheduledUntilStep16 + 1);
    while (step16 <= targetStep16) {
      const when = this._songStartCtxTime + step16 * secPer16th;
      if (when >= this.ctx.currentTime - 0.025) {
        this._scheduleArrangementStep(song, step16, when, secPer16th);
      }
      this._scheduledUntilStep16 = step16;
      step16 += 1;
    }
  }

  _scheduleArrangementStep(song, step16Index, when, secPer16th) {
    if (!song.arrangement || song.arrangement.length === 0) return;
    const barIdx = Math.floor(step16Index / 16);
    if (barIdx >= song.arrangement.length) return;

    const pos16 = step16Index % 16; // 0..15 within 4/4 bar
    const barObj = song.arrangement[barIdx];
    const isChorusLike = barObj.section === "chorus" || barObj.section === "finale";

    // 1. Section crash cymbal on Chorus / Finale / Key-Up entry!
    if (pos16 === 0 && barObj.sectionLabel && (isChorusLike || barObj.section === "bridge")) {
      this._playCrash(when);
    }

    // 2. Drum Kit Pattern
    this._scheduleDrums(barObj.drumPattern, pos16, when);

    // 3. Groove Bassline
    this._scheduleBass(barObj, pos16, when, secPer16th);

    // 4. Voiced Pad Chords (swelling smoothly on beat 1 & beat 3)
    if (pos16 === 0 || (pos16 === 8 && barObj.drumPattern !== "finale_cadence")) {
      const padDur =
        barObj.drumPattern === "finale_cadence" ? secPer16th * 15.5 : secPer16th * 7.6;
      const padGain = isChorusLike ? 0.052 : 0.04;
      barObj.chord.forEach((midi) => {
        this._playPadVoice(midiToFreq(midi), when, padDur, padGain);
      });
    }

    // 5. Sparkling Bell Arpeggiator in Intro, Chorus & Finale
    if (
      (isChorusLike && pos16 % 2 === 0) ||
      (barObj.section === "intro" && pos16 % 4 === 2) ||
      (barObj.drumPattern === "waltz_pop" && (pos16 === 2 || pos16 === 6 || pos16 === 10 || pos16 === 14))
    ) {
      const arpNote = barObj.chord[(pos16 / 2) % barObj.chord.length] + 12;
      this._playBellArp(midiToFreq(arpNote), when, secPer16th * 2.1, isChorusLike ? 0.042 : 0.032);
    }

    // 6. Expressive Lead Vocal Synth Notes
    for (const [nStep, midi, dur16, tag] of barObj.notes) {
      if (nStep === pos16) {
        const durSec = Math.max(secPer16th * 0.85, dur16 * secPer16th * 0.92);
        const accentBoost = tag === "clover" || tag === "jump" ? 1.2 : 1.0;
        this._playLeadSynth(midi, when, durSec, accentBoost, dur16 >= 4);
      }
    }
  }

  _scheduleDrums(pattern, pos16, when) {
    switch (pattern) {
      case "intro_bell":
        if (pos16 === 0) this._playKick(when, 0.18);
        if (pos16 === 8) this._playSnare(when, 0.07);
        if (pos16 % 4 === 2) this._playHat(when, false, 0.022);
        break;

      case "waltz_pop":
        if (pos16 === 0 || pos16 === 10) this._playKick(when, 0.21);
        if (pos16 === 4 || pos16 === 12) this._playSnare(when, 0.09);
        if (pos16 % 2 === 0) this._playHat(when, pos16 === 14, 0.024);
        break;

      case "four_floor":
        if (pos16 % 4 === 0) this._playKick(when, 0.25);
        if (pos16 === 4 || pos16 === 12) this._playSnare(when, 0.14, true);
        if (pos16 % 4 === 2) this._playHat(when, true, 0.036);
        else if (pos16 % 2 === 1) this._playHat(when, false, 0.018);
        break;

      case "build_8th":
        if (pos16 % 4 === 0) this._playKick(when, 0.23);
        if (pos16 % 2 === 0) {
          const buildGain = 0.06 + (pos16 / 16) * 0.07;
          this._playSnare(when, buildGain, pos16 >= 12);
        }
        if (pos16 % 2 === 0) this._playHat(when, false, 0.025);
        break;

      case "build_16th_drop":
        // Thrilling 16th-note crescendo snare roll (steps 0..11), dramatic punch on 12!
        if (pos16 === 0 || pos16 === 4 || pos16 === 8 || pos16 === 12) {
          this._playKick(when, pos16 === 12 ? 0.29 : 0.22);
        }
        if (pos16 < 12) {
          const rollGain = 0.045 + (pos16 / 12) * 0.11;
          this._playSnare(when, rollGain, false);
        } else if (pos16 === 12) {
          this._playSnare(when, 0.18, true);
          this._playCrash(when, 0.065);
        }
        break;

      case "chorus_drive":
        if (pos16 === 0 || pos16 === 4 || pos16 === 7 || pos16 === 8 || pos16 === 12) {
          this._playKick(when, pos16 % 4 === 0 ? 0.26 : 0.18);
        }
        if (pos16 === 4 || pos16 === 12) this._playSnare(when, 0.15, true);
        if (pos16 % 4 === 2) this._playHat(when, true, 0.038);
        else if (pos16 % 2 === 0) this._playHat(when, false, 0.026);
        else this._playHat(when, false, 0.014);
        break;

      case "finale_cadence":
        if (pos16 === 0 || pos16 === 12) {
          this._playKick(when, 0.28);
          this._playCrash(when, 0.075);
        }
        if (pos16 === 12) this._playSnare(when, 0.16, true);
        break;

      case "pop_groove":
      default:
        if (pos16 === 0 || pos16 === 6 || pos16 === 8) this._playKick(when, 0.23);
        if (pos16 === 4 || pos16 === 12) this._playSnare(when, 0.12, true);
        if (pos16 % 2 === 0) this._playHat(when, pos16 === 14, 0.026);
        break;
    }
  }

  _scheduleBass(barObj, pos16, when, secPer16th) {
    const root = barObj.root;
    if (barObj.drumPattern === "finale_cadence") {
      if (pos16 === 0) this._playBassVoice(midiToFreq(root), when, secPer16th * 11, 0.17);
      if (pos16 === 12) this._playBassVoice(midiToFreq(root), when, secPer16th * 4, 0.19);
      return;
    }
    if (barObj.section === "intro" && barObj.drumPattern === "intro_bell") {
      if (pos16 === 0 || pos16 === 8) {
        this._playBassVoice(midiToFreq(root), when, secPer16th * 6.5, 0.14);
      }
      return;
    }
    // Bouncy J-Pop octave synth bass on 8th steps!
    if (pos16 % 2 === 0) {
      const isOffBeat8th = pos16 % 4 === 2;
      const midi = isOffBeat8th ? root + 12 : root;
      this._playBassVoice(midiToFreq(midi), when, secPer16th * 1.75, isOffBeat8th ? 0.13 : 0.165);
    }
  }

  _playLeadSynth(midi, when, dur, boost = 1.0, addVibrato = false) {
    const freq = midiToFreq(midi);
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = "sawtooth";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(freq, when);
    osc1.detune.setValueAtTime(-5, when);
    osc2.detune.setValueAtTime(5, when);

    if (addVibrato) {
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(5.6, when + 0.12);
      lfoGain.gain.setValueAtTime(0.0, when);
      lfoGain.gain.linearRampToValueAtTime(4.5, when + Math.min(0.22, dur * 0.5));
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.detune);
      lfoGain.connect(osc2.detune);
      lfo.start(when);
      lfo.stop(when + dur + 0.03);
    }

    filter.type = "lowpass";
    filter.Q.setValueAtTime(2.2, when);
    filter.frequency.setValueAtTime(3400, when);
    filter.frequency.exponentialRampToValueAtTime(1650, when + dur);

    const peak = 0.088 * boost;
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.014);
    gain.gain.setValueAtTime(peak * 0.82, when + Math.min(0.06, dur * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.musicGain);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.03);
    osc2.stop(when + dur + 0.03);

    // Subtle upper bell harmonic on climax notes
    if (boost > 1.05) {
      this._playBellArp(midiToFreq(midi + 12), when, Math.min(0.24, dur), 0.045);
    }
  }

  _playBellArp(freq, when, dur, peakGain) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peakGain, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  _playPadVoice(freq, when, dur, peakGain) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peakGain, when + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.03);
  }

  _playBassVoice(freq, when, dur, peakGain) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, when);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(620, when);
    filter.frequency.exponentialRampToValueAtTime(240, when + dur);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peakGain, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(filter).connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  _playKick(when, peak = 0.24) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, when);
    osc.frequency.exponentialRampToValueAtTime(44, when + 0.095);
    gain.gain.setValueAtTime(peak, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.11);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.12);
  }

  _playSnare(when, peak = 0.12, withClap = false) {
    // Tonal body
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240, when);
    osc.frequency.exponentialRampToValueAtTime(115, when + 0.065);
    oscGain.gain.setValueAtTime(peak * 0.7, when);
    oscGain.gain.exponentialRampToValueAtTime(0.001, when + 0.075);
    osc.connect(oscGain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.08);

    // Crisp noise snare / idol handclap snap
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(withClap ? 1950 : 2600, when);
      filter.Q.setValueAtTime(1.2, when);

      const nGain = this.ctx.createGain();
      const dur = withClap ? 0.11 : 0.075;
      nGain.gain.setValueAtTime(peak * 0.9, when);
      nGain.gain.exponentialRampToValueAtTime(0.001, when + dur);
      src.connect(filter).connect(nGain).connect(this.musicGain);
      src.start(when);
      src.stop(when + dur + 0.01);
    }
  }

  _playHat(when, open = false, peak = 0.028, dest = null) {
    if (!this._noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(6500, when);

    const gain = this.ctx.createGain();
    const dur = open ? 0.13 : 0.036;
    gain.gain.setValueAtTime(peak, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    src.connect(filter).connect(gain).connect(dest || this.musicGain);
    src.start(when);
    src.stop(when + dur + 0.01);
  }

  _playCrash(when, peak = 0.07) {
    if (!this._noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(4200, when);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peak, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.48);
    src.connect(filter).connect(gain).connect(this.musicGain);
    src.start(when);
    src.stop(when + 0.5);
  }
}
