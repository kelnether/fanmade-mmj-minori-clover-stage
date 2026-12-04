/**
 * IdolSynthAudio
 * Zero-asset Web Audio API synthesizer for MORE MORE JUMP!-inspired bright pop melodies,
 * backing rhythm tracks, clover chimes, and judgement SFX.
 */

const MIDI_A4 = 69;
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - MIDI_A4) / 12);
}

export class IdolSynthAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.volume = 0.72;
    this.muted = false;

    this._songPlaying = false;
    this._songStartCtxTime = 0;
    this._songStartPerfMs = 0;
    this._clockMode = "ctx"; // "ctx" (AudioContext clock) | "perf" (performance.now fallback)
    this._pauseOffsetMs = 0;
    this._scheduledUntilBeat = -1;
    this._schedulerTimer = null;
    this._activeSong = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: "interactive" });
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.gain.value = 0.55;
      this.sfxGain.gain.value = 0.75;
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {
        // Autoplay policy: will resume on the next user gesture.
      });
    }
    return this.ctx;
  }

  /** True when the AudioContext exists and is actually producing sound. */
  isRunning() {
    return Boolean(this.ctx && this.ctx.state === "running");
  }

  /**
   * Monotonic clock in milliseconds. Uses the audio hardware clock when the
   * AudioContext is running, otherwise performance.now(). Callers must only
   * compare values obtained while the same `clockSource()` was active.
   */
  getClockMs() {
    return this.isRunning() ? this.ctx.currentTime * 1000 : performance.now();
  }

  clockSource() {
    return this.isRunning() ? "audio" : "performance";
  }

  /**
   * Schedules a metronome click at an absolute `getClockMs()` time.
   * Silently does nothing when the AudioContext is not running.
   */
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
      osc.frequency.setValueAtTime(880, now + 0.06);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.06);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  }

  playHitSfx(judgement, isClover = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (judgement === "MISS") {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.13);
      return;
    }

    if (isClover) {
      // Sparkling clover arpeggio chime!
      const notes = [76, 79, 83, 88];
      notes.forEach((midi, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        const t = now + idx * 0.032;
        osc.frequency.setValueAtTime(midiToFreq(midi), t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain).connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.17);
      });
      return;
    }

    const freq = judgement === "PERFECT" ? 1046.5 : judgement === "GREAT" ? 880 : 698.46;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.045);
    gain.gain.setValueAtTime(judgement === "PERFECT" ? 0.16 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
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
      const t = now + idx * 0.04;
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * Starts backing procedural idol pop synthesizer synchronized to song clock.
   * Includes lead-in count-in (-2000ms to 0ms).
   */
  startSong(song, leadInMs = 2000) {
    const ctx = this.ensureContext();
    this.stopSong();

    this._activeSong = song;
    this._songPlaying = true;
    this._songStartCtxTime = ctx.currentTime + leadInMs / 1000;
    this._songStartPerfMs = performance.now() + leadInMs;
    this._clockMode = this.isRunning() ? "ctx" : "perf";
    this._scheduledUntilBeat = -4;

    // Schedule 4 count-in clicks before beat 0 (only audible when the context runs)
    if (this._clockMode === "ctx") {
      const secPerBeat = 60 / song.bpm;
      for (let i = -4; i < 0; i += 1) {
        const t = this._songStartCtxTime + i * secPerBeat;
        if (t >= ctx.currentTime) {
          this._scheduleClick(t, i === -1 ? 987.77 : 783.99);
        }
      }
    }

    this._schedulerTimer = window.setInterval(() => this._runScheduler(), 75);
  }

  /**
   * Song position in ms (negative during the count-in).
   * Robust to browsers that block the AudioContext without a user gesture:
   * while the context is not running we advance on a performance.now() clock
   * anchored at song start, and seamlessly re-anchor when it starts/stops.
   */
  getSongTimeMs() {
    if (!this._songPlaying) return 0;
    const running = this.isRunning();

    if (this._clockMode === "ctx") {
      if (running) return (this.ctx.currentTime - this._songStartCtxTime) * 1000;
      // Context got suspended/interrupted mid-song: continue on the perf clock.
      const songMs = this.ctx ? (this.ctx.currentTime - this._songStartCtxTime) * 1000 : 0;
      this._songStartPerfMs = performance.now() - songMs;
      this._clockMode = "perf";
      return songMs;
    }

    const perfSongMs = performance.now() - this._songStartPerfMs;
    if (running) {
      // Context just came alive: hand over to the audio clock without a jump.
      this._songStartCtxTime = this.ctx.currentTime - perfSongMs / 1000;
      this._clockMode = "ctx";
    }
    return perfSongMs;
  }

  stopSong() {
    this._songPlaying = false;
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
      // Keep the perf→ctx hand-over moving even if no frame asks for the time.
      this.getSongTimeMs();
      if (this._clockMode !== "ctx") return;
    }
    const song = this._activeSong;
    const secPerBeat = 60 / song.bpm;
    const secPerHalfBeat = secPerBeat / 2;
    const totalHalfBeats = Math.floor((song.durationMs / 1000) / secPerHalfBeat);

    const lookAheadSec = 0.25;
    const currentSongSec = this.ctx.currentTime - this._songStartCtxTime;
    const targetHalfBeat = Math.min(
      totalHalfBeats,
      Math.floor((currentSongSec + lookAheadSec) / secPerHalfBeat)
    );

    let step = Math.max(0, this._scheduledUntilBeat + 1);
    while (step <= targetHalfBeat) {
      const when = this._songStartCtxTime + step * secPerHalfBeat;
      if (when >= this.ctx.currentTime - 0.02) {
        this._scheduleSynthStep(song, step, when, secPerHalfBeat);
      }
      this._scheduledUntilBeat = step;
      step += 1;
    }
  }

  _scheduleSynthStep(song, halfBeatIndex, when, stepDur) {
    const barIndex = Math.floor(halfBeatIndex / 8);
    const posInBar = halfBeatIndex % 8; // 8 eighth-notes per 4/4 bar
    const prog = song.progression[barIndex % song.progression.length];
    const melodySeq = song.melody[barIndex % song.melody.length];

    // 1. Kick on 0 and 4, Snare/Clap on 2 and 6, Hi-hat on odd eighth notes
    if (posInBar === 0 || posInBar === 4) {
      this._playKick(when);
    }
    if (posInBar === 2 || posInBar === 6) {
      this._playSnare(when);
    }
    if (posInBar % 2 === 1) {
      this._playHat(when);
    }

    // 2. Bouncy octave idol bassline
    const bassMidi = posInBar % 2 === 0 ? prog.root : prog.root + 12;
    this._playVoice("triangle", midiToFreq(bassMidi), when, stepDur * 0.8, 0.14);

    // 3. Warm pad chords on beat 0 and beat 4
    if (posInBar === 0 || posInBar === 4) {
      prog.chord.forEach((m) => {
        this._playVoice("sine", midiToFreq(m), when, stepDur * 3.5, 0.065);
      });
    }

    // 4. Lead idol synth melody
    const leadMidi = melodySeq[posInBar];
    if (leadMidi) {
      this._playVoice("square", midiToFreq(leadMidi), when, stepDur * 0.85, 0.075);
    }
  }

  _playVoice(type, freq, when, dur, peakGain) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peakGain, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  _playKick(when) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(135, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.09);
    gain.gain.setValueAtTime(0.24, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.1);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.11);
  }

  _playSnare(when) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(260, when);
    osc.frequency.exponentialRampToValueAtTime(110, when + 0.07);
    gain.gain.setValueAtTime(0.11, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.09);
  }

  _playHat(when) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(3400, when);
    gain.gain.setValueAtTime(0.025, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
    osc.connect(gain).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.04);
  }
}
