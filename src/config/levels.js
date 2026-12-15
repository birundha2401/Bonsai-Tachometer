/**
 * Progressive 5-level architecture for G1521-Bonsai Tachometer.
 *
 * NOTE: Gameplay mechanics, puzzle rules, and entity layouts are intentionally
 * omitted at this stage (`implemented: false`, `mechanics: null`, `layout: null`).
 * Each entry defines the structural metadata, visual ambiance preset, and
 * progression parameters ready for future stage implementation.
 */

export const LEVEL_MANIFEST = Object.freeze([
  {
    id: 1,
    code: 'S-01',
    title: 'Morning Sprout',
    tier: 'Tier I · Calm',
    summary: 'Introductory terrace calibration slot. Single-focus pace.',
    difficultyScale: 1.0,
    unlockedByDefault: true,
    implemented: false,
    ambiance: {
      skyTint: 'morning',
      windIntensity: 0.25,
      moteCount: 16,
    },
    mechanics: null,
    layout: null,
  },
  {
    id: 2,
    code: 'S-02',
    title: 'Cedar Breeze',
    tier: 'Tier II · Steady',
    summary: 'Secondary terrace slot introducing rhythmic variation.',
    difficultyScale: 1.25,
    unlockedByDefault: true,
    implemented: false,
    ambiance: {
      skyTint: 'breeze',
      windIntensity: 0.42,
      moteCount: 22,
    },
    mechanics: null,
    layout: null,
  },
  {
    id: 3,
    code: 'S-03',
    title: 'Stone Lantern',
    tier: 'Tier III · Focused',
    summary: 'Mid-terrace slot reserved for layered timing interactions.',
    difficultyScale: 1.55,
    unlockedByDefault: true,
    implemented: false,
    ambiance: {
      skyTint: 'noon',
      windIntensity: 0.58,
      moteCount: 28,
    },
    mechanics: null,
    layout: null,
  },
  {
    id: 4,
    code: 'S-04',
    title: 'Karesansui Drift',
    tier: 'Tier IV · Brisk',
    summary: 'Advanced raked-sand courtyard slot with tighter tolerances.',
    difficultyScale: 1.85,
    unlockedByDefault: true,
    implemented: false,
    ambiance: {
      skyTint: 'golden',
      windIntensity: 0.76,
      moteCount: 34,
    },
    mechanics: null,
    layout: null,
  },
  {
    id: 5,
    code: 'S-05',
    title: 'Summit Canopy',
    tier: 'Tier V · Master',
    summary: 'Final upper-terrace slot combining full puzzle complexity.',
    difficultyScale: 2.2,
    unlockedByDefault: true,
    implemented: false,
    ambiance: {
      skyTint: 'dusk',
      windIntensity: 0.92,
      moteCount: 40,
    },
    mechanics: null,
    layout: null,
  },
]);
