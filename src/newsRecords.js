// 新闻「纪录」库：从赛季数据里挖出各种有性格的处境记录。
//
// 和新闻主引擎的关系：主引擎负责球员状态、连胜连败、大战报这类主线；
// 这里补的是「换个角度看同一批比赛」的趣闻——只输给前几名、只赢过下半区、
// 每场都差一球、红牌比胜场还多……让新闻读起来像一个真的在看联赛的人写的。
//
// 每个检测器都准备了三套标题说法；按条目 id 稳定取一句，所以同一条新闻
// 每次打开都是同一句话，不同纪录之间又不会撞词。目录规模由
// RECORD_CATALOG_SIZE 给出，测试会盯着这个数字，少于 450 种说法就算退步。

import { rankTeams } from './standings.js';

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function nameOf(value) {
  return String(value ?? '').trim();
}

function hashText(text) {
  let hash = 0;
  for (const char of String(text ?? '')) {
    hash = (hash * 31 + char.charCodeAt(0)) % 2147483647;
  }
  return hash;
}

function pickVariant(list, seed) {
  if (!Array.isArray(list) || list.length === 0) return () => '';
  return list[hashText(seed) % list.length];
}

function range(start, end) {
  if (end < start) return [];
  const list = [];
  for (let value = start; value <= end; value += 1) list.push(value);
  return list;
}

function teamsOf(config) {
  return [...(config?.teamsA ?? []), ...(config?.teamsB ?? [])];
}

function playedMatches(matches) {
  return (Array.isArray(matches) ? matches : [])
    .filter((match) => match?.isPlayed)
    .sort((left, right) => num(left.matchNumber) - num(right.matchNumber));
}

function matchesOfTeam(played, team) {
  return played.filter((match) => match.homeTeam === team || match.awayTeam === team);
}

function roundOf(match) {
  return num(match?.round);
}

function lastRoundOf(entries) {
  return entries.length > 0 ? entries[entries.length - 1].round : 0;
}

function entryList(match, team, kind) {
  if (!match) return [];
  const side = match.homeTeam === team ? 'home' : match.awayTeam === team ? 'away' : null;
  if (!side) return [];
  const list = match[`${side}${kind}`];
  return Array.isArray(list) ? list : [];
}

function scorerNames(entry, team) {
  return entryList(entry.match, team, 'Scorers')
    .map((item) => nameOf(item?.name))
    .filter(Boolean);
}

function assistNames(entry, team) {
  return entryList(entry.match, team, 'Assists')
    .map((item) => nameOf(item?.name))
    .filter(Boolean);
}

function cardsOf(entry, team) {
  const side = entry.match.homeTeam === team ? 'home' : 'away';
  const cards = entry.match[`${side}Cards`] ?? {};
  return { yellow: num(cards.yellow), red: num(cards.red) };
}

function mvpName(entry, team) {
  const mvp = entry.match?.mvp;
  return mvp && mvp.team === team ? nameOf(mvp.name) : '';
}

function trailingRun(entries, predicate) {
  let count = 0;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (!predicate(entries[index])) break;
    count += 1;
  }
  return count;
}

function pointsOf(entry) {
  if (entry.outcome === 'win') return 3;
  if (entry.outcome === 'draw') return 1;
  return 0;
}

function winWeight(tier) {
  return { legend: 4, epic: 3, rare: 2, common: 1 }[tier] ?? 0;
}

function pickTop(list, limit) {
  return [...list]
    .sort((left, right) => winWeight(right.tier) - winWeight(left.tier) || num(right.metric) - num(left.metric) || left.id.localeCompare(right.id))
    .slice(0, limit);
}

function tierForCount(count, { rare = 2, epic = 4, legend = 6 } = {}) {
  if (count >= legend) return 'legend';
  if (count >= epic) return 'epic';
  if (count >= rare) return 'rare';
  return 'common';
}

function makeRecord(spec, ctx, id, teams) {
  const variants = Array.isArray(spec.titles) ? spec.titles : [];
  const title = variants.length > 0 ? pickVariant(variants, `${id}:title`)(ctx) : '';
  const tier = typeof spec.tier === 'function' ? spec.tier(ctx) : (spec.tier ?? 'rare');
  const metric = typeof spec.metric === 'function' ? spec.metric(ctx) : num(ctx.metric);
  return {
    id,
    category: 'record',
    icon: spec.icon,
    tier,
    title,
    detail: typeof spec.detail === 'function' ? spec.detail(ctx) : String(spec.detail ?? ''),
    metric,
    teams: (Array.isArray(teams) ? teams : []).filter(Boolean),
    round: num(ctx.round),
  };
}

// ---------- 名次区间 ----------
// 先按「具体名次带」排，再放「半区」，这样 6 队联里 top3 与上半区重名时保留 top3；
// zonesFor 会把成员完全相同的区间去掉，避免同一批比赛被换两个标签重复写两遍。

const ZONE_DEFS = [
  { key: 'leader', label: '榜首', members: (total) => [1] },
  { key: 'top3', label: '前三', members: (total) => range(1, Math.min(3, total)) },
  { key: 'top4', label: '前四', members: (total) => range(1, Math.min(4, total)) },
  { key: 'bottom4', label: '后四', members: (total) => range(Math.max(1, total - 3), total) },
  { key: 'bottom3', label: '后三', members: (total) => range(Math.max(1, total - 2), total) },
  { key: 'bottom', label: '垫底', members: (total) => [total] },
  { key: 'upper', label: '上半区', members: (total) => range(1, Math.ceil(total / 2)) },
  { key: 'lower', label: '下半区', members: (total) => range(Math.ceil(total / 2) + 1, total) },
];

function zonesFor(total) {
  const seen = new Set();
  const zones = [];
  for (const def of ZONE_DEFS) {
    const members = def.members(total);
    if (members.length === 0) continue;
    const key = members.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    zones.push({ ...def, members });
  }
  return zones;
}

function zoneTally(entries) {
  return {
    n: entries.length,
    w: entries.filter((entry) => entry.outcome === 'win').length,
    d: entries.filter((entry) => entry.outcome === 'draw').length,
    l: entries.filter((entry) => entry.outcome === 'loss').length,
    gf: entries.reduce((sum, entry) => sum + entry.gf, 0),
    ga: entries.reduce((sum, entry) => sum + entry.ga, 0),
  };
}

// 8 种「对某个名次区间」的通用记录，每种三套说法。
const ZONE_KINDS = [
  {
    key: 'sweep',
    icon: '🧹',
    when: (tally) => tally.n >= 2 && tally.w === tally.n,
    titles: [
      (c) => `${c.team} 对${c.zone.label}全胜`,
      (c) => `${c.zone.label}被${c.team}通吃`,
      (c) => `${c.zone.label}在${c.team}身上一分未得`,
    ],
    detail: (c) => `${c.stats.n} 场全胜，进 ${c.stats.gf} 球只丢 ${c.stats.ga} 球`,
    tier: (c) => tierForCount(c.stats.n, { rare: 3, epic: 5, legend: 8 }),
  },
  {
    key: 'unbeaten',
    icon: '🛡️',
    when: (tally) => tally.n >= 3 && tally.l === 0,
    titles: [
      (c) => `${c.team} 对${c.zone.label}还没输过`,
      (c) => `${c.zone.label}怎么都赢不了${c.team}`,
      (c) => `面对${c.zone.label}，${c.team}稳得像块石头`,
    ],
    detail: (c) => `${c.stats.n} 场 ${c.stats.w} 胜 ${c.stats.d} 平，保持不败`,
    tier: (c) => tierForCount(c.stats.n, { rare: 4, epic: 6, legend: 9 }),
  },
  {
    key: 'winless',
    icon: '🚧',
    when: (tally) => tally.n >= 3 && tally.w === 0,
    titles: [
      (c) => `${c.team} 对${c.zone.label}一胜难求`,
      (c) => `${c.zone.label}成了${c.team}迈不过去的坎`,
      (c) => `${c.team} 在${c.zone.label}身上还没开胡`,
    ],
    detail: (c) => `${c.stats.n} 场 ${c.stats.d} 平 ${c.stats.l} 负，一胜难求`,
    tier: (c) => tierForCount(c.stats.n, { rare: 4, epic: 6, legend: 9 }),
  },
  {
    key: 'no-points',
    icon: '🕳️',
    when: (tally) => tally.n >= 2 && tally.w === 0 && tally.d === 0,
    titles: [
      (c) => `${c.team} 对${c.zone.label}一分未得`,
      (c) => `${c.team} 被${c.zone.label}剃了光头`,
      (c) => `${c.zone.label}见${c.team}一次赢一次`,
    ],
    detail: (c) => `${c.stats.n} 场全败，一球未进也算，反正 0 分`,
    tier: (c) => tierForCount(c.stats.n, { rare: 3, epic: 5, legend: 7 }),
  },
  {
    key: 'clean-sheet',
    icon: '🧱',
    when: (tally) => tally.n >= 2 && tally.ga === 0,
    titles: [
      (c) => `${c.team} 对${c.zone.label}场场零封`,
      (c) => `${c.zone.label}在${c.team}面前一球难进`,
      (c) => `碰上${c.zone.label}，${c.team}的球门就上锁`,
    ],
    detail: (c) => `${c.stats.n} 场全部零封，对手合计 0 球`,
    tier: (c) => tierForCount(c.stats.n, { rare: 3, epic: 5, legend: 7 }),
  },
  {
    key: 'always-score',
    icon: '🎯',
    when: (tally, zone) => tally.n >= 3 && zone.entries.every((entry) => entry.gf > 0),
    titles: [
      (c) => `${c.team} 对${c.zone.label}场场破门`,
      (c) => `每次遇到${c.zone.label}，${c.team}都能进球`,
      (c) => `${c.team} 对${c.zone.label}从不交白卷`,
    ],
    detail: (c) => `${c.stats.n} 场场场破门，合计 ${c.stats.gf} 球`,
    tier: (c) => tierForCount(c.stats.n, { rare: 4, epic: 6, legend: 9 }),
  },
  {
    key: 'always-concede',
    icon: '🪣',
    when: (tally, zone) => tally.n >= 3 && zone.entries.every((entry) => entry.ga > 0),
    titles: [
      (c) => `${c.team} 对${c.zone.label}场场丢球`,
      (c) => `${c.zone.label}每次都能敲开${c.team}的球门`,
      (c) => `碰上${c.zone.label}，${c.team}的零封就没戏`,
    ],
    detail: (c) => `${c.stats.n} 场场场丢球，合计丢 ${c.stats.ga} 球`,
    tier: (c) => tierForCount(c.stats.n, { rare: 4, epic: 6, legend: 9 }),
  },
  {
    key: 'one-goal-games',
    icon: '🎬',
    when: (tally, zone) => tally.n >= 3 && zone.entries.every((entry) => Math.abs(entry.margin) === 1),
    titles: [
      (c) => `${c.team} 和${c.zone.label}的比赛场场只差一球`,
      (c) => `对${c.zone.label}，${c.team}总把悬念留到最后`,
      (c) => `${c.team} 与${c.zone.label}的对决从不留余量`,
    ],
    detail: (c) => `${c.stats.n} 场分差全是 1 球，总比分 ${c.stats.gf}:${c.stats.ga}`,
    tier: (c) => tierForCount(c.stats.n, { rare: 4, epic: 6, legend: 9 }),
  },
];

// 把「输球对象」收进尽可能窄的一个名次带：只输给榜首、只输给前三……
function narrowestZone(profile, entries) {
  if (entries.length === 0) return null;
  if (entries.some((entry) => !Number.isFinite(entry.opponentRank))) return null;
  const candidates = profile.zones
    .filter((zone) => zone.members.length < profile.totalTeams)
    .filter((zone) => entries.every((entry) => zone.members.includes(entry.opponentRank)))
    .sort((left, right) => left.members.length - right.members.length);
  return candidates[0] ?? null;
}

function zoneRecordFacts(profile) {
  const facts = [];

  for (const zone of profile.zones) {
    if (zone.entries.length < 2) continue;
    const stats = zoneTally(zone.entries);
    for (const kind of ZONE_KINDS) {
      if (!kind.when(stats, zone)) continue;
      const id = `record-${kind.key}-${zone.key}:${profile.team}`;
      facts.push(makeRecord(kind, { ...profile, zone, stats, metric: stats.n, round: profile.round }, id, [profile.team]));
    }
  }

  if (profile.losses.length >= 2) {
    const zone = narrowestZone(profile, profile.losses);
    if (zone) {
      const stats = zoneTally(zone.entries);
      const id = `record-only-lose-${zone.key}:${profile.team}`;
      facts.push(makeRecord({
        key: 'only-lose',
        icon: '🎯',
        titles: [
          (c) => `${c.team} 只输给${c.zone.label}`,
          (c) => `${c.team} 的败仗全交代在${c.zone.label}手里`,
          (c) => `除了${c.zone.label}，没人赢过${c.team}`,
        ],
        detail: (c) => `${c.stats.n} 场失利，对手全部来自${c.zone.label}`,
        tier: (c) => tierForCount(c.stats.n, { rare: 2, epic: 4, legend: 6 }),
      }, { ...profile, zone, stats, metric: stats.n, round: profile.round }, id, [profile.team]));
    }
  }

  if (profile.wins.length >= 2) {
    const zone = narrowestZone(profile, profile.wins);
    if (zone) {
      const stats = zoneTally(zone.entries);
      const id = `record-only-beat-${zone.key}:${profile.team}`;
      facts.push(makeRecord({
        key: 'only-beat',
        icon: '🪓',
        titles: [
          (c) => `${c.team} 只赢过${c.zone.label}`,
          (c) => `${c.team} 的胜仗全部来自${c.zone.label}`,
          (c) => `${c.team} 专挑${c.zone.label}下手`,
        ],
        detail: (c) => `${c.stats.n} 场胜利，全部从${c.zone.label}身上拿到`,
        tier: (c) => tierForCount(c.stats.n, { rare: 2, epic: 4, legend: 6 }),
      }, { ...profile, zone, stats, metric: stats.n, round: profile.round }, id, [profile.team]));
    }
  }

  return facts;
}

// ---------- 每队一份的比赛画像 ----------

function makeEntry(match, team, rankMap) {
  const home = match.homeTeam === team;
  const opponent = home ? match.awayTeam : match.homeTeam;
  const gf = home ? num(match.homeGoals) : num(match.awayGoals);
  const ga = home ? num(match.awayGoals) : num(match.homeGoals);
  return {
    match,
    opponent,
    home,
    venue: home ? 'home' : 'away',
    gf,
    ga,
    margin: gf - ga,
    outcome: gf > ga ? 'win' : gf < ga ? 'loss' : 'draw',
    round: roundOf(match),
    opponentRank: rankMap.get(opponent) ?? null,
  };
}

function makeProfile(team, matches, rankMap, totalTeams) {
  const entries = matches.map((match) => makeEntry(match, team, rankMap));
  const wins = entries.filter((entry) => entry.outcome === 'win');
  const draws = entries.filter((entry) => entry.outcome === 'draw');
  const losses = entries.filter((entry) => entry.outcome === 'loss');
  const home = entries.filter((entry) => entry.home);
  const away = entries.filter((entry) => !entry.home);
  const zones = zonesFor(totalTeams).map((zone) => ({
    ...zone,
    entries: entries.filter((entry) => Number.isFinite(entry.opponentRank) && zone.members.includes(entry.opponentRank)),
  }));

  return {
    team,
    entries,
    wins,
    draws,
    losses,
    home,
    away,
    zones,
    goals: entries.reduce((sum, entry) => sum + entry.gf, 0),
    conceded: entries.reduce((sum, entry) => sum + entry.ga, 0),
    points: wins.length * 3 + draws.length,
    rank: rankMap.get(team) ?? null,
    totalTeams,
    upperCut: Math.ceil(totalTeams / 2),
    top3End: Math.min(3, totalTeams),
    bottom3Start: Math.max(1, totalTeams - 2),
    round: lastRoundOf(entries),
    opponents: new Set(entries.map((entry) => entry.opponent)),
  };
}

function byRank(entries, predicate) {
  return entries.filter((entry) => Number.isFinite(entry.opponentRank) && predicate(entry.opponentRank));
}

function upperEntries(profile) {
  return byRank(profile.entries, (rank) => rank <= profile.upperCut);
}

function lowerEntries(profile) {
  return byRank(profile.entries, (rank) => rank > profile.upperCut);
}

// ---------- 球队级纪录 ----------

const TEAM_SPECS = [
  {
    key: 'beat-top', icon: '🗡️',
    check(profile) {
      const wins = byRank(profile.wins, (rank) => rank <= profile.top3End);
      if (wins.length === 0) return null;
      return {
        best: [...wins].sort((left, right) => left.opponentRank - right.opponentRank)[0],
        latest: wins[wins.length - 1],
        count: wins.length,
      };
    },
    titles: [
      (c) => `${c.team} 赢下过前三级别的对手`,
      (c) => `${c.team} 从 ${c.best.opponent} 身上拿到过硬三分`,
      (c) => `硬仗不软：${c.team} 击败过前列球队`,
    ],
    detail: (c) => `最近一次是第 ${c.latest.round} 轮 ${c.latest.gf}:${c.latest.ga}，对手目前排第 ${c.latest.opponentRank}`,
    tier: (c) => c.best.opponentRank === 1 ? 'epic' : 'rare',
    metric: (c) => c.count,
  },
  {
    key: 'loss-bottom', icon: '🪤',
    check(profile) {
      const losses = byRank(profile.losses, (rank) => rank >= profile.bottom3Start);
      if (losses.length === 0) return null;
      return {
        worst: [...losses].sort((left, right) => right.opponentRank - left.opponentRank)[0],
        latest: losses[losses.length - 1],
        count: losses.length,
      };
    },
    titles: [
      (c) => `${c.team} 栽在过后三名手里`,
      (c) => `${c.team} 被 ${c.worst.opponent} 爆过冷`,
      (c) => `阴沟翻船：${c.team} 输过排名靠后的对手`,
    ],
    detail: (c) => `最近一次是第 ${c.latest.round} 轮 ${c.latest.gf}:${c.latest.ga}，对手目前排第 ${c.latest.opponentRank}`,
    tier: () => 'rare',
    metric: (c) => c.count,
  },
  {
    key: 'draw-upper-only', icon: '🤝',
    check(profile) {
      if (profile.draws.length < 2) return null;
      if (!profile.draws.every((entry) => entry.opponentRank != null && entry.opponentRank <= profile.upperCut)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的平局全给了上半区`,
      (c) => `${c.team} 只和强队握手言和`,
      (c) => `面对上半区，${c.team} 总差最后一口气`,
    ],
    detail: (c) => `${c.draws.length} 场平局，对手清一色来自上半区`,
    tier: () => 'rare',
    metric: (c) => c.draws.length,
  },
  {
    key: 'draw-lower-only', icon: '🫱',
    check(profile) {
      if (profile.draws.length < 2) return null;
      if (!profile.draws.every((entry) => entry.opponentRank != null && entry.opponentRank > profile.upperCut)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的平局全耗在下半区`,
      (c) => `${c.team} 和下半区谁也奈何不了谁`,
      (c) => `${c.team} 的平局都来自同一片水域`,
    ],
    detail: (c) => `${c.draws.length} 场平局，全部产生于下半区对手`,
    tier: () => 'rare',
    metric: (c) => c.draws.length,
  },
  {
    key: 'points-lower-only', icon: '🪙',
    check(profile) {
      if (profile.points < 4 || upperEntries(profile).length === 0) return null;
      const scored = profile.entries.filter((entry) => pointsOf(entry) > 0);
      if (scored.length === 0) return null;
      if (!scored.every((entry) => entry.opponentRank != null && entry.opponentRank > profile.upperCut)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的积分全是打下半区挣的`,
      (c) => `${c.team} 专向下半区要分`,
      (c) => `上半区一毛不拔，${c.team} 靠下半区活着`,
    ],
    detail: (c) => `目前 ${c.points} 分，全部来自下半区，上半区一个分都没拿到`,
    tier: () => 'rare',
    metric: (c) => c.points,
  },
  {
    key: 'points-upper-only', icon: '💰',
    check(profile) {
      if (profile.points < 4 || lowerEntries(profile).length === 0) return null;
      const scored = profile.entries.filter((entry) => pointsOf(entry) > 0);
      if (scored.length === 0) return null;
      if (!scored.every((entry) => entry.opponentRank != null && entry.opponentRank <= profile.upperCut)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的积分全是从上半区抢的`,
      (c) => `${c.team} 只在上半区身上拿分`,
      (c) => `下半区一分没捞着，${c.team} 的分数全靠强队贡献`,
    ],
    detail: (c) => `目前 ${c.points} 分，全部来自上半区，下半区一个分都没拿到`,
    tier: () => 'rare',
    metric: (c) => c.points,
  },
  {
    key: 'wins-all-levels', icon: '🧗',
    check(profile) {
      const up = byRank(profile.wins, (rank) => rank <= profile.upperCut).length;
      const low = byRank(profile.wins, (rank) => rank > profile.upperCut).length;
      if (up < 1 || low < 1) return null;
      return { up, low };
    },
    titles: [
      (c) => `${c.team} 上下半区都赢过`,
      (c) => `${c.team} 没有啃不动的区`,
      (c) => `强弱通吃：${c.team} 的胜场横跨两级`,
    ],
    detail: (c) => `上半区赢了 ${c.up} 场，下半区赢了 ${c.low} 场`,
    tier: () => 'rare',
    metric: (c) => c.up + c.low,
  },
  {
    key: 'bully-lower', icon: '🍬',
    check(profile) {
      const low = lowerEntries(profile);
      const up = upperEntries(profile);
      if (low.length < 2 || up.length < 2) return null;
      if (!low.every((entry) => entry.outcome === 'win')) return null;
      if (up.some((entry) => entry.outcome === 'win')) return null;
      return { low: low.length, up: up.length };
    },
    titles: [
      (c) => `${c.team} 欺软怕硬：对下半区全胜，对上半区没赢过`,
      (c) => `${c.team} 专挑软柿子，碰上强队就熄火`,
      (c) => `打下半区重拳出击，打上半区一胜难求`,
    ],
    detail: (c) => `下半区 ${c.low} 场全胜；上半区 ${c.up} 场一场没赢`,
    tier: () => 'rare',
    metric: (c) => c.low,
  },
  {
    key: 'giant-slayer', icon: '🦸',
    check(profile) {
      const up = upperEntries(profile);
      const low = lowerEntries(profile);
      if (up.length < 2 || low.length < 2) return null;
      if (!up.some((entry) => entry.outcome === 'win')) return null;
      if (up.some((entry) => entry.outcome === 'loss')) return null;
      if (low.some((entry) => entry.outcome === 'win')) return null;
      return { up: up.length, low: low.length, wins: up.filter((entry) => entry.outcome === 'win').length };
    },
    titles: [
      (c) => `${c.team} 劫富济贫：对上半区能赢，对下半区反倒没辙`,
      (c) => `${c.team} 专打精锐，见了弱队反而手软`,
      (c) => `强队杀手、弱队苦主，都是 ${c.team}`,
    ],
    detail: (c) => `上半区 ${c.up} 场不败且赢了 ${c.wins} 场；下半区 ${c.low} 场一场没赢`,
    tier: () => 'epic',
    metric: (c) => c.wins,
  },
  {
    key: 'home-upper-unbeaten', icon: '🏠',
    check(profile) {
      const games = byRank(profile.home, (rank) => rank <= profile.upperCut);
      if (games.length < 2 || games.some((entry) => entry.outcome === 'loss')) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 主场碰上半区不落下风`,
      (c) => `${c.team} 在自己家门口没输给过强队`,
      (c) => `上半区来客场，也得给 ${c.team} 留几分面子`,
    ],
    detail: (c) => `主场对上半区 ${c.games.length} 场，${c.games.filter((entry) => entry.outcome === 'win').length} 胜 ${c.games.filter((entry) => entry.outcome === 'draw').length} 平`,
    tier: () => 'rare',
    metric: (c) => c.games.length,
  },
  {
    key: 'away-lower-perfect', icon: '🧳',
    check(profile) {
      const games = byRank(profile.away, (rank) => rank > profile.upperCut);
      if (games.length < 2 || games.some((entry) => entry.outcome !== 'win')) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 客场打下半区一拿一个准`,
      (c) => `${c.team} 出远门专挑下半区下手`,
      (c) => `下半区的客场，${c.team} 中场休息就能收工`,
    ],
    detail: (c) => `${c.games.length} 个下半区客场全部拿下`,
    tier: () => 'epic',
    metric: (c) => c.games.length,
  },
  {
    key: 'home-lower-perfect', icon: '🏟️',
    check(profile) {
      const games = byRank(profile.home, (rank) => rank > profile.upperCut);
      if (games.length < 2 || games.some((entry) => entry.outcome !== 'win')) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 主场对下半区全胜`,
      (c) => `${c.team} 把家门口变成了下半区的地狱`,
      (c) => `下半区登门，${c.team} 从不客气`,
    ],
    detail: (c) => `${c.games.length} 个下半区主场全部赢下`,
    tier: () => 'rare',
    metric: (c) => c.games.length,
  },
  {
    key: 'away-upper-perfect', icon: '✈️',
    check(profile) {
      const games = byRank(profile.away, (rank) => rank <= profile.upperCut);
      if (games.length < 2 || games.some((entry) => entry.outcome !== 'win')) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 客场专克上半区`,
      (c) => `${c.team} 出门打强队反而更来劲`,
      (c) => `上半区的主场，也拦不住 ${c.team}`,
    ],
    detail: (c) => `${c.games.length} 个上半区客场全部带走三分`,
    tier: () => 'epic',
    metric: (c) => c.games.length,
  },
  {
    key: 'loss-upper-one-goal', icon: '🩹',
    check(profile) {
      if (profile.losses.length < 2) return null;
      if (!profile.losses.every((entry) => entry.opponentRank != null && entry.opponentRank <= profile.upperCut && entry.margin === -1)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 只输给上半区，而且全是一球之差`,
      (c) => `${c.team} 的败仗都交代给强队，场场只差一点`,
      (c) => `碰上上半区，${c.team} 总差最后一脚`,
    ],
    detail: (c) => `${c.losses.length} 场失利，对手全是上半区，分差全是 1 球`,
    tier: () => 'epic',
    metric: (c) => c.losses.length,
  },
  {
    key: 'wins-top-one-goal', icon: '🎯',
    check(profile) {
      const wins = byRank(profile.wins, (rank) => rank <= profile.top3End);
      if (wins.length < 2 || wins.some((entry) => entry.margin !== 1)) return null;
      return { wins };
    },
    titles: [
      (c) => `${c.team} 赢强队全靠一球掐死`,
      (c) => `${c.team} 对前三的胜仗场场只赢一个球`,
      (c) => `不惊险不赢：${c.team} 把强队拖进一球局`,
    ],
    detail: (c) => `对前三 ${c.wins.length} 场全胜，每场都只赢 1 球`,
    tier: () => 'epic',
    metric: (c) => c.wins.length,
  },
  {
    key: 'biggest-win-top', icon: '💥',
    check(profile) {
      const wins = byRank(profile.wins, (rank) => rank <= profile.top3End).filter((entry) => entry.margin >= 2);
      if (wins.length === 0) return null;
      const best = [...wins].sort((left, right) => right.margin - left.margin)[0];
      return { best };
    },
    titles: [
      (c) => `${c.team} 最大的一场胜仗来自前列对手`,
      (c) => `${c.team} 赢强队也能赢得干脆`,
      (c) => `强队面前，${c.team} 打出过 ${c.best.gf}:${c.best.ga}`,
    ],
    detail: (c) => `${c.best.opponent} 目前排第 ${c.best.opponentRank}，第 ${c.best.round} 轮被 ${c.team} 净胜 ${c.best.margin} 球`,
    tier: (c) => c.best.margin >= 3 ? 'epic' : 'rare',
    metric: (c) => c.best.margin,
  },
  {
    key: 'biggest-win-bottom', icon: '🧨',
    check(profile) {
      const wins = byRank(profile.wins, (rank) => rank >= profile.bottom3Start).filter((entry) => entry.margin >= 2);
      if (wins.length === 0) return null;
      const best = [...wins].sort((left, right) => right.margin - left.margin)[0];
      return { best };
    },
    titles: [
      (c) => `${c.team} 打后三名时打出过最大分差`,
      (c) => `后三名成了 ${c.team} 刷分差的背景板`,
      (c) => `${c.team} 对弱旅从不脚软`,
    ],
    detail: (c) => `${c.best.opponent} 目前排第 ${c.best.opponentRank}，第 ${c.best.round} 轮被 ${c.team} 打出 ${c.best.gf}:${c.best.ga}`,
    tier: (c) => c.best.margin >= 3 ? 'epic' : 'rare',
    metric: (c) => c.best.margin,
  },
  {
    key: 'never-score-upper', icon: '🔒',
    check(profile) {
      const games = upperEntries(profile);
      if (games.length < 2 || games.some((entry) => entry.gf > 0)) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 面对上半区一球未进`,
      (c) => `${c.team} 对强队的球门始终没打开`,
      (c) => `上半区把 ${c.team} 的进攻按住了`,
    ],
    detail: (c) => `上半区 ${c.games.length} 场，进球数至今是 0`,
    tier: () => 'epic',
    metric: (c) => c.games.length,
  },
  {
    key: 'never-score-lower', icon: '🚫',
    check(profile) {
      const games = lowerEntries(profile);
      if (games.length < 2 || games.some((entry) => entry.gf > 0)) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 对下半区一球未进`,
      (c) => `${c.team} 连下半区的球门都没找到`,
      (c) => `面对下半区，${c.team} 的进攻集体失踪`,
    ],
    detail: (c) => `下半区 ${c.games.length} 场，进球数至今是 0`,
    tier: () => 'epic',
    metric: (c) => c.games.length,
  },
  {
    key: 'concede-one-upper', icon: '🧱',
    check(profile) {
      const games = upperEntries(profile);
      if (games.length < 3 || games.some((entry) => entry.ga !== 1)) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 碰上半区场场只丢一个`,
      (c) => `${c.team} 对强队从不崩盘，每场只漏一球`,
      (c) => `上半区想多进 ${c.team} 一个都难`,
    ],
    detail: (c) => `上半区 ${c.games.length} 场，失球数场场固定为 1`,
    tier: () => 'epic',
    metric: (c) => c.games.length,
  },
  {
    key: 'score-two-bottom', icon: '🔥',
    check(profile) {
      const games = byRank(profile.entries, (rank) => rank >= profile.bottom3Start);
      if (games.length < 2 || games.some((entry) => entry.gf < 2)) return null;
      return { games };
    },
    titles: [
      (c) => `${c.team} 打后三名场场至少两球`,
      (c) => `${c.team} 见了后三名就开火`,
      (c) => `后三名的球门，${c.team} 每次都要多敲几下`,
    ],
    detail: (c) => `后三名 ${c.games.length} 场，每场都至少打进 2 球`,
    tier: () => 'rare',
    metric: (c) => c.games.length,
  },
  {
    key: 'all-loss', icon: '🕳️',
    check(profile) {
      if (profile.entries.length < 4 || profile.wins.length > 0 || profile.draws.length > 0) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 至今全败，一分没拿到`,
      (c) => `${c.team} 一场没赢，也没平过`,
      (c) => `${c.team} 的 ${c.entries.length} 场球，全是空手而归`,
    ],
    detail: (c) => `${c.entries.length} 场全负，连一场平局都没捞到`,
    tier: (c) => tierForCount(c.entries.length, { rare: 4, epic: 6, legend: 8 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-one-goal', icon: '🎬',
    check(profile) {
      if (profile.entries.length < 3 || profile.entries.some((entry) => Math.abs(entry.margin) !== 1)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的每场球都只差一球`,
      (c) => `${c.team} 参加的比赛场场拉锯`,
      (c) => `一球定胜负，成了 ${c.team} 的固定剧本`,
    ],
    detail: (c) => `${c.entries.length} 场全部分差为 1，赢得惊险也输得可惜`,
    tier: (c) => tierForCount(c.entries.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-both-score', icon: '⚔️',
    check(profile) {
      if (profile.entries.length < 3 || profile.entries.some((entry) => entry.gf === 0 || entry.ga === 0)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的每场球双方都有进球`,
      (c) => `${c.team} 踢过的比赛没有一场白卷`,
      (c) => `你进我也进：${c.team} 场场对攻`,
    ],
    detail: (c) => `${c.entries.length} 场全部双方破门，合计 ${c.goals} 进 ${c.conceded} 丢`,
    tier: (c) => tierForCount(c.entries.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-high-scoring', icon: '🎪',
    check(profile) {
      if (profile.entries.length < 3 || profile.entries.some((entry) => entry.gf + entry.ga < 3)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的每场球至少三个进球`,
      (c) => `${c.team} 的比赛场场不下三球`,
      (c) => `${c.team} 一上场，比分就低不了`,
    ],
    detail: (c) => `${c.entries.length} 场全部至少 3 球，合计 ${c.goals + c.conceded} 个进球`,
    tier: (c) => tierForCount(c.entries.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-low-scoring', icon: '😴',
    check(profile) {
      if (profile.entries.length < 4 || profile.entries.some((entry) => entry.gf + entry.ga > 2)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的每场球最多两个进球`,
      (c) => `${c.team} 的比赛总是小火慢炖`,
      (c) => `看 ${c.team} 踢球，比分牌很少忙`,
    ],
    detail: (c) => `${c.entries.length} 场全部不超过 2 球，合计只有 ${c.goals + c.conceded} 个进球`,
    tier: (c) => tierForCount(c.entries.length, { rare: 4, epic: 6, legend: 8 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-concede-one', icon: '🥅',
    check(profile) {
      if (profile.entries.length < 3 || profile.entries.some((entry) => entry.ga !== 1)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 每场都刚好丢一球`,
      (c) => `${c.team} 的失球数场场固定`,
      (c) => `守门员每场只捞一个，绝不加班`,
    ],
    detail: (c) => `${c.entries.length} 场失球全是 1，稳定得让人无奈`,
    tier: (c) => tierForCount(c.entries.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'all-score-one', icon: '🥉',
    check(profile) {
      if (profile.entries.length < 3 || profile.entries.some((entry) => entry.gf !== 1)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 每场都只进一球`,
      (c) => `${c.team} 的进攻场场只交一份作业`,
      (c) => `一球定去留，${c.team} 从不加餐`,
    ],
    detail: (c) => `${c.entries.length} 场进球全是 1，多一个都成了奢侈`,
    tier: (c) => tierForCount(c.entries.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.entries.length,
  },
  {
    key: 'no-home-win', icon: '🏚️',
    check(profile) {
      if (profile.home.length < 3 || profile.home.some((entry) => entry.outcome === 'win')) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 主场还没赢过`,
      (c) => `家门口成了 ${c.team} 的难题`,
      (c) => `${c.team} 回自己家也不会踢了`,
    ],
    detail: (c) => `${c.home.length} 个主场 ${c.home.filter((entry) => entry.outcome === 'draw').length} 平 ${c.home.filter((entry) => entry.outcome === 'loss').length} 负`,
    tier: () => 'epic',
    metric: (c) => c.home.length,
  },
  {
    key: 'no-away-win', icon: '🧊',
    check(profile) {
      if (profile.away.length < 3 || profile.away.some((entry) => entry.outcome === 'win')) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 客场还没开胡`,
      (c) => `${c.team} 一出远门就软`,
      (c) => `离开主场，${c.team} 的胜利就断线`,
    ],
    detail: (c) => `${c.away.length} 个客场 ${c.away.filter((entry) => entry.outcome === 'draw').length} 平 ${c.away.filter((entry) => entry.outcome === 'loss').length} 负`,
    tier: () => 'epic',
    metric: (c) => c.away.length,
  },
  {
    key: 'no-home-loss', icon: '🔐',
    check(profile) {
      if (profile.home.length < 3 || profile.home.some((entry) => entry.outcome === 'loss')) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 主场还没输过`,
      (c) => `想从 ${c.team} 家门口带走三分？没门`,
      (c) => `${c.team} 的主场是最难啃的骨头`,
    ],
    detail: (c) => `${c.home.length} 个主场 ${c.home.filter((entry) => entry.outcome === 'win').length} 胜 ${c.home.filter((entry) => entry.outcome === 'draw').length} 平`,
    tier: () => 'rare',
    metric: (c) => c.home.length,
  },
  {
    key: 'no-away-loss', icon: '🧤',
    check(profile) {
      if (profile.away.length < 3 || profile.away.some((entry) => entry.outcome === 'loss')) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 客场还没输过`,
      (c) => `${c.team} 出门在外，稳得吓人`,
      (c) => `客场的 ${c.team} 比谁都难对付`,
    ],
    detail: (c) => `${c.away.length} 个客场 ${c.away.filter((entry) => entry.outcome === 'win').length} 胜 ${c.away.filter((entry) => entry.outcome === 'draw').length} 平`,
    tier: () => 'rare',
    metric: (c) => c.away.length,
  },
  {
    key: 'wins-same-score', icon: '🔁',
    check(profile) {
      if (profile.wins.length < 3) return null;
      const first = profile.wins[0];
      const key = `${first.gf}:${first.ga}`;
      if (!profile.wins.every((entry) => `${entry.gf}:${entry.ga}` === key)) return null;
      return { key };
    },
    titles: [
      (c) => `${c.team} 的每场胜利都是同一个比分`,
      (c) => `${c.team} 赢球只用一套剧本`,
      (c) => `比分复读：${c.team} 的胜仗全是 ${c.key}`,
    ],
    detail: (c) => `${c.wins.length} 场胜利清一色 ${c.key}`,
    tier: (c) => tierForCount(c.wins.length, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.wins.length,
  },
  {
    key: 'losses-same-margin', icon: '📐',
    check(profile) {
      if (profile.losses.length < 2) return null;
      const margin = profile.losses[0].ga - profile.losses[0].gf;
      if (!profile.losses.every((entry) => entry.ga - entry.gf === margin)) return null;
      return { margin };
    },
    titles: [
      (c) => `${c.team} 的每场失利都输 ${c.margin} 球`,
      (c) => `${c.team} 输球的方式几乎没有变化`,
      (c) => `${c.team} 的败仗全是同一个版本`,
    ],
    detail: (c) => `${c.losses.length} 场失利，分差清一色 ${c.margin} 球`,
    tier: (c) => tierForCount(c.losses.length, { rare: 2, epic: 4, legend: 6 }),
    metric: (c) => c.losses.length,
  },
  {
    key: 'no-score-repeat', icon: '🎲',
    check(profile) {
      if (profile.entries.length < 4) return null;
      const lines = profile.entries.map((entry) => `${entry.gf}:${entry.ga}`);
      if (new Set(lines).size !== lines.length) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的每场比分都不重样`,
      (c) => `${c.team} 的记分牌从不复读`,
      (c) => `看 ${c.team} 的比赛，永远猜不到比分`,
    ],
    detail: (c) => `${c.entries.length} 场，比分一场一个样`,
    tier: () => 'rare',
    metric: (c) => c.entries.length,
  },
  {
    key: 'one-scorer-wins', icon: '👤',
    check(profile) {
      if (profile.wins.length < 3) return null;
      let common = null;
      for (const entry of profile.wins) {
        const names = new Set(scorerNames(entry, profile.team));
        if (names.size === 0) return null;
        common = common === null ? names : new Set([...common].filter((name) => names.has(name)));
        if (common.size === 0) return null;
      }
      const name = [...(common ?? [])][0];
      return name ? { name } : null;
    },
    titles: [
      (c) => `${c.team} 的每场胜利都靠 ${c.name}`,
      (c) => `${c.name} 包办了 ${c.team} 所有胜仗的进球`,
      (c) => `${c.team} 赢球时的头号功臣永远是他`,
    ],
    detail: (c) => `${c.wins.length} 场胜利，${c.name} 场场都有进球`,
    tier: () => 'epic',
    metric: (c) => c.wins.length,
  },
  {
    key: 'few-scorers', icon: '🎯',
    check(profile) {
      if (profile.goals < 6) return null;
      const names = new Set();
      for (const entry of profile.entries) {
        for (const name of scorerNames(entry, profile.team)) names.add(name);
      }
      if (names.size === 0 || names.size > 2) return null;
      return { names: [...names], count: names.size };
    },
    titles: [
      (c) => `${c.team} 的 ${c.goals} 个进球只由 ${c.count} 人打进`,
      (c) => `全队的火力集中得离谱`,
      (c) => `${c.team} 的进球账户只有 ${c.count} 个名字`,
    ],
    detail: (c) => `${c.goals} 个进球，全部来自 ${c.names.join('、')}`,
    tier: () => 'rare',
    metric: (c) => c.goals,
  },
  {
    key: 'many-scorers-match', icon: '🎉',
    check(profile) {
      for (const entry of profile.entries) {
        const names = new Set(scorerNames(entry, profile.team));
        if (names.size >= 4) return { match: entry, count: names.size, names: [...names] };
      }
      return null;
    },
    titles: [
      (c) => `${c.team} 单场 ${c.count} 人都进过球`,
      (c) => `${c.team} 上演过进球大合唱`,
      (c) => `一场比赛，${c.team} 的进球名单排了 ${c.count} 行`,
    ],
    detail: (c) => `第 ${c.match.round} 轮 ${c.match.gf}:${c.match.ga} 对阵 ${c.match.opponent}，${c.names.join('、')} 各进一球`,
    tier: (c) => c.count >= 5 ? 'epic' : 'rare',
    metric: (c) => c.count,
  },
  {
    key: 'mvp-win-same', icon: '👑',
    check(profile) {
      if (profile.wins.length < 2) return null;
      let name = null;
      for (const entry of profile.wins) {
        const current = mvpName(entry, profile.team);
        if (!current) return null;
        if (name === null) name = current;
        else if (name !== current) return null;
      }
      return name ? { name } : null;
    },
    titles: [
      (c) => `${c.team} 赢球时的 MVP 全是 ${c.name}`,
      (c) => `只要 ${c.team} 赢，最佳就是他`,
      (c) => `${c.name} 把 ${c.team} 的胜场 MVP 包圆了`,
    ],
    detail: (c) => `${c.wins.length} 场胜利，MVP 一次没旁落`,
    tier: () => 'rare',
    metric: (c) => c.wins.length,
  },
  {
    key: 'mvp-all-different', icon: '🔄',
    check(profile) {
      if (profile.entries.length < 3) return null;
      const names = profile.entries.map((entry) => mvpName(entry, profile.team));
      if (names.some((name) => !name)) return null;
      if (new Set(names).size !== names.length) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 的 MVP 场场换人`,
      (c) => `谁都能当一次最佳，${c.team} 轮着来`,
      (c) => `${c.team} 的更衣室里没有固定主角`,
    ],
    detail: (c) => `${c.entries.length} 场比赛，${c.entries.length} 个不同的 MVP`,
    tier: () => 'rare',
    metric: (c) => c.entries.length,
  },
  {
    key: 'card-every-match', icon: '🟨',
    check(profile) {
      if (profile.entries.length < 3) return null;
      if (profile.entries.some((entry) => {
        const cards = cardsOf(entry, profile.team);
        return cards.yellow + cards.red === 0;
      })) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 场场都有人吃牌`,
      (c) => `没有一场干净的比赛，${c.team} 场场留牌`,
      (c) => `${c.team} 的黄红牌从不断档`,
    ],
    detail: (c) => `${c.entries.length} 场，场场都有牌进账`,
    tier: () => 'rare',
    metric: (c) => c.entries.length,
  },
  {
    key: 'cardless-run', icon: '😇',
    check(profile) {
      const run = trailingRun(profile.entries, (entry) => {
        const cards = cardsOf(entry, profile.team);
        return cards.yellow + cards.red === 0;
      });
      if (run < 3) return null;
      return { run };
    },
    titles: [
      (c) => `${c.team} 最近 ${c.run} 场一张牌没吃`,
      (c) => `${c.team} 突然成了纪律模范`,
      (c) => `连续 ${c.run} 场零牌，${c.team} 干净得出奇`,
    ],
    detail: (c) => `${c.run} 场比赛干干净净，裁判几乎忘了他们`,
    tier: (c) => tierForCount(c.run, { rare: 3, epic: 5, legend: 7 }),
    metric: (c) => c.run,
  },
  {
    key: 'red-every-loss', icon: '🟥',
    check(profile) {
      if (profile.losses.length < 2) return null;
      if (profile.losses.some((entry) => cardsOf(entry, profile.team).red === 0)) return null;
      return {};
    },
    titles: [
      (c) => `${c.team} 每场输球都有人被罚下`,
      (c) => `一输球就红牌，${c.team} 的双重打击`,
      (c) => `${c.team} 的败仗总伴着红牌`,
    ],
    detail: (c) => `${c.losses.length} 场失利，场场都有红牌`,
    tier: () => 'epic',
    metric: (c) => c.losses.length,
  },
  {
    key: 'reds-more-than-wins', icon: '🚨',
    check(profile) {
      const reds = profile.entries.reduce((sum, entry) => sum + cardsOf(entry, profile.team).red, 0);
      if (reds < 2 || reds <= profile.wins.length) return null;
      return { reds };
    },
    titles: [
      (c) => `${c.team} 的红牌比胜场还多`,
      (c) => `赢球不容易，吃红牌倒很积极`,
      (c) => `${c.team} 的红牌账户跑在胜场前面`,
    ],
    detail: (c) => `${c.reds} 张红牌，胜场只有 ${c.wins.length} 场`,
    tier: (c) => c.reds >= 4 ? 'epic' : 'rare',
    metric: (c) => c.reds,
  },
  {
    key: 'scored-streak', icon: '🔥',
    check(profile) {
      const run = trailingRun(profile.entries, (entry) => entry.gf > 0);
      if (run < 4) return null;
      return { run };
    },
    titles: [
      (c) => `${c.team} 已经连续 ${c.run} 场进球`,
      (c) => `${c.team} 的进攻连续 ${c.run} 场没断电`,
      (c) => `${c.run} 场连续破门，${c.team} 的火力还在烧`,
    ],
    detail: (c) => `最近 ${c.run} 场场场破门，对手想零封都没机会`,
    tier: (c) => tierForCount(c.run, { rare: 4, epic: 6, legend: 8 }),
    metric: (c) => c.run,
  },
  {
    key: 'conceded-streak', icon: '💧',
    check(profile) {
      const run = trailingRun(profile.entries, (entry) => entry.ga > 0);
      if (run < 4) return null;
      return { run };
    },
    titles: [
      (c) => `${c.team} 已经连续 ${c.run} 场丢球`,
      (c) => `${c.team} 的防线连续 ${c.run} 场没锁上`,
      (c) => `${c.run} 场连续失守，${c.team} 的后防该开会了`,
    ],
    detail: (c) => `最近 ${c.run} 场场场丢球，一次零封都没拿到`,
    tier: (c) => tierForCount(c.run, { rare: 4, epic: 6, legend: 8 }),
    metric: (c) => c.run,
  },
  // ---- 数据对比：前后半程的反差 ----
  {
    key: 'compare-surge-points', icon: '🚀',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumPoints(first);
      const after = sumPoints(second);
      const jump = after - before;
      if (jump < 5 || after < before * 2) return null;
      return { before, after, jump };
    },
    titles: [
      (c) => `${c.team} 后半程抢分直接翻倍`,
      (c) => `前半个赛季还在蓄力，${c.team} 后半程突然起飞`,
      (c) => `${c.team} 的积分曲线，在赛季下半段拐了个大弯`,
    ],
    detail: (c) => `前半程 ${c.before} 分，后半程 ${c.after} 分，多抢了 ${c.jump} 分`,
    tier: (c) => tierForCount(c.jump, { rare: 5, epic: 7, legend: 9 }),
    metric: (c) => c.jump,
  },
  {
    key: 'compare-collapse-points', icon: '📉',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumPoints(first);
      const after = sumPoints(second);
      const drop = before - after;
      if (drop < 5 || after > before / 2) return null;
      return { before, after, drop };
    },
    titles: [
      (c) => `${c.team} 后半程突然熄火`,
      (c) => `前半程攒下的积分，${c.team} 下半程快花光了`,
      (c) => `${c.team} 的势头，在后半段突然断电`,
    ],
    detail: (c) => `前半程 ${c.before} 分，后半程只剩 ${c.after} 分，掉了 ${c.drop} 分`,
    tier: (c) => tierForCount(c.drop, { rare: 5, epic: 7, legend: 9 }),
    metric: (c) => c.drop,
  },
  {
    key: 'compare-surge-goals', icon: '🔥',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumGoals(first);
      const after = sumGoals(second);
      const jump = after - before;
      if (jump < 4 || after < before * 2) return null;
      return { before, after, jump };
    },
    titles: [
      (c) => `${c.team} 后半程突然进球如麻`,
      (c) => `${c.team} 的进攻，在半程之后开了闸`,
      (c) => `从省着踢到放开了踢，${c.team} 换了副面孔`,
    ],
    detail: (c) => `前半程 ${c.before} 球，后半程 ${c.after} 球，火力几乎翻倍`,
    tier: (c) => tierForCount(c.jump, { rare: 4, epic: 6, legend: 9 }),
    metric: (c) => c.jump,
  },
  {
    key: 'compare-collapse-goals', icon: '📉',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumGoals(first);
      const after = sumGoals(second);
      const drop = before - after;
      if (drop < 4 || after > before / 2) return null;
      return { before, after, drop };
    },
    titles: [
      (c) => `${c.team} 后半程突然不会进球了`,
      (c) => `进球荒不打招呼就来了，${c.team} 下半程只进 ${c.after} 球`,
      (c) => `前半程的火力，${c.team} 后半程一点没剩下`,
    ],
    detail: (c) => `前半程 ${c.before} 球，后半程 ${c.after} 球，少进 ${c.drop} 球`,
    tier: (c) => tierForCount(c.drop, { rare: 4, epic: 6, legend: 9 }),
    metric: (c) => c.drop,
  },
  {
    key: 'compare-concede-spike', icon: '🚨',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumGoals(first, 'conceded');
      const after = sumGoals(second, 'conceded');
      const jump = after - before;
      if (jump < 4 || after < before * 2) return null;
      return { before, after, jump };
    },
    titles: [
      (c) => `${c.team} 的后防，后半程突然漏水`,
      (c) => `丢球说来就来，${c.team} 的下半程几乎场场失守`,
      (c) => `前半程还稳得住，后半程 ${c.team} 的球门成了筛子`,
    ],
    detail: (c) => `前半程丢 ${c.before} 球，后半程丢 ${c.after} 球`,
    tier: (c) => tierForCount(c.jump, { rare: 4, epic: 6, legend: 9 }),
    metric: (c) => c.jump,
  },
  {
    key: 'compare-defense-wall', icon: '🛡️',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumGoals(first, 'conceded');
      const after = sumGoals(second, 'conceded');
      const drop = before - after;
      if (drop < 4 || after > before / 2) return null;
      return { before, after, drop };
    },
    titles: [
      (c) => `${c.team} 后半程突然把门锁死了`,
      (c) => `丢球数拦腰砍断，${c.team} 的后防醒了`,
      (c) => `前松后紧：${c.team} 的下半程几乎滴水不漏`,
    ],
    detail: (c) => `前半程丢 ${c.before} 球，后半程只丢 ${c.after} 球`,
    tier: (c) => tierForCount(c.drop, { rare: 4, epic: 6, legend: 9 }),
    metric: (c) => c.drop,
  },
  {
    key: 'compare-home-strong', icon: '🏟️',
    check(profile) {
      if (profile.home.length < 3 || profile.away.length < 3) return null;
      const homeRate = sumPoints(profile.home) / profile.home.length;
      const awayRate = sumPoints(profile.away) / profile.away.length;
      const gap = Math.round((homeRate - awayRate) * 10) / 10;
      if (gap < 1.5) return null;
      return { homeRate, awayRate, gap };
    },
    titles: [
      (c) => `${c.team} 是标准的主场龙、客场虫`,
      (c) => `一回家就生龙活虎：${c.team} 的主客场判若两队`,
      (c) => `${c.team} 把分都攒在家里，出门就掉链子`,
    ],
    detail: (c) => `主场场均 ${c.homeRate.toFixed(1)} 分，客场场均 ${c.awayRate.toFixed(1)} 分`,
    tier: (c) => c.gap >= 2.2 ? 'epic' : 'rare',
    metric: (c) => c.gap,
  },
  {
    key: 'compare-away-strong', icon: '✈️',
    check(profile) {
      if (profile.home.length < 3 || profile.away.length < 3) return null;
      const homeRate = sumPoints(profile.home) / profile.home.length;
      const awayRate = sumPoints(profile.away) / profile.away.length;
      const gap = Math.round((awayRate - homeRate) * 10) / 10;
      if (gap < 1.5) return null;
      return { homeRate, awayRate, gap };
    },
    titles: [
      (c) => `${c.team} 出门比在家还猛`,
      (c) => `客场专治各种不服，${c.team} 的主场反倒拖后腿`,
      (c) => `${c.team} 的胜仗，大多是在路上拿的`,
    ],
    detail: (c) => `客场场均 ${c.awayRate.toFixed(1)} 分，主场场均 ${c.homeRate.toFixed(1)} 分`,
    tier: (c) => c.gap >= 2.2 ? 'epic' : 'rare',
    metric: (c) => c.gap,
  },
  {
    key: 'compare-card-spike', icon: '🟥',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumCards(first, profile.team);
      const after = sumCards(second, profile.team);
      const jump = after - before;
      if (jump < 4 || after < before * 2) return null;
      return { before, after, jump };
    },
    titles: [
      (c) => `${c.team} 后半程突然火气上头`,
      (c) => `牌越吃越多，${c.team} 的下半程踢出了火药味`,
      (c) => `前半程还克制，${c.team} 后半程管不住脚了`,
    ],
    detail: (c) => `前半程 ${c.before} 张牌，后半程 ${c.after} 张`,
    tier: (c) => tierForCount(c.jump, { rare: 4, epic: 6, legend: 9 }),
    metric: (c) => c.jump,
  },
  {
    key: 'compare-card-cool', icon: '😇',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = sumCards(first, profile.team);
      const after = sumCards(second, profile.team);
      const drop = before - after;
      if (before < 4 || drop < 3 || after > before / 2) return null;
      return { before, after, drop };
    },
    titles: [
      (c) => `${c.team} 后半程突然成了纪律模范`,
      (c) => `脾气说收就收，${c.team} 下半程干净多了`,
      (c) => `前半程哨声不断，后半程 ${c.team} 突然安静`,
    ],
    detail: (c) => `前半程 ${c.before} 张牌，后半程只剩 ${c.after} 张`,
    tier: (c) => tierForCount(c.drop, { rare: 3, epic: 5, legend: 8 }),
    metric: (c) => c.drop,
  },
  {
    key: 'compare-tight-games', icon: '🎬',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = meanMargin(first);
      const after = meanMargin(second);
      if (before < 2 || after > 1.2) return null;
      const diff = Math.round((before - after) * 10) / 10;
      return { before, after, diff };
    },
    titles: [
      (c) => `${c.team} 后半程突然学会了踢紧比赛`,
      (c) => `从大开大合到一分一厘，${c.team} 换了活法`,
      (c) => `前半程大起大落，后半程 ${c.team} 场场拉锯`,
    ],
    detail: (c) => `前半程场均分差 ${c.before.toFixed(1)} 球，后半程只有 ${c.after.toFixed(1)} 球`,
    tier: (c) => c.diff >= 1.6 ? 'epic' : 'rare',
    metric: (c) => c.diff,
  },
  {
    key: 'compare-blowout-games', icon: '💥',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = meanMargin(first);
      const after = meanMargin(second);
      if (before > 1.2 || after < 2) return null;
      const diff = Math.round((after - before) * 10) / 10;
      return { before, after, diff };
    },
    titles: [
      (c) => `${c.team} 下半程突然大开杀戒`,
      (c) => `从拉锯到碾压，${c.team} 只用了半个赛季`,
      (c) => `前半程还在纠缠，后半程 ${c.team} 直接拉开`,
    ],
    detail: (c) => `前半程场均分差 ${c.before.toFixed(1)} 球，后半程直接拉到 ${c.after.toFixed(1)} 球`,
    tier: (c) => c.diff >= 1.6 ? 'epic' : 'rare',
    metric: (c) => c.diff,
  },
  {
    key: 'compare-draw-spike', icon: '🤝',
    check(profile) {
      if (profile.entries.length < 6) return null;
      const { first, second } = halvesOf(profile);
      const before = first.filter((entry) => entry.outcome === 'draw').length;
      const after = second.filter((entry) => entry.outcome === 'draw').length;
      const jump = after - before;
      if (jump < 3) return null;
      return { before, after, jump };
    },
    titles: [
      (c) => `${c.team} 后半程突然爱上握手言和`,
      (c) => `平局一场接一场，${c.team} 的下半程和气生财`,
      (c) => `前半程分胜负，后半程 ${c.team} 总在收尾时握手`,
    ],
    detail: (c) => `前半程 ${c.before} 场平局，后半程 ${c.after} 场`,
    tier: (c) => tierForCount(c.jump, { rare: 3, epic: 5, legend: 8 }),
    metric: (c) => c.jump,
  },
];

function halvesOf(profile) {
  const cut = Math.floor(profile.entries.length / 2);
  return { first: profile.entries.slice(0, cut), second: profile.entries.slice(cut) };
}

function sumPoints(entries) {
  return entries.reduce((sum, entry) => sum + pointsOf(entry), 0);
}

function sumGoals(entries, side = 'goals') {
  return entries.reduce((sum, entry) => sum + (side === 'conceded' ? entry.ga : entry.gf), 0);
}

function sumCards(entries, team) {
  return entries.reduce((sum, entry) => {
    const card = cardsOf(entry, team);
    return sum + card.yellow + card.red;
  }, 0);
}

function meanMargin(entries) {
  if (entries.length === 0) return 0;
  return entries.reduce((sum, entry) => sum + Math.abs(entry.margin), 0) / entries.length;
}

// ---------- 联赛级纪录：全联赛唯一 / 某项第一 ----------

function uniqueMax(profiles, valueOf, min) {
  const rows = profiles.map((profile) => ({ profile, value: valueOf(profile) }))
    .filter((row) => Number.isFinite(row.value));
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((left, right) => right.value - left.value);
  if (sorted[0].value < min) return null;
  if (sorted[1] && sorted[1].value === sorted[0].value) return null;
  return sorted[0];
}

function uniqueMin(profiles, valueOf, max) {
  const rows = profiles.map((profile) => ({ profile, value: valueOf(profile) }))
    .filter((row) => Number.isFinite(row.value));
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((left, right) => left.value - right.value);
  if (sorted[0].value > max) return null;
  if (sorted[1] && sorted[1].value === sorted[0].value) return null;
  return sorted[0];
}

function homePoints(profile) {
  return profile.home.reduce((sum, entry) => sum + pointsOf(entry), 0);
}

function awayPoints(profile) {
  return profile.away.reduce((sum, entry) => sum + pointsOf(entry), 0);
}

function cleanSheets(profile) {
  return profile.entries.filter((entry) => entry.ga === 0).length;
}

function oneGoalWins(profile) {
  return profile.wins.filter((entry) => entry.margin === 1).length;
}

function oneGoalGames(profile) {
  return profile.entries.filter((entry) => Math.abs(entry.margin) === 1).length;
}

function bothScoreGames(profile) {
  return profile.entries.filter((entry) => entry.gf > 0 && entry.ga > 0).length;
}

function scorerSpread(profile) {
  const names = new Set();
  for (const entry of profile.entries) {
    for (const name of scorerNames(entry, profile.team)) names.add(name);
  }
  return names.size;
}

function totalCards(profile, kind) {
  return profile.entries.reduce((sum, entry) => sum + cardsOf(entry, profile.team)[kind], 0);
}

// 「全联赛唯一」必须把每支球队都算进来，不能只比样本够深的队；
// 但最终上榜的这支仍要有几场球打底，免得两场比赛就封王。
function soleDeepProfile(profiles, test, minEntries = 3) {
  const hits = profiles.filter(test);
  if (hits.length !== 1) return null;
  const profile = hits[0];
  return profile.entries.length >= minEntries ? profile : null;
}

const LEAGUE_SPECS = [
  {
    key: 'only-unbeaten', icon: '🛡️',
    check(profiles) {
      if (profiles.length < 3) return null;
      const profile = soleDeepProfile(profiles, (candidate) => candidate.losses.length === 0);
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.entries.length };
    },
    titles: [
      (c) => `${c.team} 是联赛唯一不败的球队`,
      (c) => `全联赛只剩 ${c.team} 还没输过`,
      (c) => `${c.team} 的金身，独此一家`,
    ],
    detail: (c) => `${c.metric} 场保持不败，别人都至少输过一次`,
    tier: () => 'epic',
  },
  {
    key: 'only-no-draw', icon: '🚫',
    check(profiles) {
      if (profiles.length < 4) return null;
      const profile = soleDeepProfile(profiles, (candidate) => candidate.draws.length === 0);
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.entries.length };
    },
    titles: [
      (c) => `${c.team} 是唯一没踢过平局的球队`,
      (c) => `全联赛只有 ${c.team} 场场分胜负`,
      (c) => `${c.team} 的字典里没有「平局」`,
    ],
    detail: (c) => `${c.metric} 场全部分出胜负，一次握手言和都没有`,
    tier: () => 'rare',
  },
  {
    key: 'only-one-goal-wins', icon: '🎯',
    check(profiles) {
      const profile = soleDeepProfile(
        profiles,
        (candidate) => candidate.wins.length > 0 && candidate.wins.every((entry) => entry.margin === 1)
      );
      if (!profile || profile.wins.length < 3) return null;
      return { team: profile.team, round: profile.round, metric: profile.wins.length };
    },
    titles: [
      (c) => `${c.team} 是唯一只靠一球小胜的球队`,
      (c) => `全联赛只有 ${c.team} 的胜仗场场只赢一个`,
      (c) => `赢一个球就够了，${c.team} 是全联赛的独一份`,
    ],
    detail: (c) => `${c.metric} 场胜利全部只赢 1 球，没有一场赢得轻松`,
    tier: () => 'epic',
  },
  {
    key: 'only-scored-every', icon: '🎯',
    check(profiles) {
      const profile = soleDeepProfile(profiles, (candidate) => candidate.entries.every((entry) => entry.gf > 0));
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.entries.length };
    },
    titles: [
      (c) => `${c.team} 是唯一场场进球的球队`,
      (c) => `全联赛只有 ${c.team} 从没交过白卷`,
      (c) => `每场都有进球的，只剩 ${c.team}`,
    ],
    detail: (c) => `${c.metric} 场场场破门，进攻从没断过`,
    tier: () => 'rare',
  },
  {
    key: 'only-conceded-every', icon: '🪣',
    check(profiles) {
      const profile = soleDeepProfile(profiles, (candidate) => candidate.entries.every((entry) => entry.ga > 0));
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.entries.length };
    },
    titles: [
      (c) => `${c.team} 是唯一场场丢球的球队`,
      (c) => `全联赛只有 ${c.team} 一次零封都没拿到`,
      (c) => `${c.team} 的球门，场场都失守`,
    ],
    detail: (c) => `${c.metric} 场场场丢球，零封次数至今为零`,
    tier: () => 'rare',
  },
  {
    key: 'only-conceded-two-every', icon: '🪣',
    check(profiles) {
      const profile = soleDeepProfile(profiles, (candidate) => candidate.entries.every((entry) => entry.ga >= 2));
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.entries.length };
    },
    titles: [
      (c) => `${c.team} 是唯一场场至少丢两球的球队`,
      (c) => `全联赛只有 ${c.team} 的球门每场都漏两球以上`,
      (c) => `${c.team} 的防线，每场都要送对手两球`,
    ],
    detail: (c) => `${c.metric} 场每场至少失 2 球，少丢一球都成了奢望`,
    tier: () => 'epic',
  },
  {
    key: 'only-positive-gd', icon: '📈',
    check(profiles) {
      const profile = soleDeepProfile(profiles, (candidate) => candidate.goals - candidate.conceded > 0);
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.goals - profile.conceded };
    },
    titles: [
      (c) => `${c.team} 是唯一净胜球为正的球队`,
      (c) => `全联赛的净胜球，只有 ${c.team} 是正数`,
      (c) => `${c.team} 是全联赛唯一进球多于失球的球队`,
    ],
    detail: (c) => `净胜球 +${c.metric}，其余球队全部在零或以下`,
    tier: () => 'epic',
  },
  {
    key: 'only-negative-gd', icon: '📉',
    check(profiles) {
      const profile = soleDeepProfile(profiles, (candidate) => candidate.goals - candidate.conceded < 0);
      if (!profile) return null;
      return { team: profile.team, round: profile.round, metric: profile.goals - profile.conceded };
    },
    titles: [
      (c) => `${c.team} 是唯一净胜球为负的球队`,
      (c) => `全联赛的净胜球，只有 ${c.team} 是负数`,
      (c) => `${c.team} 成了全联赛唯一的负净胜球`,
    ],
    detail: (c) => `净胜球 ${c.metric}，其余球队都至少为零`,
    tier: () => 'epic',
  },
  {
    key: 'only-beat-leader', icon: '🥇',
    check(profiles) {
      const leader = profiles.find((profile) => profile.rank === 1);
      if (!leader) return null;
      const hit = profiles.filter((profile) => {
        if (profile.team === leader.team) return false;
        return profile.entries.some((entry) => entry.opponent === leader.team && entry.outcome === 'win');
      });
      if (hit.length !== 1) return null;
      const profile = hit[0];
      return { team: profile.team, leader: leader.team, round: profile.round, metric: 1 };
    },
    titles: [
      (c) => `${c.team} 是唯一击败过榜首的球队`,
      (c) => `全联赛只有 ${c.team} 在榜首身上全取三分`,
      (c) => `${c.leader} 唯一的一败，来自 ${c.team}`,
    ],
    detail: (c) => `榜首 ${c.leader} 没被别人赢过，只栽在 ${c.team} 手里`,
    tier: () => 'epic',
  },
  {
    key: 'only-points-leader', icon: '💸',
    check(profiles) {
      const leader = profiles.find((profile) => profile.rank === 1);
      if (!leader) return null;
      const hit = profiles.filter((profile) => {
        if (profile.team === leader.team) return false;
        return profile.entries.some((entry) => entry.opponent === leader.team && pointsOf(entry) === 1);
      });
      if (hit.length !== 1) return null;
      const profile = hit[0];
      return { team: profile.team, leader: leader.team, round: profile.round, metric: 1 };
    },
    titles: [
      (c) => `${c.team} 是唯一逼平过榜首的球队`,
      (c) => `榜首的平局，只留给 ${c.team}`,
      (c) => `全联赛只有 ${c.team} 能逼得 ${c.leader} 握手言和`,
    ],
    detail: (c) => `${c.leader} 全季的平局，只出自与 ${c.team} 的交手`,
    tier: () => 'rare',
  },
  {
    key: 'leader-shut-out', icon: '🛡️',
    check(profiles) {
      const leader = profiles.find((profile) => profile.rank === 1);
      if (!leader || leader.goals === 0) return null;
      const hit = profiles.filter((profile) => {
        if (profile.team === leader.team) return false;
        const games = profile.entries.filter((entry) => entry.opponent === leader.team);
        return games.length > 0 && games.every((entry) => entry.ga === 0);
      });
      if (hit.length !== 1) return null;
      const profile = hit[0];
      const games = profile.entries.filter((entry) => entry.opponent === leader.team);
      return { team: profile.team, leader: leader.team, round: profile.round, metric: games.length, games: games.length };
    },
    titles: [
      (c) => `${c.team} 是唯一零封过榜首的球队`,
      (c) => `榜首的火力，只在 ${c.team} 面前哑火`,
      (c) => `${c.team} 把榜首防到一球未进`,
    ],
    detail: (c) => `${c.leader} 面对 ${c.team} 的 ${c.games} 场比赛，一球未进`,
    tier: () => 'epic',
  },
  {
    key: 'only-lost-bottom', icon: '🪤',
    check(profiles) {
      const bottom = profiles.find((profile) => profile.rank === profile.totalTeams);
      if (!bottom || bottom.wins.length !== 1) return null;
      const hit = profiles.filter((profile) => {
        if (profile.team === bottom.team) return false;
        return profile.entries.some((entry) => entry.opponent === bottom.team && entry.outcome === 'loss');
      });
      if (hit.length !== 1) return null;
      const profile = hit[0];
      return { team: profile.team, bottom: bottom.team, round: profile.round, metric: 1 };
    },
    titles: [
      (c) => `${c.team} 是唯一输给垫底队的球队`,
      (c) => `全联赛只有 ${c.team} 栽在垫底队手里`,
      (c) => `垫底队赢一次，就赢了 ${c.team}`,
    ],
    detail: (c) => `垫底队 ${c.bottom} 的冷门，只开给了 ${c.team}`,
    tier: () => 'rare',
  },
  {
    key: 'bottom-one-victim', icon: '🍀',
    check(profiles) {
      const bottom = profiles.find((profile) => profile.rank === profile.totalTeams);
      if (!bottom || bottom.wins.length < 2) return null;
      const victims = new Set(bottom.wins.map((entry) => entry.opponent));
      if (victims.size !== 1) return null;
      const victim = bottom.wins[0].opponent;
      return { team: bottom.team, victim, round: bottom.round, metric: bottom.wins.length };
    },
    titles: [
      (c) => `垫底队的 ${c.metric} 场胜仗，全来自 ${c.victim}`,
      (c) => `${c.team} 赢过的只有 ${c.victim}，还赢了不止一次`,
      (c) => `${c.victim} 成了垫底队唯一的提款机`,
    ],
    detail: (c) => `垫底队 ${c.team} 把 ${c.victim} 赢了 ${c.metric} 次，其余对手一场没拿下`,
    tier: () => 'epic',
  },
  {
    key: 'best-home', icon: '🏟️',
    check(profiles) {
      const row = uniqueMax(profiles, homePoints, 7);
      if (!row || row.profile.home.length < 3) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value, games: row.profile.home.length };
    },
    titles: [
      (c) => `${c.team} 的主场战绩全联赛第一`,
      (c) => `主场抢分，没人比 ${c.team} 更狠`,
      (c) => `${c.team} 把主场变成了提款机`,
    ],
    detail: (c) => `${c.games} 个主场拿到 ${c.metric} 分，全联赛最多`,
    tier: () => 'rare',
  },
  {
    key: 'best-away', icon: '✈️',
    check(profiles) {
      const row = uniqueMax(profiles, awayPoints, 6);
      if (!row || row.profile.away.length < 3) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value, games: row.profile.away.length };
    },
    titles: [
      (c) => `${c.team} 的客场战绩全联赛第一`,
      (c) => `出门在外，${c.team} 抢分最凶`,
      (c) => `客场榜头名，被 ${c.team} 占了`,
    ],
    detail: (c) => `${c.games} 个客场拿到 ${c.metric} 分，全联赛最多`,
    tier: () => 'rare',
  },
  {
    key: 'worst-home', icon: '🏚️',
    check(profiles) {
      const row = uniqueMin(profiles, homePoints, 2);
      if (!row || row.profile.home.length < 3) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value, games: row.profile.home.length };
    },
    titles: [
      (c) => `${c.team} 的主场战绩全联赛垫底`,
      (c) => `主场成了 ${c.team} 的失分黑洞`,
      (c) => `${c.team} 在家门口丢的分最多`,
    ],
    detail: (c) => `${c.games} 个主场只拿 ${c.metric} 分，全联赛最少`,
    tier: () => 'rare',
  },
  {
    key: 'worst-away', icon: '🧳',
    check(profiles) {
      const row = uniqueMin(profiles, awayPoints, 1);
      if (!row || row.profile.away.length < 3) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value, games: row.profile.away.length };
    },
    titles: [
      (c) => `${c.team} 的客场战绩全联赛垫底`,
      (c) => `${c.team} 一出远门就送分`,
      (c) => `客场榜最后一名，是 ${c.team}`,
    ],
    detail: (c) => `${c.games} 个客场只拿 ${c.metric} 分，全联赛最少`,
    tier: () => 'rare',
  },
  {
    key: 'most-clean-sheets', icon: '🧱',
    check(profiles) {
      const row = uniqueMax(profiles, cleanSheets, 2);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的零封场次全联赛最多`,
      (c) => `${c.team} 把零封做成了日常`,
      (c) => `全联赛的门，${c.team} 锁得最久`,
    ],
    detail: (c) => `已经零封 ${c.metric} 场，后防线的数据最漂亮`,
    tier: () => 'epic',
  },
  {
    key: 'most-one-goal-wins', icon: '😬',
    check(profiles) {
      const row = uniqueMax(profiles, oneGoalWins, 2);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的一球小胜全联赛最多`,
      (c) => `${c.team} 最擅长把比赛拖进一球局`,
      (c) => `赢一个球就够了，${c.team} 精通此道`,
    ],
    detail: (c) => `${c.metric} 场胜利只赢一个球，心脏最累的球队`,
    tier: () => 'rare',
  },
  {
    key: 'fewest-draws', icon: '🔚',
    check(profiles) {
      if (profiles.length < 4) return null;
      const row = uniqueMin(profiles, (profile) => profile.draws.length, 1);
      if (!row || row.value < 1 || row.profile.entries.length < 3) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 是最不爱踢平局的球队`,
      (c) => `全联赛只有 ${c.team} 几乎不踢平局`,
      (c) => `${c.team} 的比赛最不喜欢握手言和`,
    ],
    detail: (c) => `至今只有 ${c.metric} 场平局，全联赛最少`,
    tier: () => 'rare',
  },
  {
    key: 'most-scorers', icon: '👥',
    check(profiles) {
      const row = uniqueMax(profiles, scorerSpread, 4);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的进球点全联赛最分散`,
      (c) => `${c.team} 有 ${c.metric} 名不同球员进过球`,
      (c) => `全民皆兵，${c.team} 的火力点最多`,
    ],
    detail: (c) => `${c.metric} 名球员各进过球，对手根本不知道该盯谁`,
    tier: () => 'rare',
  },
  {
    key: 'most-reds', icon: '🟥',
    check(profiles) {
      const row = uniqueMax(profiles, (profile) => totalCards(profile, 'red'), 2);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的红牌数全联赛第一`,
      (c) => `${c.team} 把红牌榜顶在了头上`,
      (c) => `论吃红牌，没人比 ${c.team} 更积极`,
    ],
    detail: (c) => `已经 ${c.metric} 张红牌，全联赛最多`,
    tier: () => 'epic',
  },
  {
    key: 'most-yellows', icon: '🟨',
    check(profiles) {
      const row = uniqueMax(profiles, (profile) => totalCards(profile, 'yellow'), 8);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的黄牌数全联赛最多`,
      (c) => `${c.team} 是裁判最忙的球队`,
      (c) => `黄牌榜第一，${c.team} 的球风最硬`,
    ],
    detail: (c) => `已经 ${c.metric} 张黄牌，全联赛最多`,
    tier: () => 'rare',
  },
  {
    key: 'most-one-goal-games', icon: '🎬',
    check(profiles) {
      const row = uniqueMax(profiles, oneGoalGames, 4);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 的一球分差比赛全联赛最多`,
      (c) => `${c.team} 的比赛总把胜负拖到最后`,
      (c) => `看 ${c.team} 踢球，心脏得准备好`,
    ],
    detail: (c) => `${c.metric} 场分差只有 1 球，全联赛最多`,
    tier: () => 'rare',
  },
  {
    key: 'most-both-score-games', icon: '⚔️',
    check(profiles) {
      const row = uniqueMax(profiles, bothScoreGames, 3);
      if (!row) return null;
      return { team: row.profile.team, round: row.profile.round, metric: row.value };
    },
    titles: [
      (c) => `${c.team} 参与的对攻战全联赛最多`,
      (c) => `${c.team} 的比赛最常出现双方破门`,
      (c) => `你方进完我方进，${c.team} 的比赛最热闹`,
    ],
    detail: (c) => `${c.metric} 场双方都有进球，全联赛最多`,
    tier: () => 'rare',
  },
];

// ---------- 交锋纪录 ----------

function h2hPairContext(teamA, teamB, meetings, rankMap, totalTeams) {
  const entriesA = meetings.map((match) => makeEntry(match, teamA, rankMap));
  const entriesB = meetings.map((match) => makeEntry(match, teamB, rankMap));
  return {
    teamA,
    teamB,
    meetings,
    entriesA,
    entriesB,
    rankA: rankMap.get(teamA) ?? null,
    rankB: rankMap.get(teamB) ?? null,
    totalTeams,
    round: roundOf(meetings[meetings.length - 1]),
  };
}

const H2H_SPECS = [
  {
    key: 'all-draws', icon: '🤝',
    check(pair) {
      if (pair.meetings.length < 3 || pair.entriesA.some((entry) => entry.outcome !== 'draw')) return null;
      return {};
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 交手场场踢平`,
      (c) => `谁也赢不了谁：${c.teamA} vs ${c.teamB} 全平`,
      (c) => `这对组合的每次碰面都以平局收场`,
    ],
    detail: (c) => `${c.meetings.length} 次交手全是平局，握手言和成了固定节目`,
    tier: () => 'rare',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'both-score-every', icon: '⚔️',
    check(pair) {
      if (pair.meetings.length < 3 || pair.entriesA.some((entry) => entry.gf === 0 || entry.ga === 0)) return null;
      return {};
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 每次碰面双方都进球`,
      (c) => `这对组合从不交白卷`,
      (c) => `你进我也进，${c.teamA} vs ${c.teamB} 场场对攻`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，双方场场都有进球`,
    tier: () => 'rare',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'one-goal-every', icon: '🎬',
    check(pair) {
      if (pair.meetings.length < 3 || pair.entriesA.some((entry) => Math.abs(entry.margin) !== 1)) return null;
      return {};
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的每场交手都只差一球`,
      (c) => `这对组合的比赛从不留余量`,
      (c) => `一球定胜负，是 ${c.teamA} vs ${c.teamB} 的固定剧本`,
    ],
    detail: (c) => `${c.meetings.length} 次交手全部分差 1 球，谁都没赢得轻松`,
    tier: () => 'rare',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'one-side-scoreless', icon: '🚫',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      const goalsA = pair.entriesA.reduce((sum, entry) => sum + entry.gf, 0);
      const goalsB = pair.entriesB.reduce((sum, entry) => sum + entry.gf, 0);
      if (goalsA === 0 && goalsB > 0) return { victim: pair.teamA, winner: pair.teamB };
      if (goalsB === 0 && goalsA > 0) return { victim: pair.teamB, winner: pair.teamA };
      return null;
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的交手，${c.victim} 一球未进`,
      (c) => `${c.victim} 面对 ${c.winner} 还没开张`,
      (c) => `${c.winner} 把 ${c.victim} 的球门封了 ${c.meetings.length} 场`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，${c.victim} 的进球数始终是 0`,
    tier: () => 'epic',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'aggregate-gap', icon: '💥',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      const goalsA = pair.entriesA.reduce((sum, entry) => sum + entry.gf, 0);
      const goalsB = pair.entriesB.reduce((sum, entry) => sum + entry.gf, 0);
      const gap = Math.abs(goalsA - goalsB);
      if (gap < 5) return null;
      return goalsA > goalsB
        ? { winner: pair.teamA, loser: pair.teamB, gf: goalsA, ga: goalsB, gap }
        : { winner: pair.teamB, loser: pair.teamA, gf: goalsB, ga: goalsA, gap };
    },
    titles: [
      (c) => `${c.winner} 对 ${c.loser} 的总比分是 ${c.gf}:${c.ga}`,
      (c) => `交手 ${c.meetings.length} 场，${c.winner} 净胜 ${c.gap} 球`,
      (c) => `${c.winner} 把这对决打成了单方面碾压`,
    ],
    detail: (c) => `${c.meetings.length} 场交手里合计 ${c.gf}:${c.ga}，净差距已经拉到 ${c.gap} 球`,
    tier: () => 'epic',
    metric: (c) => c.gap,
  },
  {
    key: 'aggregate-goalfest', icon: '🎪',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      const goalsA = pair.entriesA.reduce((sum, entry) => sum + entry.gf, 0);
      const goalsB = pair.entriesB.reduce((sum, entry) => sum + entry.gf, 0);
      const total = goalsA + goalsB;
      if (total < 12) return null;
      return { total, goalsA, goalsB };
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的交手已经踢出 ${c.total} 个进球`,
      (c) => `每次碰面都停不下来：两队合计 ${c.total} 球`,
      (c) => `这对组合的比分加起来能绕记分牌一圈`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，${c.teamA} 进 ${c.goalsA} 球、${c.teamB} 进 ${c.goalsB} 球`,
    tier: () => 'epic',
    metric: (c) => c.total,
  },
  {
    key: 'home-never-win', icon: '🏠',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      if (pair.entriesA.every((entry) => entry.outcome === 'draw')) return null;
      const homeWins = pair.meetings.filter((match) => {
        const homeGoals = num(match.homeGoals);
        const awayGoals = num(match.awayGoals);
        return homeGoals > awayGoals;
      });
      return homeWins.length === 0 ? {} : null;
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的对决里，主队还没赢过`,
      (c) => `谁坐镇主场谁吃亏：${c.teamA} vs ${c.teamB} 主队全不胜`,
      (c) => `主场优势在这对组合身上完全失效`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，主队一场没赢`,
    tier: () => 'rare',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'away-never-win', icon: '🧳',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      if (pair.entriesA.every((entry) => entry.outcome === 'draw')) return null;
      const awayWins = pair.meetings.filter((match) => {
        const homeGoals = num(match.homeGoals);
        const awayGoals = num(match.awayGoals);
        return awayGoals > homeGoals;
      });
      return awayWins.length === 0 ? {} : null;
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的对决里，客队还没赢过`,
      (c) => `出门的那一方总是吃亏：${c.teamA} vs ${c.teamB}`,
      (c) => `这对组合的客队，至今没带走一场胜利`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，客队一场没赢`,
    tier: () => 'rare',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'underdog-unbeaten', icon: '🦸',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      if (!Number.isFinite(pair.rankA) || !Number.isFinite(pair.rankB) || pair.rankA === pair.rankB) return null;
      const favIsA = pair.rankA < pair.rankB;
      const favourite = favIsA ? pair.teamA : pair.teamB;
      const underdog = favIsA ? pair.teamB : pair.teamA;
      const dogEntries = favIsA ? pair.entriesB : pair.entriesA;
      if (dogEntries.some((entry) => entry.outcome === 'loss')) return null;
      return { favourite, underdog };
    },
    titles: [
      (c) => `排名更低的 ${c.underdog} 对 ${c.favourite} 保持不败`,
      (c) => `${c.underdog} 是 ${c.favourite} 怎么都跨不过去的坎`,
      (c) => `低排位不等于软柿子，${c.underdog} 对 ${c.favourite} 没输过`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，${c.underdog} 一场没输`,
    tier: () => 'epic',
    metric: (c) => c.meetings.length,
  },
  {
    key: 'same-margin', icon: '📐',
    check(pair) {
      if (pair.meetings.length < 3) return null;
      const margins = pair.entriesA.map((entry) => Math.abs(entry.margin));
      if (new Set(margins).size !== 1) return null;
      if (margins[0] === 0 || margins[0] === 1) return null;
      return { margin: margins[0] };
    },
    titles: [
      (c) => `${c.teamA} 与 ${c.teamB} 的每场交手都差 ${c.margin} 球`,
      (c) => `这对组合的比赛，分差像被钉死了一样`,
      (c) => `不是 ${c.margin} 球分差，就不叫 ${c.teamA} vs ${c.teamB}`,
    ],
    detail: (c) => `${c.meetings.length} 次交手，分差清一色 ${c.margin} 球`,
    tier: () => 'rare',
    metric: (c) => c.margin,
  },
];

// ---------- 球员纪录 ----------

function playerRows(profile) {
  const rows = new Map();
  for (const entry of profile.entries) {
    const scorers = entryList(entry.match, profile.team, 'Scorers')
      .map((item) => ({ name: nameOf(item?.name), count: num(item?.count) }))
      .filter((item) => item.name && item.count > 0);
    for (const scorer of scorers) {
      let row = rows.get(scorer.name);
      if (!row) {
        row = {
          name: scorer.name,
          goals: 0,
          assists: 0,
          scoringMatches: 0,
          lossGoals: 0,
          opponents: new Set(),
          opponentRanks: new Set(),
          assistOpponents: new Set(),
          matchGoals: new Map(),
          hatMatches: 0,
        };
        rows.set(scorer.name, row);
      }
      row.goals += scorer.count;
      row.opponents.add(entry.opponent);
      if (Number.isFinite(entry.opponentRank)) row.opponentRanks.add(entry.opponentRank);
      if (entry.outcome === 'loss') row.lossGoals += scorer.count;
      const matchKey = entry.match.matchNumber;
      row.matchGoals.set(matchKey, (row.matchGoals.get(matchKey) ?? 0) + scorer.count);
    }
    for (const assist of entryList(entry.match, profile.team, 'Assists')) {
      const name = nameOf(assist?.name);
      if (!name) continue;
      let row = rows.get(name);
      if (!row) {
        row = {
          name,
          goals: 0,
          assists: 0,
          scoringMatches: 0,
          lossGoals: 0,
          opponents: new Set(),
          opponentRanks: new Set(),
          assistOpponents: new Set(),
          matchGoals: new Map(),
          hatMatches: 0,
        };
        rows.set(name, row);
      }
      row.assists += num(assist?.count);
      row.assistOpponents.add(entry.opponent);
      if (Number.isFinite(entry.opponentRank)) row.opponentRanks.add(entry.opponentRank);
    }
  }
  for (const row of rows.values()) {
    row.scoringMatches = [...row.matchGoals.values()].filter((goals) => goals > 0).length;
    row.hatMatches = [...row.matchGoals.values()].filter((goals) => goals >= 3).length;
  }
  return [...rows.values()];
}

const PLAYER_SPECS = [
  {
    key: 'multi-hattrick', icon: '🎩',
    check(profile, row) {
      return row.hatMatches >= 2 ? {} : null;
    },
    titles: [
      (c) => `${c.name} 已经 ${c.hatMatches} 次单场打进 3 球以上`,
      (c) => `${c.name} 把帽子戏法踢成了家常便饭`,
      (c) => `别人偶尔戴帽，${c.name} 已经戴出了收藏`,
    ],
    detail: (c) => `${c.hatMatches} 次戴帽，全联赛最会抢戏的射手之一`,
    tier: () => 'epic',
    metric: (c) => c.hatMatches,
  },
  {
    key: 'sweep-opponents', icon: '🗺️',
    check(profile, row) {
      return row.opponents.size >= 4 && row.opponents.size === profile.opponents.size ? {} : null;
    },
    titles: [
      (c) => `${c.name} 攻破过所有交手过的对手球门`,
      (c) => `${c.name} 通杀了 ${c.team} 遇到的全部对手`,
      (c) => `没有 ${c.name} 没进过球的对手`,
    ],
    detail: (c) => `${c.opponents.size} 个不同对手，全部被 ${c.name} 进过球`,
    tier: () => 'epic',
    metric: (c) => c.opponents.size,
  },
  {
    key: 'assist-sweep', icon: '🎁',
    check(profile, row) {
      return row.assistOpponents.size >= 4 && row.assistOpponents.size === profile.opponents.size ? {} : null;
    },
    titles: [
      (c) => `${c.name} 给每个交手过的对手都送过助攻`,
      (c) => `${c.name} 的传球打通了整条对手名单`,
      (c) => `面对谁都能喂饼：${c.name}`,
    ],
    detail: (c) => `${c.assistOpponents.size} 个不同对手都收到过 ${c.name} 的助攻`,
    tier: () => 'epic',
    metric: (c) => c.assistOpponents.size,
  },
  {
    key: 'loss-scorer', icon: '😤',
    check(profile, row) {
      return row.lossGoals >= 4 ? {} : null;
    },
    titles: [
      (c) => `${c.name} 在败仗里已经打进 ${c.lossGoals} 球`,
      (c) => `${c.name} 的进球总赶上球队输球`,
      (c) => `空砍群群主：${c.name}`,
    ],
    detail: (c) => `${c.team} 输球的比赛里，${c.name} 一个人进了 ${c.lossGoals} 球`,
    tier: () => 'rare',
    metric: (c) => c.lossGoals,
  },
  {
    key: 'half-team', icon: '👤',
    check(profile, row) {
      if (profile.goals < 6 || row.goals < 6) return null;
      return row.goals / profile.goals >= 0.5 ? {} : null;
    },
    titles: [
      (c) => `${c.name} 一个人的进球占了 ${c.team} 全队的 ${c.share}%`,
      (c) => `${c.team} 的火力有一半来自 ${c.name}`,
      (c) => `防住 ${c.name}，就防住了 ${c.team} 的一半`,
    ],
    detail: (c) => `全队 ${c.goals} 球，${c.name} 独占 ${c.rowGoals} 球`,
    tier: () => 'rare',
    metric: (c) => c.rowGoals,
  },
  {
    key: 'top-bottom-scorer', icon: '🪜',
    check(profile, row) {
      if (!row.opponentRanks.has(1) && ![...row.opponentRanks].some((rank) => rank <= profile.top3End)) return null;
      const hitTop = [...row.opponentRanks].some((rank) => rank <= profile.top3End);
      const hitBottom = [...row.opponentRanks].some((rank) => rank >= profile.bottom3Start);
      return hitTop && hitBottom ? {} : null;
    },
    titles: [
      (c) => `${c.name} 对强队和弱队都进过球`,
      (c) => `从榜首到垫底，${c.name} 一个都没放过`,
      (c) => `${c.name} 的进球分布横跨整个积分榜`,
    ],
    detail: (c) => `前三和后三的球门，都被 ${c.name} 攻破过`,
    tier: () => 'rare',
    metric: (c) => c.goals,
  },
  {
    key: 'many-scoring-matches', icon: '📅',
    check(profile, row) {
      return row.scoringMatches >= 5 ? {} : null;
    },
    titles: [
      (c) => `${c.name} 已经在 ${c.scoringMatches} 场不同比赛里进球`,
      (c) => `${c.name} 的进球场次还在往上加`,
      (c) => `隔三差五就破门：${c.name}`,
    ],
    detail: (c) => `${c.scoringMatches} 场破门，全季进球分布最广的球员之一`,
    tier: () => 'rare',
    metric: (c) => c.scoringMatches,
  },
  {
    key: 'most-opponents', icon: '📚',
    check(profile, row) {
      return row.opponents.size >= 5 ? {} : null;
    },
    titles: [
      (c) => `${c.name} 已经攻破 ${c.opponents.size} 支不同球队的球门`,
      (c) => `${c.name} 的对手收藏册越来越厚`,
      (c) => `${c.name} 换着对手进球`,
    ],
    detail: (c) => `${c.opponents.size} 支不同球队，都在 ${c.name} 这里丢过球`,
    tier: () => 'rare',
    metric: (c) => c.opponents.size,
  },
];

// ---------- 汇总 ----------

const EXPLICIT_SPECS = [...TEAM_SPECS, ...LEAGUE_SPECS, ...H2H_SPECS, ...PLAYER_SPECS];

export const RECORD_CATALOG_SIZE =
  (ZONE_KINDS.length + 2) * ZONE_DEFS.length * 3 +
  EXPLICIT_SPECS.reduce((sum, spec) => sum + (Array.isArray(spec.titles) ? spec.titles.length : 0), 0);

export function collectRecordItems({ config, played } = {}) {
  const list = playedMatches(played);
  // 纪录要有一点赛季纵深才成立：太早的阶段全是样本噪声，也容易把战报挤出首页。
  if (list.length < 8) return [];
  const teams = teamsOf(config);
  if (teams.length < 2) return [];

  const board = rankTeams(config, list);
  const rankMap = new Map(board.map((row) => [row.team, row.rank]));
  const allProfiles = teams
    .map((team) => makeProfile(team, matchesOfTeam(list, team), rankMap, teams.length))
    .filter((profile) => profile.entries.length >= 1);
  const profiles = allProfiles.filter((profile) => profile.entries.length >= 2);
  if (profiles.length < 2) return [];

  const teamItems = [];
  for (const profile of profiles) {
    const facts = [...zoneRecordFacts(profile)];

    for (const spec of TEAM_SPECS) {
      const extra = spec.check(profile);
      if (!extra) continue;
      const id = `record-${spec.key}:${profile.team}`;
      facts.push(makeRecord(spec, { ...profile, ...extra, round: profile.round }, id, [profile.team]));
    }

    // 「只输给谁 / 只赢过谁」是玩家一眼就会心一笑的招牌纪录，保证不缺席；
    // 剩下的名额再按层级挑，避免一支队霸占整个版面。
    const signature = facts.filter((entry) => entry.id.startsWith('record-only-')).slice(0, 2);
    const others = pickTop(
      facts.filter((entry) => !entry.id.startsWith('record-only-')),
      3 - signature.length
    );
    teamItems.push(...signature, ...others);
  }

  const leagueItems = [];
  for (const spec of LEAGUE_SPECS) {
    const extra = spec.check(allProfiles);
    if (!extra) continue;
    const id = `record-${spec.key}:${extra.team}`;
    leagueItems.push(makeRecord(spec, { ...extra, round: extra.round }, id, [extra.team]));
  }

  const h2hItems = [];
  for (let a = 0; a < teams.length; a += 1) {
    for (let b = a + 1; b < teams.length; b += 1) {
      const meetings = list.filter((match) =>
        (match.homeTeam === teams[a] && match.awayTeam === teams[b]) ||
        (match.homeTeam === teams[b] && match.awayTeam === teams[a])
      );
      if (meetings.length < 3) continue;
      const pair = h2hPairContext(teams[a], teams[b], meetings, rankMap, teams.length);
      for (const spec of H2H_SPECS) {
        const extra = spec.check(pair);
        if (!extra) continue;
        const context = { ...pair, ...extra, round: pair.round };
        const id = `record-h2h-${spec.key}:${teams[a]}:${teams[b]}`;
        h2hItems.push(makeRecord(spec, context, id, [teams[a], teams[b]]));
      }
    }
  }

  const playerItems = [];
  for (const profile of profiles) {
    for (const row of playerRows(profile)) {
      for (const spec of PLAYER_SPECS) {
        if (!spec.check(profile, row)) continue;
        const context = {
          ...profile,
          ...row,
          team: profile.team,
          rowGoals: row.goals,
          share: Math.round((row.goals / Math.max(1, profile.goals)) * 100),
          round: profile.round,
        };
        const id = `record-player-${spec.key}:${profile.team}:${row.name}`;
        playerItems.push(makeRecord(spec, context, id, [profile.team]));
      }
    }
  }

  return [
    ...teamItems,
    ...pickTop(leagueItems, 3),
    ...pickTop(h2hItems, 2),
    ...pickTop(playerItems, 2),
  ];
}
