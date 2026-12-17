// 赛前情报：把两队近期的战绩、势头、状态球员整理成一份赛前简报。
// 纯逻辑，无 DOM 依赖，方便测试与复用。

import { computeTeamForm, summarizeForm } from './form.js';

const FORM_WINDOW = 5;
const PLAYER_WINDOW = 3;
const MAX_PLAYERS = 3;
const MAX_NOTES = 5;

function normalizeName(value) {
  return String(value ?? '').trim();
}

function toCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function hashText(value) {
  const text = String(value ?? '');
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

// 同一场比赛、同一条件永远拿到同一句话，换一场比赛就换一批措辞。
function choose(pool, seed) {
  return pool[hashText(seed) % pool.length];
}

function priorTeamMatches(matches, team, targetMatch) {
  const limit = Number(targetMatch?.matchNumber);
  return (Array.isArray(matches) ? matches : [])
    .filter((match) => match?.isPlayed && (match.homeTeam === team || match.awayTeam === team))
    .filter((match) => !Number.isFinite(limit) || Number(match.matchNumber) < limit)
    .sort((left, right) => Number(left.matchNumber ?? 0) - Number(right.matchNumber ?? 0));
}

function trailingStreak(items, predicate) {
  let count = 0;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (!predicate(items[index])) break;
    count += 1;
  }
  return count;
}

function trendOf(record, form) {
  if (!form.length) return { key: 'unknown', label: '暂无数据' };
  const perGame = record.points / form.length;
  if (perGame >= 2.5) return { key: 'hot', label: '状态火热' };
  if (perGame >= 1.9) return { key: 'warm', label: '状态上扬' };
  if (perGame >= 1.1) return { key: 'steady', label: '状态平稳' };
  if (perGame >= 0.5) return { key: 'cold', label: '状态低迷' };
  return { key: 'ice', label: '深陷低谷' };
}

function headlineStreak(form) {
  const wins = trailingStreak(form, (item) => item.result === '胜');
  const losses = trailingStreak(form, (item) => item.result === '负');
  const unbeaten = trailingStreak(form, (item) => item.result !== '负');
  const winless = trailingStreak(form, (item) => item.result !== '胜');
  const draws = trailingStreak(form, (item) => item.result === '平');
  if (wins >= 2) return { key: 'win', count: wins, text: `${wins} 连胜` };
  if (losses >= 2) return { key: 'loss', count: losses, text: `${losses} 连败` };
  if (unbeaten >= 3) return { key: 'unbeaten', count: unbeaten, text: `连续 ${unbeaten} 场不败` };
  if (winless >= 3) return { key: 'winless', count: winless, text: `连续 ${winless} 场不胜` };
  if (draws >= 2) return { key: 'draw', count: draws, text: `${draws} 连平` };
  return null;
}

function venueRecord(prior, team, side) {
  const record = { played: 0, wins: 0, draws: 0, losses: 0 };
  for (const match of prior) {
    const own = side === 'home' ? match.homeTeam : match.awayTeam;
    if (own !== team) continue;
    record.played += 1;
    const isHome = match.homeTeam === team;
    const forGoals = isHome ? Number(match.homeGoals ?? 0) : Number(match.awayGoals ?? 0);
    const againstGoals = isHome ? Number(match.awayGoals ?? 0) : Number(match.homeGoals ?? 0);
    if (forGoals > againstGoals) record.wins += 1;
    else if (forGoals < againstGoals) record.losses += 1;
    else record.draws += 1;
  }
  return record;
}

function buildSnapshot(team, prior, side) {
  const form = computeTeamForm(prior, team, FORM_WINDOW);
  const record = summarizeForm(form);
  let goalsFor = 0;
  let goalsAgainst = 0;
  let cleanSheets = 0;
  let blanks = 0;
  for (const item of form) {
    goalsFor += Number(item.forGoals ?? 0);
    goalsAgainst += Number(item.againstGoals ?? 0);
    if (item.againstGoals === 0) cleanSheets += 1;
    if (item.forGoals === 0) blanks += 1;
  }
  return {
    team,
    side,
    form,
    record,
    goalsFor,
    goalsAgainst,
    cleanSheets,
    blanks,
    scoringStreak: trailingStreak(form, (item) => item.forGoals > 0),
    concedingStreak: trailingStreak(form, (item) => item.againstGoals > 0),
    streak: headlineStreak(form),
    trend: trendOf(record, form),
    venue: venueRecord(prior, team, side),
  };
}

function entriesOf(source) {
  return Array.isArray(source) ? source : [];
}

function teamSide(match, team) {
  const isHome = match.homeTeam === team;
  return {
    scorers: entriesOf(isHome ? match.homeScorers : match.awayScorers),
    assists: entriesOf(isHome ? match.homeAssists : match.awayAssists),
  };
}

function playerNote(player) {
  const { name, team, sample, goalStreak, goals, assists, mvps } = player;
  const seed = `${team}:${name}`;
  const recent = `近 ${sample} 场`;
  if (goalStreak >= 2) {
    return choose([
      `${name} 已经连续 ${goalStreak} 场破门，是${team}最稳定的得分点。`,
      `${name} 的进球账户连开 ${goalStreak} 场，门前手感正烫。`,
      `${name} ${recent}每场都有进球，锋线状态拉满。`,
    ], `${seed}:goal-streak`);
  }
  if (mvps >= 2) {
    return choose([
      `${name} ${recent} ${mvps} 次当选全场最佳，状态独一档。`,
      `${mvps} 次全场最佳加身，${name} 正处在个人状态的巅峰。`,
      `说到状态，${team} 的 ${name} ${recent} ${mvps} 次拿到 MVP，风头正劲。`,
    ], `${seed}:mvp`);
  }
  if (goals >= 2) {
    return choose([
      `${name} ${recent}打入 ${goals} 球，是${team}最锋利的矛。`,
      `${team} 的火力集中在 ${name} 身上，${recent} ${goals} 球就是证明。`,
      `${name} ${recent}斩获 ${goals} 球，门前嗅觉相当敏锐。`,
    ], `${seed}:goals`);
  }
  if (assists >= 2) {
    return choose([
      `${name} ${recent}送出 ${assists} 次助攻，是${team}攻势的发动机。`,
      `${team} 的进攻由 ${name} 串联，${recent} ${assists} 次助攻说明了一切。`,
      `${name} ${recent}用 ${assists} 次助攻喂饱了锋线，组织状态在线。`,
    ], `${seed}:assists`);
  }
  if (goals >= 1 && assists >= 1) {
    return choose([
      `${name} ${recent}贡献 ${goals} 球 ${assists} 助，直接参与了${team}的大部分进攻。`,
      `${goals} 球 ${assists} 助，${name} ${recent}的数据单足够亮眼。`,
      `${name} 既能进球也能做球，${recent} ${goals} 球 ${assists} 助的表现可圈可点。`,
    ], `${seed}:both`);
  }
  return choose([
    `${name} ${recent}持续参与进球，是${team}前场不可忽视的一环。`,
    `${name} ${recent}有进球或助攻入账，状态保持得不错。`,
    `在${team}的进攻体系里，${name} ${recent}的表现值得留意。`,
  ], `${seed}:general`);
}

function collectInFormPlayers(prior, team) {
  const window = prior.slice(-PLAYER_WINDOW);
  const sample = window.length;
  if (!sample) return [];

  const stats = new Map();
  const ensure = (name) => {
    let entry = stats.get(name);
    if (!entry) {
      entry = { name, team, goals: 0, assists: 0, mvps: 0 };
      stats.set(name, entry);
    }
    return entry;
  };

  for (const match of window) {
    const sides = teamSide(match, team);
    for (const item of sides.scorers) {
      const name = normalizeName(item?.name);
      const count = toCount(item?.count);
      if (name && count > 0) ensure(name).goals += count;
    }
    for (const item of sides.assists) {
      const name = normalizeName(item?.name);
      const count = toCount(item?.count);
      if (name && count > 0) ensure(name).assists += count;
    }
    const mvpName = normalizeName(match.mvp?.name);
    if (mvpName && normalizeName(match.mvp?.team) === team) ensure(mvpName).mvps += 1;
  }

  const scoredIn = (match, name) => teamSide(match, team).scorers
    .some((item) => normalizeName(item?.name) === name && toCount(item?.count) > 0);

  return [...stats.values()]
    .map((entry) => ({ ...entry, sample, goalStreak: trailingStreak(window, (match) => scoredIn(match, entry.name)) }))
    .map((entry) => ({
      ...entry,
      score: entry.goals * 3 + entry.assists + entry.mvps * 2,
      note: playerNote(entry),
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score ||
      right.goals - left.goals ||
      left.name.localeCompare(right.name, 'zh-Hans-CN'))
    .slice(0, MAX_PLAYERS);
}

function streakNote(side, seed) {
  const { team, streak } = side;
  if (!streak) return null;
  const { count } = streak;
  if (streak.key === 'win') {
    return { icon: 'sparkle', tone: 'hot', text: choose([
      `${team} 正带着 ${count} 连胜的势头而来，士气正盛。`,
      `已经拿下 ${count} 连胜的 ${team}，全队都处在最佳节奏里。`,
      `${count} 连胜在手，${team} 是目前状态最火热的一方。`,
    ], seed), teams: [team] };
  }
  if (streak.key === 'unbeaten') {
    return { icon: 'shield', tone: 'hot', text: choose([
      `${team} 已连续 ${count} 场保持不败，攻防两端都相当稳定。`,
      `连续 ${count} 场不败，${team} 显然不想在这个节点停下。`,
      `${team} 近 ${count} 场未尝败绩，底气十足。`,
    ], seed), teams: [team] };
  }
  if (streak.key === 'loss') {
    return { icon: 'warning', tone: 'cold', text: choose([
      `${team} 正遭遇 ${count} 连败，全队急需一场胜利止血。`,
      `${count} 连败压在 ${team} 身上，这场比赛的分量不言而喻。`,
      `${team} 已经连输 ${count} 场，状态跌入低谷。`,
    ], seed), teams: [team] };
  }
  if (streak.key === 'winless') {
    return { icon: 'warning', tone: 'cold', text: choose([
      `${team} 已经连续 ${count} 场不胜，迫切需要一场胜利扭转势头。`,
      `连续 ${count} 场不胜的 ${team}，正处在信心最脆弱的时刻。`,
      `${team} 近 ${count} 场一胜难求，压力正在累积。`,
    ], seed), teams: [team] };
  }
  if (streak.key === 'draw') {
    return { icon: 'info', tone: 'info', text: choose([
      `${team} 连续 ${count} 场与对手握手言和，比赛始终差一口气。`,
      `${count} 连平让 ${team} 的排名原地踏步，这场他们想要更多。`,
      `连续 ${count} 场平局，${team} 正等着一个突破口。`,
    ], seed), teams: [team] };
  }
  return null;
}

function quirkNote(side, seed) {
  const { team, form, blanks, concedingStreak, scoringStreak, cleanSheets } = side;
  if (form.length < 2) return null;
  if (blanks >= 2) {
    return { icon: 'warning', tone: 'cold', text: choose([
      `${team} 连续 ${blanks} 场未能破门，锋线的终结能力正在被质疑。`,
      `${blanks} 场颗粒无收，${team} 的进攻端急需找回准星。`,
      `${team} 已经连续 ${blanks} 场交白卷，前场的耐心正在被消耗。`,
    ], `${seed}:blank`), teams: [team] };
  }
  if (concedingStreak >= 3) {
    return { icon: 'shield', tone: 'cold', text: choose([
      `${team} 连续 ${concedingStreak} 场都有失球，防线的稳定性要打个问号。`,
      `${team} 近 ${concedingStreak} 场场场丢球，后防正在经受考验。`,
      `连续 ${concedingStreak} 场失球，${team} 的防线还没找到答案。`,
    ], `${seed}:conceding`), teams: [team] };
  }
  if (scoringStreak >= 3) {
    return { icon: 'ball', tone: 'hot', text: choose([
      `${team} 已经连续 ${scoringStreak} 场取得进球，进攻端始终有回应。`,
      `${scoringStreak} 场连续破门，${team} 的火力没有断档。`,
      `${team} 近 ${scoringStreak} 场场场进球，前场状态在线。`,
    ], `${seed}:scoring`), teams: [team] };
  }
  if (cleanSheets >= 3) {
    return { icon: 'shield', tone: 'hot', text: choose([
      `${team} 近 ${form.length} 场完成 ${cleanSheets} 场零封，防线状态相当扎实。`,
      `${cleanSheets} 场零封是 ${team} 近期最硬的底气。`,
      `${team} 最近 ${cleanSheets} 次让对手无功而返，防守端值得信赖。`,
    ], `${seed}:clean-sheet`), teams: [team] };
  }
  return null;
}

function trendNote(home, away, seed) {
  if (home.form.length < 3 || away.form.length < 3) return null;
  const hot = ['hot', 'warm'];
  const cold = ['cold', 'ice'];
  const sample = Math.min(home.form.length, away.form.length);
  const homeHot = hot.includes(home.trend.key);
  const awayHot = hot.includes(away.trend.key);
  const homeCold = cold.includes(home.trend.key);
  const awayCold = cold.includes(away.trend.key);
  const both = [home.team, away.team];

  if (homeHot && awayHot) {
    return { icon: 'sparkle', tone: 'hot', text: choose([
      `双方近 ${sample} 场分别拿到 ${home.record.points} 分和 ${away.record.points} 分，这是一场状态与状态的对撞。`,
      `两队来势都不弱：${home.team} 近 ${sample} 场 ${home.record.points} 分，${away.team} ${away.record.points} 分，谁都不想先熄火。`,
      `这不是一场普通的碰面，${home.team} 和 ${away.team} 都带着不错的状态而来，近 ${sample} 场积分分别是 ${home.record.points} 和 ${away.record.points}。`,
    ], `${seed}:trend-hot`), teams: both };
  }
  if ((homeHot && awayCold) || (homeCold && awayHot)) {
    const strong = homeHot ? home : away;
    const weak = homeHot ? away : home;
    return { icon: 'chart', tone: 'info', text: choose([
      `${strong.team} 近 ${sample} 场豪取 ${strong.record.points} 分，而 ${weak.team} 只有 ${weak.record.points} 分，势头高下立判。`,
      `一边是 ${strong.team} 的 ${strong.record.points} 分，一边是 ${weak.team} 的 ${weak.record.points} 分，状态天平已经倾斜。`,
      `${strong.team} 正在状态高点，${weak.team} 则还在寻找节奏，近 ${sample} 场的积分差距说明了问题。`,
    ], `${seed}:trend-contrast`), teams: [strong.team, weak.team] };
  }
  if (homeCold && awayCold) {
    return { icon: 'warning', tone: 'cold', text: choose([
      '两队近期都不在最佳状态，这场比赛更像是一场互相寻找感觉的较量。',
      `${home.team} 和 ${away.team} 都在低谷里打转，谁能先走出来，谁就能占得先机。`,
      `状态低迷是双方共同的难题，这场碰面也许正是触底反弹的开始。`,
    ], `${seed}:trend-cold`), teams: both };
  }
  return null;
}

function goalsNote(home, away, seed) {
  const sample = Math.min(home.form.length, away.form.length);
  if (sample < 3) return null;
  const diff = Math.abs(home.goalsFor - away.goalsFor);
  if (diff < 4) return null;
  const strong = home.goalsFor > away.goalsFor ? home : away;
  const weak = strong === home ? away : home;
  return { icon: 'ball', tone: 'hot', text: choose([
    `${strong.team} 近 ${sample} 场打进 ${strong.goalsFor} 球，火力压过 ${weak.team} 的 ${weak.goalsFor} 球。`,
    `进攻端差距明显：${strong.team} 近 ${sample} 场 ${strong.goalsFor} 球，${weak.team} 只有 ${weak.goalsFor} 球。`,
    `${strong.team} 近 ${sample} 场轰下 ${strong.goalsFor} 球，比 ${weak.team} 多出 ${diff} 球。`,
  ], `${seed}:goals`), teams: [strong.team, weak.team] };
}

function venueNote(side, seed) {
  const { team, venue, side: venueSide } = side;
  if (venue.played < 3) return null;
  const spot = venueSide === 'home' ? '主场' : '客场';
  const line = `${venue.wins} 胜 ${venue.draws} 平 ${venue.losses} 负`;
  const pool = venueSide === 'home'
    ? [
        `${team} 本赛季${spot} ${line}，主场是他们的底气所在。`,
        `坐镇主场，${team} 目前交出 ${line}的成绩单。`,
        `${team} 的${spot}战绩为 ${line}，这块场地对他们格外友好。`,
      ]
    : [
        `${team} 本赛季${spot} ${line}，客场之旅并不好走。`,
        `作客挑战，${team} 此前的${spot}成绩是 ${line}。`,
        `${team} 离开主场后的战绩是 ${line}。`,
      ];
  return { icon: 'flag', tone: 'info', text: choose(pool, `${seed}:venue`), teams: [team] };
}

function buildNotes(preview, targetMatch) {
  const seedBase = String(targetMatch?.id ?? `${preview.homeTeam}-${preview.awayTeam}-${targetMatch?.matchNumber ?? ''}`);
  const notes = [];
  const push = (key, note) => {
    if (note) notes.push({ key, ...note });
  };

  push('trend', trendNote(preview.home, preview.away, seedBase));
  push(`streak:home`, streakNote(preview.home, `${seedBase}:home-streak`));
  push(`streak:away`, streakNote(preview.away, `${seedBase}:away-streak`));
  push(`quirk:home`, quirkNote(preview.home, `${seedBase}:home`));
  push(`quirk:away`, quirkNote(preview.away, `${seedBase}:away`));
  push('goals', goalsNote(preview.home, preview.away, seedBase));
  push('venue:home', venueNote(preview.home, `${seedBase}:home-venue`));
  push('venue:away', venueNote(preview.away, `${seedBase}:away-venue`));

  return notes.slice(0, MAX_NOTES);
}

export function computeMatchPreview(matches, targetMatch) {
  const homeTeam = normalizeName(targetMatch?.homeTeam);
  const awayTeam = normalizeName(targetMatch?.awayTeam);
  if (!homeTeam || !awayTeam) return null;

  const homePrior = priorTeamMatches(matches, homeTeam, targetMatch);
  const awayPrior = priorTeamMatches(matches, awayTeam, targetMatch);
  const home = buildSnapshot(homeTeam, homePrior, 'home');
  const away = buildSnapshot(awayTeam, awayPrior, 'away');
  const preview = {
    homeTeam,
    awayTeam,
    home,
    away,
    players: {
      home: collectInFormPlayers(homePrior, homeTeam),
      away: collectInFormPlayers(awayPrior, awayTeam),
    },
    hasData: homePrior.length > 0 || awayPrior.length > 0,
  };
  preview.notes = preview.hasData ? buildNotes(preview, targetMatch) : [];
  return preview;
}
