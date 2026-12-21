import { el, teamCell } from '../ui.js';
import { renderList } from './leaders.js';
import { summarizeForm } from '../form.js';
import { renderDonutChart, renderRankChart } from '../chart.js';
import { pixelIcon } from '../pixel.js';

// 宽版弹窗里三张榜单并排，各留 4 列就够看，过多的交叉数据会把表挤爆。
const SCORER_COLUMNS = [
  { key: 'rank', label: '排名' },
  { key: 'name', label: '球员' },
  { key: 'goals', label: '进球', animate: true },
  { key: 'assists', label: '助攻', animate: true },
];

const ASSIST_COLUMNS = [
  { key: 'rank', label: '排名' },
  { key: 'name', label: '球员' },
  { key: 'assists', label: '助攻', animate: true },
  { key: 'goals', label: '进球', animate: true },
];

const MVP_COLUMNS = [
  { key: 'rank', label: '排名' },
  { key: 'name', label: '球员' },
  { key: 'count', label: 'MVP 场次', animate: true },
  { key: 'averageScore', label: '平均分', format: (value) => (Number.isFinite(value) ? value.toFixed(2) : '0.00') },
];

// 折叠区/面板标题的像素图标：固定 14px，金色描点。
function panelIcon(name) {
  return el('span', { className: 'panel-icon' }, [pixelIcon(name, { size: 14 })]);
}

function formPill(result) {
  return el('span', { className: `form-pill ${result === '胜' ? 'win' : result === '负' ? 'loss' : 'draw'}`, text: result });
}

function formRows(form = [], onMatchClick = null) {
  return form.map((item) =>
    el('li', {
      className: onMatchClick && item.id ? 'form-row is-clickable' : 'form-row',
      title: onMatchClick && item.id ? '查看这场比赛的战报' : null,
      onClick: onMatchClick && item.id ? () => onMatchClick(item.id) : null,
    }, [
      el('span', { className: 'form-round', text: `第 ${item.round} 轮` }),
      formPill(item.result),
      el('span', { className: 'venue-tag', text: item.isHome ? '主' : '客' }),
      el('span', { className: 'form-opponent' }, [teamCell(item.opponent)]),
      el('span', { className: 'form-score px-en', text: `${item.forGoals}:${item.againstGoals}` }),
    ])
  );
}

function formSummary(summ, pointsLabel) {
  return el('div', { className: 'form-summary' }, [
    el('span', { className: 'form-summary-pill win', text: `${summ.wins} 胜` }),
    el('span', { className: 'form-summary-pill draw', text: `${summ.draws} 平` }),
    el('span', { className: 'form-summary-pill loss', text: `${summ.losses} 负` }),
    el('span', { className: 'form-summary-points', text: `${pointsLabel} ${summ.points} 分` }),
  ]);
}

// 整个赛季的胜负占比条：一段一条，宽度按场次占比。
function outcomeBar(summ) {
  const total = summ.wins + summ.draws + summ.losses;
  if (total === 0) {
    return el('div', { className: 'chart-empty muted', text: '还没有已完成的比赛' });
  }

  const segment = (kind, label, count) => {
    if (count <= 0) {
      return null;
    }
    const percent = (count / total) * 100;
    return el('span', {
      className: `outcome-seg ${kind}`,
      style: `width:${percent.toFixed(2)}%`,
      title: `${label} ${count} 场 · ${Math.round(percent)}%`,
      text: percent >= 12 ? String(count) : '',
    });
  };

  return el('div', { className: 'outcome-wrap' }, [
    el('div', { className: 'outcome-bar', role: 'img', 'aria-label': `赛季胜平负分布：胜 ${summ.wins}、平 ${summ.draws}、负 ${summ.losses}` }, [
      segment('win', '胜', summ.wins),
      segment('draw', '平', summ.draws),
      segment('loss', '负', summ.losses),
    ]),
    el('div', { className: 'outcome-legend' }, [
      el('span', { className: 'outcome-key win', text: `胜 ${summ.wins}` }),
      el('span', { className: 'outcome-key draw', text: `平 ${summ.draws}` }),
      el('span', { className: 'outcome-key loss', text: `负 ${summ.losses}` }),
      el('span', { className: 'outcome-key points', text: `赛季累计 ${summ.points} 分` }),
    ]),
  ]);
}

// 逐场结果色块：一眼看完整个赛季的走势。
function outcomeStrip(season = [], onMatchClick = null) {
  return el('div', { className: 'outcome-strip' }, season.map((item) =>
    el('span', {
      className: `outcome-cell ${item.result === '胜' ? 'win' : item.result === '负' ? 'loss' : 'draw'}${onMatchClick && item.id ? ' is-clickable' : ''}`,
      title: `第 ${item.round} 轮 ${item.isHome ? '主' : '客'} 对 ${item.opponent} ${item.forGoals}:${item.againstGoals}`,
      text: item.result,
      onClick: onMatchClick && item.id ? () => onMatchClick(item.id) : null,
    })
  ));
}

// 赛季进阶数据：给主教练看的几组派生指标。
function seasonStats(season = []) {
  const played = season.length;
  const goalsFor = season.reduce((sum, item) => sum + item.forGoals, 0);
  const goalsAgainst = season.reduce((sum, item) => sum + item.againstGoals, 0);
  const cleanSheets = season.filter((item) => item.againstGoals === 0).length;
  const tally = (list) => `${list.filter((item) => item.result === '胜').length}-${list.filter((item) => item.result === '平').length}-${list.filter((item) => item.result === '负').length}`;
  const home = season.filter((item) => item.isHome);
  const away = season.filter((item) => !item.isHome);

  const average = (value) => (played > 0 ? (value / played).toFixed(2) : '0.00');
  const tiles = [
    [average(goalsFor), '场均进球', 'stat-tile-goals'],
    [average(goalsAgainst), '场均失球', 'stat-tile-red'],
    [String(cleanSheets), '零封场次', 'stat-tile-apps'],
    [`${goalsFor}:${goalsAgainst}`, '进球:丢球', 'stat-tile-assists'],
    [tally(home), '主场 胜-平-负', 'stat-tile-mvp'],
    [tally(away), '客场 胜-平-负', 'stat-tile-rating'],
  ];

  return el('div', { className: 'stat-grid' }, tiles.map(([value, label, extra]) =>
    el('div', { className: `stat-tile ${extra}` }, [
      el('div', { className: 'stat-value px-en', text: value }),
      el('div', { className: 'stat-label', text: label }),
    ])
  ));
}

const LIST_PREVIEW = 5;

// 战绩 / 赛程共用的展开按钮：默认只露 5 条，展开后看整季。
function listToggle(list) {
  const toggle = el('button', {
    className: 'fixture-toggle',
    type: 'button',
    'aria-expanded': 'false',
    text: '展开全部',
    onClick: () => {
      const expanded = list.classList.toggle('is-expanded');
      list.classList.toggle('is-collapsed', !expanded);
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      toggle.textContent = expanded ? '收起' : '展开全部';
    },
  });
  return toggle;
}

// 已赛战绩：整季所有打完的比赛都放进来，默认预览最近 5 场，其余可展开。
function renderRecentForm(played = [], onMatchClick = null) {
  const total = played.length;
  if (total === 0) {
    return el('div', { className: 'panel form-panel' }, [
      el('h3', { className: 'fixture-title' }, [
        panelIcon('chart'),
        el('span', { text: '已赛战绩' }),
        el('span', { className: 'round-count fixture-remaining', text: '已赛 0 场' }),
      ]),
      el('p', { className: 'muted', text: '该队还没有已完成的比赛' }),
    ]);
  }

  const expandable = total > LIST_PREVIEW;
  const list = expandable
    ? el('ul', { className: 'form-list is-collapsed' }, formRows(played, onMatchClick))
    : el('ul', { className: 'form-list' }, formRows(played, onMatchClick));
  const toggle = expandable ? listToggle(list) : null;

  return el('div', { className: 'panel form-panel' }, [
    el('h3', { className: 'fixture-title' }, [
      panelIcon('chart'),
      el('span', { text: '已赛战绩' }),
      el('span', { className: 'round-count fixture-remaining', text: `已赛 ${total} 场` }),
      toggle,
    ]),
    formSummary(summarizeForm(played), '赛季'),
    list,
  ]);
}

// 球队详情里的「整个赛季」折叠区：排名走势 + 赛季胜负可视化 + 进阶数据。
function renderSeasonPanel(season = [], progression = [], totalTeams = 0, onMatchClick = null) {
  const body = [
    el('h4', { text: '排名走势' }),
    renderRankChart(progression, { totalTeams }),
  ];

  if (season.length > 0) {
    const summary = summarizeForm(season);
    body.push(
      el('h4', { text: '赛季胜负分布' }),
      outcomeBar(summary),
      outcomeStrip(season, onMatchClick),
      el('h4', { text: '进阶数据' }),
      seasonStats(season),
    );
  } else {
    body.push(el('p', { className: 'muted', text: '该队还没有已完成的比赛' }));
  }

  return el('details', { className: 'season-panel' }, [
    el('summary', {}, [
      panelIcon('chart'),
      el('span', { text: '整个赛季' }),
      el('span', { className: 'round-count', text: season.length > 0 ? `${season.length} 场已完成` : '暂无数据' }),
    ]),
    el('div', { className: 'season-body' }, body),
  ]);
}

// 球队详情里的「进攻分布」折叠区：队内进球、助攻占比环形图。
function renderSharePanel(leaders) {
  const goalSlices = (leaders.scorerList ?? []).map((player) => ({ label: player.name, value: player.goals }));
  const assistSlices = (leaders.assistList ?? []).map((player) => ({ label: player.name, value: player.assists }));

  return el('details', { className: 'season-panel share-panel' }, [
    el('summary', {}, [
      panelIcon('ball'),
      el('span', { text: '进攻分布（进球 / 助攻占比）' }),
      el('span', { className: 'round-count', text: goalSlices.length > 0 ? `${goalSlices.length} 人进球` : '暂无' }),
    ]),
    el('div', { className: 'share-body' }, [
      el('div', { className: 'share-block' }, [
        el('h4', { text: '进球占比' }),
        renderDonutChart(goalSlices, { unit: '球', label: '进球占比', emptyText: '该队还没有进球记录' }),
      ]),
      el('div', { className: 'share-block' }, [
        el('h4', { text: '助攻占比' }),
        renderDonutChart(assistSlices, { unit: '次', label: '助攻占比', emptyText: '该队还没有助攻记录' }),
      ]),
    ]),
  ]);
}

// 球队详情里的「纪律情况」折叠区：红黄牌统计 + 已停赛 / 待停赛 / 停赛风险提示。
function renderDisciplinePanel(discipline = []) {
  return el('details', { className: 'season-panel discipline-panel' }, [
    el('summary', {}, [
      panelIcon('card'),
      el('span', { text: '纪律情况（红黄牌 / 停赛）' }),
      el('span', { className: 'round-count', text: discipline.length ? `${discipline.length} 人有牌` : '暂无' }),
    ]),
    discipline.length
      ? el('ul', { className: 'discipline-list' }, discipline.map((row) =>
          el('li', { className: 'discipline-row' }, [
            el('span', { className: 'discipline-name', text: row.name }),
            el('span', { className: 'discipline-cards' }, [
              el('span', { className: 'card-chip card-chip-yellow', text: `黄 ${row.yellowCards}` }),
              el('span', { className: 'card-chip card-chip-red', text: `红 ${row.redCards}` }),
            ]),
            row.servedSuspensions > 0
              ? el('span', { className: 'discipline-badge served', text: `已停赛过 ${row.servedSuspensions} 场` })
              : null,
            row.pendingSuspension > 0
              ? el('span', { className: 'discipline-badge pending', text: `待停赛 ${row.pendingSuspension} 场` })
              : null,
            row.oneYellowFromBan
              ? el('span', { className: 'discipline-badge risk', text: '再吃 1 黄即停赛' })
              : null,
          ])
        ))
      : el('p', { className: 'muted', text: '该队本赛季还没有红黄牌记录' }),
  ]);
}

const UPCOMING_PREVIEW = 5;

function upcomingRow(item) {
  return el('li', { className: 'upcoming-row', title: `第 ${item.round} 轮 ${item.isHome ? '主场' : '客场'} 对 ${item.opponent}` }, [
    el('span', { className: 'upcoming-round', text: `第 ${item.round} 轮` }),
    el('span', { className: 'venue-tag', text: item.isHome ? '主' : '客' }),
    el('span', { className: 'upcoming-opponent' }, [teamCell(item.opponent)]),
  ]);
}

function renderUpcoming(upcoming = []) {
  const total = upcoming.length;
  const expandable = total > UPCOMING_PREVIEW;
  const list = expandable
    ? el('ul', { className: 'upcoming-list is-collapsed' }, upcoming.map(upcomingRow))
    : el('ul', { className: 'upcoming-list' }, upcoming.map(upcomingRow));

  const toggle = expandable ? listToggle(list) : null;

  return el('div', { className: 'panel upcoming-panel' }, [
    el('h3', { className: 'fixture-title' }, [
      panelIcon('calendar'),
      el('span', { text: '未来赛程' }),
      el('span', { className: 'round-count fixture-remaining', text: total ? `剩余 ${total} 场` : '赛程结束' }),
      toggle,
    ]),
    total
      ? list
      : el('p', { className: 'muted', text: '该队本赛季剩余赛程已全部结束' }),
  ]);
}

// 宽版档案卡右侧的赛季速览：场次 / 积分 / 排名 / 进球，一眼看清处境。
function profileStats(season = [], progression = []) {
  if (season.length === 0) {
    return null;
  }

  const last = progression[progression.length - 1];
  const points = last ? last.points : season.reduce((sum, item) => sum + (item.result === '胜' ? 3 : item.result === '平' ? 1 : 0), 0);
  const goalsFor = season.reduce((sum, item) => sum + item.forGoals, 0);
  const tiles = [
    [String(season.length), '场次'],
    [String(points), '积分'],
    [last ? `第 ${last.rank}` : '—', '排名'],
    [String(goalsFor), '进球'],
  ];

  return el('div', { className: 'team-profile-stats' }, tiles.map(([value, label]) =>
    el('div', { className: 'team-profile-stat' }, [
      el('span', { className: 'team-profile-stat-value px-en', text: value }),
      el('span', { className: 'team-profile-stat-label', text: label }),
    ])
  ));
}

export function renderTeamDetailView(team, leaders, onPlayerClick, options = {}) {
  // 已赛战绩展示整季所有打完的比赛，season 缺省时退回仅有的 form 数据。
  const played = (options.season ?? []).length > 0 ? options.season : options.form ?? [];

  return el('div', { className: 'team-detail' }, [
    el('div', { className: 'panel team-detail-head team-profile-card' }, [
      el('div', { className: 'team-profile-top' }, [
        el('h2', {}, [teamCell(team)]),
        el('span', { className: 'px-label team-profile-stamp', text: 'CLUB FILE' }),
      ]),
      el('p', { className: 'muted', text: '队内球员表现 · 近期状态 · 未来赛程' }),
      profileStats(options.season ?? [], options.progression ?? []),
    ]),
    el('div', { className: 'team-detail-fixtures' }, [
      renderRecentForm(played, options.onMatchClick ?? null),
      renderUpcoming(options.upcoming ?? []),
    ]),
    el('div', { className: 'team-detail-boards' }, [
      renderList('队内射手榜', leaders.scorerList, '该队暂无进球', SCORER_COLUMNS, '录入比分后这里会出现队内射手榜', onPlayerClick, { icon: 'boot', emptyIcon: 'boot', primary: 'goals', tag: 'CLUB' }),
      renderList('队内助攻榜', leaders.assistList, '该队暂无助攻', ASSIST_COLUMNS, '录入助攻后这里会出现队内助攻榜', onPlayerClick, { icon: 'net', emptyIcon: 'net', primary: 'assists', tag: 'CLUB' }),
      renderList('队内 MVP 榜', leaders.mvpList ?? [], '该队暂无 MVP', MVP_COLUMNS, '录入比赛 MVP 后这里会出现队内 MVP 榜', onPlayerClick, { icon: 'star', emptyIcon: 'star', primary: 'count', tag: 'CLUB' }),
    ]),
    renderSharePanel(leaders),
    renderSeasonPanel(options.season ?? [], options.progression ?? [], options.totalTeams ?? 0, options.onMatchClick ?? null),
    renderDisciplinePanel(options.discipline ?? []),
  ]);
}
