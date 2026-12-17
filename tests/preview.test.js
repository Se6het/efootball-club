import { describe, expect, it } from 'vitest';
import { computeMatchPreview } from '../src/preview.js';

function fixture(id, matchNumber, homeTeam, awayTeam, homeGoals, awayGoals, extra = {}) {
  return {
    id,
    matchNumber,
    round: matchNumber,
    homeTeam,
    awayTeam,
    homeGoals,
    awayGoals,
    isPlayed: true,
    homeScorers: [],
    awayScorers: [],
    homeAssists: [],
    awayAssists: [],
    ...extra,
  };
}

const homeMatches = [
  fixture('h-1', 1, '皇马', '马竞', 2, 0),
  fixture('h-2', 2, '皇马', '塞维利亚', 1, 1),
  fixture('h-3', 3, '皇马', '瓦伦西亚', 3, 0, {
    homeScorers: [{ name: '张三', count: 1 }],
  }),
  fixture('h-4', 4, '皇马', '皇家社会', 2, 1, {
    homeScorers: [{ name: '张三', count: 1 }],
    homeAssists: [{ name: '王五', count: 1 }],
  }),
  fixture('h-5', 5, '皇马', '毕尔巴鄂', 4, 1, {
    homeScorers: [{ name: '张三', count: 2 }],
    homeAssists: [{ name: '王五', count: 2 }],
    mvp: { name: '张三', team: '皇马', score: 9.1 },
  }),
];

const awayMatches = [
  fixture('a-1', 6, '巴萨', '贝蒂斯', 3, 0, {
    awayScorers: [],
    homeScorers: [{ name: '赵六', count: 2 }, { name: '钱七', count: 1 }],
    homeAssists: [{ name: '赵六', count: 1 }],
  }),
  fixture('a-2', 7, '巴萨', '赫塔费', 2, 2, {
    homeScorers: [{ name: '赵六', count: 1 }],
    homeAssists: [{ name: '赵六', count: 1 }],
    mvp: { name: '赵六', team: '巴萨', score: 8.2 },
  }),
  fixture('a-3', 8, '巴萨', '比利亚雷亚尔', 0, 1),
  fixture('a-4', 9, '巴萨', '塞尔塔', 1, 2, {
    homeScorers: [{ name: '赵六', count: 1 }],
    homeAssists: [{ name: '赵六', count: 1 }],
    mvp: { name: '赵六', team: '巴萨', score: 8.0 },
  }),
  fixture('a-5', 10, '巴萨', '奥萨苏纳', 0, 2),
];

const target = fixture('t-1', 11, '皇马', '巴萨', 0, 0, { isPlayed: false });
const matches = [...homeMatches, ...awayMatches, target];

describe('computeMatchPreview', () => {
  it('returns null without two teams', () => {
    expect(computeMatchPreview(matches, null)).toBeNull();
    expect(computeMatchPreview(matches, { matchNumber: 11 })).toBeNull();
  });

  it('reports no data before either team has played', () => {
    const preview = computeMatchPreview([target], target);
    expect(preview.hasData).toBe(false);
    expect(preview.notes).toEqual([]);
    expect(preview.home.form).toEqual([]);
    expect(preview.away.form).toEqual([]);
    expect(preview.players.home).toEqual([]);
    expect(preview.players.away).toEqual([]);
  });

  it('summarizes recent form, goals and streaks for both teams', () => {
    const preview = computeMatchPreview(matches, target);
    expect(preview.hasData).toBe(true);

    expect(preview.home.form.length).toBe(5);
    expect(preview.home.record).toEqual({ wins: 4, draws: 1, losses: 0, points: 13 });
    expect(preview.home.goalsFor).toBe(12);
    expect(preview.home.goalsAgainst).toBe(3);
    expect(preview.home.cleanSheets).toBe(2);
    expect(preview.home.streak).toEqual({ key: 'win', count: 3, text: '3 连胜' });
    expect(preview.home.trend.key).toBe('hot');
    expect(preview.home.venue).toMatchObject({ played: 5, wins: 4, draws: 1, losses: 0 });

    expect(preview.away.record).toEqual({ wins: 1, draws: 1, losses: 3, points: 4 });
    expect(preview.away.goalsFor).toBe(6);
    expect(preview.away.goalsAgainst).toBe(7);
    expect(preview.away.blanks).toBe(2);
    expect(preview.away.streak).toEqual({ key: 'loss', count: 3, text: '3 连败' });
    expect(preview.away.trend.key).toBe('cold');
  });

  it('reads trend from points per game so short samples are not mislabeled', () => {
    const earlyTarget = fixture('t-3', 3, '皇马', '巴萨', 0, 0, { isPlayed: false });
    const early = [
      fixture('e-1', 1, '皇马', '马竞', 2, 0),
      fixture('e-2', 2, '皇马', '塞维利亚', 1, 0),
    ];
    const preview = computeMatchPreview([...early, earlyTarget], earlyTarget);
    expect(preview.home.form.length).toBe(2);
    expect(preview.home.record.points).toBe(6);
    expect(preview.home.trend.key).toBe('hot');
    expect(preview.home.trend.label).toBe('状态火热');
  });

  it('only looks at matches played before the target fixture', () => {
    const future = fixture('future', 20, '皇马', '巴萨', 5, 0, {
      homeScorers: [{ name: '张三', count: 5 }],
    });
    const preview = computeMatchPreview([...matches, future], target);
    expect(preview.home.goalsFor).toBe(12);
    expect(preview.away.record.losses).toBe(3);
  });

  it('lists in-form players with grounded notes', () => {
    const preview = computeMatchPreview(matches, target);
    const topHome = preview.players.home[0];
    expect(topHome.name).toBe('张三');
    expect(topHome.goals).toBe(4);
    expect(topHome.goalStreak).toBe(3);
    expect(topHome.sample).toBe(3);
    expect(topHome.note).toContain('张三');
    expect(topHome.score).toBeGreaterThan(0);

    const assistKing = preview.players.home.find((player) => player.name === '王五');
    expect(assistKing.assists).toBe(3);

    const topAway = preview.players.away[0];
    expect(topAway.name).toBe('赵六');
    expect(topAway.goals).toBe(1);
    expect(topAway.assists).toBe(1);
    expect(topAway.mvps).toBe(1);
  });

  it('produces a short, varied intel notes list without placeholders', () => {
    const preview = computeMatchPreview(matches, target);
    expect(preview.notes.length).toBeGreaterThanOrEqual(3);
    expect(preview.notes.length).toBeLessThanOrEqual(5);
    const texts = preview.notes.map((note) => note.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const note of preview.notes) {
      expect(note.text.length).toBeGreaterThan(10);
      expect(note.text).not.toMatch(/undefined|NaN|\[object Object\]/);
      expect(Array.isArray(note.teams)).toBe(true);
      expect(note.teams.every((team) => team === '皇马' || team === '巴萨')).toBe(true);
    }
    expect(texts.join('\n')).toContain('3 连胜');
    expect(texts.join('\n')).toContain('3 连败');
  });

  it('is deterministic for the same fixture', () => {
    const first = computeMatchPreview(matches, target);
    const second = computeMatchPreview(matches, target);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('keeps notes to data-grounded claims when only one team has played', () => {
    const loneTarget = fixture('t-2', 12, '皇马', '利物浦', 0, 0, { isPlayed: false });
    const preview = computeMatchPreview([...homeMatches, loneTarget], loneTarget);
    expect(preview.hasData).toBe(true);
    expect(preview.away.form).toEqual([]);
    expect(preview.notes.length).toBeGreaterThan(0);
    expect(preview.notes.length).toBeLessThanOrEqual(3);
    for (const note of preview.notes) {
      expect(note.text).not.toMatch(/NaN|undefined|\[object Object\]/);
    }
  });
});
