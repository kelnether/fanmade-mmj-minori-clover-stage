/**
 * MORE MORE JUMP! & Minori Hanasato Fan Game Content, Multi-Section Idol Song Compositions,
 * and Pitch-Contour Choreography Chart Compiler.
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
        minoriReply:
          "Ehehe, thank you!! Hearing that makes me feel like I could jump all the way to the clouds!",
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
        minoriReply:
          "A dome stage with everyone waving orange and green penlights... Let's make it come true starting today!",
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
        minoriReply:
          "Yes! Just like Haruka-chan once saved me with her smile, it's my turn to pass that hope forward!",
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
        minoriReply:
          "Sniff... You're right! Shizuku-chan handed me a clover handkerchief—time to shine!",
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
        minoriReply:
          "Waaah, don't make me cry all over again! Watch me give my best performance ever!",
        cheerBonus: 200,
      },
    ],
  },
];

/**
 * Helper to create a 4/4 bar in 16-step (1/16th note) resolution.
 * notes: array of [step16 (0..15), midiPitch, dur16thSteps, tag?]
 *   tag: "hook" | "clover" | "jump" | "hold" | "pickup" | "roll" | null
 */
function bar(section, drumPattern, root, chord, notes, sectionLabel = null) {
  return { section, drumPattern, root, chord, notes, sectionLabel };
}

function computeSongDurationMs(bpm, barCount, tailMs = 1500) {
  return Math.round(barCount * (60 / bpm) * 4 * 1000 + tailMs);
}

// ============================================================================
// 5 FULL MULTI-SECTION ORIGINAL MMJ-INSPIRED IDOL TRACKS
// ============================================================================

const ARRANGEMENT_CLOVER = [
  // Intro (Bars 0–3): Sparkling C Major idol bell hook
  bar("intro", "intro_bell", 48, [60, 64, 67, 71], [[0, 76, 3, "hook"], [4, 79, 3, "hook"], [8, 84, 4, "hold"], [14, 83, 2, "pickup"]], "♪ SUNLIT INTRO"),
  bar("intro", "intro_bell", 43, [59, 62, 67, 71], [[0, 81, 3, "hook"], [4, 79, 3, null], [8, 76, 4, "hook"], [12, 74, 4, "hook"]]),
  bar("intro", "pop_groove", 45, [60, 64, 69, 72], [[0, 76, 2, "hook"], [3, 79, 2, "pickup"], [6, 81, 2, null], [8, 84, 4, "hook"], [12, 83, 2, null], [14, 79, 2, "pickup"]]),
  bar("intro", "build_8th", 41, [60, 65, 69, 72], [[0, 81, 4, "hold"], [8, 79, 2, "hook"], [10, 81, 2, null], [12, 83, 4, "clover"]]),

  // Verse (Bars 4–7): Cheerful conversational Minori vocal melody
  bar("verse", "pop_groove", 48, [60, 64, 67, 72], [[0, 72, 2, "hook"], [2, 74, 2, null], [4, 76, 4, "hook"], [8, 79, 3, "hook"], [12, 76, 4, null]], "♪ ROOFTOP VERSE"),
  bar("verse", "pop_groove", 43, [59, 62, 67, 71], [[0, 74, 2, "hook"], [4, 76, 2, null], [6, 79, 2, "pickup"], [8, 83, 4, "hold"], [14, 79, 2, "pickup"]]),
  bar("verse", "pop_groove", 45, [60, 64, 69, 72], [[0, 81, 3, "hook"], [4, 79, 2, null], [6, 76, 2, null], [8, 74, 4, "hook"], [12, 76, 4, null]]),
  bar("verse", "pop_groove", 41, [60, 65, 69, 74], [[0, 77, 3, "hook"], [4, 76, 2, null], [6, 74, 2, null], [8, 76, 4, "hold"], [12, 79, 4, "clover"]]),

  // Pre-Chorus (Bars 8–11): Rising bass + Motto Motto build & snare roll!
  bar("prechorus", "build_8th", 41, [60, 65, 69, 72], [[0, 77, 4, "hold"], [6, 79, 2, "pickup"], [8, 81, 4, "hook"], [12, 84, 4, "hook"]], "✨ MOTTO! PRE-CHORUS"),
  bar("prechorus", "build_8th", 40, [59, 64, 67, 71], [[0, 83, 3, "hook"], [4, 79, 2, null], [6, 76, 2, null], [8, 79, 6, "hold"]]),
  bar("prechorus", "build_8th", 38, [62, 65, 69, 72], [[0, 77, 2, "hook"], [2, 79, 2, null], [4, 81, 2, "hook"], [6, 83, 2, null], [8, 84, 4, "hook"], [12, 86, 4, "jump"]]),
  bar("prechorus", "build_16th_drop", 43, [59, 62, 67, 74], [[0, 83, 2, "roll"], [2, 84, 2, "roll"], [4, 86, 2, "roll"], [6, 84, 2, "roll"], [8, 86, 3, "jump"], [12, 88, 4, "clover"]]),

  // Chorus / Sabi (Bars 12–19): Royal Road (F - G - Em - Am) soaring idol chorus!
  bar("chorus", "chorus_drive", 41, [60, 65, 69, 72], [[0, 84, 3, "jump"], [4, 81, 2, "hook"], [6, 84, 2, "pickup"], [8, 88, 4, "clover"], [12, 86, 2, null], [14, 84, 2, "pickup"]], "🍀 HOPEFUL CLOVER CHORUS!"),
  bar("chorus", "chorus_drive", 43, [59, 62, 67, 71], [[0, 86, 3, "hook"], [4, 83, 2, null], [6, 79, 2, null], [8, 83, 4, "hold"], [14, 84, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 40, [59, 64, 67, 71], [[0, 83, 2, "hook"], [2, 79, 2, null], [4, 84, 4, "hook"], [8, 81, 3, "hook"], [12, 79, 2, null], [14, 81, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 45, [60, 64, 69, 72], [[0, 84, 6, "hold"], [8, 86, 4, "jump"], [12, 88, 4, "clover"]]),
  bar("chorus", "chorus_drive", 41, [60, 65, 69, 72], [[0, 89, 3, "jump"], [4, 88, 2, "hook"], [6, 84, 2, null], [8, 86, 4, "hook"], [12, 84, 2, null], [14, 81, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 43, [59, 62, 67, 74], [[0, 83, 2, "hook"], [2, 84, 2, null], [4, 86, 4, "clover"], [8, 83, 2, null], [10, 79, 2, null], [12, 81, 4, "hook"]]),
  bar("chorus", "chorus_drive", 40, [59, 64, 68, 74], [[0, 83, 3, "hook"], [4, 86, 3, "hook"], [8, 88, 4, "jump"], [12, 84, 2, null], [14, 86, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 45, [60, 64, 69, 72], [[0, 88, 6, "hold"], [8, 86, 2, "hook"], [10, 84, 2, null], [12, 83, 4, "clover"]]),

  // Finale Outro (Bars 20–23)
  bar("finale", "chorus_drive", 41, [60, 65, 69, 72], [[0, 84, 3, "hook"], [4, 81, 2, null], [6, 84, 2, "pickup"], [8, 86, 4, "jump"], [12, 88, 4, "hook"]], "🌟 CLOVER FINALE"),
  bar("finale", "chorus_drive", 43, [59, 62, 67, 74], [[0, 86, 2, "roll"], [2, 84, 2, "roll"], [4, 83, 2, "roll"], [6, 84, 2, "roll"], [8, 86, 4, "jump"], [12, 88, 4, "clover"]]),
  bar("finale", "pop_groove", 41, [60, 65, 69, 72], [[0, 84, 4, "hold"], [8, 83, 2, "hook"], [10, 81, 2, null], [12, 79, 4, "hook"]]),
  bar("finale", "finale_cadence", 48, [60, 64, 67, 72], [[0, 84, 8, "hold"], [12, 84, 4, "clover"]]),
];

const ARRANGEMENT_PENGUIN = [
  // Key of D Major (D5=74, E5=76, F#5=78, G5=79, A5=81, B5=83, C#6=85, D6=86)
  // Intro (Bars 0–3): City-breeze brass/bell syncopation
  bar("intro", "pop_groove", 47, [62, 66, 71, 74], [[0, 78, 3, "hook"], [4, 81, 2, null], [6, 83, 4, "hook"], [12, 81, 2, null], [14, 78, 2, "pickup"]], "♪ SKYLINE INTRO"),
  bar("intro", "pop_groove", 43, [59, 62, 67, 71], [[0, 79, 3, "hook"], [4, 78, 2, null], [6, 74, 4, "hold"], [12, 76, 4, "hook"]]),
  bar("intro", "pop_groove", 50, [62, 66, 69, 73], [[0, 78, 2, "hook"], [2, 81, 2, null], [4, 85, 4, "hook"], [8, 86, 4, "clover"], [14, 85, 2, "pickup"]]),
  bar("intro", "build_8th", 45, [61, 64, 69, 73], [[0, 83, 4, "hold"], [8, 81, 2, "hook"], [10, 83, 2, null], [12, 85, 4, "jump"]]),

  // Verse (Bars 4–9): Minori (warm mid) & Haruka (crisp high) rooftop duet exchange!
  bar("verse", "pop_groove", 50, [62, 66, 69, 73], [[0, 74, 2, "hook"], [4, 78, 3, "hook"], [8, 81, 3, "hook"], [12, 78, 4, null]], "♪ MINORI × HARUKA VERSE"),
  bar("verse", "pop_groove", 45, [61, 64, 69, 73], [[0, 76, 2, "hook"], [3, 78, 2, "pickup"], [6, 81, 4, "hook"], [12, 76, 4, null]]),
  bar("verse", "pop_groove", 47, [62, 66, 71, 74], [[0, 83, 3, "hook"], [4, 81, 2, null], [6, 78, 4, "hold"], [12, 74, 4, "hook"]]),
  bar("verse", "pop_groove", 43, [59, 62, 67, 71], [[0, 79, 2, "hook"], [2, 78, 2, null], [4, 76, 4, "hook"], [8, 78, 4, "clover"], [12, 81, 4, null]]),
  bar("verse", "pop_groove", 50, [62, 66, 69, 74], [[0, 81, 3, "hook"], [4, 83, 2, null], [6, 86, 4, "hook"], [12, 85, 2, null], [14, 81, 2, "pickup"]]),
  bar("verse", "pop_groove", 45, [61, 64, 69, 73], [[0, 83, 6, "hold"], [8, 81, 4, "hook"], [12, 85, 4, "clover"]]),

  // Pre-Chorus (Bars 10–13): Synchronized idol step build
  bar("prechorus", "build_8th", 43, [59, 62, 67, 71], [[0, 79, 4, "hold"], [6, 81, 2, "pickup"], [8, 83, 4, "hook"], [12, 86, 4, "hook"]], "✨ TWO WINGS PRE-CHORUS"),
  bar("prechorus", "build_8th", 42, [61, 66, 69, 73], [[0, 85, 3, "hook"], [4, 81, 2, null], [6, 78, 4, "hold"], [12, 81, 4, "hook"]]),
  bar("prechorus", "build_8th", 40, [59, 64, 67, 71], [[0, 79, 2, "hook"], [2, 81, 2, null], [4, 83, 2, "hook"], [6, 85, 2, null], [8, 86, 4, "jump"], [12, 88, 4, "hook"]]),
  bar("prechorus", "build_16th_drop", 45, [62, 67, 69, 74], [[0, 85, 2, "roll"], [2, 86, 2, "roll"], [4, 88, 2, "roll"], [6, 86, 2, "roll"], [8, 88, 3, "jump"], [12, 90, 4, "clover"]]),

  // Chorus (Bars 14–21): Gmaj7 - A6 - F#m7 - Bm7 soaring sky duet!
  bar("chorus", "chorus_drive", 43, [59, 62, 67, 71], [[0, 86, 3, "jump"], [4, 83, 2, "hook"], [6, 86, 2, "pickup"], [8, 90, 4, "clover"], [12, 88, 2, null], [14, 86, 2, "pickup"]], "🐧 BLUE PENGUIN CHORUS!"),
  bar("chorus", "chorus_drive", 45, [61, 64, 69, 73], [[0, 85, 3, "hook"], [4, 81, 2, null], [6, 83, 4, "hold"], [12, 85, 4, "hook"]]),
  bar("chorus", "chorus_drive", 42, [61, 66, 69, 73], [[0, 86, 2, "hook"], [2, 85, 2, null], [4, 81, 2, "hook"], [6, 78, 2, null], [8, 83, 4, "hook"], [12, 85, 4, "jump"]]),
  bar("chorus", "chorus_drive", 47, [62, 66, 71, 74], [[0, 86, 6, "hold"], [8, 85, 2, "hook"], [10, 86, 2, null], [12, 88, 4, "clover"]]),
  bar("chorus", "chorus_drive", 43, [59, 62, 67, 71], [[0, 90, 3, "jump"], [4, 88, 2, "hook"], [6, 86, 2, "pickup"], [8, 83, 4, "hook"], [12, 86, 4, "hook"]]),
  bar("chorus", "chorus_drive", 45, [61, 64, 69, 73], [[0, 85, 2, "hook"], [2, 86, 2, null], [4, 88, 4, "clover"], [8, 85, 3, "hook"], [12, 81, 4, null]]),
  bar("chorus", "chorus_drive", 40, [59, 62, 67, 71], [[0, 83, 3, "hook"], [4, 86, 3, "hook"], [8, 88, 4, "jump"], [12, 90, 4, "hook"]]),
  bar("chorus", "chorus_drive", 45, [61, 64, 69, 74], [[0, 88, 6, "hold"], [8, 86, 2, "hook"], [10, 85, 2, null], [12, 86, 4, "clover"]]),

  // Finale (Bars 22–25)
  bar("finale", "chorus_drive", 43, [59, 62, 67, 71], [[0, 86, 3, "hook"], [4, 83, 2, null], [6, 86, 4, "jump"], [12, 90, 4, "clover"]], "🌟 APRICOT SKY OUTRO"),
  bar("finale", "chorus_drive", 45, [61, 64, 69, 73], [[0, 88, 2, "roll"], [2, 86, 2, "roll"], [4, 85, 2, "roll"], [6, 83, 2, "roll"], [8, 85, 4, "jump"], [12, 86, 4, "hook"]]),
  bar("finale", "pop_groove", 43, [59, 62, 67, 71], [[0, 83, 4, "hold"], [8, 81, 2, "hook"], [10, 78, 2, null], [12, 81, 4, "hook"]]),
  bar("finale", "finale_cadence", 50, [62, 66, 69, 74], [[0, 86, 8, "hold"], [12, 86, 4, "clover"]]),
];

const ARRANGEMENT_PEACH_WINK = [
  // Key of E Major (E5=76, F#5=78, G#5=80, A5=81, B5=83, C#6=85, D#6=87, E6=88)
  // Intro (Bars 0–3): Cute idol call & wink staccato!
  bar("intro", "four_floor", 40, [64, 68, 71, 75], [[0, 80, 2, "hook"], [2, 83, 2, null], [4, 88, 3, "jump"], [8, 87, 2, null], [10, 85, 2, "pickup"], [12, 83, 4, "clover"]], "🍑 WINK! INTRO CALL"),
  bar("intro", "four_floor", 45, [61, 64, 69, 73], [[0, 81, 2, "hook"], [2, 83, 2, null], [4, 85, 4, "hook"], [8, 83, 2, null], [10, 80, 2, null], [12, 83, 4, "jump"]]),
  bar("intro", "four_floor", 42, [61, 66, 69, 73], [[0, 78, 2, "hook"], [2, 80, 2, null], [4, 81, 2, "hook"], [6, 83, 2, "pickup"], [8, 85, 4, "hold"], [14, 87, 2, "pickup"]]),
  bar("intro", "build_16th_drop", 47, [63, 66, 71, 75], [[0, 88, 4, "jump"], [6, 87, 2, "pickup"], [8, 85, 2, "roll"], [10, 87, 2, "roll"], [12, 88, 4, "clover"]]),

  // Verse (Bars 4–9): Bouncy Airi & Minori variety-show banter
  bar("verse", "pop_groove", 40, [64, 68, 71, 75], [[0, 76, 2, "hook"], [4, 80, 2, "hook"], [6, 83, 2, "pickup"], [8, 80, 4, null], [12, 78, 4, "hook"]], "♪ IDOL VARIETY VERSE"),
  bar("verse", "pop_groove", 49, [61, 64, 68, 73], [[0, 80, 2, "hook"], [3, 83, 2, "pickup"], [6, 85, 4, "hook"], [12, 83, 4, null]]),
  bar("verse", "pop_groove", 45, [61, 64, 69, 73], [[0, 81, 3, "hook"], [4, 80, 2, null], [6, 78, 2, null], [8, 76, 4, "hold"], [14, 78, 2, "pickup"]]),
  bar("verse", "pop_groove", 47, [63, 66, 71, 75], [[0, 80, 2, "hook"], [2, 81, 2, null], [4, 83, 4, "clover"], [8, 81, 2, null], [10, 80, 2, null], [12, 78, 4, "hook"]]),
  bar("verse", "pop_groove", 40, [64, 68, 71, 75], [[0, 80, 2, "hook"], [4, 83, 2, "hook"], [6, 88, 4, "jump"], [12, 85, 4, "hook"]]),
  bar("verse", "pop_groove", 47, [63, 66, 71, 75], [[0, 87, 4, "hold"], [8, 85, 2, "hook"], [10, 83, 2, null], [12, 88, 4, "clover"]]),

  // Pre-Chorus (Bars 10–13): G#7 -> C#m7 dramatic idol tension!
  bar("prechorus", "build_8th", 45, [61, 64, 69, 73], [[0, 81, 4, "hold"], [6, 83, 2, "pickup"], [8, 85, 4, "hook"], [12, 83, 4, "hook"]], "✨ HEART-SIGN PRE-CHORUS"),
  bar("prechorus", "build_8th", 44, [63, 68, 72, 75], [[0, 84, 3, "hook"], [4, 87, 3, "hook"], [8, 88, 6, "hold"]]),
  bar("prechorus", "build_8th", 49, [61, 64, 68, 73], [[0, 85, 2, "hook"], [2, 83, 2, null], [4, 85, 2, "hook"], [6, 87, 2, null], [8, 88, 4, "jump"], [12, 85, 4, "hook"]]),
  bar("prechorus", "build_16th_drop", 47, [63, 66, 71, 75], [[0, 83, 2, "roll"], [2, 85, 2, "roll"], [4, 87, 2, "roll"], [6, 88, 2, "roll"], [8, 90, 4, "jump"], [12, 88, 4, "clover"]]),

  // Chorus (Bars 14–21): High-sparkle Peach Wink Chorus!
  bar("chorus", "chorus_drive", 45, [61, 64, 69, 73], [[0, 88, 3, "jump"], [4, 85, 2, "hook"], [6, 88, 2, "pickup"], [8, 92, 4, "clover"], [12, 90, 2, null], [14, 88, 2, "pickup"]], "💖 FULL-THROTTLE WINK CHORUS!"),
  bar("chorus", "chorus_drive", 47, [63, 66, 71, 75], [[0, 87, 3, "hook"], [4, 83, 2, null], [6, 85, 4, "hold"], [12, 87, 4, "hook"]]),
  bar("chorus", "chorus_drive", 44, [63, 68, 71, 75], [[0, 88, 2, "hook"], [2, 87, 2, null], [4, 85, 2, "hook"], [6, 83, 2, null], [8, 85, 4, "jump"], [12, 88, 4, "hook"]]),
  bar("chorus", "chorus_drive", 49, [61, 64, 68, 73], [[0, 85, 6, "hold"], [8, 83, 2, "hook"], [10, 85, 2, null], [12, 88, 4, "clover"]]),
  bar("chorus", "chorus_drive", 45, [61, 64, 69, 73], [[0, 88, 2, "jump"], [2, 85, 2, null], [4, 88, 2, "hook"], [6, 90, 2, "pickup"], [8, 92, 4, "clover"], [12, 88, 4, "hook"]]),
  bar("chorus", "chorus_drive", 47, [63, 66, 71, 75], [[0, 87, 2, "hook"], [2, 88, 2, null], [4, 90, 4, "jump"], [8, 87, 3, "hook"], [12, 83, 4, null]]),
  bar("chorus", "chorus_drive", 42, [61, 66, 69, 73], [[0, 85, 3, "hook"], [4, 88, 3, "hook"], [8, 90, 4, "jump"], [12, 87, 4, "hook"]]),
  bar("chorus", "chorus_drive", 47, [63, 66, 71, 75], [[0, 88, 6, "hold"], [8, 87, 2, "hook"], [10, 85, 2, null], [12, 88, 4, "clover"]]),

  // Finale (Bars 22–25)
  bar("finale", "four_floor", 45, [61, 64, 69, 73], [[0, 88, 2, "jump"], [4, 85, 2, "hook"], [8, 88, 4, "jump"], [12, 92, 4, "clover"]], "🌟 DOUBLE WINK POSE!"),
  bar("finale", "chorus_drive", 47, [63, 66, 71, 75], [[0, 90, 2, "roll"], [2, 88, 2, "roll"], [4, 87, 2, "roll"], [6, 85, 2, "roll"], [8, 87, 4, "jump"], [12, 88, 4, "hook"]]),
  bar("finale", "pop_groove", 45, [61, 64, 69, 73], [[0, 85, 4, "hold"], [8, 83, 2, "hook"], [10, 80, 2, null], [12, 83, 4, "hook"]]),
  bar("finale", "finale_cadence", 40, [64, 68, 71, 76], [[0, 88, 8, "hold"], [12, 88, 4, "clover"]]),
];

const ARRANGEMENT_AQUA_RIBBON = [
  // Key of G Major (G4=67, A4=69, B4=71, C5=72, D5=74, E5=76, F#5=78, G5=79, A5=81, B5=83, C6=84, D6=86)
  // Graceful 120 BPM flowing hold-ribbon showcase with Shizuku!
  bar("intro", "intro_bell", 43, [59, 62, 67, 71], [[0, 79, 6, "hold"], [8, 83, 4, "hook"], [12, 81, 4, "hook"]], "💧 AQUA SILK INTRO"),
  bar("intro", "intro_bell", 40, [59, 64, 67, 71], [[0, 79, 4, "hold"], [6, 78, 2, "pickup"], [8, 76, 4, "hook"], [12, 74, 4, "clover"]]),
  bar("intro", "waltz_pop", 48, [60, 64, 67, 71], [[0, 76, 4, "hold"], [8, 79, 2, "hook"], [10, 81, 2, null], [12, 83, 4, "hook"]]),
  bar("intro", "build_8th", 38, [60, 66, 69, 74], [[0, 81, 6, "hold"], [8, 78, 2, "hook"], [10, 81, 2, null], [12, 86, 4, "clover"]]),

  // Verse (Bars 4–7): Legato silk ribbon phrases
  bar("verse", "waltz_pop", 43, [59, 62, 67, 71], [[0, 74, 4, "hold"], [6, 76, 2, "pickup"], [8, 79, 4, "hook"], [12, 83, 4, "hook"]], "♪ GENTLE BREEZE VERSE"),
  bar("verse", "waltz_pop", 42, [59, 66, 69, 74], [[0, 81, 6, "hold"], [8, 78, 4, "hook"], [12, 74, 4, null]]),
  bar("verse", "waltz_pop", 40, [59, 64, 67, 71], [[0, 76, 3, "hook"], [4, 79, 3, "hook"], [8, 83, 6, "hold"], [14, 81, 2, "pickup"]]),
  bar("verse", "waltz_pop", 38, [60, 66, 69, 74], [[0, 79, 4, "hold"], [8, 78, 2, "hook"], [10, 79, 2, null], [12, 81, 4, "clover"]]),

  // Pre-Chorus (Bars 8–11)
  bar("prechorus", "build_8th", 48, [60, 64, 67, 71], [[0, 84, 4, "hold"], [6, 83, 2, "pickup"], [8, 81, 4, "hook"], [12, 79, 4, "hook"]], "✨ MISTY STAGE PRE-CHORUS"),
  bar("prechorus", "build_8th", 47, [59, 62, 67, 71], [[0, 83, 6, "hold"], [8, 79, 4, "hook"], [12, 83, 4, "jump"]]),
  bar("prechorus", "build_8th", 45, [60, 64, 69, 72], [[0, 81, 2, "hook"], [2, 83, 2, null], [4, 84, 4, "hold"], [10, 83, 2, "pickup"], [12, 81, 4, "hook"]]),
  bar("prechorus", "build_16th_drop", 38, [62, 66, 69, 74], [[0, 81, 2, "roll"], [2, 83, 2, "roll"], [4, 84, 2, "roll"], [6, 86, 2, "roll"], [8, 88, 4, "jump"], [12, 86, 4, "clover"]]),

  // Chorus (Bars 12–19): Radiant Aqua Chorus with long ribbons + sparkling counter-melody
  bar("chorus", "chorus_drive", 48, [60, 64, 67, 71], [[0, 86, 4, "hold"], [6, 84, 2, "pickup"], [8, 83, 4, "hook"], [12, 79, 4, "clover"]], "💎 AQUA RIBBON CHORUS!"),
  bar("chorus", "chorus_drive", 38, [62, 66, 69, 74], [[0, 81, 3, "hook"], [4, 83, 3, "hook"], [8, 86, 6, "hold"], [14, 84, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 47, [59, 66, 71, 74], [[0, 83, 2, "hook"], [2, 81, 2, null], [4, 79, 4, "hold"], [10, 81, 2, "pickup"], [12, 83, 4, "jump"]]),
  bar("chorus", "chorus_drive", 40, [59, 64, 67, 71], [[0, 84, 6, "hold"], [8, 83, 2, "hook"], [10, 81, 2, null], [12, 79, 4, "clover"]]),
  bar("chorus", "chorus_drive", 48, [60, 64, 67, 71], [[0, 84, 3, "jump"], [4, 86, 3, "hook"], [8, 88, 6, "hold"], [14, 86, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 38, [62, 66, 69, 74], [[0, 86, 2, "hook"], [2, 84, 2, null], [4, 83, 4, "clover"], [8, 81, 4, "hold"], [14, 79, 2, "pickup"]]),
  bar("chorus", "chorus_drive", 45, [60, 64, 69, 72], [[0, 81, 3, "hook"], [4, 84, 3, "hook"], [8, 86, 4, "jump"], [12, 88, 4, "clover"]]),
  bar("chorus", "chorus_drive", 38, [62, 66, 69, 74], [[0, 86, 8, "hold"], [10, 84, 2, null], [12, 83, 4, "hook"]]),

  // Finale (Bars 20–21)
  bar("finale", "waltz_pop", 48, [60, 64, 67, 71], [[0, 84, 4, "hold"], [8, 83, 2, "hook"], [10, 81, 2, null], [12, 86, 4, "clover"]], "🌟 SERENE ENCORE BOW"),
  bar("finale", "finale_cadence", 43, [59, 62, 67, 74], [[0, 83, 8, "hold"], [12, 79, 4, "clover"]]),
];

const ARRANGEMENT_MORE_JUMP = [
  // Key of F Major (F5=77, G5=79, A5=81, Bb5=82, C6=84, D6=86, E6=88, F6=89)
  // -> Modulates +2 semitones to G Major at Bar 20 for the Grand Dome Finale!!
  // Intro (Bars 0–3): Explosive 156 BPM festival chant!
  bar("intro", "chorus_drive", 41, [60, 65, 69, 72], [[0, 81, 2, "jump"], [3, 84, 2, "pickup"], [6, 86, 2, "hook"], [8, 89, 4, "clover"], [12, 88, 2, null], [14, 84, 2, "pickup"]], "🔥 FESTIVAL ANTHEM INTRO!"),
  bar("intro", "chorus_drive", 43, [58, 62, 67, 70], [[0, 86, 2, "hook"], [2, 84, 2, null], [4, 82, 2, "hook"], [6, 81, 2, null], [8, 79, 4, "hold"], [14, 81, 2, "pickup"]]),
  bar("intro", "chorus_drive", 40, [60, 64, 67, 72], [[0, 84, 2, "hook"], [2, 86, 2, null], [4, 88, 4, "jump"], [8, 86, 2, null], [10, 84, 2, null], [12, 81, 4, "hook"]]),
  bar("intro", "build_16th_drop", 45, [61, 64, 69, 73], [[0, 85, 2, "roll"], [2, 86, 2, "roll"], [4, 88, 2, "roll"], [6, 85, 2, "roll"], [8, 88, 4, "jump"], [12, 89, 4, "clover"]]),

  // Verse (Bars 4–7): Driving 4-member relay vocals
  bar("verse", "four_floor", 41, [60, 65, 69, 72], [[0, 77, 2, "hook"], [2, 79, 2, null], [4, 81, 3, "hook"], [8, 84, 4, "hook"], [12, 81, 4, null]], "♪ FOUR-CLOVER RELAY VERSE"),
  bar("verse", "four_floor", 38, [58, 62, 65, 69], [[0, 82, 2, "hook"], [3, 81, 2, "pickup"], [6, 79, 2, null], [8, 77, 4, "hold"], [14, 79, 2, "pickup"]]),
  bar("verse", "four_floor", 43, [58, 62, 67, 70], [[0, 79, 2, "hook"], [2, 81, 2, null], [4, 82, 3, "hook"], [8, 86, 4, "clover"], [12, 84, 4, "hook"]]),
  bar("verse", "four_floor", 48, [60, 64, 67, 70], [[0, 84, 4, "hold"], [6, 86, 2, "pickup"], [8, 88, 4, "jump"], [12, 84, 4, "hook"]]),

  // Pre-Chorus (Bars 8–11): Dramatic tension build -> "1, 2, MORE! JUMP!"
  bar("prechorus", "build_8th", 38, [62, 65, 69, 72], [[0, 86, 4, "hold"], [6, 84, 2, "pickup"], [8, 81, 4, "hook"], [12, 84, 4, "hook"]], "✨ COUNTDOWN PRE-CHORUS"),
  bar("prechorus", "build_8th", 36, [60, 64, 69, 72], [[0, 84, 3, "hook"], [4, 81, 2, null], [6, 79, 4, "hold"], [12, 81, 4, "hook"]]),
  bar("prechorus", "build_8th", 46, [58, 62, 65, 70], [[0, 82, 2, "hook"], [2, 84, 2, null], [4, 86, 2, "hook"], [6, 84, 2, null], [8, 86, 4, "jump"], [12, 88, 4, "hook"]]),
  bar("prechorus", "build_16th_drop", 48, [60, 64, 67, 72], [[0, 84, 2, "roll"], [2, 86, 2, "roll"], [4, 88, 2, "roll"], [6, 89, 2, "roll"], [8, 91, 4, "jump"], [12, 89, 4, "clover"]]),

  // Chorus 1 in F Major (Bars 12–19)
  bar("chorus", "chorus_drive", 46, [58, 62, 65, 69], [[0, 89, 3, "jump"], [4, 86, 2, "hook"], [6, 84, 2, "pickup"], [8, 88, 4, "clover"], [12, 84, 4, "hook"]], "🍀 CHORUS — MORE! JUMP! MORE!"),
  bar("chorus", "chorus_drive", 48, [60, 64, 67, 70], [[0, 86, 2, "hook"], [2, 84, 2, null], [4, 81, 4, "hold"], [10, 84, 2, "pickup"], [12, 86, 4, "hook"]]),
  bar("chorus", "chorus_drive", 45, [60, 64, 69, 72], [[0, 88, 2, "hook"], [2, 84, 2, null], [4, 81, 2, "hook"], [6, 84, 2, null], [8, 86, 4, "jump"], [12, 89, 4, "clover"]]),
  bar("chorus", "chorus_drive", 38, [62, 65, 69, 72], [[0, 86, 6, "hold"], [8, 84, 2, "hook"], [10, 86, 2, null], [12, 88, 4, "jump"]]),
  bar("chorus", "chorus_drive", 43, [58, 62, 67, 70], [[0, 86, 2, "hook"], [2, 88, 2, null], [4, 89, 4, "clover"], [8, 86, 2, "hook"], [10, 84, 2, null], [12, 82, 4, "hook"]]),
  bar("chorus", "chorus_drive", 48, [60, 64, 67, 72], [[0, 84, 3, "hook"], [4, 86, 3, "hook"], [8, 88, 4, "jump"], [12, 89, 4, "hook"]]),
  bar("chorus", "chorus_drive", 41, [60, 65, 69, 72], [[0, 89, 6, "hold"], [8, 86, 2, "hook"], [10, 84, 2, null], [12, 86, 4, "hook"]]),
  // Bar 19: Key-Change Pivot Dominant D7sus4 -> D7 (+2 semitone lift into G Major!)
  bar("bridge", "build_16th_drop", 38, [62, 66, 69, 74], [[0, 86, 2, "roll"], [2, 88, 2, "roll"], [4, 90, 2, "roll"], [6, 86, 2, "roll"], [8, 90, 4, "jump"], [12, 93, 4, "clover"]], "⚡ KEY UP!! +2 MODULATION!"),

  // Final Chorus in G Major! (Bars 20–27): G5=79, A5=81, B5=83, C6=84, D6=86, E6=88, F#6=90, G6=91
  bar("finale", "chorus_drive", 48, [60, 64, 67, 71], [[0, 91, 3, "jump"], [4, 88, 2, "hook"], [6, 86, 2, "pickup"], [8, 90, 4, "clover"], [12, 86, 4, "hook"]], "🌟 GRAND DOME ENCORE (KEY UP!)"),
  bar("finale", "chorus_drive", 38, [62, 66, 69, 74], [[0, 88, 2, "hook"], [2, 86, 2, null], [4, 83, 4, "hold"], [10, 86, 2, "pickup"], [12, 88, 4, "jump"]]),
  bar("finale", "chorus_drive", 47, [59, 66, 71, 74], [[0, 90, 2, "hook"], [2, 86, 2, null], [4, 83, 2, "hook"], [6, 86, 2, null], [8, 88, 4, "jump"], [12, 91, 4, "clover"]]),
  bar("finale", "chorus_drive", 40, [59, 64, 67, 71], [[0, 88, 6, "hold"], [8, 86, 2, "hook"], [10, 88, 2, null], [12, 90, 4, "jump"]]),
  bar("finale", "chorus_drive", 45, [60, 64, 69, 72], [[0, 88, 2, "roll"], [2, 90, 2, "roll"], [4, 91, 4, "clover"], [8, 88, 2, "hook"], [10, 86, 2, null], [12, 84, 4, "hook"]]),
  bar("finale", "chorus_drive", 38, [62, 66, 69, 74], [[0, 86, 2, "roll"], [2, 88, 2, "roll"], [4, 90, 2, "roll"], [6, 88, 2, "roll"], [8, 90, 4, "jump"], [12, 91, 4, "clover"]]),
  bar("finale", "chorus_drive", 48, [60, 64, 67, 71], [[0, 91, 4, "hold"], [8, 90, 2, "hook"], [10, 88, 2, null], [12, 86, 4, "jump"]]),
  bar("finale", "finale_cadence", 43, [59, 62, 67, 74], [[0, 91, 8, "hold"], [12, 91, 4, "clover"]]),
];

export const SONGS = [
  {
    id: "clovers_first_step",
    title: "Clover's First Step!",
    subtitle: "Minori Solo Center • Sunny Debut Pop",
    sleeveTag: "Sunny debut pop",
    bpm: 128,
    durationMs: computeSongDurationMs(128, ARRANGEMENT_CLOVER.length),
    previewStartBar: 12,
    themeColor: "#FF9E7D",
    arrangement: ARRANGEMENT_CLOVER,
  },
  {
    id: "blue_penguin_sky",
    title: "Blue Penguin & Apricot Sky",
    subtitle: "Minori × Haruka Duet • City-Breeze Pop",
    sleeveTag: "Rooftop duet",
    bpm: 138,
    durationMs: computeSongDurationMs(138, ARRANGEMENT_PENGUIN.length),
    previewStartBar: 14,
    themeColor: "#6495ED",
    arrangement: ARRANGEMENT_PENGUIN,
  },
  {
    id: "peach_wink_symphony",
    title: "Peach-Colored Wink!",
    subtitle: "Minori × Airi Duet • Cute Fan-Service Pop",
    sleeveTag: "Idol wink call",
    bpm: 144,
    durationMs: computeSongDurationMs(144, ARRANGEMENT_PEACH_WINK.length),
    previewStartBar: 14,
    themeColor: "#FF85B3",
    arrangement: ARRANGEMENT_PEACH_WINK,
  },
  {
    id: "aqua_ribbon_serenade",
    title: "Aqua Ribbon Serenade",
    subtitle: "Minori × Shizuku Duet • Flowing Ribbon Pop",
    sleeveTag: "Graceful ribbon",
    bpm: 120,
    durationMs: computeSongDurationMs(120, ARRANGEMENT_AQUA_RIBBON.length),
    previewStartBar: 12,
    themeColor: "#6EE7D8",
    arrangement: ARRANGEMENT_AQUA_RIBBON,
  },
  {
    id: "more_jump_tomorrow",
    title: "MORE! JUMP! TOMORROW!",
    subtitle: "Full MMJ Finale • Key-Up Dome Anthem",
    sleeveTag: "Full unit anthem",
    bpm: 156,
    durationMs: computeSongDurationMs(156, ARRANGEMENT_MORE_JUMP.length),
    previewStartBar: 20,
    themeColor: "#7ED957",
    arrangement: ARRANGEMENT_MORE_JUMP,
  },
];

export const DIFFICULTIES = {
  breeze: {
    id: "breeze",
    label: "BREEZE (Lv. 12)",
    desc: "Relaxed vocal hooks & gentle holds — great for enjoying Minori's stage!",
    density: 1,
  },
  spotlight: {
    id: "spotlight",
    label: "SPOTLIGHT (Lv. 19)",
    desc: "Full vocal melody syncopations, hold+tap duets, and Chorus Jump chords!",
    density: 2,
  },
  encore: {
    id: "encore",
    label: "HOPEFUL ENCORE (Lv. 26)",
    desc: "16th-note drum-roll streams, off-beat pickups, and full Stage SEKAI choreography!",
    density: 3,
  },
};

/**
 * Ergonomic two-hand chord pairs (always 1 Left-hand key [D/F] + 1 Right-hand key [J/K])
 */
const TWO_HAND_CHORDS = [
  [1, 2], // F + J (Inner clap)
  [0, 3], // D + K (Wide idol jump!)
  [0, 2], // D + J
  [1, 3], // F + K
];

/**
 * Compiles a musical, pitch-contour-driven 4-lane beatmap directly from `song.arrangement`.
 * Every charted note lands on a real audible melody note or drum fill transient!
 */
export function buildChart(song, difficultyId = "spotlight") {
  if (song.customCharts && song.customCharts[difficultyId]) {
    return song.customCharts[difficultyId];
  }
  const msPerBeat = (60 / song.bpm) * 1000;
  const msPer16th = msPerBeat / 4;
  const minRestAfterNoteMs = difficultyId === "breeze" ? 180 : 125;

  const rawNotes = [];
  const laneFreeAtMs = [0, 0, 0, 0];
  const handCounts = [0, 0]; // [Left (0,1), Right (2,3)]

  let prevLane = 1;
  let prevMidi = 76;
  let prevTimeMs = -9999;
  let chordCycle = 0;

  // Give player 2 beats of visual breathing room in Bar 0 on Breeze/Spotlight
  const earliestAllowedMs = difficultyId === "encore" ? msPerBeat * 1.0 : msPerBeat * 2.0;
  const latestAllowedMs = song.durationMs - 1400;

  const pickErgonomicLane = (timeMs, midi, preferOppositeHand = false) => {
    const available = [0, 1, 2, 3].filter((l) => laneFreeAtMs[l] <= timeMs);
    if (available.length === 0) return null;

    const dt = timeMs - prevTimeMs;
    const prevHand = prevLane < 2 ? 0 : 1;
    // Alternate hands on fast notes (<230ms), repeated pitches, or when explicitly requested
    const mustAlternateHand = preferOppositeHand || dt < 230 || midi === prevMidi;

    let pool = available;
    if (mustAlternateHand) {
      const opposite = available.filter((l) => (l < 2 ? 0 : 1) !== prevHand);
      if (opposite.length > 0) pool = opposite;
    } else if (Math.abs(handCounts[0] - handCounts[1]) >= 4) {
      // Gently rebalance Left vs Right hand workload across phrases
      const lighterHand = handCounts[0] < handCounts[1] ? 0 : 1;
      const lighterPool = available.filter((l) => (l < 2 ? 0 : 1) === lighterHand);
      if (lighterPool.length > 0) pool = lighterPool;
    }

    // Map melodic contour: higher pitch -> further right, lower pitch -> further left
    const pitchDiff = midi - prevMidi;
    let idealLane;
    if (pitchDiff >= 3) {
      idealLane = Math.min(3, prevLane + (pitchDiff >= 6 ? 2 : 1));
    } else if (pitchDiff <= -3) {
      idealLane = Math.max(0, prevLane - (pitchDiff <= -6 ? 2 : 1));
    } else {
      // Small melodic step: prefer comfortable inner lanes (F=1, J=2)
      idealLane = prevHand === 0 ? 2 : 1;
    }

    // Choose candidate in pool closest to idealLane (avoiding accidental same-lane jack if possible)
    const nonJackPool = dt < 360 && pool.length > 1 ? pool.filter((l) => l !== prevLane) : pool;
    const bestPool = nonJackPool.length > 0 ? nonJackPool : pool;

    bestPool.sort((a, b) => {
      const distDiff = Math.abs(a - idealLane) - Math.abs(b - idealLane);
      if (distDiff !== 0) return distDiff;
      // Tie-break toward inner fingers (1, 2) for comfort
      const innerA = a === 1 || a === 2 ? 0 : 1;
      const innerB = b === 1 || b === 2 ? 0 : 1;
      return innerA - innerB;
    });

    return bestPool[0];
  };

  const anyHoldActiveAt = (timeMs) =>
    rawNotes.some(
      (n) => n.type === "hold" && timeMs >= n.timeMs - 40 && timeMs <= n.timeMs + n.durationMs + 80,
    );

  song.arrangement.forEach((barObj, barIdx) => {
    const barStartMs = barIdx * 16 * msPer16th;
    const isChorusOrFinale = barObj.section === "chorus" || barObj.section === "finale";

    for (const [step16, midi, dur16, tag] of barObj.notes) {
      const timeMs = Math.round(barStartMs + step16 * msPer16th);
      if (timeMs < earliestAllowedMs || timeMs > latestAllowedMs) continue;

      const isQuarterBeat = step16 % 4 === 0;
      const isEighthBeat = step16 % 2 === 0;

      // 1. Difficulty-based rhythmic filtering (100% synced to real melody transients!)
      if (difficultyId === "breeze") {
        // Breeze: Downbeats & primary hooks; minimum ~340ms spacing; never overlap an active hold
        const importantOnBreeze =
          step16 === 0 ||
          step16 === 8 ||
          (isQuarterBeat && (tag === "hook" || tag === "clover" || tag === "jump" || tag === "hold"));
        if (!importantOnBreeze) continue;
        if (timeMs - prevTimeMs < msPerBeat * 0.85) continue;
        if (anyHoldActiveAt(timeMs)) continue;
      } else if (difficultyId === "spotlight") {
        // Spotlight: Quarter & eighth-note melody syncopations + key pickups in Chorus; skip fast 16th rolls
        if (!isEighthBeat && !(isChorusOrFinale && tag === "pickup")) continue;
        if (tag === "roll" && step16 % 4 !== 0) continue;
        // During an active hold on Spotlight, only place quarter-beat accompaniment taps
        if (anyHoldActiveAt(timeMs) && !isQuarterBeat) continue;
      }
      // Encore: Keeps all vocal melody notes, 16th syncopated pickups, and 16th pre-chorus drum rolls!

      // 2. Determine note mechanics: Hold Ribbon, Two-Hand Jump Chord, Golden Clover, or Tap
      const wantsHold =
        (tag === "hold" || (dur16 >= 6 && step16 % 4 === 0)) &&
        timeMs + dur16 * msPer16th < latestAllowedMs;

      if (wantsHold) {
        const holdSteps = Math.max(3, dur16 - 1);
        const holdDurMs = Math.round(
          difficultyId === "breeze"
            ? Math.min(holdSteps * msPer16th, msPerBeat * 1.5)
            : holdSteps * msPer16th,
        );
        const lane = pickErgonomicLane(timeMs, midi, false);
        if (lane !== null) {
          rawNotes.push({
            lane,
            type: "hold",
            timeMs,
            durationMs: holdDurMs,
            step16,
          });
          laneFreeAtMs[lane] = timeMs + holdDurMs + minRestAfterNoteMs + 40;
          handCounts[lane < 2 ? 0 : 1] += 1;
          prevLane = lane;
          prevMidi = midi;
          prevTimeMs = timeMs;
        }
        continue;
      }

      // Two-hand "MORE! JUMP!" Chord on "jump" tags (and final cadence clover on Encore/Spotlight)
      const isFinalCadence = barIdx === song.arrangement.length - 1 && step16 >= 12;
      const wantsChord =
        !anyHoldActiveAt(timeMs) &&
        timeMs - prevTimeMs >= msPerBeat * 0.48 &&
        ((difficultyId === "encore" && (tag === "jump" || (isChorusOrFinale && tag === "clover" && step16 === 0))) ||
          (difficultyId === "spotlight" && (tag === "jump" || isFinalCadence)) ||
          (difficultyId === "breeze" && isFinalCadence));

      if (wantsChord) {
        const pairCandidates = TWO_HAND_CHORDS.filter(
          ([l1, l2]) => laneFreeAtMs[l1] <= timeMs && laneFreeAtMs[l2] <= timeMs,
        );
        if (pairCandidates.length > 0) {
          const [l1, l2] = pairCandidates[chordCycle % pairCandidates.length];
          chordCycle += 1;
          const chordType = tag === "clover" || isFinalCadence ? "clover" : "tap";
          rawNotes.push({ lane: l1, type: chordType, timeMs, durationMs: 0, step16, isChord: true });
          rawNotes.push({
            lane: l2,
            type: tag === "jump" && isChorusOrFinale ? "clover" : chordType,
            timeMs,
            durationMs: 0,
            step16,
            isChord: true,
          });
          const chordRecoveryMs = difficultyId === "encore" ? 190 : 240;
          laneFreeAtMs[l1] = timeMs + chordRecoveryMs;
          laneFreeAtMs[l2] = timeMs + chordRecoveryMs;
          handCounts[0] += 1;
          handCounts[1] += 1;
          prevLane = l2;
          prevMidi = midi;
          prevTimeMs = timeMs;
          continue;
        }
      }

      // Single Tap or Golden Clover Note
      const activeHold = rawNotes.find(
        (n) => n.type === "hold" && timeMs >= n.timeMs && timeMs <= n.timeMs + n.durationMs + 60,
      );
      let lane;
      if (activeHold) {
        // Force accompaniment taps onto the OPPOSITE hand from the held ribbon!
        const heldHand = activeHold.lane < 2 ? 0 : 1;
        const oppLanes = (heldHand === 0 ? [2, 3] : [0, 1]).filter((l) => laneFreeAtMs[l] <= timeMs);
        lane = oppLanes.length > 0 ? oppLanes[oppLanes.length - 1] : null;
      } else {
        lane = pickErgonomicLane(timeMs, midi, tag === "roll");
      }

      if (lane !== null) {
        const noteType = tag === "clover" || (difficultyId === "breeze" && tag === "jump") ? "clover" : "tap";
        rawNotes.push({
          lane,
          type: noteType,
          timeMs,
          durationMs: 0,
          step16,
        });
        laneFreeAtMs[lane] = timeMs + minRestAfterNoteMs;
        handCounts[lane < 2 ? 0 : 1] += 1;
        prevLane = lane;
        prevMidi = midi;
        prevTimeMs = timeMs;
      }
    }

    // Encore Choreography Layer: Weave backing synth arpeggios & 16th pre-chorus snare-roll staircases!
    if (difficultyId === "encore") {
      // A. Pre-Chorus / Bridge 16th-note snare roll staircase (steps 9, 11 leading into step 12 climax!)
      if (barObj.drumPattern === "build_16th_drop") {
        for (const rollStep of [1, 3, 5, 7, 10, 11]) {
          const rollMs = Math.round(barStartMs + rollStep * msPer16th);
          if (rollMs < earliestAllowedMs || rollMs > latestAllowedMs) continue;
          const clash = rawNotes.some((n) => Math.abs(n.timeMs - rollMs) < msPer16th * 0.75);
          if (!clash && !anyHoldActiveAt(rollMs)) {
            const lane = pickErgonomicLane(rollMs, prevMidi + (rollStep % 2 === 0 ? 3 : -2), true);
            if (lane !== null) {
              rawNotes.push({ lane, type: "tap", timeMs: rollMs, durationMs: 0, step16: rollStep });
              laneFreeAtMs[lane] = rollMs + 105;
              handCounts[lane < 2 ? 0 : 1] += 1;
              prevLane = lane;
              prevTimeMs = rollMs;
            }
          }
        }
      }

      // B. Chorus & Finale 8th-grid & 16th-sparkle backing arpeggio weave
      const weaveSteps = isChorusOrFinale
        ? [2, 6, 10, 14, ...(barIdx % 2 === 1 ? [3, 11] : [7])]
        : barObj.section === "prechorus" || barObj.section === "verse"
          ? [2, 6, 10, 14]
          : [6, 14];

      for (const ws of weaveSteps) {
        const wMs = Math.round(barStartMs + ws * msPer16th);
        if (wMs < earliestAllowedMs || wMs > latestAllowedMs) continue;
        const clash = rawNotes.some((n) => Math.abs(n.timeMs - wMs) < msPer16th * 0.8);
        if (clash) continue;

        const activeHold = rawNotes.find(
          (n) => n.type === "hold" && wMs >= n.timeMs - 20 && wMs <= n.timeMs + n.durationMs + 50,
        );
        let lane = null;
        if (activeHold) {
          // Only weave eighth beats on the opposite hand during holds
          if (ws % 2 !== 0) continue;
          const heldHand = activeHold.lane < 2 ? 0 : 1;
          const oppLanes = (heldHand === 0 ? [2, 3] : [0, 1]).filter((l) => laneFreeAtMs[l] <= wMs);
          if (oppLanes.length > 0) {
            lane = oppLanes[(ws / 2) % oppLanes.length];
          }
        } else {
          const arpPitch = barObj.chord[ws % barObj.chord.length] + 12;
          lane = pickErgonomicLane(wMs, arpPitch, true);
        }

        if (lane !== null) {
          rawNotes.push({ lane, type: "tap", timeMs: wMs, durationMs: 0, step16: ws });
          laneFreeAtMs[lane] = wMs + 110;
          handCounts[lane < 2 ? 0 : 1] += 1;
          prevLane = lane;
          prevTimeMs = wMs;
        }
      }
    }
  });

  rawNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  return rawNotes.map((n, idx) => ({
    id: idx + 1,
    lane: n.lane,
    type: n.type,
    timeMs: n.timeMs,
    durationMs: n.durationMs,
    offbeat: (n.step16 ?? 0) % 2 === 1,
  }));
}

/**
 * Computes human-readable chart statistics for the Loadout UI.
 */
export function getChartStats(song, difficultyId) {
  const chart = buildChart(song, difficultyId);
  const clovers = chart.filter((n) => n.type === "clover").length;
  const holds = chart.filter((n) => n.type === "hold").length;
  const timeCounts = new Map();
  for (const n of chart) {
    timeCounts.set(n.timeMs, (timeCounts.get(n.timeMs) || 0) + 1);
  }
  const chords = [...timeCounts.values()].filter((c) => c >= 2).length;
  const activeSec = Math.max(1, (song.durationMs - 2500) / 1000);
  const nps = (chart.length / activeSec).toFixed(1);
  return {
    totalNotes: chart.length,
    clovers,
    holds,
    chords,
    nps,
  };
}
