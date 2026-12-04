/**
 * MORE MORE JUMP! & Minori Hanasato Fan Game Content + Deterministic Chart Generator
 * All text and identifiers in English.
 */

export const MMJ_CHARACTERS = {
  minori: {
    id: "minori",
    name: "Minori Hanasato",
    role: "Lead Idol • Tomorrow's Clover",
    color: "#FF9E7D",
    accent: "#7ED957",
    motto: "Even if I stumble 100 times, I'll jump 101 times to bring everyone hope!",
  },
  haruka: {
    id: "haruka",
    name: "Haruka Kiritani",
    role: "Partner • Blue Penguin Ace",
    color: "#6495ED",
    skillName: "Wing of Discipline",
    skillDesc: "Restores +16 Stamina and grants +25% PERFECT Score for 6s.",
    buff: { staminaHeal: 16, perfectBonus: 0.25, durationMs: 6000, shieldCharges: 0, feverGain: 18 },
    callQuote: "Minori, eyes on the back row! Let's soar together!",
  },
  airi: {
    id: "airi",
    name: "Airi Momoi",
    role: "Partner • Peach Idol Spark",
    color: "#FF85B3",
    skillName: "Full-Throttle Fan Service!",
    skillDesc: "Surges Fever Gauge +45% and boosts Combo Appeal +20% for 6s.",
    buff: { staminaHeal: 10, perfectBonus: 0.15, durationMs: 6000, shieldCharges: 0, feverGain: 45 },
    callQuote: "No holding back, Minori! Smile straight into the spotlight!",
  },
  shizuku: {
    id: "shizuku",
    name: "Shizuku Hinomori",
    role: "Partner • Radiant Aqua Grace",
    color: "#6EE7D8",
    skillName: "Gentle Clover Embrace",
    skillDesc: "Restores +24 Stamina and weaves a 2-Note Combo Guard Shield.",
    buff: { staminaHeal: 24, perfectBonus: 0.1, durationMs: 7000, shieldCharges: 2, feverGain: 20 },
    callQuote: "Take a deep breath, Minori-chan~ Everyone loves your warm smile!",
  },
};

export const MINORI_OUTFITS = [
  {
    id: "clover_uniform",
    name: "Hopeful Clover Uniform",
    badge: "Signature MMJ",
    desc: "+25% Golden Clover Note score & extra Stamina on Clover catch.",
    cloverBonus: 0.25,
    maxStaminaBonus: 0,
    scoreBonus: 0.0,
    gritMultiplier: 1.0,
  },
  {
    id: "prism_stage_dress",
    name: "Stage SEKAI Prism Dress",
    badge: "Spotlight",
    desc: "+8% Base Note Score & +15% faster SUPER MORE JUMP! Fever charge.",
    cloverBonus: 0.1,
    maxStaminaBonus: 0,
    scoreBonus: 0.08,
    gritMultiplier: 1.0,
    feverRate: 1.15,
  },
  {
    id: "samo_morning_hoodie",
    name: "Morning Walk w/ Samo-chan",
    badge: "Endurance",
    desc: "+20 Max Stamina & +35% Grit charge whenever Minori trips.",
    cloverBonus: 0.1,
    maxStaminaBonus: 20,
    scoreBonus: 0.0,
    gritMultiplier: 1.35,
  },
];

export const ROOFTOP_TRAININGS = [
  {
    id: "stamina_samo_jog",
    title: "Riverbank Jog with Samo-chan",
    mentor: "minori",
    tag: "Endurance",
    desc: "Reduces Stamina lost on MISS by 25% and starts Live with +15% Grit.",
    missDrainMult: 0.75,
    perfectWindowBonusMs: 0,
    feverGainMult: 1.0,
    startingGrit: 15,
  },
  {
    id: "choreo_haruka_drill",
    title: "Rooftop Formation Drill w/ Haruka",
    mentor: "haruka",
    tag: "Precision",
    desc: "Expands PERFECT timing window by +5ms and boosts PERFECT points +10%.",
    missDrainMult: 1.0,
    perfectWindowBonusMs: 5,
    perfectScoreMult: 1.1,
    feverGainMult: 1.0,
    startingGrit: 0,
  },
  {
    id: "mc_airi_workshop",
    title: "Idol MC & Wink Practice w/ Airi",
    mentor: "airi",
    tag: "Fever Appeal",
    desc: "Increases Fever Gauge gain by +25% on every GREAT/PERFECT hit.",
    missDrainMult: 1.0,
    perfectWindowBonusMs: 0,
    feverGainMult: 1.25,
    startingGrit: 0,
  },
  {
    id: "vocal_shizuku_harmony",
    title: "Sunset Vocal Harmony w/ Shizuku",
    mentor: "shizuku",
    tag: "Composure",
    desc: "Starts the Live with 1 automatic Combo Guard Shield & gentle regen.",
    missDrainMult: 0.9,
    perfectWindowBonusMs: 0,
    feverGainMult: 1.0,
    startingShield: 1,
    startingGrit: 0,
  },
];

export const STORY_VIGNETTES = [
  {
    id: "vig_rooftop_notebook",
    location: "Miyamasuzaka Girls Academy • Rooftop",
    partnerId: "haruka",
    speaker: "Minori Hanasato",
    line: "Whoa, my 'Idol Improvement Notebook #14' is almost completely full! Haruka-chan watched my chorus step twice today—my heart is still racing, Motto Motto!",
    choices: [
      {
        label: "Your hard work shows in every single jump, Minori!",
        tag: "affirm_effort",
        minoriReply: "Ehehe, thank you!! Hearing that makes me feel like I could jump all the way to the clouds!",
        cheerBonus: 120,
      },
      {
        label: "Remember to pace your breathing before the chorus!",
        tag: "coaching_focus",
        minoriReply: "Right! Deep breath in, clover smile out—just like Haruka-chan taught me!",
        cheerBonus: 150,
      },
      {
        label: "Let's fill Notebook #15 with dome concert memories!",
        tag: "big_dream",
        minoriReply: "A dome stage with everyone waving orange and green penlights... Let's make it come true starting today!",
        cheerBonus: 180,
      },
    ],
  },
  {
    id: "vig_sekai_greenroom",
    location: "Stage SEKAI • Backstage Dressing Room",
    partnerId: "airi",
    speaker: "Minori Hanasato",
    line: "Ack! I almost put my hair ribbon on backwards! Airi-chan says backstage jitters mean I care deeply about the audience, though...",
    choices: [
      {
        label: "One fan in the crowd needs your smile today—go reach them!",
        tag: "fan_connection",
        minoriReply: "Yes! Just like Haruka-chan once saved me with her smile, it's my turn to pass that hope forward!",
        cheerBonus: 180,
      },
      {
        label: "Even if you trip, your recovery wink is unbeatable!",
        tag: "grit_humor",
        minoriReply: "H-Hey! I won't trip today—probably! Put your penlights up for me anyway!",
        cheerBonus: 140,
      },
      {
        label: "Check mirrors with Airi and shout the MMJ circle chant!",
        tag: "team_spirit",
        minoriReply: "One, two—Faito, Faito, MORE MORE JUMP!! Okay, I'm 100% ready!",
        cheerBonus: 160,
      },
    ],
  },
  {
    id: "vig_livestream_letter",
    location: "MMJ Streaming Studio • Fan Letter Corner",
    partnerId: "shizuku",
    speaker: "Minori Hanasato",
    line: "Look at this fan letter: 'Watching Minori try again after failing her audition gave me courage for my exam.' I'm tearing up before we even go on stage!",
    choices: [
      {
        label: "Turn those happy tears into your brightest encore song!",
        tag: "emotional_spark",
        minoriReply: "Sniff... You're right! Shizuku-chan handed me a clover handkerchief—time to shine!",
        cheerBonus: 170,
      },
      {
        label: "Wave directly to the livestream camera during the bridge!",
        tag: "idol_appeal",
        minoriReply: "Ooh, great idea! A double clover heart sign right on the beat!",
        cheerBonus: 160,
      },
      {
        label: "You're already someone's true idol of tomorrow, Minori.",
        tag: "idol_dream",
        minoriReply: "Waaah, don't make me cry all over again! Watch me give my best performance ever!",
        cheerBonus: 200,
      },
    ],
  },
];

export const SONGS = [
  {
    id: "clovers_first_step",
    title: "Clover's First Step!",
    subtitle: "Minori Solo Center • Sunny Debut Pop",
    bpm: 124,
    durationMs: 38000,
    themeColor: "#FF9E7D",
    progression: [
      { root: 48, chord: [60, 64, 67] }, // C
      { root: 43, chord: [59, 62, 67] }, // G
      { root: 45, chord: [60, 64, 69] }, // Am
      { root: 41, chord: [60, 65, 69] }, // F
    ],
    melody: [
      [72, null, 74, 76, 79, null, 76, 74],
      [74, null, 76, 79, 83, null, 79, 76],
      [76, 79, 81, null, 79, 76, 74, null],
      [77, null, 76, 74, 72, 74, 76, 79],
    ],
  },
  {
    id: "blue_penguin_sky",
    title: "Blue Penguin & Apricot Sky",
    subtitle: "Minori × Haruka Duet • Rooftop Breeze",
    bpm: 138,
    durationMs: 41000,
    themeColor: "#6495ED",
    progression: [
      { root: 50, chord: [62, 66, 69] }, // D
      { root: 45, chord: [61, 64, 69] }, // A
      { root: 47, chord: [62, 66, 71] }, // Bm
      { root: 43, chord: [59, 62, 67] }, // G
    ],
    melody: [
      [74, 78, 81, null, 78, 81, 86, null],
      [85, null, 81, 78, 76, 78, 81, null],
      [78, 81, 83, null, 86, null, 83, 81],
      [79, null, 83, 81, 78, 76, 74, 81],
    ],
  },
  {
    id: "more_jump_tomorrow",
    title: "MORE! JUMP! TOMORROW!",
    subtitle: "Full MMJ Finale • High-Energy Encore",
    bpm: 152,
    durationMs: 44000,
    themeColor: "#7ED957",
    progression: [
      { root: 41, chord: [60, 65, 69] }, // F
      { root: 43, chord: [59, 62, 67] }, // G
      { root: 40, chord: [59, 64, 67] }, // Em
      { root: 45, chord: [60, 64, 69] }, // Am
    ],
    melody: [
      [77, 81, 84, 81, 88, null, 84, 81],
      [79, 83, 86, 83, 88, 86, 83, 79],
      [76, 79, 83, null, 88, 86, 83, 79],
      [81, null, 84, 88, 91, 88, 84, 81],
    ],
  },
];

export const DIFFICULTIES = {
  breeze: {
    id: "breeze",
    label: "BREEZE (Lv. 12)",
    desc: "Relaxed quarter-beat rhythm — great for enjoying Minori's stage!",
    density: 1,
  },
  spotlight: {
    id: "spotlight",
    label: "SPOTLIGHT (Lv. 19)",
    desc: "Upbeat eighth-note idol patterns, hold ribbons, and Clover jumps.",
    density: 2,
  },
  encore: {
    id: "encore",
    label: "HOPEFUL ENCORE (Lv. 26)",
    desc: "Full Stage SEKAI energy with syncopated streams and double chords!",
    density: 3,
  },
};

/**
 * Generates a deterministic, musical 4-lane beatmap synced to the song's BPM & duration.
 * Note types: "tap", "clover", "hold" (with durationMs).
 */
export function buildChart(song, difficultyId) {
  const secPerBeat = 60 / song.bpm;
  const msPerBeat = secPerBeat * 1000;
  const msPerHalfBeat = msPerBeat / 2;

  const startBeat = 2; // Give 2 beats inside song after count-in
  const totalHalfBeats = Math.floor((song.durationMs - 1800) / msPerHalfBeat);

  const notes = [];
  let noteId = 1;

  // Deterministic pseudo-random seeded by song.id + difficultyId
  let seed = 0;
  const key = `${song.id}_${difficultyId}`;
  for (let i = 0; i < key.length; i += 1) {
    seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  let prevLane = 1;
  let laneBlockedUntilMs = [0, 0, 0, 0];

  for (let hb = startBeat * 2; hb < totalHalfBeats; hb += 1) {
    const timeMs = Math.round(hb * msPerHalfBeat);
    const posInBar = hb % 8; // 0..7 eighth-notes

    let shouldPlace = false;
    if (difficultyId === "breeze") {
      shouldPlace = posInBar === 0 || posInBar === 4 || (posInBar === 2 && hb % 16 >= 8);
    } else if (difficultyId === "spotlight") {
      shouldPlace =
        posInBar === 0 ||
        posInBar === 2 ||
        posInBar === 4 ||
        posInBar === 6 ||
        (posInBar === 7 && hb % 16 === 15);
    } else {
      // encore
      shouldPlace =
        posInBar % 2 === 0 ||
        posInBar === 3 ||
        posInBar === 7 ||
        (hb >= 32 && posInBar === 5);
    }

    if (!shouldPlace) continue;

    // Pick stair/wave idol choreography lane pattern
    const candidateLanes = [0, 1, 2, 3].filter((l) => laneBlockedUntilMs[l] + 90 < timeMs);
    if (candidateLanes.length === 0) continue;

    let lane;
    const r = nextRand();
    if (r < 0.55) {
      const step = r < 0.27 ? 1 : -1;
      const target = (prevLane + step + 4) % 4;
      lane = candidateLanes.includes(target) ? target : candidateLanes[Math.floor(r * candidateLanes.length)];
    } else {
      lane = candidateLanes[Math.floor(r * candidateLanes.length)];
    }
    prevLane = lane;

    // Decide note type: Golden Clover on phrase peaks, Hold ribbons on downbeats, Tap otherwise
    const isPhrasePeak = posInBar === 0 && hb % 16 === 8;
    const canHold = posInBar === 0 && hb % 16 === 0 && timeMs + msPerBeat * 1.5 < song.durationMs - 1400;

    if (isPhrasePeak) {
      notes.push({
        id: noteId++,
        lane,
        type: "clover",
        timeMs,
        durationMs: 0,
      });
      laneBlockedUntilMs[lane] = timeMs + 120;
    } else if (canHold) {
      const holdDur = Math.round(msPerBeat * (difficultyId === "breeze" ? 1.0 : 1.5));
      notes.push({
        id: noteId++,
        lane,
        type: "hold",
        timeMs,
        durationMs: holdDur,
      });
      laneBlockedUntilMs[lane] = timeMs + holdDur + 120;
    } else {
      notes.push({
        id: noteId++,
        lane,
        type: "tap",
        timeMs,
        durationMs: 0,
      });
      laneBlockedUntilMs[lane] = timeMs + 100;
    }

    // Encore & Spotlight occasional double-hand jump ("MORE JUMP!") on strong chorus downbeats
    if (
      (difficultyId === "encore" && posInBar === 4 && hb % 16 === 12) ||
      (difficultyId === "spotlight" && posInBar === 0 && hb % 32 === 24)
    ) {
      const mirrorLane = 3 - lane;
      if (mirrorLane !== lane && laneBlockedUntilMs[mirrorLane] + 120 < timeMs) {
        notes.push({
          id: noteId++,
          lane: mirrorLane,
          type: posInBar === 0 ? "clover" : "tap",
          timeMs,
          durationMs: 0,
        });
        laneBlockedUntilMs[mirrorLane] = timeMs + 120;
      }
    }
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  return notes;
}
