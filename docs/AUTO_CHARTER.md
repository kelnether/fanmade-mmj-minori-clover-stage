# Clover MIR Auto-Charter Architecture

`public/js/autoCharter.js` implements a zero-dependency, client-side **Music Information Retrieval (MIR) & Procedural Choreography System** that transforms any user-supplied audio file (`.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac`) into 3 playable 4-lane rhythm beatmaps (`Breeze`, `Spotlight`, `Hopeful Encore`) in ~150–250 ms.

---

## 5-Stage Signal-to-Beatmap Pipeline

```mermaid
flowchart LR
    AUDIO["Input Audio File\n(MP3 / WAV / FLAC / M4A)"] --> STFT["1. Mono 22.05 kHz\n1024-pt Hann STFT"]
    STFT --> FLUX["2. 3-Band Log Spectral Flux\n+ Pitch Centroid & Sustain"]
    FLUX --> BEAT["3. Comb Autocorrelation BPM\n+ Ellis DP Beat Tracker"]
    BEAT --> SEG["4. Structural Segmentation\n(Intro / Verse / Chorus / Finale)"]
    SEG --> CHOREO["5. 4-Lane Choreography Compiler\n(Breeze / Spotlight / Encore)"]
```

### 1. Time-Frequency Representation
- Stereo channels are mixed and box-filter anti-alias resampled to `22,050 Hz`.
- A 1024-sample Hann-windowed Radix-2 Cooley-Tukey FFT (`hop = 256` samples, `~11.6 ms` frame spacing) decomposes the spectrum into three perceptual bands:
  - **Low (`35–190 Hz`)**: Kick drum & bass downbeat weight.
  - **Mid (`190–2,500 Hz`)**: Lead vocals, synth melody, chord stabs, and snare body.
  - **High (`2,500–9,600 Hz`)**: Hi-hats, claps, consonant plosives, and bright transients.

### 2. Log-Compressed Spectral Flux, Pitch Contour & Sustain Detection
- Logarithmic compression $\log(1 + \gamma |X[k]|)$ prevents loud chorus mixes from masking subtle melodic articulations.
- Half-wave rectified spectral flux is computed per band and combined into a composite onset envelope, refined via **parabolic sub-frame interpolation (`~2 ms` precision)** over an adaptive moving mean + standard deviation threshold.
- **Melodic Pitch Proxy**: Frequency-weighted log spectral centroid across `190–2,500 Hz` estimates local pitch height (`0..1`) to steer rising/falling lane movement.
- **Tonal Sustain Tracker**: Measures post-onset mid-band energy persistence prior to the next transient re-attack to identify true sustained vocal/chord notes for **Hold Ribbons (`hold`)**.

### 3. Tempo Estimation & Dynamic-Programming Beat Grid
- **Comb-Enhanced Autocorrelation (`90–195 BPM`)**: Evaluates $1\times$, $2\times$, and $0.5\times$ lag harmonics weighted by a perceptual tempo prior centered at `136 BPM` to prevent half-time/double-time octave errors (with manual BPM override / `½×` / `2×` controls available in the UI).
- **Ellis (2007) Dynamic Programming Beat Tracker**: Solves for the globally optimal beat sequence $\{b_i\}$ balancing onset/kick alignment against log-tempo transition smoothness, followed by `4/4` bar downbeat phase scoring.
- **Soft Subdivision Quantization**: Gently pulls onsets within `±30 ms` of local `1/4`, `1/8`, `1/12` (triplet), or `1/16` subdivisions (`78%` snap blend) so rhythms lock cleanly to the beat without destroying swing or rubato.

### 4. Macro Structural Segmentation & Chorus Locator
- 4-bar phrase RMS loudness and onset density classify song arcs into `INTRO`, `VERSE`, `PRE-CHORUS BUILD`, `CHORUS — FULL BLOOM!`, and `GRAND ENCORE!`.
- Automatically locates the highest-energy Chorus phrase (`previewStartSec`) for 1-click Chorus audio previews, and drives live stage section callout banners.

### 5. Ergonomic 4-Lane Choreography Synthesis
- **`Breeze` (Lv. 12)**: Quarter/half-bar prominent vocal & kick beats, single-focus Hold Ribbons, generous `>= 330 ms` spacing.
- **`Spotlight` (Lv. 19)**: Quarter + eighth syncopations, two-hand Chorus Jump Chords (`F+J`, `D+K`), and opposite-hand quarter taps alongside Hold Ribbons.
- **`Hopeful Encore` (Lv. 26)**: Full `1/16` pickups & fills, strict hand alternation on `< 225 ms` bursts, melodic pitch-contour lane flow, and automatic Left/Right hand workload balancing.
