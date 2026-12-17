import { el, teamBadge, teamCell } from '../ui.js';
import { pixelIcon, emojiIcon } from '../pixel.js';

// 业务模块里的看点仍用 Emoji 标记，这里先查像素图标表，缺映射的再退回像素星标。
const HIGHLIGHT_ICON_ALIASES = {
  '🅰️': 'boot',
  '😅': 'info',
  '🧱': 'shield',
};

function highlightIcon(emoji) {
  const alias = HIGHLIGHT_ICON_ALIASES[emoji];
  return alias ? pixelIcon(alias) : emojiIcon(emoji);
}

function formPill(result) {
  return el('span', { className: `form-pill ${result === '胜' ? 'win' : result === '负' ? 'loss' : 'draw'}`, text: result });
}

function miniForm(form = []) {
  if (!form.length) {
    return el('span', { className: 'muted', text: '暂无战绩' });
  }
  return el('span', { className: 'form-strip' }, form.map((item) => formPill(item?.result ?? item)));
}

function renderVersusForm(homeTeam, awayTeam, homeForm = [], awayForm = []) {
  return el('div', { className: 'versus-form' }, [
    el('div', { className: 'versus-form-side' }, [
      el('div', { className: 'versus-form-label' }, [teamCell(homeTeam)]),
      miniForm(homeForm),
    ]),
    el('div', { className: 'versus-form-side' }, [
      el('div', { className: 'versus-form-label' }, [teamCell(awayTeam)]),
      miniForm(awayForm),
    ]),
  ]);
}

function meetingRow(meeting, onMatchClick) {
  const clickable = Boolean(onMatchClick && meeting.id);
  return el('div', {
    className: clickable ? 'h2h-meeting is-clickable' : 'h2h-meeting',
    title: clickable ? '查看这场交锋的战报' : null,
    onClick: clickable ? () => onMatchClick(meeting.id) : null,
  }, [
    el('span', { className: 'h2h-round', text: `第${meeting.round}轮` }),
    el('span', { className: `h2h-team${meeting.winner === 'home' ? ' h2h-win' : ''}`, text: meeting.homeTeam }),
    el('span', { className: 'h2h-score px-en', text: `${meeting.homeGoals} : ${meeting.awayGoals}` }),
    el('span', { className: `h2h-team${meeting.winner === 'away' ? ' h2h-win' : ''}`, text: meeting.awayTeam }),
  ]);
}

function h2hHeading() {
  return el('h3', {}, [
    el('span', { className: 'panel-icon' }, [pixelIcon('shield', { size: 16 })]),
    el('span', { text: '历史交锋' }),
  ]);
}

function sectionHead(icon, title, tag) {
  return el('div', { className: 'match-section-head' }, [
    el('span', { className: 'match-section-icon' }, [pixelIcon(icon, { size: 14 })]),
    el('span', { className: 'match-section-title', text: title }),
    tag ? el('span', { className: 'match-section-tag px-label', text: tag }) : null,
  ]);
}

function emptyNextMatchState() {
  return el('div', { className: 'empty-state' }, [
    el('div', { className: 'empty-state-icon' }, [pixelIcon('trophy', { size: 34 })]),
    el('div', { className: 'empty-state-title', text: '所有比赛都已完成' }),
    el('div', { className: 'empty-state-hint', text: '去「球队榜」和「球员榜」查看最终排名吧' }),
  ]);
}

function trendBadge(trend) {
  return el('span', { className: `preview-trend is-${trend.key}`, text: trend.label });
}

function previewTeamCard(side) {
  const recordLine = side.form.length
    ? `${side.record.wins}胜${side.record.draws}平${side.record.losses}负 · ${side.record.points} 分 · 进 ${side.goalsFor} 失 ${side.goalsAgainst}${side.cleanSheets ? ` · 零封 ${side.cleanSheets}` : ''}`
    : '暂无近期战绩';
  const venueLine = side.venue.played >= 3
    ? `${side.side === 'home' ? '主场' : '客场'} ${side.venue.wins}胜${side.venue.draws}平${side.venue.losses}负`
    : null;
  return el('div', { className: `preview-team is-${side.side}` }, [
    el('div', { className: 'preview-team-top' }, [
      el('div', { className: 'preview-team-name' }, [teamCell(side.team)]),
      side.form.length ? trendBadge(side.trend) : null,
    ]),
    el('div', { className: 'preview-team-meta', text: recordLine }),
    side.streak || venueLine
      ? el('div', { className: 'preview-team-pills' }, [
          side.streak
            ? el('span', { className: `preview-streak-pill is-${side.streak.key}`, text: side.streak.text })
            : null,
          venueLine ? el('span', { className: 'preview-venue', text: venueLine }) : null,
        ])
      : null,
  ]);
}

function playerStatChips(player) {
  return el('span', { className: 'preview-player-chips' }, [
    player.goals ? el('span', { className: 'preview-player-chip is-goal', text: `${player.goals} 球` }) : null,
    player.assists ? el('span', { className: 'preview-player-chip is-assist', text: `${player.assists} 助` }) : null,
    player.mvps ? el('span', { className: 'preview-player-chip is-mvp', text: `${player.mvps} MVP` }) : null,
  ]);
}

function playerRow(player) {
  return el('div', { className: 'preview-player' }, [
    el('div', { className: 'preview-player-line' }, [
      el('span', { className: 'preview-player-icon' }, [pixelIcon('jersey', { size: 12 })]),
      el('span', { className: 'preview-player-name', text: player.name }),
      playerStatChips(player),
    ]),
    el('span', { className: 'preview-player-note', text: player.note }),
  ]);
}

function playerColumn(side, players) {
  return el('div', { className: `preview-player-side is-${side.side}` }, [
    el('div', { className: 'preview-player-team' }, [
      teamBadge(side.team),
      players.length
        ? el('span', { className: 'preview-player-sample', text: `近 ${players[0].sample} 场` })
        : null,
    ]),
    players.length
      ? el('div', { className: 'preview-player-list' }, players.map(playerRow))
      : el('span', { className: 'preview-player-empty', text: '近几场暂无进球或助攻记录' }),
  ]);
}

function previewSubhead(icon, title, tag) {
  return el('div', { className: 'preview-subhead' }, [
    el('span', { className: 'preview-subhead-icon' }, [pixelIcon(icon, { size: 14 })]),
    el('span', { className: 'preview-subhead-text', text: title }),
    el('span', { className: 'preview-subhead-tag px-label', text: tag }),
  ]);
}

function previewNote(note) {
  return el('div', { className: `preview-note is-${note.tone ?? 'info'}` }, [
    el('span', { className: 'preview-note-icon' }, [pixelIcon(note.icon ?? 'info', { size: 14 })]),
    (note.teams ?? []).length > 0
      ? el('span', { className: 'preview-note-crests' }, note.teams.map((team) => teamBadge(team)))
      : null,
    el('span', { className: 'preview-note-text', text: note.text }),
  ]);
}

function previewFold({ key, icon, title, tag, note, body }) {
  return el('details', { className: `preview-fold is-${key}` }, [
    el('summary', { className: 'preview-fold-head' }, [
      previewSubhead(icon, title, tag),
      note ? el('span', { className: 'preview-fold-note', text: note }) : null,
      el('span', { className: 'preview-fold-caret', 'aria-hidden': 'true' }),
    ]),
    el('div', { className: 'preview-fold-body' }, [body]),
  ]);
}

// 赛前情报：近期状态、状态球员和情报速递，放在近期战绩与历史交锋之间。
// options.foldable 为 true 时（比分录入弹窗），三段各自折叠，默认收起。
export function renderMatchPreview(preview, options = {}) {
  if (!preview || !preview.hasData) {
    return null;
  }
  const homePlayers = preview.players?.home ?? [];
  const awayPlayers = preview.players?.away ?? [];
  const foldable = Boolean(options.foldable);

  const teamsNode = el('div', { className: 'preview-teams' }, [
    previewTeamCard(preview.home),
    previewTeamCard(preview.away),
  ]);
  const playersNode = homePlayers.length || awayPlayers.length
    ? el('div', { className: 'preview-players' }, [
        foldable ? null : previewSubhead('jersey', '状态球员', 'IN FORM'),
        el('div', { className: 'preview-player-grid' }, [
          playerColumn(preview.home, homePlayers),
          playerColumn(preview.away, awayPlayers),
        ]),
      ])
    : null;
  const notesNode = preview.notes.length
    ? el('div', { className: 'preview-notes' }, [
        foldable ? null : previewSubhead('star', '情报速递', 'INTEL'),
        el('div', { className: 'preview-note-list' }, preview.notes.map(previewNote)),
      ])
    : null;

  const formWindow = Math.max(preview.home.form.length, preview.away.form.length);
  const playerCount = homePlayers.length + awayPlayers.length;

  return el('div', { className: foldable ? 'preview-panel is-foldable' : 'preview-panel' }, [
    sectionHead('chart', '赛前情报', 'PRE-MATCH BRIEF'),
    foldable
      ? previewFold({
          key: 'teams',
          icon: 'whistle',
          title: '近期状态',
          tag: 'FORM',
          note: formWindow > 0 ? `近 ${formWindow} 场` : null,
          body: teamsNode,
        })
      : teamsNode,
    playersNode
      ? foldable
        ? previewFold({
            key: 'players',
            icon: 'jersey',
            title: '状态球员',
            tag: 'IN FORM',
            note: `${playerCount} 人`,
            body: playersNode,
          })
        : playersNode
      : null,
    notesNode
      ? foldable
        ? previewFold({
            key: 'notes',
            icon: 'star',
            title: '情报速递',
            tag: 'INTEL',
            note: `${preview.notes.length} 条`,
            body: notesNode,
          })
        : notesNode
      : null,
  ]);
}

export function renderHeadToHead(h2h, onMatchClick = null) {
  if (!h2h) {
    return el('div', { className: 'h2h-panel' }, [
      h2hHeading(),
      el('p', { className: 'muted', text: '暂无交锋数据' }),
    ]);
  }

  const { homeTeam, awayTeam, summary, meetings, highlights, meetingNumber, playedCount } = h2h;

  const header = el('div', { className: 'h2h-head' }, [
    h2hHeading(),
    el('span', { className: 'h2h-ordinal', text: playedCount > 0 ? `本赛季第 ${meetingNumber} 次交手` : '本赛季首次交手' }),
  ]);

  if (playedCount === 0) {
    return el('div', { className: 'h2h-panel' }, [
      header,
      el('p', { className: 'muted', text: `${homeTeam} 与 ${awayTeam} 本赛季此前没有交手记录，这将是双方首次碰面。` }),
    ]);
  }

  const summaryBar = el('div', { className: 'h2h-summary' }, [
    el('span', { className: 'h2h-sum-side h2h-sum-home' }, [
      el('strong', { className: 'px-en', text: String(summary.homeWins) }),
      el('span', { text: ' 胜' }),
    ]),
    el('span', { className: 'h2h-sum-draw' }, [
      el('strong', { className: 'px-en', text: String(summary.draws) }),
      el('span', { text: ' 平' }),
    ]),
    el('span', { className: 'h2h-sum-side h2h-sum-away' }, [
      el('strong', { className: 'px-en', text: String(summary.awayWins) }),
      el('span', { text: ' 胜' }),
    ]),
    el('span', { className: 'h2h-sum-goals', text: `总比分 ${summary.homeGoals} : ${summary.awayGoals}` }),
    el('span', { className: 'h2h-sum-label', text: `${homeTeam} / ${awayTeam}` }),
  ]);

  return el('div', { className: 'h2h-panel' }, [
    header,
    summaryBar,
    el('div', { className: 'h2h-meetings' }, meetings.map((meeting) => meetingRow(meeting, onMatchClick))),
    highlights.length
      ? el('div', { className: 'h2h-highlights' }, [
          el('div', { className: 'h2h-highlights-title' }, [
            pixelIcon('star', { size: 12 }),
            el('span', { text: '交锋看点' }),
          ]),
          el('div', { className: 'h2h-chips' }, highlights.map((item) =>
            el('span', { className: 'h2h-chip' }, [
              el('span', { className: 'h2h-chip-icon' }, [highlightIcon(item.icon)]),
              // 跟新闻页一样，看点里提到谁就挂谁的队徽。
              (item.teams ?? []).length > 0
                ? el('span', { className: 'h2h-chip-crests' }, item.teams.map((team) => teamBadge(team)))
                : null,
              el('span', { text: item.text }),
            ])
          )),
        ])
      : null,
  ]);
}

export function renderNextMatchView(match, onEdit, suspensions = [], extras = {}) {
  return el('div', { className: 'panel next-panel' }, [
    el('h2', { text: '下一场比赛' }),
    match
      ? el('div', { className: 'row-card next-match-card' }, [
          el('div', { className: 'next-match-teams' }, [
            el('div', { className: 'next-team-side is-home' }, [
              el('span', { className: 'next-team-tag px-label', text: 'HOME' }),
              teamCell(match.homeTeam),
            ]),
            el('span', { className: 'vs-sep px-en', text: 'VS' }),
            el('div', { className: 'next-team-side is-away' }, [
              el('span', { className: 'next-team-tag px-label', text: 'AWAY' }),
              teamCell(match.awayTeam),
            ]),
          ]),
          el('div', { className: 'next-match-meta muted', text: `第 ${match.round} 轮 · 第 ${match.matchNumber} 场` }),
          suspensions.length
            ? el('div', { className: 'alert-suspension' }, [
                el('span', { className: 'alert-suspension-icon' }, [pixelIcon('warning', { size: 14 })]),
                el('span', { text: `停赛提醒：${suspensions.map((item) => `${item.name}（${item.team}，还需停赛 ${item.pendingSuspension} 场）`).join('、')}` }),
              ])
            : null,
          el('div', { className: 'next-form-band' }, [
            sectionHead('chart', '近期战绩', 'FORM · LAST 5'),
            renderVersusForm(match.homeTeam, match.awayTeam, extras.homeForm, extras.awayForm),
          ]),
          renderMatchPreview(extras.preview),
          renderHeadToHead(extras.h2h, extras.onMatchClick ?? null),
          el('div', { className: 'toolbar next-toolbar' }, [
            el('button', {
              className: 'button primary next-cta',
              type: 'button',
              onClick: () => onEdit(match),
            }, [
              el('span', { className: 'next-cta-icon' }, [pixelIcon('play', { size: 14 })]),
              el('span', { text: match.isPlayed ? '修改比分' : '录入比分' }),
            ]),
          ]),
        ])
      : emptyNextMatchState(),
  ]);
}
