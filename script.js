'use strict';

/* ============================================================
   Tennis Shot Analytics - app.js
   Phase1 試合登録 / Phase2 9分割ショット記録 / Phase3 ポイント管理
   Phase4 localStorage / Phase5 履歴 / Phase6-9 分析
   ============================================================ */

/* ---------- 定数 ---------- */

const STORAGE_KEY = 'tennis_shot_analytics_v1';

/* 選手名のない旧データに補う名前 */
const DEFAULT_PLAYER = '自分';

const ZONES = [
  { id: 'left-back',    label: '左奥', row: 'back',  col: 'left'   },
  { id: 'center-back',  label: '中奥', row: 'back',  col: 'center' },
  { id: 'right-back',   label: '右奥', row: 'back',  col: 'right'  },
  { id: 'left-mid',     label: '左中', row: 'mid',   col: 'left'   },
  { id: 'center-mid',   label: '中中', row: 'mid',   col: 'center' },
  { id: 'right-mid',    label: '右中', row: 'mid',   col: 'right'  },
  { id: 'left-front',   label: '左前', row: 'front', col: 'left'   },
  { id: 'center-front', label: '中前', row: 'front', col: 'center' },
  { id: 'right-front',  label: '右前', row: 'front', col: 'right'  }
];

const ZONE_LABEL = {};
const ZONE_COL = {};
ZONES.forEach(function (z) { ZONE_LABEL[z.id] = z.label; ZONE_COL[z.id] = z.col; });
const ZONE_IDS = ZONES.map(function (z) { return z.id; });

/* ---------- サーブ専用の位置情報 ----------
   サーブはコート外（ベースライン後方）から、相手のサービスボックスへ打つ。
   そのため打点は9分割ゾーンではなくデュース／アドの2か所で記録する。 */

const SERVE_SIDES = [
  { id: 'ad',    label: 'アドサイド',   short: 'アド',    stance: 'アドサイドから' },
  { id: 'deuce', label: 'デュースサイド', short: 'デュース', stance: 'デュースサイドから' }
];
const SERVE_SIDE_LABEL = {};
SERVE_SIDES.forEach(function (s) {
  SERVE_SIDE_LABEL[s.id] = s.label;
  // 打点はゾーンIDと同じ名前空間で扱えるようにする（分析側の表示互換）
  ZONE_LABEL[s.id + '-serve'] = s.label + '後方';
});

/* 画面左＝相手のデュースサイド（デュースから打つ対角）、画面右＝相手のアドサイド */
const SERVE_BOXES = [
  {
    id: 'deuce', label: '相手デュースサイド', from: 'デュースサイドから',
    cells: [
      { id: 'deuce-wide', course: 'wide', label: 'ワイド', zone: 'left-mid' },
      { id: 'deuce-body', course: 'body', label: 'ボディ', zone: 'left-mid' },
      { id: 'deuce-t',    course: 't',    label: 'T',     zone: 'center-mid' }
    ]
  },
  {
    id: 'ad', label: '相手アドサイド', from: 'アドサイドから',
    cells: [
      { id: 'ad-t',    course: 't',    label: 'T',     zone: 'center-mid' },
      { id: 'ad-body', course: 'body', label: 'ボディ', zone: 'right-mid' },
      { id: 'ad-wide', course: 'wide', label: 'ワイド', zone: 'right-mid' }
    ]
  }
];

const SERVE_CELL = {};
SERVE_BOXES.forEach(function (b) {
  b.cells.forEach(function (c) { SERVE_CELL[c.id] = Object.assign({ side: b.id, boxLabel: b.label }, c); });
});
const SERVE_CELL_IDS = Object.keys(SERVE_CELL);

function serveCellLabel(id) {
  const c = SERVE_CELL[id];
  return c ? SERVE_SIDE_LABEL[c.side] + '・' + c.label : '—';
}

const SHOT_TYPES = [
  { id: 'forehand',   label: 'フォアハンド',     short: 'フォア' },
  { id: 'backhand',   label: 'バックハンド',     short: 'バック' },
  { id: 'forevolley', label: 'フォアボレー',     short: 'Fボレー' },
  { id: 'backvolley', label: 'バックボレー',     short: 'Bボレー' },
  { id: 'smash',      label: 'スマッシュ',       short: 'スマッシュ' },
  { id: 'serve',      label: 'サーブ',           short: 'サーブ' },
  { id: 'return',     label: 'リターン',         short: 'リターン' },
  { id: 'drop',       label: 'ドロップショット', short: 'ドロップ' },
  { id: 'lob',        label: 'ロブ',             short: 'ロブ' },
  { id: 'other',      label: 'その他',           short: 'その他' }
];
const SHOT_LABEL = {};
const SHOT_SHORT = {};
SHOT_TYPES.forEach(function (s) { SHOT_LABEL[s.id] = s.label; SHOT_SHORT[s.id] = s.short; });

const NET_SHOTS = ['forevolley', 'backvolley', 'smash', 'drop'];

const COURSES = [
  { id: 'cross',    label: 'クロス' },
  { id: 'straight', label: 'ストレート' },
  { id: 'center',   label: 'センター' }
];
const SERVE_COURSES = [
  { id: 'wide', label: 'ワイド' },
  { id: 'body', label: 'ボディ' },
  { id: 't',    label: 'T' }
];
const COURSE_LABEL = {};
COURSES.concat(SERVE_COURSES).forEach(function (c) { COURSE_LABEL[c.id] = c.label; });

const RESULTS = [
  { id: 'winner',   label: 'Winner' },
  { id: 'opp_miss', label: '相手ミス' },
  { id: 'my_miss',  label: '自分ミス' },
  { id: 'rally',    label: 'ラリー継続' }
];
const RESULT_LABEL = {};
RESULTS.forEach(function (r) { RESULT_LABEL[r.id] = r.label; });

/* サーブの結果。内部的には通常の結果IDに対応させ、分析をそのまま使えるようにする */
const SERVE_RESULTS = [
  { id: 'winner',   label: 'サービスエース' },
  { id: 'opp_miss', label: 'リターンミス' },
  { id: 'my_miss',  label: 'フォルト', label2nd: 'ダブルフォルト' },
  { id: 'rally',    label: 'ラリーへ' }
];

const RALLY_BUCKETS = [
  { id: 'b1', label: '1〜3球',  min: 1,  max: 3 },
  { id: 'b2', label: '4〜6球',  min: 4,  max: 6 },
  { id: 'b3', label: '7〜10球', min: 7,  max: 10 },
  { id: 'b4', label: '11球以上', min: 11, max: Infinity }
];

/* ---------- 状態 ---------- */

const state = {
  view: 'match',
  matches: [],
  currentMatchId: null,
  detailMatchId: null,
  lastPlayer: '',
  playerFilterTouched: false,
  mode: 'serve',
  draft: newDraft()
};

function newDraft() {
  return {
    fromZone: null,
    toZone: null,
    shotType: null,
    course: null,
    result: null,
    serveNumber: 1,
    courseTouched: false,
    serveSide: null,
    serveTarget: null,
    serveResult: null
  };
}

/* ---------- ストレージ ---------- */

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    state.matches = Array.isArray(data.matches) ? data.matches : [];
    state.currentMatchId = data.currentMatchId || null;
    state.lastPlayer = data.lastPlayer || '';
    state.matches.forEach(migrateMatch);
  } catch (e) {
    console.error('データの読み込みに失敗しました', e);
    state.matches = [];
    state.currentMatchId = null;
  }
}

/* 選手名を持たない旧データを補完する */
function migrateMatch(m) {
  if (!m) return m;
  if (!m.player) m.player = DEFAULT_PLAYER;
  if (!Array.isArray(m.pendingShots)) m.pendingShots = [];
  if (!Array.isArray(m.points)) m.points = [];
  return m;
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 2,
      savedAt: new Date().toISOString(),
      currentMatchId: state.currentMatchId,
      lastPlayer: state.lastPlayer,
      matches: state.matches
    }));
  } catch (e) {
    console.error('保存に失敗しました', e);
    alert('保存に失敗しました。ブラウザの保存容量を確認してください。');
  }
}

/* ---------- 汎用ヘルパー ---------- */

function $(id) { return document.getElementById(id); }

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function pct(part, whole, digits) {
  if (!whole) return '—';
  return (part / whole * 100).toFixed(digits == null ? 1 : digits) + '%';
}

function pctNum(part, whole) { return whole ? part / whole * 100 : 0; }

function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function makeMatchId(dateStr) {
  const base = (dateStr || todayStr()).replace(/-/g, '');
  let n = 1;
  while (state.matches.some(function (m) { return m.matchId === base + '_' + String(n).padStart(3, '0'); })) n++;
  return base + '_' + String(n).padStart(3, '0');
}

function getMatch(id) {
  return state.matches.find(function (m) { return m.matchId === id; }) || null;
}

function currentMatch() { return getMatch(state.currentMatchId); }

/* 信頼度ラベル（サンプル数） */
function reliability(n) {
  if (n >= 30) return { cls: 'rel-high', label: '分析対象' };
  if (n >= 10) return { cls: 'rel-mid',  label: 'やや参考' };
  return { cls: 'rel-low', label: '参考値' };
}

/* Wilson score lower bound: 使用回数 × 成功率 を同時に評価する */
function wilsonLower(pos, n) {
  if (!n) return 0;
  const z = 1.96;
  const p = pos / n;
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n);
}

/* ============================================================
   初期化
   ============================================================ */

document.addEventListener('DOMContentLoaded', function () {
  loadData();
  buildCourts();
  buildInputGroups();
  bindNav();
  bindMatchForm();
  bindRecordUI();
  bindDataButtons();
  bindFilters();

  $('f-date').value = todayStr();
  // 前回記録した選手名を初期値にする
  $('f-player').value = state.lastPlayer || '';

  const resumed = state.currentMatchId && getMatch(state.currentMatchId);
  if (resumed) {
    syncModeToPending(getMatch(state.currentMatchId));
    switchView('record');
  } else {
    setMode('serve');
    switchView('match');
  }
  renderAll();
});

function renderAll() {
  renderCurrentMatchBox();
  renderRecordView();
  renderHistory();
  renderFilterOptions();
  renderAnalysis();
}

/* ---------- ナビゲーション ---------- */

function bindNav() {
  $('nav').addEventListener('click', function (e) {
    const btn = e.target.closest('.nav-btn');
    if (!btn) return;
    switchView(btn.dataset.view);
  });
}

function switchView(view) {
  state.view = view;
  document.querySelectorAll('.nav-btn').forEach(function (b) {
    b.classList.toggle('is-active', b.dataset.view === view);
  });
  document.querySelectorAll('.view').forEach(function (v) {
    v.classList.toggle('is-active', v.id === 'view-' + view);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ============================================================
   Phase 1: 試合登録
   ============================================================ */

function bindMatchForm() {
  $('match-form').addEventListener('submit', function (e) {
    e.preventDefault();
    const date = $('f-date').value || todayStr();
    const player = $('f-player').value.trim() || DEFAULT_PLAYER;
    const match = {
      matchId: makeMatchId(date),
      date: date,
      player: player,
      opponent: $('f-opponent').value.trim() || '名称未設定',
      category: $('f-category').value,
      surface: $('f-surface').value,
      myHand: $('f-myhand').value,
      opponentHand: $('f-ophand').value,
      createdAt: new Date().toISOString(),
      points: [],
      pendingShots: []
    };
    state.matches.unshift(match);
    state.currentMatchId = match.matchId;
    state.lastPlayer = player;
    state.draft = newDraft();
    saveData();
    $('f-opponent').value = '';
    renderAll();
    switchView('record');
  });
}

function renderCurrentMatchBox() {
  const box = $('current-match-box');
  const m = currentMatch();
  if (!m) {
    box.innerHTML = '<p class="muted">記録中の試合はありません。左のフォームから試合を開始してください。</p>';
    return;
  }
  const sc = computeScore(m.points);
  box.innerHTML =
    '<div class="sb-meta"><strong>' + esc(m.player) + '　vs　' + esc(m.opponent) + '</strong>' +
    '<div class="sb-tags">' +
      '<span class="tag">' + esc(m.date) + '</span>' +
      '<span class="tag">' + esc(m.category) + '</span>' +
      '<span class="tag">' + esc(m.surface) + '</span>' +
      '<span class="tag">' + esc(m.player) + ':' + esc(m.myHand) + '利き</span>' +
      '<span class="tag">' + esc(m.opponent) + ':' + esc(m.opponentHand) + '利き</span>' +
    '</div></div>' +
    '<p style="margin-top:12px;font-size:13px;color:var(--text-sub)">スコア <strong style="color:var(--text)">' +
      esc(sc.summary) + '</strong>　／　記録ポイント ' + m.points.length + '　／　記録ショット ' + countShots(m) + '</p>' +
    '<div class="action-row" style="margin-top:14px">' +
      '<button type="button" class="btn btn-primary" id="btn-goto-record">記録を続ける</button>' +
      '<button type="button" class="btn btn-outline" id="btn-finish-match">この試合の記録を終了</button>' +
    '</div>';

  $('btn-goto-record').addEventListener('click', function () { switchView('record'); });
  $('btn-finish-match').addEventListener('click', function () {
    if (!confirm('この試合の記録を終了します。データは履歴に残ります。よろしいですか？')) return;
    state.currentMatchId = null;
    saveData();
    renderAll();
  });
}

function countShots(m) {
  return m.points.reduce(function (a, p) { return a + p.shots.length; }, 0);
}

/* ============================================================
   Phase 2: コート生成とショット入力UI
   ============================================================ */

function buildCourts() {
  const opp = $('court-opponent');
  const me = $('court-me');
  // 相手コート: 奥→中→前（画面上から）
  ['back', 'mid', 'front'].forEach(function (row) { appendRow(opp, row, 'opponent'); });
  // 自分コート: 前→中→奥（ネットに近い側が上）
  ['front', 'mid', 'back'].forEach(function (row) { appendRow(me, row, 'me'); });

  opp.addEventListener('click', function (e) { onZoneClick(e, 'toZone'); });
  me.addEventListener('click', function (e) { onZoneClick(e, 'fromZone'); });

  buildServeCourt();
}

/* サーブ専用コート：相手のサービスボックス2面（各3分割）とベースライン後方の立ち位置 */
function buildServeCourt() {
  const boxes = $('serve-boxes');
  boxes.innerHTML = SERVE_BOXES.map(function (b) {
    return '<div class="serve-box" data-box="' + b.id + '">' +
      '<div class="sbox-label">' + esc(b.label) + '</div>' +
      '<div class="sbox-cells">' + b.cells.map(function (c) {
        return '<button type="button" class="sbox-cell" data-serve-zone="' + c.id + '">' + esc(c.label) + '</button>';
      }).join('') + '</div>' +
    '</div>';
  }).join('');

  const stance = $('serve-stance');
  stance.innerHTML = SERVE_SIDES.map(function (s) {
    return '<button type="button" class="stance-btn" data-serve-side="' + s.id + '">' + esc(s.stance) + '</button>';
  }).join('');

  boxes.addEventListener('click', function (e) {
    const cell = e.target.closest('.sbox-cell');
    if (!cell) return;
    const c = SERVE_CELL[cell.dataset.serveZone];
    state.draft.serveTarget = c.id;
    state.draft.serveSide = c.side;   // 対角にしか入らないので打つ側も確定する
    state.draft.course = c.course;
    renderDraftUI();
  });

  stance.addEventListener('click', function (e) {
    const btn = e.target.closest('.stance-btn');
    if (!btn) return;
    const side = btn.dataset.serveSide;
    state.draft.serveSide = side;
    // 反対側のボックスを選んでいた場合は着弾の選択を取り消す
    if (state.draft.serveTarget && SERVE_CELL[state.draft.serveTarget].side !== side) {
      state.draft.serveTarget = null;
      state.draft.course = null;
    }
    renderDraftUI();
  });
}

function appendRow(container, row, side) {
  ZONES.filter(function (z) { return z.row === row; }).forEach(function (z) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'zone';
    el.dataset.zone = z.id;
    el.dataset.side = side;
    el.textContent = z.label;
    container.appendChild(el);
  });
}

function onZoneClick(e, key) {
  const el = e.target.closest('.zone');
  if (!el) return;
  state.draft[key] = el.dataset.zone;
  if (!state.draft.courseTouched) autoCourse();
  renderDraftUI();
}

/* 打点と着弾位置からコースを自動推定（手動で上書き可能） */
function autoCourse() {
  const d = state.draft;
  if (d.shotType === 'serve') return;
  if (!d.fromZone || !d.toZone) return;
  const from = ZONE_COL[d.fromZone];
  const to = ZONE_COL[d.toZone];
  if (to === 'center') d.course = 'center';
  else if (from === to) d.course = 'straight';
  else d.course = 'cross';
}

function buildInputGroups() {
  const gType = $('group-shottype');
  // サーブはサーブモードで記録するため、ラリーの選択肢からは外す
  SHOT_TYPES.filter(function (s) { return s.id !== 'serve'; }).forEach(function (s) {
    gType.appendChild(makeToggle(s.short, 'shotType', s.id));
  });

  const gServe = $('group-servenumber');
  gServe.appendChild(makeToggle('1st', 'serveNumber', '1'));
  gServe.appendChild(makeToggle('2nd', 'serveNumber', '2'));

  const gResult = $('group-result');
  RESULTS.forEach(function (r) {
    const b = makeToggle(r.label, 'result', r.id);
    b.dataset.result = r.id;
    gResult.appendChild(b);
  });

  renderServeResultGroup();
  renderCourseGroup();

  $('mode-tabs').addEventListener('click', function (e) {
    const tab = e.target.closest('.mode-tab');
    if (!tab) return;
    setMode(tab.dataset.mode);
  });

  document.querySelectorAll('.btn-group').forEach(function (g) {
    g.addEventListener('click', function (e) {
      const btn = e.target.closest('.toggle');
      if (!btn) return;
      const key = btn.dataset.key;
      const val = btn.dataset.value;
      if (key === 'serveNumber') {
        state.draft.serveNumber = Number(val);
        renderServeResultGroup();
      } else if (key === 'serveResult') {
        state.draft.serveResult = val;
      } else if (key === 'shotType') {
        const changed = state.draft.shotType !== val;
        state.draft.shotType = val;
        if (changed) {
          state.draft.course = null;
          state.draft.courseTouched = false;
          renderCourseGroup();
          autoCourse();
        }
      } else {
        state.draft[key] = val;
        if (key === 'course') state.draft.courseTouched = true;
      }
      renderDraftUI();
    });
  });
}

function makeToggle(label, key, value) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toggle';
  b.dataset.key = key;
  b.dataset.value = value;
  b.textContent = label;
  return b;
}

function renderCourseGroup() {
  const g = $('group-course');
  g.innerHTML = '';
  COURSES.forEach(function (c) { g.appendChild(makeToggle(c.label, 'course', c.id)); });
}

/* サーブの結果ボタン。2nd では「フォルト」を「ダブルフォルト」と表示する */
function renderServeResultGroup() {
  const g = $('group-serve-result');
  g.innerHTML = '';
  SERVE_RESULTS.forEach(function (r) {
    const label = (r.label2nd && state.draft.serveNumber === 2) ? r.label2nd : r.label;
    const b = makeToggle(label, 'serveResult', r.id);
    b.dataset.result = r.id;
    g.appendChild(b);
  });
}

/* 入力モード（サーブ／ラリー）を切り替える */
function setMode(mode, keepDraft) {
  state.mode = mode;
  if (!keepDraft) {
    const serveNumber = state.draft.serveNumber;
    state.draft = newDraft();
    if (mode === 'serve') state.draft.serveNumber = serveNumber;
  }
  renderServeResultGroup();
  renderModeUI();
  renderDraftUI();
}

function renderModeUI() {
  const serveMode = state.mode === 'serve';
  document.querySelectorAll('.mode-tab').forEach(function (t) {
    t.classList.toggle('is-on', t.dataset.mode === state.mode);
  });
  $('court-serve').classList.toggle('hidden', !serveMode);
  $('court-rally').classList.toggle('hidden', serveMode);
  $('shottype-block').classList.toggle('hidden', serveMode);
  $('course-block').classList.toggle('hidden', serveMode);
  $('result-block').classList.toggle('hidden', serveMode);
  $('serve-result-block').classList.toggle('hidden', !serveMode);
  $('serve-number-block').classList.toggle('hidden', !serveMode);

  const m = currentMatch();
  const pending = m ? m.pendingShots.length : 0;
  $('btn-opponent-serve').classList.toggle('hidden', !(serveMode && pending === 0));
  $('mode-hint').textContent = serveMode
    ? (state.draft.serveNumber === 2 ? '2ndサーブを入力してください' : 'このポイントの1球目')
    : (pending === 0 ? 'リターンから記録します' : 'このポイントの ' + (pending + 1) + ' 球目');
}

/* ============================================================
   Phase 3: ショット記録とポイント管理
   ============================================================ */

function bindRecordUI() {
  $('btn-record').addEventListener('click', recordShot);
  $('btn-undo').addEventListener('click', undoShot);
  // 相手のサーブで始まるポイントは、リターンから記録する
  $('btn-opponent-serve').addEventListener('click', function () {
    setMode('rally');
    state.draft.shotType = 'return';
    renderDraftUI();
    showMsg('相手のサーブで開始します。リターンから入力してください。');
  });
  $('btn-endpoint').addEventListener('click', function () {
    $('point-end-panel').classList.toggle('hidden');
  });
  $('point-end-panel').addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-winner]');
    if (!btn) return;
    if (btn.dataset.winner === 'cancel') {
      $('point-end-panel').classList.add('hidden');
      return;
    }
    endPoint(btn.dataset.winner);
  });
}

function showMsg(text, type) {
  const el = $('record-msg');
  el.textContent = text;
  el.className = 'msg' + (type ? ' ' + type : '');
}

function recordShot() {
  const m = currentMatch();
  if (!m) return;
  return state.mode === 'serve' ? recordServe(m) : recordRallyShot(m);
}

/* サーブを1球記録する */
function recordServe(m) {
  const d = state.draft;

  const missing = [];
  if (!d.serveSide) missing.push('打つ側（デュース／アド）');
  if (!d.serveTarget) missing.push('サービスボックスの着弾位置');
  if (!d.serveResult) missing.push('結果');
  if (missing.length) {
    showMsg(missing.join('・') + ' を選んでください。', 'error');
    return;
  }

  const cell = SERVE_CELL[d.serveTarget];
  const shot = {
    shotNumber: m.pendingShots.length + 1,
    fromZone: d.serveSide + '-serve',
    toZone: cell.zone,
    shotType: 'serve',
    course: cell.course,
    result: d.serveResult,
    serveNumber: d.serveNumber,
    serveSide: d.serveSide,
    serveTarget: d.serveTarget,
    timestamp: new Date().toISOString()
  };
  m.pendingShots.push(shot);

  // 1stサーブのミスはフォルト。ポイントは終了せず2ndサーブへ進む
  const isFault = (d.serveNumber === 1 && d.serveResult === 'my_miss');

  if (isFault) {
    setMode('serve');
    state.draft.serveNumber = 2;
    renderServeResultGroup();   // 「フォルト」→「ダブルフォルト」に差し替える
    renderDraftUI();
    saveData();
    renderAll();
    showMsg('1stサーブのフォルトを記録しました。2ndサーブを入力してください。', 'ok');
    return;
  }

  if (d.serveResult === 'rally') {
    setMode('rally');
    saveData();
    renderAll();
    showMsg('サーブを記録しました。続けてラリーの1球を入力してください。', 'ok');
    return;
  }

  const winner = (d.serveResult === 'my_miss') ? 'opponent' : 'me';
  const label = d.serveResult === 'my_miss' ? 'ダブルフォルト'
    : (d.serveResult === 'winner' ? 'サービスエース' : 'リターンミス');
  endPoint(winner);
  showMsg(label + 'でポイントを確定しました（' + (winner === 'me' ? m.player : m.opponent) + ' の得点）。', 'ok');
}

/* ラリー中の1球を記録する */
function recordRallyShot(m) {
  const d = state.draft;

  const missing = [];
  if (!d.fromZone) missing.push('打点位置');
  if (!d.toZone) missing.push('相手の着弾位置');
  if (!d.shotType) missing.push('ショット種類');
  if (!d.course) missing.push('コース');
  if (!d.result) missing.push('結果');
  if (missing.length) {
    showMsg(missing.join('・') + ' を選んでください。', 'error');
    return;
  }

  const shot = {
    shotNumber: m.pendingShots.length + 1,
    fromZone: d.fromZone,
    toZone: d.toZone,
    shotType: d.shotType,
    course: d.course,
    result: d.result,
    serveNumber: null,
    timestamp: new Date().toISOString()
  };
  m.pendingShots.push(shot);

  if (d.result === 'rally') {
    setMode('rally');
    saveData();
    renderAll();
    showMsg('#' + shot.shotNumber + ' を記録しました。次の1球を入力してください。', 'ok');
  } else {
    const winner = (d.result === 'my_miss') ? 'opponent' : 'me';
    endPoint(winner);
    showMsg('ポイントを確定しました（' + (winner === 'me' ? m.player : m.opponent) + ' の得点）。', 'ok');
  }
}

function endPoint(winner) {
  const m = currentMatch();
  if (!m) return;
  if (!m.pendingShots.length) {
    showMsg('記録されたショットがありません。', 'error');
    $('point-end-panel').classList.add('hidden');
    return;
  }
  m.points.push({
    pointNumber: m.points.length + 1,
    winner: winner,
    shots: m.pendingShots
  });
  m.pendingShots = [];
  setMode('serve');
  state.draft.serveNumber = 1;
  $('point-end-panel').classList.add('hidden');
  saveData();
  renderAll();
}

/* 直前の1球を取り消す（ポイント確定済みの場合はポイントを戻す） */
function undoShot() {
  const m = currentMatch();
  if (!m) return;
  if (m.pendingShots.length) {
    m.pendingShots.pop();
  } else if (m.points.length) {
    const last = m.points.pop();
    m.pendingShots = last.shots;
    m.pendingShots.pop();
  } else {
    showMsg('取り消せる記録がありません。', 'error');
    return;
  }
  m.pendingShots.forEach(function (s, i) { s.shotNumber = i + 1; });
  syncModeToPending(m);
  saveData();
  renderAll();
  showMsg('直前の記録を取り消しました。');
}

/* 記録済みの球数から、次に入力すべきモードと1st/2ndを決める */
function syncModeToPending(m) {
  const shots = m.pendingShots;
  if (!shots.length) {
    setMode('serve');
    state.draft.serveNumber = 1;
    return;
  }
  const last = shots[shots.length - 1];
  if (last.shotType === 'serve' && last.result === 'my_miss' && last.serveNumber === 1) {
    setMode('serve');
    state.draft.serveNumber = 2;
    renderServeResultGroup();
    renderDraftUI();
    return;
  }
  setMode('rally');
}

/* ---------- 記録画面の描画 ---------- */

function renderRecordView() {
  const m = currentMatch();
  $('record-empty').classList.toggle('hidden', !!m);
  $('record-main').classList.toggle('hidden', !m);
  $('recording-banner').classList.toggle('hidden', !m);
  if (!m) return;
  renderPlayerLabels(m);
  renderScoreboard(m);
  renderDraftUI();
  renderShotHistory(m);
  renderPointLog(m);
}

/* 誰の記録かを画面の各所に反映する */
function renderPlayerLabels(m) {
  $('recording-banner').innerHTML =
    '<span class="banner-label">記録中の選手</span>' +
    '<span class="banner-player">' + esc(m.player) + '</span>' +
    '<span class="banner-vs">vs</span>' +
    '<span class="banner-opponent">' + esc(m.opponent) + '</span>' +
    '<span class="banner-meta">' + esc(m.date) + '　' + esc(m.category) + '　' + esc(m.surface) + '</span>';

  $('caption-opponent').textContent = m.opponent + ' のコート（着弾位置をクリック）';
  $('caption-me').textContent = m.player + ' のコート（打点位置をクリック）';
  $('caption-serve-target').textContent = m.opponent + ' のサービスボックス（着弾位置をクリック）';
  $('caption-serve-side').textContent = m.player + ' のベースライン後方（打つ側をクリック）';
  $('btn-winner-me').textContent = m.player;
  $('btn-winner-opp').textContent = m.opponent;
}

function renderScoreboard(m) {
  const sc = computeScore(m.points);
  const won = m.points.filter(function (p) { return p.winner === 'me'; }).length;
  $('scoreboard').innerHTML =
    '<div class="sb-meta"><strong>' + esc(m.player) + '　vs　' + esc(m.opponent) + '</strong>' +
      '<div class="sb-tags">' +
        '<span class="tag">' + esc(m.date) + '</span>' +
        '<span class="tag">' + esc(m.surface) + '</span>' +
        '<span class="tag">' + esc(m.category) + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="sb-score">' +
      '<div class="sb-block"><div class="sb-block-label">セット</div><div class="sb-block-value small">' + esc(sc.setsText) + '</div></div>' +
      '<div class="sb-sep"></div>' +
      '<div class="sb-block"><div class="sb-block-label">ゲーム</div><div class="sb-block-value">' + sc.games.me + ' - ' + sc.games.opp + '</div></div>' +
      '<div class="sb-sep"></div>' +
      '<div class="sb-block"><div class="sb-block-label">' + (sc.finished ? '試合' : (sc.tiebreak ? 'タイブレーク' : 'ポイント')) + '</div>' +
        '<div class="sb-block-value' + (sc.finished ? ' small' : '') + '">' + esc(sc.finished ? '終了' : sc.gameText) + '</div></div>' +
      '<div class="sb-sep"></div>' +
      '<div class="sb-block"><div class="sb-block-label">' + esc(m.player) + ' のポイント取得率</div><div class="sb-block-value">' + pct(won, m.points.length, 0) + '</div>' +
        '<div class="kpi-note">' + won + ' / ' + m.points.length + '</div></div>' +
    '</div>';
}

function renderDraftUI() {
  const d = state.draft;
  document.querySelectorAll('#court-opponent .zone').forEach(function (el) {
    el.classList.toggle('is-selected', el.dataset.zone === d.toZone);
  });
  document.querySelectorAll('#court-me .zone').forEach(function (el) {
    el.classList.toggle('is-selected', el.dataset.zone === d.fromZone);
  });
  document.querySelectorAll('.toggle').forEach(function (b) {
    const key = b.dataset.key;
    const val = key === 'serveNumber' ? String(d.serveNumber) : d[key];
    b.classList.toggle('is-on', val === b.dataset.value);
  });

  // サーブコートの選択状態
  document.querySelectorAll('.sbox-cell').forEach(function (el) {
    el.classList.toggle('is-selected', el.dataset.serveZone === d.serveTarget);
    const side = SERVE_CELL[el.dataset.serveZone].side;
    el.classList.toggle('is-dim', !!d.serveSide && d.serveSide !== side);
  });
  document.querySelectorAll('.stance-btn').forEach(function (el) {
    el.classList.toggle('is-selected', el.dataset.serveSide === d.serveSide);
  });

  renderModeUI();

  const parts = [];
  if (state.mode === 'serve') {
    parts.push((d.serveNumber === 2 ? '2nd' : '1st') + ' <strong>サーブ</strong>');
    parts.push('打つ側 <strong>' + (d.serveSide ? SERVE_SIDE_LABEL[d.serveSide] : '—') + '</strong>');
    parts.push('着弾 <strong>' + (d.serveTarget ? serveCellLabel(d.serveTarget) : '—') + '</strong>');
    parts.push('結果 <strong>' + (d.serveResult ? serveResultLabel(d.serveResult, d.serveNumber) : '—') + '</strong>');
  } else {
    parts.push('打点 <strong>' + (d.fromZone ? ZONE_LABEL[d.fromZone] : '—') + '</strong>');
    parts.push('着弾 <strong>' + (d.toZone ? ZONE_LABEL[d.toZone] : '—') + '</strong>');
    parts.push('ショット <strong>' + (d.shotType ? SHOT_LABEL[d.shotType] : '—') + '</strong>');
    parts.push('コース <strong>' + (d.course ? COURSE_LABEL[d.course] : '—') + '</strong>');
    parts.push('結果 <strong>' + (d.result ? RESULT_LABEL[d.result] : '—') + '</strong>');
  }
  $('selection-summary').innerHTML = parts.join('　/　');
}

function serveResultLabel(id, serveNumber) {
  const r = SERVE_RESULTS.find(function (x) { return x.id === id; });
  if (!r) return RESULT_LABEL[id] || id;
  return (r.label2nd && serveNumber === 2) ? r.label2nd : r.label;
}

function renderShotHistory(m) {
  const box = $('shot-history');
  if (!m.pendingShots.length) {
    box.innerHTML = '<p class="muted">まだショットが記録されていません。コートをクリックして1球目を記録してください。</p>';
    return;
  }
  box.innerHTML = m.pendingShots.map(function (s) {
    return '<div class="shot-row">' +
      '<span class="shot-no">#' + s.shotNumber + '</span>' +
      '<span class="shot-body">' + shotText(s) + '</span>' +
      resultPill(s.result, s) +
    '</div>';
  }).join('');
}

/* 1球の内容を文章にする。サーブは専用の表記にする */
function shotText(s) {
  if (s.shotType === 'serve') {
    const target = s.serveTarget ? serveCellLabel(s.serveTarget)
      : (COURSE_LABEL[s.course] || ZONE_LABEL[s.toZone] || '—');
    return 'サーブ' + serveTag(s) + '　' +
      esc(s.serveSide ? SERVE_SIDE_LABEL[s.serveSide] + 'から' : '') +
      '<span class="arrow">→</span>' + esc(target);
  }
  return esc(SHOT_SHORT[s.shotType]) +
    '　' + esc(ZONE_LABEL[s.fromZone] || '—') + '<span class="arrow">→</span>' + esc(ZONE_LABEL[s.toZone] || '—') +
    '　<span class="muted">' + esc(COURSE_LABEL[s.course] || '') + '</span>';
}

function serveTag(s) {
  if (!s.serveNumber) return '';
  return '<span class="muted">（' + (s.serveNumber === 1 ? '1st' : '2nd') + '）</span>';
}

function resultPill(result, shot) {
  const label = (shot && shot.shotType === 'serve')
    ? serveResultLabel(result, shot.serveNumber)
    : RESULT_LABEL[result];
  if (result === 'winner' || result === 'opp_miss') return '<span class="pill pill-win">' + esc(label) + '</span>';
  if (result === 'my_miss') return '<span class="pill pill-lose">' + esc(label) + '</span>';
  return '<span class="pill pill-neutral">' + esc(label) + '</span>';
}

function renderPointLog(m) {
  const box = $('point-log');
  if (!m.points.length) {
    box.innerHTML = '<p class="muted">確定したポイントはまだありません。</p>';
    return;
  }
  const recent = m.points.slice(-12).reverse();
  box.innerHTML = recent.map(function (p) {
    const last = p.shots[p.shots.length - 1];
    return '<div class="log-row">' +
      '<span class="shot-no">P' + p.pointNumber + '</span>' +
      '<span class="shot-body">' + p.shots.filter(function (s) { return !isFaultShot(s); }).length + '球　' +
        esc(last.shotType === 'serve' ? 'サーブ' : SHOT_SHORT[last.shotType]) +
        '<span class="arrow">→</span>' +
        esc(last.shotType === 'serve' && last.serveTarget ? serveCellLabel(last.serveTarget) : ZONE_LABEL[last.toZone]) +
        '　<span class="muted">' + esc(serveOrResultLabel(last)) + '</span></span>' +
      winnerPill(p.winner, m) +
    '</div>';
  }).join('');
}

function serveOrResultLabel(s) {
  return s.shotType === 'serve' ? serveResultLabel(s.result, s.serveNumber) : RESULT_LABEL[s.result];
}

/* ポイント獲得者を名前で表示する */
function winnerPill(winner, m) {
  return winner === 'me'
    ? '<span class="pill pill-win">' + esc(m.player) + '</span>'
    : '<span class="pill pill-lose">' + esc(m.opponent) + '</span>';
}

/* ---------- スコア計算（4ゲーム先取ではなく通常のテニススコア） ---------- */

function computeScore(points) {
  const P = ['0', '15', '30', '40'];
  let pm = 0, po = 0, gm = 0, go = 0, sm = 0, so = 0;
  const sets = [];
  let tiebreak = false;
  let finished = false;

  points.forEach(function (p) {
    if (finished) return;
    const meWon = p.winner === 'me';
    if (meWon) pm++; else po++;

    tiebreak = (gm === 6 && go === 6);
    const need = tiebreak ? 7 : 4;
    const hi = Math.max(pm, po), lo = Math.min(pm, po);
    if (hi >= need && hi - lo >= 2) {
      if (pm > po) gm++; else go++;
      pm = 0; po = 0;
      const ghi = Math.max(gm, go), glo = Math.min(gm, go);
      if ((ghi >= 6 && ghi - glo >= 2) || ghi === 7) {
        sets.push(gm + '-' + go);
        if (gm > go) sm++; else so++;
        gm = 0; go = 0;
        if (sm === 2 || so === 2) finished = true;
      }
    }
    tiebreak = (gm === 6 && go === 6);
  });

  let gameText;
  if (tiebreak) {
    gameText = pm + ' - ' + po;
  } else if (pm >= 3 && po >= 3) {
    if (pm === po) gameText = '40 - 40';
    else if (pm > po) gameText = 'AD - 40';
    else gameText = '40 - AD';
  } else {
    gameText = P[Math.min(pm, 3)] + ' - ' + P[Math.min(po, 3)];
  }

  const setsText = sets.length ? sets.join(' / ') : sm + ' - ' + so;
  const currentSet = gm + '-' + go;
  const summary = finished
    ? sets.join(', ')
    : (sets.length ? sets.join(', ') + ', ' : '') + currentSet;

  return {
    points: { me: pm, opp: po },
    games: { me: gm, opp: go },
    setsWon: { me: sm, opp: so },
    sets: sets,
    setsText: setsText,
    gameText: gameText,
    tiebreak: tiebreak,
    finished: finished,
    summary: summary
  };
}

/* ============================================================
   Phase 5: 試合結果・履歴
   ============================================================ */

function renderHistory() {
  const box = $('history-list');
  if (!state.matches.length) {
    box.innerHTML = '<p class="muted">保存された試合はありません。</p>';
    $('history-detail-card').classList.add('hidden');
    return;
  }

  const rows = state.matches.map(function (m) {
    const sc = computeScore(m.points);
    const won = m.points.filter(function (p) { return p.winner === 'me'; }).length;
    const shots = countShots(m);
    const isCurrent = m.matchId === state.currentMatchId;
    return '<tr class="clickable" data-id="' + esc(m.matchId) + '">' +
      '<td>' + esc(m.date) + (isCurrent ? ' <span class="pill pill-neutral">記録中</span>' : '') + '</td>' +
      '<td class="strong">' + esc(m.player) + '</td>' +
      '<td>' + esc(m.opponent) + '</td>' +
      '<td>' + esc(m.surface) + '</td>' +
      '<td>' + esc(sc.summary) + '</td>' +
      '<td class="num">' + m.points.length + '</td>' +
      '<td class="num">' + pct(won, m.points.length, 1) + '</td>' +
      '<td class="num">' + shots + '</td>' +
      '<td class="num"><button type="button" class="btn btn-sm btn-danger" data-delete="' + esc(m.matchId) + '">削除</button></td>' +
    '</tr>';
  }).join('');

  box.innerHTML =
    '<table class="table"><thead><tr>' +
      '<th>日付</th><th>選手</th><th>対戦相手</th><th>サーフェス</th><th>スコア</th>' +
      '<th class="num">ポイント数</th><th class="num">ポイント取得率</th><th class="num">総ショット数</th><th></th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>';

  box.querySelectorAll('tr.clickable').forEach(function (tr) {
    tr.addEventListener('click', function (e) {
      if (e.target.closest('[data-delete]')) return;
      state.detailMatchId = tr.dataset.id;
      renderMatchDetail();
    });
  });
  box.querySelectorAll('[data-delete]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const id = btn.dataset.delete;
      const m = getMatch(id);
      if (!m) return;
      if (!confirm(m.date + '　' + m.player + ' vs ' + m.opponent + ' の試合データを削除します。よろしいですか？')) return;
      state.matches = state.matches.filter(function (x) { return x.matchId !== id; });
      if (state.currentMatchId === id) state.currentMatchId = null;
      if (state.detailMatchId === id) state.detailMatchId = null;
      saveData();
      renderAll();
    });
  });

  if (state.detailMatchId) renderMatchDetail();
}

function renderMatchDetail() {
  const m = getMatch(state.detailMatchId);
  const card = $('history-detail-card');
  if (!m) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');

  const sc = computeScore(m.points);
  const won = m.points.filter(function (p) { return p.winner === 'me'; }).length;
  const shots = countShots(m);

  const head = [
    ['記録した選手', m.player], ['対戦相手', m.opponent], ['日付', m.date],
    ['区分', m.category], ['サーフェス', m.surface],
    [m.player + ' の利き手', m.myHand], [m.opponent + ' の利き手', m.opponentHand],
    ['スコア', sc.summary],
    [m.player + ' のポイント取得率', pct(won, m.points.length, 1)], ['総ショット数', String(shots)]
  ].map(function (kv) {
    return '<div><div class="detail-item-label">' + esc(kv[0]) + '</div><div class="detail-item-value">' + esc(kv[1]) + '</div></div>';
  }).join('');

  const pointsHtml = m.points.length ? m.points.map(function (p) {
    const shotsHtml = p.shots.map(function (s) {
      return '<div class="shot-row"><span class="shot-no">#' + s.shotNumber + '</span>' +
        '<span class="shot-body">' + shotText(s) + '</span>' +
        resultPill(s.result, s) + '</div>';
    }).join('');
    return '<div class="point-block"><div class="point-block-head">ポイント ' + p.pointNumber +
      '　<span class="muted">' + p.shots.length + '球</span>' +
      winnerPill(p.winner, m) +
      '</div>' + shotsHtml + '</div>';
  }).join('') : '<p class="muted">ポイントが記録されていません。</p>';

  $('history-detail').innerHTML =
    '<div class="detail-head">' + head + '</div>' +
    '<div class="action-row" style="margin-bottom:14px">' +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-edit-match">試合情報を編集</button>' +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-resume-match">この試合の記録を再開</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-close-detail">閉じる</button>' +
    '</div>' +
    '<div id="edit-form-box"></div>' +
    pointsHtml;

  $('btn-close-detail').addEventListener('click', function () {
    state.detailMatchId = null;
    $('history-detail-card').classList.add('hidden');
  });
  $('btn-resume-match').addEventListener('click', function () {
    state.currentMatchId = m.matchId;
    if (!Array.isArray(m.pendingShots)) m.pendingShots = [];
    state.draft = newDraft();
    saveData();
    renderAll();
    switchView('record');
  });
  $('btn-edit-match').addEventListener('click', function () { renderEditForm(m); });
}

function renderEditForm(m) {
  const box = $('edit-form-box');
  box.innerHTML =
    '<div class="card" style="background:var(--bg);box-shadow:none">' +
      '<div class="form-grid">' +
        '<label class="field"><span class="field-label">記録する選手</span><input type="text" id="e-player" list="player-names" value="' + esc(m.player) + '"></label>' +
        '<label class="field"><span class="field-label">対戦相手</span><input type="text" id="e-opponent" list="opponent-names" value="' + esc(m.opponent) + '"></label>' +
        '<label class="field"><span class="field-label">試合日</span><input type="date" id="e-date" value="' + esc(m.date) + '"></label>' +
        '<label class="field"><span class="field-label">区分</span>' + selectHtml('e-category', ['公式大会', '練習試合', '団体戦', 'その他'], m.category) + '</label>' +
        '<label class="field"><span class="field-label">サーフェス</span>' + selectHtml('e-surface', ['ハード', 'オムニ', 'クレー', 'その他'], m.surface) + '</label>' +
        '<label class="field"><span class="field-label">選手の利き手</span>' + selectHtml('e-myhand', ['右', '左'], m.myHand) + '</label>' +
        '<label class="field"><span class="field-label">対戦相手の利き手</span>' + selectHtml('e-ophand', ['右', '左'], m.opponentHand) + '</label>' +
      '</div>' +
      '<div class="action-row" style="margin-top:12px">' +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-save-edit">変更を保存</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="btn-cancel-edit">キャンセル</button>' +
      '</div>' +
    '</div>';

  $('btn-save-edit').addEventListener('click', function () {
    m.date = $('e-date').value || m.date;
    m.player = $('e-player').value.trim() || m.player;
    m.opponent = $('e-opponent').value.trim() || m.opponent;
    m.category = $('e-category').value;
    m.surface = $('e-surface').value;
    m.myHand = $('e-myhand').value;
    m.opponentHand = $('e-ophand').value;
    saveData();
    renderAll();
    renderMatchDetail();
  });
  $('btn-cancel-edit').addEventListener('click', function () { box.innerHTML = ''; });
}

function selectHtml(id, options, selected) {
  return '<select id="' + id + '">' + options.map(function (o) {
    return '<option value="' + esc(o) + '"' + (o === selected ? ' selected' : '') + '>' + esc(o) + '</option>';
  }).join('') + '</select>';
}

/* ============================================================
   データ管理（エクスポート／インポート／全削除）
   ============================================================ */

function bindDataButtons() {
  $('btn-export').addEventListener('click', function () {
    const blob = new Blob([JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), matches: state.matches }, null, 2)],
      { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tennis_shot_data_' + todayStr().replace(/-/g, '') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  $('btn-import').addEventListener('click', function () { $('import-file').click(); });

  $('import-file').addEventListener('change', function (e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const data = JSON.parse(reader.result);
        const list = Array.isArray(data) ? data : data.matches;
        if (!Array.isArray(list)) throw new Error('形式が違います');
        let added = 0;
        list.forEach(function (m) {
          if (!m || !m.matchId || !Array.isArray(m.points)) return;
          migrateMatch(m);
          if (getMatch(m.matchId)) {
            m.matchId = m.matchId + '_imp' + Math.floor(Math.random() * 900 + 100);
          }
          state.matches.push(m);
          added++;
        });
        state.matches.sort(function (a, b) { return (a.date < b.date) ? 1 : -1; });
        saveData();
        renderAll();
        alert(added + ' 件の試合を読み込みました。');
      } catch (err) {
        alert('読み込めませんでした。JSONの形式を確認してください。');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  $('btn-clear-all').addEventListener('click', function () {
    if (!confirm('保存されているすべての試合データを削除します。元に戻せません。よろしいですか？')) return;
    state.matches = [];
    state.currentMatchId = null;
    state.detailMatchId = null;
    saveData();
    renderAll();
  });
}

/* ============================================================
   Phase 6-9: 分析
   ============================================================ */

function bindFilters() {
  ['filter-player', 'filter-match', 'filter-opponent', 'filter-surface', 'filter-ophand'].forEach(function (id) {
    $(id).addEventListener('change', renderAnalysis);
  });
  $('filter-player').addEventListener('change', function () { state.playerFilterTouched = true; });
}

function uniqueValues(key) {
  const list = [];
  state.matches.forEach(function (m) {
    if (m[key] && list.indexOf(m[key]) < 0) list.push(m[key]);
  });
  return list;
}

function optionsHtml(list) {
  return '<option value="all">すべて</option>' + list.map(function (v) {
    return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
  }).join('');
}

function renderFilterOptions() {
  const keep = {
    player: $('filter-player').value,
    match: $('filter-match').value,
    opponent: $('filter-opponent').value,
    surface: $('filter-surface').value
  };

  const players = uniqueValues('player');

  $('filter-player').innerHTML = optionsHtml(players);
  $('filter-match').innerHTML = '<option value="all">すべて</option>' + state.matches.map(function (m) {
    return '<option value="' + esc(m.matchId) + '">' + esc(m.date) + '　' + esc(m.player) + ' vs ' + esc(m.opponent) + '</option>';
  }).join('');
  $('filter-opponent').innerHTML = optionsHtml(uniqueValues('opponent'));
  $('filter-surface').innerHTML = optionsHtml(uniqueValues('surface'));

  // 自分で選び直すまでは、選手が1人なら その選手、複数いれば すべて を対象にする
  if (!state.playerFilterTouched) keep.player = players.length === 1 ? players[0] : 'all';
  if (keep.player) $('filter-player').value = keep.player;
  if (keep.match) $('filter-match').value = keep.match;
  if (keep.opponent) $('filter-opponent').value = keep.opponent;
  if (keep.surface) $('filter-surface').value = keep.surface;
  // 選手が1人だけならその選手を初期選択にする
  if (!$('filter-player').value) $('filter-player').value = players.length === 1 ? players[0] : 'all';
  if (!$('filter-match').value) $('filter-match').value = 'all';
  if (!$('filter-opponent').value) $('filter-opponent').value = 'all';
  if (!$('filter-surface').value) $('filter-surface').value = 'all';

  // 試合登録・編集フォームの入力候補
  $('player-names').innerHTML = players.map(function (p) { return '<option value="' + esc(p) + '">'; }).join('');
  $('opponent-names').innerHTML = uniqueValues('opponent').map(function (o) {
    return '<option value="' + esc(o) + '">';
  }).join('');
}

function filteredMatches() {
  const fp = $('filter-player').value;
  const fm = $('filter-match').value;
  const fo = $('filter-opponent').value;
  const fs = $('filter-surface').value;
  const fh = $('filter-ophand').value;
  return state.matches.filter(function (m) {
    if (fp !== 'all' && m.player !== fp) return false;
    if (fm !== 'all' && m.matchId !== fm) return false;
    if (fo !== 'all' && m.opponent !== fo) return false;
    if (fs !== 'all' && m.surface !== fs) return false;
    if (fh !== 'all' && m.opponentHand !== fh) return false;
    return true;
  });
}

/* 絞り込み結果に含まれる選手名（表示用） */
function targetPlayerName(matches) {
  const names = [];
  matches.forEach(function (m) { if (names.indexOf(m.player) < 0) names.push(m.player); });
  if (!names.length) return '—';
  if (names.length === 1) return names[0];
  return names.length + ' 名の合算（' + names.join('・') + '）';
}

/* 分析用のフラットなデータを作る */
function buildDataset(matches) {
  const shots = [];
  const points = [];
  matches.forEach(function (m) {
    m.points.forEach(function (p) {
      // フォルトは「打った球」ではあるがラリーの長さには数えない
      const rallyLength = p.shots.filter(function (s) { return !isFaultShot(s); }).length;
      const ctx = {
        matchId: m.matchId, player: m.player, opponent: m.opponent, surface: m.surface,
        myHand: m.myHand, opponentHand: m.opponentHand, pointWinner: p.winner,
        rallyLength: rallyLength, pointNumber: p.pointNumber
      };
      points.push({ ctx: ctx, shots: p.shots, rallyLength: rallyLength });
      p.shots.forEach(function (s, i) {
        shots.push({
          fromZone: s.fromZone, toZone: s.toZone, shotType: s.shotType,
          course: s.course, result: s.result, serveNumber: s.serveNumber,
          serveSide: s.serveSide, serveTarget: s.serveTarget,
          index: i, isLast: i === p.shots.length - 1, ctx: ctx
        });
      });
    });
  });
  return { shots: shots, points: points, matches: matches };
}

function blankStat() {
  return { count: 0, winner: 0, oppMiss: 0, myMiss: 0, pointWon: 0 };
}

/* 1stサーブのフォルト */
function isFaultShot(s) {
  return s.shotType === 'serve' && s.result === 'my_miss' && s.serveNumber === 1;
}

/* サーブは打点も着弾も別世界なので、ラリーの配球分析からは外す */
function rallyShots(ds) {
  return ds.shots.filter(function (s) { return s.shotType !== 'serve'; });
}

function addStat(st, s) {
  st.count++;
  if (s.result === 'winner') st.winner++;
  else if (s.result === 'opp_miss') st.oppMiss++;
  else if (s.result === 'my_miss') st.myMiss++;
  if (s.ctx.pointWinner === 'me') st.pointWon++;
}

/* 画面上部に「誰の分析か」を常に出す */
function renderAnalysisTarget(ds, matches) {
  const el = $('analysis-target');
  if (!state.matches.length) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const opponents = [];
  matches.forEach(function (m) { if (opponents.indexOf(m.opponent) < 0) opponents.push(m.opponent); });
  el.innerHTML =
    '<span class="banner-label">分析対象</span>' +
    '<span class="banner-player">' + esc(ds.playerName) + '</span>' +
    '<span class="banner-meta">試合 ' + matches.length + ' 件　／　対戦相手 ' +
      (opponents.length ? esc(opponents.join('・')) : '—') + '</span>';
}

function renderAnalysis() {
  const box = $('analysis-content');
  const matches = filteredMatches();
  const ds = buildDataset(matches);
  ds.playerName = targetPlayerName(matches);

  renderAnalysisTarget(ds, matches);

  if (!ds.shots.length) {
    box.innerHTML = '<div class="card empty-state">分析できるショットデータがありません。まずはショットを記録してください。</div>';
    return;
  }

  let html = '';
  html += renderSummaryCard(ds);
  html += renderHeatmapCard(ds);
  html += renderZoneTableCard(ds);
  html += renderPatternCard(ds);
  html += renderShotTypeCard(ds);
  html += renderRallyCard(ds);
  html += renderSequenceCard(ds);
  html += renderServeCard(ds);
  html += renderStyleCard(ds);
  box.innerHTML = html;
}

/* ---------- 概要 ---------- */

function renderSummaryCard(ds) {
  const totalPoints = ds.points.length;
  const won = ds.points.filter(function (p) { return p.ctx.pointWinner === 'me'; }).length;
  const winners = ds.shots.filter(function (s) { return s.result === 'winner'; }).length;
  const myMiss = ds.shots.filter(function (s) { return s.result === 'my_miss'; }).length;
  const rallyTotal = ds.points.reduce(function (a, p) { return a + p.rallyLength; }, 0);
  const avgRally = totalPoints ? (rallyTotal / totalPoints).toFixed(1) : '0';

  let notice = '';
  if (totalPoints < 30) {
    notice = '<div class="notice">データ不足：あと ' + (30 - totalPoints) + ' ポイント記録すると分析精度が向上します。</div>';
  }

  return '<div class="card">' +
    '<h2 class="card-title">' + esc(ds.playerName) + ' のサマリー</h2>' + notice +
    '<div class="kpi-row">' +
      kpi('ポイント取得率', pct(won, totalPoints, 1), won + ' / ' + totalPoints + ' ポイント') +
      kpi('総ショット数', String(ds.shots.length), '対象試合 ' + ds.matches.length + ' 件') +
      kpi('Winner率', pct(winners, ds.shots.length, 1), winners + ' 本') +
      kpi('ミス率', pct(myMiss, ds.shots.length, 1), '平均ラリー ' + avgRally + ' 球') +
    '</div></div>';
}

function kpi(label, value, note) {
  return '<div class="kpi"><div class="kpi-label">' + esc(label) + '</div>' +
    '<div class="kpi-value">' + esc(value) + '</div>' +
    '<div class="kpi-note">' + esc(note) + '</div></div>';
}

/* ---------- ヒートマップ ---------- */

function renderHeatmapCard(ds) {
  const stats = {};
  const shots = rallyShots(ds);
  ZONE_IDS.forEach(function (z) { stats[z] = blankStat(); });
  shots.forEach(function (s) { if (stats[s.toZone]) addStat(stats[s.toZone], s); });

  const total = shots.length;
  let max = 0;
  ZONE_IDS.forEach(function (z) { max = Math.max(max, stats[z].count); });

  const cells = ['back', 'mid', 'front'].map(function (row) {
    return ZONES.filter(function (z) { return z.row === row; }).map(function (z) {
      const st = stats[z.id];
      const ratio = max ? st.count / max : 0;
      const alpha = (0.06 + ratio * 0.86).toFixed(2);
      const textColor = ratio > 0.55 ? '#ffffff' : 'var(--text)';
      return '<div class="hm-cell" style="background:rgba(15,111,222,' + alpha + ');color:' + textColor + '">' +
        '<span class="hm-zone">' + esc(z.label) + '</span>' +
        '<span class="hm-pct">' + pct(st.count, total, 0) + '</span>' +
        '<span class="hm-count">' + st.count + '本</span>' +
      '</div>';
    }).join('');
  }).join('');

  return '<div class="card">' +
    '<h2 class="card-title">' + esc(ds.playerName) + ' の配球ヒートマップ（ラリー・サーブ除く）</h2>' +
    '<div class="heatmap-wrap">' +
      '<div class="heatmap">' + cells + '</div>' +
      '<div class="legend">' +
        '<div>色が濃いゾーンほど、そこへ打った割合が高いことを示します。</div>' +
        '<div class="legend-bar"></div>' +
        '<div>少ない　←　配球割合　→　多い</div>' +
        '<div style="margin-top:10px">画面上段が相手コートの奥、下段がネット際です。</div>' +
        '<div style="margin-top:10px">サーブはサービスボックスが対象のため、下の「サーブ分析」で別に集計しています。</div>' +
      '</div>' +
    '</div></div>';
}

/* ---------- ゾーン別（得意コース） ---------- */

function renderZoneTableCard(ds) {
  const stats = {};
  const shots = rallyShots(ds);
  ZONE_IDS.forEach(function (z) { stats[z] = blankStat(); });
  shots.forEach(function (s) { if (stats[s.toZone]) addStat(stats[s.toZone], s); });
  const total = shots.length;

  const rows = ZONE_IDS.slice().sort(function (a, b) {
    return wilsonLower(stats[b].pointWon, stats[b].count) - wilsonLower(stats[a].pointWon, stats[a].count);
  }).map(function (z) {
    const st = stats[z];
    const rel = reliability(st.count);
    return '<tr>' +
      '<td class="strong">' + esc(ZONE_LABEL[z]) + '</td>' +
      '<td class="num">' + st.count + '</td>' +
      '<td class="num">' + pct(st.count, total, 1) + '</td>' +
      '<td class="num">' + pct(st.winner, st.count, 1) + '</td>' +
      '<td class="num">' + pct(st.oppMiss, st.count, 1) + '</td>' +
      '<td class="num">' + pct(st.myMiss, st.count, 1) + '</td>' +
      '<td class="num strong">' + pct(st.pointWon, st.count, 1) + '</td>' +
      '<td><span class="reliability ' + rel.cls + '">' + rel.label + '</span></td>' +
    '</tr>';
  }).join('');

  return '<div class="card">' +
    '<h2 class="card-title">ゾーン別分析（得意コース／苦手コース）</h2>' +
    '<p class="section-sub">ラリーの配球のみを対象にしています。ポイント取得率は、使用回数を加味した信頼区間の下限で並べています。</p>' +
    '<table class="table"><thead><tr>' +
      '<th>着弾ゾーン</th><th class="num">使用回数</th><th class="num">使用率</th>' +
      '<th class="num">Winner率</th><th class="num">相手ミス率</th><th class="num">自分ミス率</th>' +
      '<th class="num">ポイント取得率</th><th>信頼度</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

/* ---------- 打点 → 着弾のパターン ---------- */

function renderPatternCard(ds) {
  const map = {};
  rallyShots(ds).forEach(function (s) {
    const key = s.fromZone + '>' + s.toZone;
    if (!map[key]) map[key] = blankStat();
    addStat(map[key], s);
  });

  const list = Object.keys(map).map(function (k) {
    const st = map[k];
    const parts = k.split('>');
    return {
      label: ZONE_LABEL[parts[0]] + ' → ' + ZONE_LABEL[parts[1]],
      st: st,
      score: wilsonLower(st.pointWon, st.count)
    };
  }).filter(function (x) { return x.st.count >= 3; });

  const best = list.slice().sort(function (a, b) { return b.score - a.score; }).slice(0, 8);
  const worst = list.slice().sort(function (a, b) { return a.score - b.score; }).slice(0, 5);

  function rankRows(items) {
    if (!items.length) return '<p class="muted">3回以上使用したパターンがまだありません。</p>';
    return items.map(function (x, i) {
      const rel = reliability(x.st.count);
      return '<div class="rank-row">' +
        '<span class="rank-no">' + (i + 1) + '</span>' +
        '<span class="rank-main">' + esc(x.label) +
          '<span class="rank-sub">　' + x.st.count + '回 / Winner ' + x.st.winner +
          ' / 相手ミス ' + x.st.oppMiss + ' / 自分ミス ' + x.st.myMiss + '</span></span>' +
        '<span class="reliability ' + rel.cls + '">' + rel.label + '</span>' +
        '<span class="rank-value">' + pct(x.st.pointWon, x.st.count, 1) + '</span>' +
      '</div>';
    }).join('');
  }

  return '<div class="card">' +
    '<h2 class="card-title">コース別分析（' + esc(ds.playerName) + ' の打点 → 相手の着弾位置）</h2>' +
    '<div class="grid-2">' +
      '<div><div class="section-title">得意パターン</div>' +
        '<p class="section-sub">使用回数と成功率を合わせて評価した上位パターンです。</p>' + rankRows(best) + '</div>' +
      '<div><div class="section-title">苦手パターン</div>' +
        '<p class="section-sub">ポイント取得率が伸びていない組み合わせです。</p>' + rankRows(worst) + '</div>' +
    '</div></div>';
}

/* ---------- ショット種類別 ---------- */

function renderShotTypeCard(ds) {
  const map = {};
  ds.shots.forEach(function (s) {
    if (!map[s.shotType]) map[s.shotType] = blankStat();
    addStat(map[s.shotType], s);
  });

  const used = SHOT_TYPES.filter(function (t) { return map[t.id]; });
  const rows = used.map(function (t) {
    const st = map[t.id];
    const rel = reliability(st.count);
    return '<tr>' +
      '<td class="strong">' + esc(t.label) + '</td>' +
      '<td class="num">' + st.count + '</td>' +
      '<td class="num">' + pct(st.count, ds.shots.length, 1) + '</td>' +
      '<td class="num">' + pct(st.winner, st.count, 1) + '</td>' +
      '<td class="num">' + pct(st.oppMiss, st.count, 1) + '</td>' +
      '<td class="num">' + pct(st.myMiss, st.count, 1) + '</td>' +
      '<td class="num strong">' + pct(st.pointWon, st.count, 1) + '</td>' +
      '<td><span class="reliability ' + rel.cls + '">' + rel.label + '</span></td>' +
    '</tr>';
  }).join('');

  const bars = used.slice().sort(function (a, b) {
    return pctNum(map[b.id].pointWon, map[b.id].count) - pctNum(map[a.id].pointWon, map[a.id].count);
  }).map(function (t) {
    const st = map[t.id];
    const v = pctNum(st.pointWon, st.count);
    return bar(t.label, v, pct(st.pointWon, st.count, 1) + '（' + st.count + '回）', 'win');
  }).join('');

  return '<div class="card">' +
    '<h2 class="card-title">ショット種類別分析</h2>' +
    '<table class="table"><thead><tr>' +
      '<th>ショット</th><th class="num">使用回数</th><th class="num">使用率</th>' +
      '<th class="num">Winner率</th><th class="num">相手ミス率</th><th class="num">自分ミス率</th>' +
      '<th class="num">ポイント取得率</th><th>信頼度</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="section-title" style="margin-top:20px">ショット別ポイント取得率</div>' +
    '<p class="section-sub">棒の長さがポイント取得率を表します。</p>' + bars +
  '</div>';
}

function bar(label, value, valueText, cls) {
  const w = Math.max(0, Math.min(100, value));
  return '<div class="bar-row">' +
    '<span class="bar-label">' + esc(label) + '</span>' +
    '<span class="bar-track"><span class="bar-fill ' + (cls || '') + '" style="width:' + w.toFixed(1) + '%"></span></span>' +
    '<span class="bar-value">' + esc(valueText) + '</span>' +
  '</div>';
}

/* ---------- ラリー分析 ---------- */

function renderRallyCard(ds) {
  const buckets = {};
  RALLY_BUCKETS.forEach(function (b) { buckets[b.id] = { count: 0, won: 0 }; });

  ds.points.forEach(function (p) {
    const n = p.rallyLength;
    const b = RALLY_BUCKETS.find(function (x) { return n >= x.min && n <= x.max; });
    if (!b) return;
    buckets[b.id].count++;
    if (p.ctx.pointWinner === 'me') buckets[b.id].won++;
  });

  const bars = RALLY_BUCKETS.map(function (b) {
    const st = buckets[b.id];
    return bar(b.label, pctNum(st.won, st.count), pct(st.won, st.count, 1) + '（' + st.count + 'P）', 'win');
  }).join('');

  const rows = RALLY_BUCKETS.map(function (b) {
    const st = buckets[b.id];
    const rel = reliability(st.count);
    return '<tr><td class="strong">' + esc(b.label) + '</td>' +
      '<td class="num">' + st.count + '</td>' +
      '<td class="num">' + pct(st.count, ds.points.length, 1) + '</td>' +
      '<td class="num strong">' + pct(st.won, st.count, 1) + '</td>' +
      '<td><span class="reliability ' + rel.cls + '">' + rel.label + '</span></td></tr>';
  }).join('');

  // タイプ判定
  let type = 'データ蓄積中';
  const totalP = ds.points.length;
  if (totalP >= 10) {
    const short = buckets.b1.count / totalP;
    const mid = buckets.b2.count / totalP;
    const long = (buckets.b3.count + buckets.b4.count) / totalP;
    if (short >= mid && short >= long) type = '短期決戦型';
    else if (long >= short && long >= mid) type = 'ロングラリー型';
    else type = '中距離ラリー型';
  }

  return '<div class="card">' +
    '<h2 class="card-title">ラリー分析</h2>' +
    '<div class="kpi-row" style="grid-template-columns:repeat(2,1fr);margin-bottom:16px">' +
      kpi('ラリー傾向', type, '全 ' + totalP + ' ポイントから判定') +
      kpi('平均ラリー数', totalP ? (ds.points.reduce(function (a, p) { return a + p.rallyLength; }, 0) / totalP).toFixed(1) + ' 球' : '—', 'フォルトを除いた自分の打球数') +
    '</div>' +
    bars +
    '<table class="table" style="margin-top:16px"><thead><tr>' +
      '<th>ラリー数</th><th class="num">ポイント数</th><th class="num">構成比</th><th class="num">ポイント取得率</th><th>信頼度</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

/* ---------- ショットパターン（連続配球） ---------- */

function renderSequenceCard(ds) {
  const seq2 = {};
  const seq3 = {};

  ds.points.forEach(function (p) {
    const zones = p.shots.filter(function (s) { return s.shotType !== 'serve'; })
      .map(function (s) { return ZONE_LABEL[s.toZone]; });
    const won = p.ctx.pointWinner === 'me';
    for (let i = 0; i + 1 < zones.length; i++) {
      const k2 = zones[i] + ' → ' + zones[i + 1];
      if (!seq2[k2]) seq2[k2] = { count: 0, won: 0 };
      seq2[k2].count++;
      if (won) seq2[k2].won++;
      if (i + 2 < zones.length) {
        const k3 = zones[i] + ' → ' + zones[i + 1] + ' → ' + zones[i + 2];
        if (!seq3[k3]) seq3[k3] = { count: 0, won: 0 };
        seq3[k3].count++;
        if (won) seq3[k3].won++;
      }
    }
  });

  function ranking(map, minCount) {
    const list = Object.keys(map).map(function (k) {
      return { label: k, st: map[k], score: wilsonLower(map[k].won, map[k].count) };
    }).filter(function (x) { return x.st.count >= minCount; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, 6);

    if (!list.length) return '<p class="muted">該当する連続パターンがまだありません（' + minCount + '回以上で表示）。</p>';
    return list.map(function (x, i) {
      const rel = reliability(x.st.count);
      return '<div class="rank-row">' +
        '<span class="rank-no">' + (i + 1) + '</span>' +
        '<span class="rank-main">' + esc(x.label) + '<span class="rank-sub">　' + x.st.count + '回</span></span>' +
        '<span class="reliability ' + rel.cls + '">' + rel.label + '</span>' +
        '<span class="rank-value">' + pct(x.st.won, x.st.count, 1) + '</span>' +
      '</div>';
    }).join('');
  }

  return '<div class="card">' +
    '<h2 class="card-title">ショットパターン分析（連続配球）</h2>' +
    '<p class="section-sub">配球の並びごとに、そのポイントを取れた割合を集計しています。</p>' +
    '<div class="grid-2">' +
      '<div><div class="section-title">2球連続パターン</div>' +
        '<p class="section-sub">3回以上使用したパターンのみ</p>' + ranking(seq2, 3) + '</div>' +
      '<div><div class="section-title">3球連続パターン</div>' +
        '<p class="section-sub">2回以上使用したパターンのみ</p>' + ranking(seq3, 2) + '</div>' +
    '</div></div>';
}

/* ---------- サーブ分析 ---------- */

function renderServeCard(ds) {
  const serves = ds.shots.filter(function (s) { return s.shotType === 'serve'; });
  if (!serves.length) {
    return '<div class="card"><h2 class="card-title">サーブ分析</h2>' +
      '<p class="muted">サーブのデータがありません。ショット記録画面の「サーブ」モードから記録してください。</p></div>';
  }

  const first = serves.filter(function (s) { return s.serveNumber === 1; });
  const firstIn = first.filter(function (s) { return s.result !== 'my_miss'; });

  const map = {};
  SERVE_COURSES.forEach(function (c) { map[c.id] = blankStat(); });
  map.other = blankStat();
  serves.forEach(function (s) {
    const key = map[s.course] ? s.course : 'other';
    addStat(map[key], s);
  });

  const rows = SERVE_COURSES.concat([{ id: 'other', label: 'その他' }]).map(function (c) {
    const st = map[c.id];
    if (!st.count) return '';
    const rel = reliability(st.count);
    const firstOfCourse = serves.filter(function (s) { return (map[s.course] ? s.course : 'other') === c.id && s.serveNumber === 1; });
    const inOfCourse = firstOfCourse.filter(function (s) { return s.result !== 'my_miss'; });
    return '<tr><td class="strong">' + esc(c.label) + '</td>' +
      '<td class="num">' + st.count + '</td>' +
      '<td class="num">' + pct(st.count, serves.length, 1) + '</td>' +
      '<td class="num">' + pct(inOfCourse.length, firstOfCourse.length, 1) + '</td>' +
      '<td class="num">' + pct(st.winner, st.count, 1) + '</td>' +
      '<td class="num strong">' + pct(st.pointWon, st.count, 1) + '</td>' +
      '<td><span class="reliability ' + rel.cls + '">' + rel.label + '</span></td></tr>';
  }).join('');

  // サービスボックスのヒートマップ（6エリア）
  const boxMap = {};
  SERVE_CELL_IDS.forEach(function (id) { boxMap[id] = blankStat(); });
  let targeted = 0;
  serves.forEach(function (s) {
    if (s.serveTarget && boxMap[s.serveTarget]) { addStat(boxMap[s.serveTarget], s); targeted++; }
  });

  let boxMax = 0;
  SERVE_CELL_IDS.forEach(function (id) { boxMax = Math.max(boxMax, boxMap[id].count); });

  const boxHtml = targeted
    ? '<div class="serve-heatmap">' + SERVE_BOXES.map(function (b) {
        return '<div class="shm-box"><div class="shm-label">' + esc(b.label) + '</div>' +
          '<div class="shm-cells">' + b.cells.map(function (c) {
            const st = boxMap[c.id];
            const ratio = boxMax ? st.count / boxMax : 0;
            const alpha = (0.06 + ratio * 0.86).toFixed(2);
            const color = ratio > 0.55 ? '#ffffff' : 'var(--text)';
            return '<div class="shm-cell" style="background:rgba(15,111,222,' + alpha + ');color:' + color + '">' +
              '<span class="shm-name">' + esc(c.label) + '</span>' +
              '<span class="shm-pct">' + pct(st.count, targeted, 0) + '</span>' +
              '<span class="shm-sub">' + st.count + '本 / 取得 ' + pct(st.pointWon, st.count, 0) + '</span>' +
            '</div>';
          }).join('') + '</div></div>';
      }).join('') + '</div>'
    : '<p class="muted">サービスボックス単位の記録がありません（旧形式のデータはコース別の表をご覧ください）。</p>';

  // デュース／アド別
  const sideRows = SERVE_SIDES.map(function (sd) {
    const list = serves.filter(function (s) { return s.serveSide === sd.id; });
    if (!list.length) return '';
    const st = blankStat();
    list.forEach(function (s) { addStat(st, s); });
    const f = list.filter(function (s) { return s.serveNumber === 1; });
    const fin = f.filter(function (s) { return s.result !== 'my_miss'; });
    const rel = reliability(st.count);
    return '<tr><td class="strong">' + esc(sd.label) + '</td>' +
      '<td class="num">' + st.count + '</td>' +
      '<td class="num">' + pct(fin.length, f.length, 1) + '</td>' +
      '<td class="num">' + pct(st.winner, st.count, 1) + '</td>' +
      '<td class="num strong">' + pct(st.pointWon, st.count, 1) + '</td>' +
      '<td><span class="reliability ' + rel.cls + '">' + rel.label + '</span></td></tr>';
  }).join('');

  const sideHtml = sideRows
    ? '<table class="table"><thead><tr><th>打つ側</th><th class="num">本数</th>' +
      '<th class="num">1st成功率</th><th class="num">エース率</th><th class="num">ポイント取得率</th><th>信頼度</th>' +
      '</tr></thead><tbody>' + sideRows + '</tbody></table>'
    : '';

  // サーブ → 次の1球
  const next = {};
  ds.points.forEach(function (p) {
    // 入ったサーブと、その次に自分が打った1球（フォルトは飛ばす）
    const inPlay = p.shots.filter(function (s) { return !isFaultShot(s); });
    if (inPlay.length < 2 || inPlay[0].shotType !== 'serve') return;
    const s1 = inPlay[0], s2 = inPlay[1];
    if (s2.shotType === 'serve') return;
    const s1label = s1.serveTarget ? serveCellLabel(s1.serveTarget) : (COURSE_LABEL[s1.course] || '—');
    const key = s1label + '（' + (s1.serveNumber === 2 ? '2nd' : '1st') + '） → ' +
      SHOT_SHORT[s2.shotType] + '（' + ZONE_LABEL[s2.toZone] + '）';
    if (!next[key]) next[key] = { count: 0, won: 0 };
    next[key].count++;
    if (p.ctx.pointWinner === 'me') next[key].won++;
  });

  const nextList = Object.keys(next).map(function (k) {
    return { label: k, st: next[k], score: wilsonLower(next[k].won, next[k].count) };
  }).sort(function (a, b) { return b.score - a.score; }).slice(0, 6);

  const nextHtml = nextList.length ? nextList.map(function (x, i) {
    const rel = reliability(x.st.count);
    return '<div class="rank-row">' +
      '<span class="rank-no">' + (i + 1) + '</span>' +
      '<span class="rank-main">' + esc(x.label) + '<span class="rank-sub">　' + x.st.count + '回</span></span>' +
      '<span class="reliability ' + rel.cls + '">' + rel.label + '</span>' +
      '<span class="rank-value">' + pct(x.st.won, x.st.count, 1) + '</span>' +
    '</div>';
  }).join('') : '<p class="muted">サーブ→次の1球のデータがまだありません。</p>';

  return '<div class="card">' +
    '<h2 class="card-title">サーブ分析</h2>' +
    '<div class="kpi-row" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">' +
      kpi('サーブ本数', String(serves.length), '1st ' + first.length + ' 本') +
      kpi('1stサーブ成功率', pct(firstIn.length, first.length, 1), firstIn.length + ' / ' + first.length) +
      kpi('サーブポイント取得率', pct(serves.filter(function (s) { return s.ctx.pointWinner === 'me'; }).length, serves.length, 1), 'サーブを含むポイント') +
    '</div>' +
    '<table class="table"><thead><tr>' +
      '<th>コース</th><th class="num">本数</th><th class="num">使用率</th><th class="num">1st成功率</th>' +
      '<th class="num">Winner率</th><th class="num">ポイント取得率</th><th>信頼度</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="section-title" style="margin-top:20px">サービスボックス別の配球</div>' +
    '<p class="section-sub">色が濃いほどそこへ多く打っています。下段は本数とポイント取得率です。</p>' + boxHtml +
    (sideHtml ? '<div class="section-title" style="margin-top:20px">デュース／アド別</div>' + sideHtml : '') +
    '<div class="section-title" style="margin-top:20px">サーブ → 次の1球</div>' +
    '<p class="section-sub">サーブの着弾と2球目の組み合わせごとのポイント取得率です。</p>' + nextHtml +
  '</div>';
}

/* ---------- プレースタイル ---------- */

function starFrom(value, thresholds) {
  let n = 1;
  thresholds.forEach(function (t) { if (value >= t) n++; });
  return Math.min(5, Math.max(1, n));
}

function stars(n) {
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function renderStyleCard(ds) {
  const total = ds.shots.length;
  const totalP = ds.points.length;

  const winners = ds.shots.filter(function (s) { return s.result === 'winner'; }).length;
  const oppMiss = ds.shots.filter(function (s) { return s.result === 'opp_miss'; }).length;
  const myMiss = ds.shots.filter(function (s) { return s.result === 'my_miss'; }).length;

  const attackValue = (winners + oppMiss * 0.5) / total;
  const stability = 1 - myMiss / total;
  const shortPoints = ds.points.filter(function (p) { return p.rallyLength <= 3; }).length;
  const shortValue = totalP ? shortPoints / totalP : 0;

  const rally = ds.shots.filter(function (s) { return s.shotType !== 'serve'; });
  const cross = rally.filter(function (s) { return s.course === 'cross'; }).length;
  const straight = rally.filter(function (s) { return s.course === 'straight'; }).length;
  const crossValue = (cross + straight) ? cross / (cross + straight) : 0;

  const net = ds.shots.filter(function (s) { return NET_SHOTS.indexOf(s.shotType) >= 0; }).length;
  const netValue = net / total;

  const rows = [
    { name: '攻撃性', star: starFrom(attackValue, [0.03, 0.06, 0.10, 0.15]),
      note: 'Winner ' + pct(winners, total, 1) + '／相手ミス誘発 ' + pct(oppMiss, total, 1) },
    { name: '安定性', star: starFrom(stability, [0.80, 0.86, 0.90, 0.94]),
      note: 'ミス率 ' + pct(myMiss, total, 1) },
    { name: '短期決戦', star: starFrom(shortValue, [0.25, 0.40, 0.55, 0.70]),
      note: '3球以内で終わるポイント ' + pct(shortPoints, totalP, 1) },
    { name: 'クロス傾向', star: starFrom(crossValue, [0.40, 0.50, 0.60, 0.70]),
      note: 'クロス ' + cross + ' 本 / ストレート ' + straight + ' 本' },
    { name: 'ネット志向', star: starFrom(netValue, [0.05, 0.10, 0.18, 0.28]),
      note: 'ボレー・スマッシュ・ドロップ ' + pct(net, total, 1) }
  ];

  let notice = '';
  if (totalP < 30) {
    notice = '<div class="notice">データ不足：あと ' + (30 - totalP) + ' ポイント記録すると分析精度が向上します。現在の評価は参考値です。</div>';
  }

  return '<div class="card">' +
    '<h2 class="card-title">' + esc(ds.playerName) + ' のプレースタイル</h2>' + notice +
    rows.map(function (r) {
      return '<div class="style-row">' +
        '<span class="style-name">' + esc(r.name) + '</span>' +
        '<span class="stars">' + stars(r.star) + '</span>' +
        '<span class="style-note">' + esc(r.note) + '</span>' +
      '</div>';
    }).join('') +
  '</div>';
}