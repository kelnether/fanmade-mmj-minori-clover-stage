/**
 * CloverAutoCharter — Client-Side MIR (Music Information Retrieval) & Beatmap Engine
 *
 * Converts arbitrary decoded PCM audio ({ samples: Float32Array, sampleRate: number })
 * into musical metadata + balanced 4-lane rhythm game beatmaps across 3 difficulties.
 *
 * 5-Stage Pipeline:
 *   1. Mono Downmix & Anti-Aliased Resampling (22,050 Hz) + Radix-2 Hann STFT (N=1024, hop=256)
 *   2. Multi-Band Log-Compressed Spectral Flux (Low Kick / Mid Vocal-Chord / High Percussive)
 *      + Melodic Spectral Centroid Pitch Proxy + Tonal Sustain Envelope
 *   3. Tempo Autocorrelation Comb-Filter (90–195 BPM) + Ellis Dynamic-Programming Beat Tracker
 *      + 4/4 Bar Downbeat Phase Alignment
 *   4. Macro Structural Energy Segmentation (Intro / Verse / Pre-Chorus / Chorus Drop / Finale)
 *      & Automatic Chorus Preview Locator
 *   5. Difficulty-Specific 4-Lane Idol Choreography Synthesis (Breeze / Spotlight / Encore)
 *      with Pitch-Contour Lane Mapping, Hold Ribbons, Jump Chords, and Hand Symmetry
 */

const ANALYSIS_SR = 22050;
const FFT_SIZE = 1024;
const HOP_SIZE = 256; // ~11.61 ms per frame at 22,050 Hz

// Precomputed Hann window & bit-reversal table for N = 1024 Radix-2 FFT
const HANN_WIN = new Float32Array(FFT_SIZE);
const BIT_REV = new Uint16Array(FFT_SIZE);
{
  const bits = Math.round(Math.log2(FFT_SIZE));
  for (let i = 0; i < FFT_SIZE; i += 1) {
    HANN_WIN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    let rev = 0;
    let x = i;
    for (let b = 0; b < bits; b += 1) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    BIT_REV[i] = rev;
  }
}

/**
 * In-place Radix-2 Cooley-Tukey FFT (N = 1024).
 */
function fftInPlace(real, imag) {
  const n = real.length;
  for (let i = 0; i < n; i += 1) {
    const j = BIT_REV[i];
    if (j > i) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const stepAngle = (-2 * Math.PI) / size;
    const wStepR = Math.cos(stepAngle);
    const wStepI = Math.sin(stepAngle);

    for (let start = 0; start < n; start += size) {
      let wr = 1.0;
      let wi = 0.0;
      for (let k = 0; k < half; k += 1) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tr = wr * real[oddIdx] - wi * imag[oddIdx];
        const ti = wr * imag[oddIdx] + wi * real[oddIdx];

        real[oddIdx] = real[evenIdx] - tr;
        imag[oddIdx] = imag[evenIdx] - ti;
        real[evenIdx] += tr;
        imag[evenIdx] += ti;

        const nextWr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nextWr;
      }
    }
  }
}

/**
 * Mixes an AudioBuffer (or raw channel arrays) to mono and resamples to ANALYSIS_SR (22,050 Hz).
 */
export function extractMonoAnalysisSignal(audioBuffer) {
  const numChannels = audioBuffer.numberOfChannels || 1;
  const srcRate = audioBuffer.sampleRate || 44100;
  const srcLen = audioBuffer.length;

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : null;

  const ratio = srcRate / ANALYSIS_SR;
  const dstLen = Math.max(FFT_SIZE, Math.floor(srcLen / ratio));
  const mono = new Float32Array(dstLen);

  // Box-filter averaging anti-aliasing downsample
  const windowSpan = Math.max(1, Math.floor(ratio));
  for (let i = 0; i < dstLen; i += 1) {
    const srcStart = Math.floor(i * ratio);
    let acc = 0;
    let count = 0;
    for (let k = 0; k < windowSpan && srcStart + k < srcLen; k += 1) {
      const idx = srcStart + k;
      acc += ch1 ? 0.5 * (ch0[idx] + ch1[idx]) : ch0[idx];
      count += 1;
    }
    mono[i] = count > 0 ? acc / count : 0;
  }

  return { samples: mono, sampleRate: ANALYSIS_SR, durationSec: srcLen / srcRate };
}

/**
 * Stage 1–4: Full MIR Acoustic & Rhythmic Feature Extraction.
 * Returns beats, BPM, structural sections, waveform envelope, and rich musical onset candidates.
 */
export function analyzeMusicSignal({ samples, sampleRate = ANALYSIS_SR, durationSec, bpmOverride = null }) {
  const durSec = durationSec || samples.length / sampleRate;
  const durationMs = Math.round(durSec * 1000);
  const frameSec = HOP_SIZE / sampleRate;
  const frameMs = frameSec * 1000;
  const numFrames = Math.max(1, Math.floor((samples.length - FFT_SIZE) / HOP_SIZE) + 1);

  const binHz = sampleRate / FFT_SIZE; // ~21.53 Hz per bin
  const lowBinEnd = Math.min(FFT_SIZE >> 1, Math.ceil(190 / binHz)); // ~35..190 Hz (Kick / Bass)
  const midBinEnd = Math.min(FFT_SIZE >> 1, Math.ceil(2500 / binHz)); // ~190..2500 Hz (Vocals / Chords / Snare)
  const highBinEnd = Math.min(FFT_SIZE >> 1, Math.ceil(9600 / binHz)); // ~2500..9600 Hz (Hi-Hats / Transients)

  const real = new Float32Array(FFT_SIZE);
  const imag = new Float32Array(FFT_SIZE);
  const prevLogMag = new Float32Array(FFT_SIZE >> 1);

  const fluxLow = new Float32Array(numFrames);
  const fluxMid = new Float32Array(numFrames);
  const fluxHigh = new Float32Array(numFrames);
  const rmsEnv = new Float32Array(numFrames);
  const midEnergyEnv = new Float32Array(numFrames);
  const pitchCentroidEnv = new Float32Array(numFrames);

  const logCompressionGamma = 18.0;

  for (let f = 0; f < numFrames; f += 1) {
    const offset = f * HOP_SIZE;
    let sumSq = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const s = samples[offset + i] || 0;
      sumSq += s * s;
      real[i] = s * HANN_WIN[i];
      imag[i] = 0;
    }
    rmsEnv[f] = Math.sqrt(sumSq / FFT_SIZE);

    fftInPlace(real, imag);

    let fLow = 0;
    let fMid = 0;
    let fHigh = 0;
    let midEnergy = 0;
    let weightedLogFreq = 0;
    let melodicWeightSum = 0;

    for (let k = 1; k < highBinEnd; k += 1) {
      const mag = Math.hypot(real[k], imag[k]);
      const logMag = Math.log1p(logCompressionGamma * mag);
      const diff = logMag - prevLogMag[k];
      prevLogMag[k] = logMag;

      const posFlux = diff > 0 ? diff : 0;
      if (k <= lowBinEnd) {
        fLow += posFlux;
      } else if (k <= midBinEnd) {
        fMid += posFlux;
        midEnergy += logMag;
        // Melodic pitch proxy (log2 frequency weighting across 190..2500 Hz)
        const w = mag * mag;
        weightedLogFreq += Math.log2(k * binHz) * w;
        melodicWeightSum += w;
      } else {
        fHigh += posFlux;
      }
    }

    fluxLow[f] = fLow / Math.max(1, lowBinEnd);
    fluxMid[f] = fMid / Math.max(1, midBinEnd - lowBinEnd);
    fluxHigh[f] = fHigh / Math.max(1, highBinEnd - midBinEnd);
    midEnergyEnv[f] = midEnergy / Math.max(1, midBinEnd - lowBinEnd);
    pitchCentroidEnv[f] = melodicWeightSum > 1e-6 ? weightedLogFreq / melodicWeightSum : 9.0;
  }

  // Normalize sub-band fluxes & build composite onset envelope
  const normArray = (arr) => {
    let maxV = 1e-9;
    for (let i = 0; i < arr.length; i += 1) {
      if (arr[i] > maxV) maxV = arr[i];
    }
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i += 1) out[i] = arr[i] / maxV;
    return out;
  };

  const nLow = normArray(fluxLow);
  const nMid = normArray(fluxMid);
  const nHigh = normArray(fluxHigh);
  const onsetEnv = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i += 1) {
    onsetEnv[i] = 0.42 * nLow[i] + 0.40 * nMid[i] + 0.18 * nHigh[i];
  }

  // Stage 3A: Tempo Estimation (90..195 BPM) via Comb-Enhanced Autocorrelation
  const tempoResult = bpmOverride
    ? { bpm: Math.max(60, Math.min(240, Number(bpmOverride))), confidence: 1.0 }
    : estimateTempoBpm(onsetEnv, frameSec);
  const bpm = tempoResult.bpm;

  // Stage 3B: Ellis Dynamic-Programming Beat Tracking + 4/4 Downbeat Phase Alignment
  const rawBeatsFrames = trackBeatsDynamicProgramming(onsetEnv, nLow, frameSec, bpm);
  const downbeatPhase = detectFourFourDownbeatPhase(rawBeatsFrames, nLow, nMid);
  const beatTimesMs = buildCompleteBeatGrid(rawBeatsFrames, downbeatPhase, frameMs, bpm, durationMs);

  // Stage 4: Structural Section Segmentation & Chorus Preview Detection
  const { sections, previewStartSec, waveformPeaks } = segmentMusicalStructure(
    rmsEnv,
    onsetEnv,
    beatTimesMs,
    frameMs,
    durationMs,
  );

  // Stage 2B: Adaptive Peak-Picked Musical Onsets + Pitch Contour + Sustain Length
  const onsets = detectMusicalOnsets({
    onsetEnv,
    nLow,
    nMid,
    nHigh,
    midEnergyEnv,
    pitchCentroidEnv,
    frameMs,
    durationMs,
    beatTimesMs,
  });

  return {
    bpm,
    beatConfidence: tempoResult.confidence,
    durationMs,
    previewStartSec,
    beatTimesMs,
    sections,
    onsets,
    waveformPeaks,
  };
}

/**
 * Estimates global BPM in [90, 195] using comb-filter autocorrelation with perceptual log-Gaussian prior.
 */
function estimateTempoBpm(onsetEnv, frameSec) {
  const n = onsetEnv.length;
  // Subtract moving mean to emphasize periodicity
  const centered = new Float32Array(n);
  const win = 16;
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j += 1) {
      sum += onsetEnv[j];
      cnt += 1;
    }
    const v = onsetEnv[i] - sum / cnt;
    centered[i] = v > 0 ? v : 0;
  }

  let bestBpm = 132;
  let bestScore = -1;
  const scores = [];

  for (let candTimes2 = 180; candTimes2 <= 390; candTimes2 += 1) {
    const candBpm = candTimes2 * 0.5; // 0.5 BPM resolution across 90..195 BPM
    const lagFrames = 60 / candBpm / frameSec;
    const lag1 = Math.round(lagFrames);
    const lag2 = Math.round(lagFrames * 2);
    const lagHalf = Math.max(2, Math.round(lagFrames * 0.5));

    if (lag1 >= n - 4) continue;

    let ac1 = 0;
    let ac2 = 0;
    let acHalf = 0;
    for (let i = 0; i + lag1 < n; i += 1) ac1 += centered[i] * centered[i + lag1];
    for (let i = 0; i + lag2 < n; i += 1) ac2 += centered[i] * centered[i + lag2];
    for (let i = 0; i + lagHalf < n; i += 1) acHalf += centered[i] * centered[i + lagHalf];

    ac1 /= n - lag1;
    ac2 = lag2 < n ? ac2 / (n - lag2) : 0;
    acHalf /= n - lagHalf;

    // Perceptual idol-pop tempo prior centered gently at 136 BPM (prevents 72 vs 144 half-tempo errors)
    const logDiff = Math.log2(candBpm / 136.0);
    const prior = Math.exp(-0.5 * Math.pow(logDiff / 0.58, 2));

    const composite = (ac1 + 0.45 * ac2 + 0.28 * acHalf) * (0.72 + 0.28 * prior);
    scores.push(composite);
    if (composite > bestScore) {
      bestScore = composite;
      bestBpm = candBpm;
    }
  }

  const meanScore = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
  const confidence = Math.min(0.99, Math.max(0.25, bestScore > 0 ? (bestScore - meanScore * 0.65) / bestScore : 0.4));
  // Snap near-integer BPMs cleanly (e.g. 128.0 instead of 128.5 if virtually tied)
  const roundedBpm = Math.round(bestBpm);
  return {
    bpm: Math.abs(bestBpm - roundedBpm) <= 0.5 ? roundedBpm : bestBpm,
    confidence: Math.round(confidence * 100) / 100,
  };
}

/**
 * Ellis (2007) Dynamic Programming Beat Tracker.
 * Finds globally optimal beat sequence balancing local onset strength + kick weight vs tempo smoothness.
 */
function trackBeatsDynamicProgramming(onsetEnv, nLow, frameSec, bpm) {
  const n = onsetEnv.length;
  const period = 60 / bpm / frameSec;
  const minLag = Math.max(4, Math.round(period * 0.68));
  const maxLag = Math.max(minLag + 2, Math.round(period * 1.42));
  const tightness = 140.0;

  const localScore = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    localScore[i] = 0.65 * onsetEnv[i] + 0.35 * nLow[i];
  }

  const cumScore = new Float32Array(n);
  const backlink = new Int32Array(n).fill(-1);

  for (let i = 0; i < n; i += 1) {
    let bestPrevVal = -Infinity;
    let bestPrevIdx = -1;
    const jStart = Math.max(0, i - maxLag);
    const jEnd = i - minLag;

    for (let j = jStart; j <= jEnd; j += 1) {
      const interval = i - j;
      const logRatio = Math.log(interval / period);
      const penalty = tightness * logRatio * logRatio;
      const cand = cumScore[j] - penalty;
      if (cand > bestPrevVal) {
        bestPrevVal = cand;
        bestPrevIdx = j;
      }
    }

    if (bestPrevIdx >= 0 && bestPrevVal > 0) {
      cumScore[i] = localScore[i] + bestPrevVal;
      backlink[i] = bestPrevIdx;
    } else {
      cumScore[i] = localScore[i];
      backlink[i] = -1;
    }
  }

  // Backtrack from best ending beat near the end of the track
  let bestEnd = n - 1;
  let maxEndScore = -Infinity;
  for (let i = Math.max(0, n - maxLag * 2); i < n; i += 1) {
    if (cumScore[i] > maxEndScore) {
      maxEndScore = cumScore[i];
      bestEnd = i;
    }
  }

  const beats = [];
  let cur = bestEnd;
  while (cur >= 0) {
    beats.push(cur);
    cur = backlink[cur];
  }
  beats.reverse();
  return beats;
}

function detectFourFourDownbeatPhase(beatsFrames, nLow, nMid) {
  if (beatsFrames.length < 4) return 0;
  const phaseScores = [0, 0, 0, 0];
  for (let i = 0; i < beatsFrames.length; i += 1) {
    const f = beatsFrames[i];
    phaseScores[i % 4] += 1.35 * (nLow[f] || 0) + 0.65 * (nMid[f] || 0);
  }
  let bestPhase = 0;
  for (let p = 1; p < 4; p += 1) {
    if (phaseScores[p] > phaseScores[bestPhase]) bestPhase = p;
  }
  return bestPhase;
}

function buildCompleteBeatGrid(beatsFrames, downbeatPhase, frameMs, bpm, durationMs) {
  const msPerBeat = (60 / bpm) * 1000;
  if (beatsFrames.length < 2) {
    const fallback = [];
    for (let t = 0, idx = 0; t <= durationMs; t += msPerBeat, idx += 1) {
      fallback.push({ timeMs: Math.round(t * 10) / 10, isDownbeat: idx % 4 === 0 });
    }
    return fallback;
  }

  const result = [];
  // Extrapolate backward to 0ms so intro measure lines exist cleanly
  const firstBeatMs = beatsFrames[0] * frameMs;
  const preSteps = Math.floor(firstBeatMs / msPerBeat);
  for (let k = preSteps; k >= 1; k -= 1) {
    const t = firstBeatMs - k * msPerBeat;
    if (t >= 0) {
      const mod = (((0 - k - downbeatPhase) % 4) + 4) % 4;
      result.push({ timeMs: Math.round(t * 10) / 10, isDownbeat: mod === 0 });
    }
  }

  for (let i = 0; i < beatsFrames.length; i += 1) {
    const mod = (((i - downbeatPhase) % 4) + 4) % 4;
    result.push({
      timeMs: Math.round(beatsFrames[i] * frameMs * 10) / 10,
      isDownbeat: mod === 0,
    });
  }

  const lastBeatMs = result[result.length - 1].timeMs;
  let tailIdx = beatsFrames.length;
  for (let t = lastBeatMs + msPerBeat; t <= durationMs; t += msPerBeat, tailIdx += 1) {
    const mod = (((tailIdx - downbeatPhase) % 4) + 4) % 4;
    result.push({ timeMs: Math.round(t * 10) / 10, isDownbeat: mod === 0 });
  }
  return result;
}

/**
 * Segments track into musical sections (Intro, Verse, Pre-Chorus, Chorus Drop, Finale)
 * and extracts a 96-bin waveform overview for the UI visualizer.
 */
function segmentMusicalStructure(rmsEnv, onsetEnv, beatTimesMs, frameMs, durationMs) {
  const numBins = 96;
  const waveformPeaks = [];
  for (let b = 0; b < numBins; b += 1) {
    const f0 = Math.floor((b / numBins) * rmsEnv.length);
    const f1 = Math.max(f0 + 1, Math.floor(((b + 1) / numBins) * rmsEnv.length));
    let maxR = 0;
    for (let i = f0; i < f1 && i < rmsEnv.length; i += 1) {
      if (rmsEnv[i] > maxR) maxR = rmsEnv[i];
    }
    waveformPeaks.push(maxR);
  }
  const peakMax = Math.max(1e-6, ...waveformPeaks);
  for (let b = 0; b < numBins; b += 1) {
    waveformPeaks[b] = Math.round((waveformPeaks[b] / peakMax) * 1000) / 1000;
  }

  // Group into 4-bar phrases using downbeats
  const downbeats = beatTimesMs.filter((b) => b.isDownbeat).map((b) => b.timeMs);
  if (downbeats.length === 0) downbeats.push(0);

  const phraseBars = 4;
  const phrases = [];
  for (let i = 0; i < downbeats.length; i += phraseBars) {
    const startMs = downbeats[i];
    const endMs = i + phraseBars < downbeats.length ? downbeats[i + phraseBars] : durationMs;
    const f0 = Math.max(0, Math.floor(startMs / frameMs));
    const f1 = Math.min(rmsEnv.length, Math.ceil(endMs / frameMs));
    let eSum = 0;
    let oSum = 0;
    const cnt = Math.max(1, f1 - f0);
    for (let f = f0; f < f1; f += 1) {
      eSum += rmsEnv[f];
      oSum += onsetEnv[f];
    }
    phrases.push({
      startMs,
      endMs,
      energy: eSum / cnt,
      activity: oSum / cnt,
    });
  }

  const maxEnergy = Math.max(1e-6, ...phrases.map((p) => p.energy));
  let bestChorusStartMs = Math.min(durationMs * 0.25, Math.max(0, durationMs - 8000));
  let bestChorusScore = -1;

  const sections = [];
  let prevKind = null;

  phrases.forEach((p, idx) => {
    const normE = p.energy / maxEnergy;
    const posRatio = p.startMs / Math.max(1, durationMs);
    const chorusScore = normE * 0.7 + p.activity * 0.3 + (posRatio >= 0.2 && posRatio <= 0.82 ? 0.12 : 0);
    if (chorusScore > bestChorusScore && durationMs - p.startMs >= 5000) {
      bestChorusScore = chorusScore;
      bestChorusStartMs = p.startMs;
    }

    let kind;
    let label;
    if (idx === 0 && normE < 0.78) {
      kind = "intro";
      label = "♪ INTRO";
    } else if (idx === phrases.length - 1 && posRatio > 0.82) {
      kind = normE >= 0.78 ? "finale_chorus" : "outro";
      label = normE >= 0.78 ? "🌟 GRAND ENCORE!" : "♪ OUTRO";
    } else if (normE >= 0.76) {
      kind = "chorus";
      label = "🍀 CHORUS — FULL BLOOM!";
    } else if (idx + 1 < phrases.length && phrases[idx + 1].energy / maxEnergy >= 0.78 && normE >= 0.5) {
      kind = "prechorus";
      label = "✨ PRE-CHORUS BUILD!";
    } else {
      kind = "verse";
      label = "♪ VERSE GROOVE";
    }

    p.kind = kind;
    p.normEnergy = Math.round(normE * 100) / 100;
    if (kind !== prevKind) {
      sections.push({
        startMs: Math.round(p.startMs),
        endMs: Math.round(p.endMs),
        kind,
        label,
        energy: p.normEnergy,
      });
      prevKind = kind;
    } else if (sections.length > 0) {
      sections[sections.length - 1].endMs = Math.round(p.endMs);
    }
  });

  return {
    sections,
    previewStartSec: Math.max(0, Math.round((bestChorusStartMs / 1000) * 10) / 10),
    waveformPeaks,
  };
}

/**
 * Adaptive Peak Picking + Beat-Subdivision Quantization + Sustain & Pitch Extraction.
 */
function detectMusicalOnsets({
  onsetEnv,
  nLow,
  nMid,
  nHigh,
  midEnergyEnv,
  pitchCentroidEnv,
  frameMs,
  durationMs,
  beatTimesMs,
}) {
  const n = onsetEnv.length;
  const winFrames = 14;
  const minRefractoryFrames = Math.max(3, Math.round(75 / frameMs)); // >= 75ms physical separation

  // Global pitch range for normalizing pitch contour into 0..1
  const sortedPitches = Array.from(pitchCentroidEnv).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const pLow = sortedPitches[Math.floor(sortedPitches.length * 0.1)] || 8.0;
  const pHigh = sortedPitches[Math.floor(sortedPitches.length * 0.9)] || 10.5;
  const pSpan = Math.max(0.4, pHigh - pLow);

  const rawPeaks = [];
  let lastPeakFrame = -999;

  for (let i = 2; i < n - 2; i += 1) {
    const val = onsetEnv[i];
    if (val <= onsetEnv[i - 1] || val < onsetEnv[i + 1]) continue;
    if (val < onsetEnv[i - 2] || val < onsetEnv[i + 2]) continue;

    // Local moving mean & standard deviation
    let sum = 0;
    let sumSq = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - winFrames); j <= Math.min(n - 1, i + winFrames); j += 1) {
      sum += onsetEnv[j];
      sumSq += onsetEnv[j] * onsetEnv[j];
      cnt += 1;
    }
    const mean = sum / cnt;
    const std = Math.sqrt(Math.max(0, sumSq / cnt - mean * mean));
    const threshold = mean + 0.22 * std + 0.035;

    if (val < threshold) continue;

    if (i - lastPeakFrame < minRefractoryFrames) {
      // Keep stronger peak if within refractory window
      if (rawPeaks.length > 0 && val > rawPeaks[rawPeaks.length - 1].rawVal) {
        rawPeaks.pop();
      } else {
        continue;
      }
    }

    // Parabolic sub-frame interpolation for ~2ms timing precision
    const alpha = onsetEnv[i - 1];
    const beta = val;
    const gamma = onsetEnv[i + 1];
    const denom = alpha - 2 * beta + gamma;
    const deltaFrame = Math.abs(denom) > 1e-6 ? 0.5 * ((alpha - gamma) / denom) : 0;
    const exactTimeMs = (i + Math.max(-0.5, Math.min(0.5, deltaFrame))) * frameMs;

    if (exactTimeMs < 350 || exactTimeMs > durationMs - 650) continue;

    // Measure harmonic/vocal sustain in Mid band (independent of kick/hat drum hits!)
    const sustainStart = Math.min(n - 1, i + 2);
    const startMidE = midEnergyEnv[sustainStart] || 0;
    let sustainFrames = 0;
    if (startMidE > 0.08) {
      for (let s = sustainStart + 1; s < Math.min(n, sustainStart + 115); s += 1) {
        // Stop sustain when mid-band tonal energy decays below 52% or a strong new melodic onset hits
        if (midEnergyEnv[s] < startMidE * 0.52) break;
        if (s > i + 7 && nMid[s] > Math.max(0.45, nMid[i] * 0.85)) break;
        sustainFrames += 1;
      }
    }

    // Smooth melodic pitch over onset+1..onset+4 frames (avoids unpitched consonant click)
    let pitchSum = 0;
    let pCnt = 0;
    for (let p = i + 1; p <= Math.min(n - 1, i + 4); p += 1) {
      pitchSum += pitchCentroidEnv[p];
      pCnt += 1;
    }
    const avgPitch = pCnt > 0 ? pitchSum / pCnt : pitchCentroidEnv[i];
    const pitchNorm = Math.max(0, Math.min(1, (avgPitch - pLow) / pSpan));

    const prominence = val - mean;
    rawPeaks.push({
      frame: i,
      rawVal: val,
      prominence,
      rawTimeMs: exactTimeMs,
      sustainMs: Math.round(sustainFrames * frameMs),
      lowScore: nLow[i],
      midScore: nMid[i],
      highScore: nHigh[i],
      pitchNorm,
    });
    lastPeakFrame = i;
  }

  // Normalize prominence into [0, 1] and quantize gently onto local beat subdivisions
  const maxProm = Math.max(1e-6, ...rawPeaks.map((p) => p.prominence));
  return rawPeaks.map((p) => {
    const strength = Math.min(1, p.prominence / maxProm);
    const q = quantizeToBeatGrid(p.rawTimeMs, beatTimesMs);
    return {
      timeMs: Math.round(q.timeMs),
      rawTimeMs: Math.round(p.rawTimeMs),
      subdivision: q.subdivision, // 0 = quarter beat, 2 = 8th offbeat, 1/3 = 16th/triplet
      isDownbeat: q.isDownbeat,
      strength,
      sustainMs: p.sustainMs,
      lowScore: p.lowScore,
      midScore: p.midScore,
      highScore: p.highScore,
      pitchNorm: p.pitchNorm,
    };
  });
}

/**
 * Soft-snaps an onset timestamp toward the nearest musical beat subdivision
 * (quarter=0, 8th=2, 16th=1|3, or 12th triplet) if within ±30ms tolerance.
 */
function quantizeToBeatGrid(rawTimeMs, beatTimesMs) {
  if (!beatTimesMs || beatTimesMs.length < 2) {
    return { timeMs: rawTimeMs, subdivision: 0, isDownbeat: false };
  }

  // Binary search for surrounding beat interval [b_k, b_{k+1}]
  let lo = 0;
  let hi = beatTimesMs.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (beatTimesMs[mid + 1].timeMs < rawTimeMs) lo = mid + 1;
    else if (beatTimesMs[mid].timeMs > rawTimeMs) hi = mid - 1;
    else {
      lo = mid;
      break;
    }
  }
  const idx = Math.max(0, Math.min(beatTimesMs.length - 2, lo));
  const b0 = beatTimesMs[idx];
  const b1 = beatTimesMs[idx + 1];
  const beatSpan = Math.max(180, b1.timeMs - b0.timeMs);
  const frac = (rawTimeMs - b0.timeMs) / beatSpan;

  // Candidate subdivisions inside one beat: 0, 1/4, 1/3, 1/2, 2/3, 3/4, 1
  const candidates = [
    { f: 0.0, sub: 0, down: b0.isDownbeat },
    { f: 0.25, sub: 1, down: false },
    { f: 1 / 3, sub: 1, down: false },
    { f: 0.5, sub: 2, down: false },
    { f: 2 / 3, sub: 3, down: false },
    { f: 0.75, sub: 3, down: false },
    { f: 1.0, sub: 0, down: b1.isDownbeat },
  ];

  let best = candidates[0];
  let bestDistMs = Infinity;
  for (const c of candidates) {
    const targetMs = b0.timeMs + c.f * beatSpan;
    const dist = Math.abs(rawTimeMs - targetMs);
    if (dist < bestDistMs) {
      bestDistMs = dist;
      best = { ...c, targetMs };
    }
  }

  // Soft-quantize (78% grid pull) when within 30ms so rhythms lock cleanly to the beat!
  if (bestDistMs <= 30) {
    return {
      timeMs: rawTimeMs * 0.22 + best.targetMs * 0.78,
      subdivision: best.sub,
      isDownbeat: best.down,
    };
  }
  return {
    timeMs: rawTimeMs,
    subdivision: Math.round(frac * 4) % 4,
    isDownbeat: false,
  };
}

const CHORD_PAIRS = [
  [1, 2], // F + J
  [0, 3], // D + K
  [0, 2], // D + J
  [1, 3], // F + K
];

/**
 * Stage 5: Synthesizes a playable, ergonomic 4-lane beatmap from `analysis` for a target difficulty!
 */
export function buildChartFromAudioAnalysis(analysis, difficultyId = "spotlight") {
  const { bpm, durationMs, onsets, sections } = analysis;
  const msPerBeat = (60 / bpm) * 1000;

  // Difficulty parameters
  const cfg =
    difficultyId === "breeze"
      ? {
          minGapMs: Math.max(330, msPerBeat * 0.82),
          minLaneRestMs: 220,
          strengthFloor: 0.26,
          allowOffbeat16th: false,
          allowChords: false,
          allowTapDuringHold: false,
          holdMinSustainMs: Math.max(480, msPerBeat * 0.95),
        }
      : difficultyId === "spotlight"
        ? {
            minGapMs: Math.max(175, msPerBeat * 0.44),
            minLaneRestMs: 145,
            strengthFloor: 0.14,
            allowOffbeat16th: false,
            allowChords: true,
            allowTapDuringHold: true,
            holdMinSustainMs: Math.max(450, msPerBeat * 0.9),
          }
        : {
            // encore
            minGapMs: Math.max(98, msPerBeat * 0.23),
            minLaneRestMs: 112,
            strengthFloor: 0.06,
            allowOffbeat16th: true,
            allowChords: true,
            allowTapDuringHold: true,
            holdMinSustainMs: Math.max(420, msPerBeat * 0.85),
          };

  const sectionAt = (tMs) => {
    for (const s of sections) {
      if (tMs >= s.startMs && tMs <= s.endMs) return s;
    }
    return sections[sections.length - 1] || { kind: "verse", energy: 0.7 };
  };

  const rawNotes = [];
  const laneFreeAtMs = [0, 0, 0, 0];
  const handCounts = [0, 0];

  let prevTimeMs = -9999;
  let prevLane = 1;
  let prevPitch = 0.5;
  let chordIdx = 0;
  let notesSinceClover = 0;

  const earliestMs = Math.min(1800, Math.max(700, msPerBeat * 2));
  const latestMs = Math.max(earliestMs + 500, durationMs - 1100);

  const findActiveHold = (tMs) =>
    rawNotes.find(
      (n) => n.type === "hold" && tMs >= n.timeMs - 30 && tMs <= n.timeMs + n.durationMs + 70,
    );

  const chooseLane = (tMs, pitchNorm) => {
    const avail = [0, 1, 2, 3].filter((l) => laneFreeAtMs[l] <= tMs);
    if (avail.length === 0) return null;

    const dt = tMs - prevTimeMs;
    const prevHand = prevLane < 2 ? 0 : 1;
    const mustAlternate = dt < 225 || Math.abs(pitchNorm - prevPitch) < 0.06;

    let pool = avail;
    if (mustAlternate) {
      const opp = avail.filter((l) => (l < 2 ? 0 : 1) !== prevHand);
      if (opp.length > 0) pool = opp;
    } else if (Math.abs(handCounts[0] - handCounts[1]) >= 4) {
      const lighter = handCounts[0] < handCounts[1] ? 0 : 1;
      const lighterPool = avail.filter((l) => (l < 2 ? 0 : 1) === lighter);
      if (lighterPool.length > 0) pool = lighterPool;
    }

    // Pitch contour mapping: map 0..1 pitchNorm across lanes 0..3 blended with melodic step direction
    const targetByPitch = Math.min(3, Math.max(0, Math.round(pitchNorm * 3)));
    const nonJack = dt < 360 && pool.length > 1 ? pool.filter((l) => l !== prevLane) : pool;
    const bestPool = nonJack.length > 0 ? nonJack : pool;

    bestPool.sort((a, b) => {
      const da = Math.abs(a - targetByPitch);
      const db = Math.abs(b - targetByPitch);
      if (da !== db) return da - db;
      const innerA = a === 1 || a === 2 ? 0 : 1;
      const innerB = b === 1 || b === 2 ? 0 : 1;
      return innerA - innerB;
    });
    return bestPool[0];
  };

  for (let idx = 0; idx < onsets.length; idx += 1) {
    const o = onsets[idx];
    const tMs = o.timeMs;
    if (tMs < earliestMs || tMs > latestMs) continue;

    const sec = sectionAt(tMs);
    const isChorus = sec.kind === "chorus" || sec.kind === "finale_chorus";

    // Section-aware adaptive threshold (gentler chart in quiet intros/verses, fuller in Chorus!)
    const effFloor = cfg.strengthFloor * (isChorus ? 0.8 : 1.12);
    const beatBonus = o.subdivision === 0 ? 0.14 : o.subdivision === 2 ? 0.05 : 0;
    if (o.strength + beatBonus < effFloor) continue;

    // Subdivision filter per difficulty
    if (difficultyId === "breeze" && o.subdivision !== 0 && !(isChorus && o.subdivision === 2 && o.strength > 0.55)) {
      continue;
    }
    if (!cfg.allowOffbeat16th && (o.subdivision === 1 || o.subdivision === 3) && !(isChorus && o.strength > 0.62)) {
      continue;
    }

    if (tMs - prevTimeMs < cfg.minGapMs) continue;

    const activeHold = findActiveHold(tMs);
    if (activeHold) {
      if (!cfg.allowTapDuringHold) continue;
      // Only place quarter-beat notes on the opposite hand while holding a ribbon
      if (o.subdivision !== 0 || tMs - prevTimeMs < msPerBeat * 0.85) continue;
      const heldHand = activeHold.lane < 2 ? 0 : 1;
      const oppAvail = (heldHand === 0 ? [2, 3] : [0, 1]).filter((l) => laneFreeAtMs[l] <= tMs);
      if (oppAvail.length === 0) continue;
      const lane = oppAvail[oppAvail.length - 1];
      rawNotes.push({
        lane,
        type: "tap",
        timeMs: tMs,
        durationMs: 0,
        offbeat: o.subdivision % 2 === 1,
      });
      laneFreeAtMs[lane] = tMs + cfg.minLaneRestMs;
      handCounts[lane < 2 ? 0 : 1] += 1;
      prevTimeMs = tMs;
      prevLane = lane;
      prevPitch = o.pitchNorm;
      continue;
    }

    // 1. Check Hold Ribbon candidate (sustained tonal vocal/chord note — can span across backing drum beats!)
    const maxHoldBound = o.sustainMs;

    if (
      maxHoldBound >= cfg.holdMinSustainMs &&
      (o.subdivision === 0 || o.subdivision === 2) &&
      tMs - (rawNotes.filter((r) => r.type === "hold").pop()?.timeMs ?? -9999) >= msPerBeat * 3.5 &&
      tMs + maxHoldBound < latestMs
    ) {
      const snappedHoldDur = Math.round(
        Math.min(msPerBeat * 3.0, Math.max(msPerBeat * 0.75, maxHoldBound)),
      );
      const lane = chooseLane(tMs, o.pitchNorm);
      if (lane !== null) {
        rawNotes.push({
          lane,
          type: "hold",
          timeMs: tMs,
          durationMs: snappedHoldDur,
          offbeat: false,
        });
        laneFreeAtMs[lane] = tMs + snappedHoldDur + cfg.minLaneRestMs + 40;
        handCounts[lane < 2 ? 0 : 1] += 1;
        prevTimeMs = tMs;
        prevLane = lane;
        prevPitch = o.pitchNorm;
        notesSinceClover += 1;
        continue;
      }
    }

    // 2. Check Two-Hand Jump Chord candidate (strong downbeat impact in Chorus/Pre-Chorus!)
    const impactScore = 0.55 * o.strength + 0.45 * o.lowScore;
    const wantsChord =
      cfg.allowChords &&
      (o.isDownbeat || (isChorus && o.subdivision === 0)) &&
      impactScore >= (difficultyId === "encore" ? 0.52 : 0.62) &&
      tMs - prevTimeMs >= msPerBeat * 0.7;

    if (wantsChord) {
      const pairs = CHORD_PAIRS.filter(
        ([l1, l2]) => laneFreeAtMs[l1] <= tMs && laneFreeAtMs[l2] <= tMs,
      );
      if (pairs.length > 0) {
        const [l1, l2] = pairs[chordIdx % pairs.length];
        chordIdx += 1;
        const makeClover = notesSinceClover >= 6 || o.isDownbeat;
        rawNotes.push({ lane: l1, type: "tap", timeMs: tMs, durationMs: 0, offbeat: false });
        rawNotes.push({
          lane: l2,
          type: makeClover ? "clover" : "tap",
          timeMs: tMs,
          durationMs: 0,
          offbeat: false,
        });
        if (makeClover) notesSinceClover = 0;
        const recMs = difficultyId === "encore" ? 195 : 245;
        laneFreeAtMs[l1] = tMs + recMs;
        laneFreeAtMs[l2] = tMs + recMs;
        handCounts[0] += 1;
        handCounts[1] += 1;
        prevTimeMs = tMs;
        prevLane = l2;
        prevPitch = o.pitchNorm;
        continue;
      }
    }

    // 3. Standard Tap or Golden Clover Peak Note
    const lane = chooseLane(tMs, o.pitchNorm);
    if (lane !== null) {
      const isCloverPeak =
        (notesSinceClover >= 7 && (o.isDownbeat || o.strength >= 0.58)) ||
        (notesSinceClover >= 11 && o.subdivision === 0);
      rawNotes.push({
        lane,
        type: isCloverPeak ? "clover" : "tap",
        timeMs: tMs,
        durationMs: 0,
        offbeat: o.subdivision % 2 === 1,
      });
      if (isCloverPeak) notesSinceClover = 0;
      else notesSinceClover += 1;

      laneFreeAtMs[lane] = tMs + cfg.minLaneRestMs;
      handCounts[lane < 2 ? 0 : 1] += 1;
      prevTimeMs = tMs;
      prevLane = lane;
      prevPitch = o.pitchNorm;
    }
  }

  rawNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  return rawNotes.map((n, i) => ({
    id: i + 1,
    lane: n.lane,
    type: n.type,
    timeMs: n.timeMs,
    durationMs: n.durationMs,
    offbeat: Boolean(n.offbeat),
  }));
}

/**
 * Builds a complete game-ready custom song object (with prebuilt Breeze/Spotlight/Encore charts)
 * from a decoded Web Audio `AudioBuffer` and filename.
 */
export function createCustomSongFromAudioBuffer(audioBuffer, fileName = "Custom Track.mp3", bpmOverride = null) {
  const cleanTitle =
    fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .slice(0, 48) || "Custom Idol Track";

  // Deterministic short slug + hash for telemetry song_id
  let hash = 2166136261;
  const sig = `${cleanTitle}_${Math.round(audioBuffer.duration * 1000)}`;
  for (let i = 0; i < sig.length; i += 1) {
    hash ^= sig.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const slug = cleanTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 20);
  const songId = `custom_${slug || "track"}_${hash.toString(16).slice(0, 6)}`;

  const monoSignal = extractMonoAnalysisSignal(audioBuffer);
  const analysis = analyzeMusicSignal({
    ...monoSignal,
    bpmOverride,
  });

  const charts = {
    breeze: buildChartFromAudioAnalysis(analysis, "breeze"),
    spotlight: buildChartFromAudioAnalysis(analysis, "spotlight"),
    encore: buildChartFromAudioAnalysis(analysis, "encore"),
  };

  return {
    id: songId,
    title: cleanTitle,
    subtitle: `MIR Auto-Chart • ${Math.round(analysis.beatConfidence * 100)}% beat lock`,
    sleeveTag: "Custom audio MIR",
    bpm: analysis.bpm,
    durationMs: analysis.durationMs,
    previewStartSec: analysis.previewStartSec,
    themeColor: "#FF9E7D",
    isCustomAudio: true,
    audioBuffer,
    mirAnalysis: {
      bpm: analysis.bpm,
      beatConfidence: analysis.beatConfidence,
      onsetCount: analysis.onsets.length,
      beatTimesMs: analysis.beatTimesMs,
      sections: analysis.sections,
      waveformPeaks: analysis.waveformPeaks,
    },
    customCharts: charts,
  };
}

/**
 * Serializes a custom song's MIR analysis & 3-difficulty beatmaps into a portable JSON object
 * (excluding raw PCM audio bytes so the JSON is compact and human-inspectable).
 */
export function exportCustomChartBundle(song) {
  return {
    format: "cloverchart-v1",
    exported_at_iso: new Date().toISOString(),
    song_id: song.id,
    title: song.title,
    bpm: song.bpm,
    duration_ms: song.durationMs,
    preview_start_sec: song.previewStartSec,
    mir_summary: {
      beat_confidence: song.mirAnalysis?.beatConfidence ?? null,
      detected_onsets: song.mirAnalysis?.onsetCount ?? null,
      sections: song.mirAnalysis?.sections ?? [],
    },
    charts: song.customCharts,
  };
}
