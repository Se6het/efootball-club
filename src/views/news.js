import { el, teamCell, teamBadge } from '../ui.js';
import { pixelIcon, emojiIcon } from '../pixel.js';
import { NEWS_CATEGORIES, newsDifficulty, splitNews } from '../news.js';

// 新闻视图：头条（大字卡）→ 更多看点（紧凑列表）→ 实时赔率。
// 主次分工明确：头条给最稀有的记录，其余按稀有度排下去，赔率固定在最后。
// 层级只用颜色和难度条表达，不写字（写了就变味）。
//
// 像素风皮肤：新闻区是游戏世界里的体育报刊（米白纸面 + 深墨字 + 报头 +
// 分栏 + CSS 像素插画），赔率区是纸面下方的深色「投注终端」。
// 这里只改画法，不动 news.js 的分组 / 排序 / 计算逻辑。

const PLAYER_MARKET_FLOOR = 0.0001; // 只要有一丝概率就留在榜上，交给排序和限量去筛
const PLAYER_TABLE_LIMIT = 8;

// 每条看点带上相关球队的队徽，扫一眼就知道说的是谁。
function crestStrip(teams) {
  const list = (teams ?? []).filter(Boolean);
  if (list.length === 0) {
    return null;
  }
  return el('span', { className: 'news-crests' }, list.map((team) => teamBadge(team)));
}

function difficultyBar(entry) {
  const value = newsDifficulty(entry);
  return el('div', {
    className: 'news-difficulty',
    role: 'img',
    'aria-label': `达成难度 ${value}%`,
    title: `达成难度 ${value}%`,
  }, [
    el('div', { className: `news-difficulty-fill tier-${entry.tier}`, style: `width: ${value}%` }),
  ]);
}

// 头条配图：用纯 CSS 硬边色块拼出的「球场夜景」，不依赖任何外部图片。
// 只做装饰，aria-hidden，不进入读屏与测试文本。
function leadArt() {
  return el('div', { className: 'news-lead-art', 'aria-hidden': 'true' }, [
    el('div', { className: 'news-art-sky' }),
    el('div', { className: 'news-art-stand' }),
    el('div', { className: 'news-art-crowd' }),
    el('div', { className: 'news-art-lamp is-left' }),
    el('div', { className: 'news-art-lamp is-right' }),
    el('div', { className: 'news-art-pitch' }),
    el('div', { className: 'news-art-goal' }),
    el('div', { className: 'news-art-ball' }),
  ]);
}

function teaserText(entry, limit) {
  const first = Array.isArray(entry.story) ? entry.story[0] : '';
  const text = String(first ?? '').trim();
  if (!text) return entry.detail;
  return text.length > limit ? `${text.slice(0, limit)}……` : text;
}

function openOnKey(event, action) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

function clickable(attrs, onOpen) {
  if (typeof onOpen !== 'function') return attrs;
  return {
    ...attrs,
    role: 'button',
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (event) => openOnKey(event, onOpen),
  };
}

// 头条卡：第一条给足版面（.is-lead 横跨整行），当作新闻界面的门面。
// 卡上只露全文的第一段开头，真正想看的人点进去读整篇。
function headlineCard(entry, index = 0, onOpenStory = null) {
  const open = typeof onOpenStory === 'function' ? () => onOpenStory(entry) : null;
  return el('article', clickable({
    className: `${index === 0 ? 'news-card is-lead' : 'news-card'} tier-${entry.tier}${open ? ' is-clickable' : ''}`,
    'aria-label': open ? `阅读新闻全文：${entry.title}` : null,
  }, open), [
    el('div', { className: 'news-card-top' }, [
      crestStrip(entry.teams),
      el('span', { className: 'news-cat', text: NEWS_CATEGORIES[entry.category] ?? '看点' }),
    ]),
    el('h3', { className: 'news-card-title' }, [
      el('span', { className: 'news-icon' }, [emojiIcon(entry.icon, { size: 18 })]),
      el('span', { className: 'news-title-text', text: entry.title }),
    ]),
    el('p', { className: 'news-card-detail muted', text: entry.detail }),
    el('p', { className: 'news-card-teaser', text: teaserText(entry, 88) }),
    difficultyBar(entry),
    open ? el('span', { className: 'news-read-more', text: '阅读全文 →' }) : null,
    index === 0 ? leadArt() : null,
  ]);
}

function storyRow(entry, onOpenStory = null) {
  const open = typeof onOpenStory === 'function' ? () => onOpenStory(entry) : null;
  return el('li', clickable({
    className: `news-row tier-${entry.tier}${open ? ' is-clickable' : ''}`,
    'aria-label': open ? `阅读新闻全文：${entry.title}` : null,
  }, open), [
    el('span', { className: 'news-row-icon' }, [emojiIcon(entry.icon, { size: 15 })]),
    crestStrip(entry.teams),
    el('span', { className: 'news-row-main' }, [
      el('span', { className: 'news-row-title', text: entry.title }),
      el('span', { className: 'news-row-detail muted', text: entry.detail }),
      el('span', { className: 'news-row-teaser', text: teaserText(entry, 64) }),
    ]),
    el('span', { className: 'news-row-cat muted', text: NEWS_CATEGORIES[entry.category] ?? '看点' }),
  ]);
}

// 更多看点按「跟谁有关」归堆：同一支队的新闻排在一起（用队徽当小标题），
// 联赛级放最后，交锋类单独一组，免得同一支队刷太多。
function storyGroups(items) {
  const teams = new Map();
  const league = [];
  const cross = [];
  for (const entry of items) {
    const owned = (entry.teams ?? []).filter(Boolean);
    if (owned.length === 0) league.push(entry);
    else if (owned.length > 1) cross.push(entry);
    else {
      const [team] = owned;
      if (!teams.has(team)) teams.set(team, []);
      teams.get(team).push(entry);
    }
  }
  const groups = [...teams.entries()].map(([team, list]) => ({ label: team, team, items: list }));
  if (league.length > 0) groups.push({ label: '联赛', team: null, items: league });
  if (cross.length > 0) groups.push({ label: '交锋看点', team: null, items: cross });
  return groups;
}

// 每组默认收起：点小组标题才展开该队的新闻，方便直接翻到赔率。
function storyGroup({ label, team, items }, onOpenStory) {
  return el('details', { className: 'news-group' }, [
    el('summary', { className: 'news-group-head' }, [
      team ? teamBadge(team) : null,
      el('span', { text: label }),
      el('span', { className: 'news-group-count', text: `${items.length} 条` }),
      el('span', { className: 'news-group-chevron', 'aria-hidden': 'true' }),
    ]),
    el('ul', { className: 'news-list' }, items.map((entry) => storyRow(entry, onOpenStory))),
  ]);
}

// 「全部展开 / 全部收起」：一次点开或收起当前页所有球队分组。
function toggleGroups(button) {
  const panel = button.closest('.news-more');
  const groups = panel ? [...panel.querySelectorAll('.news-group')] : [];
  const expand = groups.some((group) => !group.open);
  for (const group of groups) group.open = expand;
  button.textContent = expand ? '全部收起' : '全部展开';
}

// 报头：PIXEL SPORTS DAILY / 像素体育日报。日期与赛季不做伪造：只用传入的
// 真实结算场次与当期刊数（由数据本身决定）。
function masthead(headlines, more, playedCount) {
  const stats = headlines.length + more.length;
  const paper = document.documentElement?.dataset?.ui === 'newspaper';
  return el('header', { className: 'news-masthead' }, [
    el('div', { className: 'news-masthead-kicker' }, [
      el('span', { text: 'SPORTS · FOOTBALL · LEAGUE' }),
      el('span', { text: '体育版' }),
    ]),
    el('div', { className: 'news-masthead-brand' }, [
      el('span', { className: 'news-masthead-icon', 'aria-hidden': 'true' }, [pixelIcon('newspaper', { size: 34 })]),
      el('span', { className: 'news-masthead-title', text: paper ? 'FOOTBALL GAZETTE' : 'PIXEL SPORTS DAILY' }),
    ]),
    el('div', { className: 'news-masthead-sub', text: paper ? '足球公报 · 体育版' : '像素体育日报' }),
    el('div', { className: 'news-masthead-meta' }, [
      el('span', { text: stats === 0 ? '今日休刊' : `头条 ${headlines.length} 条 · 更多看点 ${more.length} 条` }),
      el('span', { text: `已结算 ${playedCount} 场比赛` }),
    ]),
  ]);
}

// 纸面上的空状态：把共享 emptyState 的 Emoji 换成像素图标。
function newsEmptyState(icon, title, hint = '') {
  return el('div', { className: 'empty-state news-empty' }, [
    el('div', { className: 'empty-state-icon' }, [pixelIcon(icon, { size: 34 })]),
    el('div', { className: 'empty-state-title', text: title }),
    hint ? el('div', { className: 'empty-state-hint', text: hint }) : null,
  ]);
}

function headlineSection(items, playedCount, onOpenStory) {
  const { headlines, more } = splitNews(items, 7);
  const body = [];

  body.push(masthead(headlines, more, playedCount));
  body.push(
    el('div', { className: 'news-head' }, [
      el('h2', {}, [
        el('span', { text: '新闻' }),
        el('span', { className: 'news-head-en', text: 'NEWS' }),
      ]),
      el('p', { className: 'muted', text: `赛季看点与实时赔率 · 已结算 ${playedCount} 场比赛` }),
    ])
  );

  if (items.length === 0) {
    body.push(newsEmptyState('newspaper', '还没有新闻', '录入比分后，这里会自动生成看点与纪录'));
    return el('section', { className: 'news-hero' }, body);
  }

  body.push(el('div', { className: 'news-headlines' }, headlines.map((entry, index) => headlineCard(entry, index, onOpenStory))));

  if (more.length > 0) {
    body.push(
      el('div', { className: 'panel news-more' }, [
        el('div', { className: 'panel-head' }, [
          el('h3', { text: '更多看点' }),
          el('div', { className: 'news-more-tools' }, [
            el('span', { className: 'muted news-count', text: `${more.length} 条` }),
            el('button', {
              className: 'news-more-toggle',
              type: 'button',
              text: '全部展开',
              onClick: (event) => toggleGroups(event.currentTarget),
            }),
          ]),
        ]),
        ...storyGroups(more).map((group) => storyGroup(group, onOpenStory)),
      ])
    );
  }

  return el('section', { className: 'news-hero' }, body);
}

function oddCell(value, percent) {
  if (value === null || value === undefined) {
    return el('td', { className: 'num-cell muted', text: '—' });
  }
  return el('td', { className: 'num-cell' }, [
    el('span', { className: 'odd-value', text: value.toFixed(2) }),
    el('span', { className: 'odd-percent', text: formatPercent(percent) }),
  ]);
}

function teamOddsTable(rows) {
  return el('div', { className: 'table-wrap' }, [
    el('table', { className: 'odds-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', { text: '球队' }),
          el('th', { className: 'num-cell', text: '夺冠赔率' }),
          el('th', { className: 'num-cell', text: '进前三赔率' }),
          el('th', { className: 'num-cell', text: '战绩' }),
        ]),
      ]),
      el('tbody', {}, rows.map((row) => el('tr', {}, [
        el('td', {}, [teamCell(row.team)]),
        oddCell(row.championOdd, row.championPercent),
        oddCell(row.top3Odd, row.top3Percent),
        el('td', { className: 'num-cell muted', text: `${row.points} 分 · 剩 ${row.remaining} 场` }),
      ]))),
    ]),
  ]);
}

// 概率再小也要写出来：大的保留一位，小的多给一位，微乎其微的用「<0.01%」占位。
function formatPercent(percent) {
  if (percent >= 1) return `${percent.toFixed(1)}%`;
  if (percent >= 0.01) return `${percent.toFixed(2)}%`;
  return '<0.01%';
}

// 排名概率预测矩阵：行是球队，列是名次，格子颜色越亮概率越高。
function rankMatrix(rows) {
  const teams = (rows ?? []).filter((row) => Array.isArray(row.rankPercents) && row.rankPercents.length > 1);
  if (teams.length < 2) return null;
  const columns = teams[0].rankPercents.length;

  const head = el('thead', {}, [
    el('tr', {}, [
      el('th', { className: 'rank-matrix-team', text: '球队' }),
      ...Array.from({ length: columns }, (unused, index) => el('th', {
        className: index < 3 ? 'rank-matrix-col is-podium' : 'rank-matrix-col',
        text: String(index + 1),
      })),
    ]),
  ]);

  const body = teams.map((row) => {
    const best = Math.max(...row.rankPercents, 0.1);
    return el('tr', {}, [
      el('td', { className: 'rank-matrix-team' }, [teamCell(row.team)]),
      ...row.rankPercents.map((percent) => {
        if (!(percent > 0)) {
          return el('td', { className: 'rank-matrix-cell is-empty', text: '—' });
        }
        const heat = 5 + 47 * Math.sqrt(percent / best);
        return el('td', {
          className: 'rank-matrix-cell',
          style: `--heat:${Math.round(heat)}%`,
        }, [el('span', { className: 'rank-matrix-value', text: formatPercent(percent) })]);
      }),
    ]);
  });

  return el('div', { className: 'rank-matrix-block' }, [
    el('div', { className: 'rank-matrix-head' }, [
      el('h4', { className: 'odds-subtitle', text: '排名概率预测' }),
    ]),
    el('div', { className: 'rank-matrix-wrap' }, [
      el('table', { className: 'rank-matrix' }, [head, el('tbody', {}, body)]),
    ]),
  ]);
}

// 一屏只留最有戏的几个人：按「最有希望的那个奖」排序，概率低于 2% 的直接不显示。
function bestMarket(row) {
  return Math.max(row.bootProb ?? 0, row.assistProb ?? 0, row.fmvpProb ?? 0);
}

function topPlayerRows(rows) {
  const ranked = [...rows].sort((left, right) => bestMarket(right) - bestMarket(left));
  const contenders = ranked.filter((row) => bestMarket(row) >= PLAYER_MARKET_FLOOR);
  return (contenders.length > 0 ? contenders : ranked).slice(0, PLAYER_TABLE_LIMIT);
}

function playerOddsTable(rows) {
  return el('div', { className: 'table-wrap' }, [
    el('table', { className: 'odds-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', { text: '球员' }),
          el('th', { className: 'num-cell', text: '金靴' }),
          el('th', { className: 'num-cell', text: '助攻王' }),
          el('th', { className: 'num-cell', text: '金球' }),
        ]),
      ]),
      el('tbody', {}, rows.map((row) => el('tr', {}, [
        el('td', {}, [
          teamBadge(row.team),
          el('span', { className: 'player-name', text: row.name }),
          el('span', { className: 'player-team muted', text: ` · ${row.team}` }),
        ]),
        oddCell(row.bootOdd, row.bootPercent),
        oddCell(row.assistOdd, row.assistPercent),
        oddCell(row.fmvpOdd, row.fmvpPercent),
      ]))),
    ]),
  ]);
}

function oddsTerminalBar(finished) {
  return el('div', { className: `odds-terminal-bar${finished ? ' is-closed' : ''}`, 'aria-hidden': 'true' }, [
    el('span', { className: 'odds-terminal-label', text: 'ODDS TERMINAL' }),
    el('span', { className: 'odds-terminal-led' }),
  ]);
}

function oddsSection(odds) {
  if (!odds || !odds.available) {
    return el('div', { className: 'panel news-odds' }, [
      oddsTerminalBar(false),
      el('div', { className: 'odds-terminal-body' }, [
        el('h3', { text: '实时赔率' }),
        newsEmptyState('dice', '暂时无法开盘', '先配置球队并录入比赛，赔率会随赛程推进实时计算'),
      ]),
    ]);
  }

  const playerRows = topPlayerRows(odds.players);

  return el('div', { className: 'panel news-odds' }, [
    oddsTerminalBar(odds.finished),
    el('div', { className: 'odds-terminal-body' }, [
      el('div', { className: 'panel-head' }, [
        el('h3', { text: '实时赔率' }),
        el('span', { className: `odds-status${odds.finished ? ' finished' : ''}`, text: odds.finished ? '已封盘' : '进行中' }),
      ]),
      el('h4', { className: 'odds-subtitle', text: '冠军 / 前三' }),
      teamOddsTable(odds.teams),
      rankMatrix(odds.teams),
      el('h4', { className: 'odds-subtitle', text: '球员奖项' }),
      playerRows.length > 0
        ? playerOddsTable(playerRows)
        : el('p', { className: 'muted', text: '还没有球员数据，录入进球/助攻/MVP 后才会开盘' }),
    ]),
  ]);
}

// 点开一条新闻后的整篇报道：报头、标题、正文，保持同一张报纸的质感。
export function renderNewsStoryView(entry) {
  if (!entry) {
    return el('article', { className: 'news-story' });
  }
  const story = Array.isArray(entry.story) ? entry.story.filter(Boolean) : [];
  const paragraphs = story.length > 0 ? story : [entry.detail];
  const paper = document.documentElement?.dataset?.ui === 'newspaper';
  return el('article', { className: `news-story tier-${entry.tier}` }, [
    el('div', { className: 'news-story-top' }, [
      crestStrip(entry.teams),
      el('span', { className: 'news-cat', text: NEWS_CATEGORIES[entry.category] ?? '看点' }),
      entry.round > 0 ? el('span', { className: 'news-story-round', text: `第 ${entry.round} 轮` }) : null,
    ]),
    el('h2', { className: 'news-story-title' }, [
      el('span', { className: 'news-icon' }, [emojiIcon(entry.icon, { size: 22 })]),
      el('span', { className: 'news-story-title-text', text: entry.title }),
    ]),
    el('p', { className: 'news-story-detail', text: entry.detail }),
    el('div', { className: 'news-story-rule', 'aria-hidden': 'true' }),
    el('div', { className: 'news-story-body' }, paragraphs.map((text, index) => (
      el('p', { className: index === 0 ? 'is-opening' : '', text })
    ))),
    difficultyBar(entry),
    el('div', { className: 'news-story-sign', text: paper ? 'FOOTBALL GAZETTE · 本刊报道' : 'PIXEL SPORTS DAILY · 本刊报道' }),
  ]);
}

export function renderNewsView({ news = [], odds = null, playedCount = 0, onOpenStory = null } = {}) {
  return el('div', { className: 'news-view' }, [
    headlineSection(news, playedCount, onOpenStory),
    oddsSection(odds),
  ]);
}
