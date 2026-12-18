import { describe, expect, it } from 'vitest';
import { NEWS_CATEGORIES, computeNews } from '../src/news.js';
import { RECORD_CATALOG_SIZE, collectRecordItems } from '../src/newsRecords.js';

function fixture(matchNumber, round, homeTeam, awayTeam, homeGoals, awayGoals, extra = {}) {
  return {
    id: `m-${matchNumber}`,
    matchNumber,
    round,
    homeTeam,
    awayTeam,
    homeGoals,
    awayGoals,
    isPlayed: true,
    homeCards: { yellow: 0, red: 0 },
    awayCards: { yellow: 0, red: 0 },
    homePlayerCards: [],
    awayPlayerCards: [],
    homeScorers: [],
    awayScorers: [],
    homeAssists: [],
    awayAssists: [],
    ...extra,
  };
}

const config = { teamsA: ['A', 'B', 'C'], teamsB: ['D', 'E', 'F'] };

function league(rows) {
  let n = 1;
  return rows.map(([round, home, away, homeGoals, awayGoals]) =>
    fixture(n++, round, home, away, homeGoals, awayGoals)
  );
}

// A/B/C 占据前三，E 只输给 A、B：「只输给前三」的典型样本。
const losesToTop = league([
  [1, 'A', 'B', 1, 0], [1, 'C', 'D', 2, 0], [1, 'E', 'F', 1, 0],
  [2, 'A', 'C', 2, 0], [2, 'B', 'E', 1, 0], [2, 'D', 'F', 1, 0],
  [3, 'A', 'D', 2, 0], [3, 'B', 'F', 2, 0], [3, 'C', 'E', 1, 1],
  [4, 'A', 'E', 2, 0], [4, 'B', 'D', 2, 0], [4, 'C', 'F', 1, 0],
  [5, 'A', 'F', 2, 0], [5, 'B', 'C', 2, 0], [5, 'D', 'E', 1, 1],
]);

// C 只输给排名靠后的 D、E、F，却把 A、B 都赢了：「只输给后几名」的样本。
const losesToBottom = league([
  [1, 'A', 'B', 1, 0], [1, 'C', 'D', 0, 1], [1, 'E', 'F', 1, 0],
  [2, 'A', 'C', 0, 1], [2, 'B', 'E', 1, 0], [2, 'D', 'F', 1, 1],
  [3, 'A', 'D', 2, 0], [3, 'B', 'F', 2, 0], [3, 'C', 'E', 0, 1],
  [4, 'A', 'E', 2, 0], [4, 'B', 'D', 2, 0], [4, 'C', 'F', 0, 1],
  [5, 'A', 'F', 2, 0], [5, 'B', 'C', 0, 1], [5, 'D', 'E', 1, 1],
]);

const recordIds = (matches) => collectRecordItems({ config, played: matches }).map((entry) => entry.id);

function assertWellFormed(entry) {
  expect(entry.category).toBe('record');
  expect(['legend', 'epic', 'rare', 'common']).toContain(entry.tier);
  expect(String(entry.title).trim().length).toBeGreaterThan(0);
  expect(String(entry.detail).trim().length).toBeGreaterThan(0);
  expect(String(entry.title)).not.toMatch(/undefined|NaN/);
  expect(String(entry.detail)).not.toMatch(/undefined|NaN/);
  expect(Number.isFinite(entry.metric)).toBe(true);
  expect(Number.isFinite(entry.round)).toBe(true);
  expect(Array.isArray(entry.story)).toBe(true);
  expect(entry.story).toHaveLength(5);
  entry.story.forEach((paragraph) => expect(String(paragraph).trim().length).toBeGreaterThan(0));
  expect(new Set(entry.story).size).toBe(5);
}

describe('纪录库', () => {
  it('offers at least 450 phrasings', () => {
    expect(RECORD_CATALOG_SIZE).toBeGreaterThanOrEqual(450);
  });

  it('registers the record category', () => {
    expect(NEWS_CATEGORIES.record).toBe('纪录');
  });

  it('spots a team that only loses to the top-ranked teams', () => {
    const ids = recordIds(losesToTop);
    expect(ids).toContain('record-only-lose-top3:E');
    const hit = collectRecordItems({ config, played: losesToTop })
      .find((entry) => entry.id === 'record-only-lose-top3:E');
    expect(hit.teams).toEqual(['E']);
    expect(hit.title).toContain('前三');
    expect(hit.detail).toContain('前三');
    expect(hit.metric).toBeGreaterThanOrEqual(2);
  });

  it('spots a team that only loses to the bottom-ranked teams', () => {
    const ids = recordIds(losesToBottom);
    expect(ids).toContain('record-only-lose-bottom4:C');
    const hit = collectRecordItems({ config, played: losesToBottom })
      .find((entry) => entry.id === 'record-only-lose-bottom4:C');
    expect(hit.teams).toEqual(['C']);
    expect(hit.title).toContain('后四');
    expect(hit.detail).toContain('后四');
  });

  it('does not start firing records before a season has any depth', () => {
    const shallow = league([
      [1, 'A', 'B', 1, 0], [1, 'C', 'D', 2, 0], [1, 'E', 'F', 1, 0],
      [2, 'A', 'C', 2, 0], [2, 'B', 'E', 1, 0], [2, 'D', 'F', 1, 0],
      [3, 'A', 'D', 2, 0],
    ]);
    expect(collectRecordItems({ config, played: shallow })).toEqual([]);
  });

  it('keeps generated records well-formed, unique and stable', () => {
    const first = computeNews({ config, matches: losesToBottom });
    const second = computeNews({ config, matches: losesToBottom });
    const records = first.filter((entry) => entry.category === 'record');
    expect(records.length).toBeGreaterThan(4);
    records.forEach(assertWellFormed);
    expect(new Set(first.map((entry) => entry.id)).size).toBe(first.length);
    expect(first.map((entry) => `${entry.id}:${entry.title}`)).toEqual(
      second.map((entry) => `${entry.id}:${entry.title}`)
    );
  });

  it('adds record stories to the main feed without breaking the per-team cap', () => {
    const items = computeNews({ config, matches: losesToTop });
    const teamOwned = items.filter((entry) => {
      const teams = (entry.teams ?? []).filter(Boolean);
      return teams.length === 1 && teams[0] === 'E';
    });
    expect(teamOwned.length).toBeLessThanOrEqual(8);
  });

  it('keeps records as seasoning instead of flooding the feed', () => {
    const teams = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'];
    const matches = [];
    let n = 1;
    for (let round = 1; round <= 6; round += 1) {
      for (let i = 0; i < teams.length; i += 1) {
        matches.push(fixture(n++, round, teams[i], teams[(i + round) % teams.length],
          (i + round) % 4, (i + round + 1) % 3));
      }
    }
    const items = computeNews({ config: { teamsA: teams.slice(0, 4), teamsB: teams.slice(4) }, matches });
    const records = items.filter((entry) => entry.category === 'record');
    expect(records.length).toBeGreaterThan(0);
    expect(records.length).toBeLessThanOrEqual(12);
  });

  it('spots a second-half scoring surge', () => {
    // A 前半程 3 场 0 球，后半程 3 场轰进 10 球。
    const matches = [
      fixture(1, 1, 'A', 'B', 0, 1), fixture(2, 1, 'A', 'C', 0, 2), fixture(3, 1, 'A', 'D', 0, 1),
      fixture(4, 2, 'A', 'B', 3, 0), fixture(5, 2, 'A', 'C', 3, 1), fixture(6, 2, 'A', 'D', 4, 0),
      fixture(7, 2, 'B', 'C', 1, 0), fixture(8, 3, 'C', 'D', 1, 0), fixture(9, 3, 'B', 'D', 1, 1),
    ];
    const hit = collectRecordItems({ config: { teamsA: ['A', 'B'], teamsB: ['C', 'D'] }, played: matches })
      .find((entry) => entry.id === 'record-compare-surge-goals:A');
    expect(hit).toBeTruthy();
    expect(hit.detail).toContain('前半程 0 球');
    expect(hit.detail).toContain('后半程 10 球');
    expect(hit.metric).toBeGreaterThanOrEqual(4);
  });

  it('spots a home-strong away-weak split', () => {
    // A 三个主场全胜、三个客场全败，主客场场均相差 3 分。
    const matches = [
      fixture(1, 1, 'A', 'B', 2, 0), fixture(2, 1, 'B', 'A', 2, 0),
      fixture(3, 1, 'A', 'C', 2, 0), fixture(4, 2, 'C', 'A', 2, 0),
      fixture(5, 2, 'A', 'D', 2, 0), fixture(6, 2, 'D', 'A', 2, 0),
      fixture(7, 2, 'B', 'C', 2, 0), fixture(8, 3, 'B', 'D', 2, 0), fixture(9, 3, 'C', 'D', 1, 1),
    ];
    const hit = collectRecordItems({ config: { teamsA: ['A', 'B'], teamsB: ['C', 'D'] }, played: matches })
      .find((entry) => entry.id === 'record-compare-home-strong:A');
    expect(hit).toBeTruthy();
    expect(hit.detail).toContain('主场场均 3.0 分');
    expect(hit.detail).toContain('客场场均 0.0 分');
    expect(hit.tier).toBe('epic');
  });

  it('does not call a one-draw team the league minimum while others never draw', () => {
    // B 只平了 1 场，但 A、C 三场全部分出胜负——「全联赛最少」轮不到 B。
    const matches = [
      fixture(1, 1, 'B', 'A', 0, 1), fixture(2, 1, 'D', 'E', 2, 2),
      fixture(3, 2, 'B', 'C', 0, 2), fixture(4, 2, 'A', 'D', 0, 1), fixture(5, 2, 'E', 'B', 0, 0),
      fixture(6, 3, 'B', 'C', 1, 2), fixture(7, 3, 'E', 'D', 0, 1), fixture(8, 3, 'E', 'B', 2, 0),
      fixture(9, 4, 'D', 'E', 1, 1), fixture(10, 4, 'B', 'C', 0, 1),
      fixture(11, 5, 'A', 'B', 0, 2),
    ];
    const config = { teamsA: ['A', 'B'], teamsB: ['C', 'D', 'E'] };
    expect(collectRecordItems({ config, played: matches })
      .some((entry) => entry.id.startsWith('record-fewest-draws'))).toBe(false);
  });

  it('never says a draw stopped the leader from taking all three points when a rival beat them', () => {
    // B 是榜首：A 与 B 战平，但 C 曾 2:1 击败 B——不能对 A 说「只有你让 B 没能全取三分」。
    const matches = [
      fixture(1, 1, 'A', 'D', 2, 1), fixture(2, 1, 'A', 'B', 0, 0),
      fixture(3, 2, 'B', 'C', 2, 1), fixture(4, 2, 'C', 'D', 0, 2), fixture(5, 2, 'B', 'C', 1, 2),
      fixture(6, 2, 'B', 'A', 2, 0), fixture(7, 3, 'D', 'A', 1, 1), fixture(8, 3, 'D', 'C', 0, 0),
    ];
    const hit = collectRecordItems({ config: { teamsA: ['A', 'B'], teamsB: ['C', 'D'] }, played: matches })
      .find((entry) => entry.id === 'record-only-points-leader:A');
    expect(hit).toBeTruthy();
    expect(hit.title).not.toContain('全取三分');
    expect(hit.title).toContain('握手言和');
    expect(hit.detail).toContain('B 全季的平局');
  });
});
