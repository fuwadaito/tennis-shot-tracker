/* =========================================================
   Tennis Shot Log - app.js
   1球単位の記録 → localStorage 保存 → 分析
   ========================================================= */

'use strict';

/* ---------------------------------------------------------
   1. 定数定義
--------------------------------------------------------- */

const STORAGE_KEY = 'tennis_shot_log_v1';

const ZONE_ROWS = [
  { k: 'back',  l: '奥' },
  { k: 'mid',   l: '中' },
  { k: 'front', l: '前' }
];
const ZONE_COLS = [
  { k: 'left',   l: '左' },
  { k: 'center', l: '中' },
  { k: 'right',  l: '右' }
];

/** 9ゾーン（左奥→右前の順） */
const ZONES = [];
ZONE_ROWS.forEach(function (r) {
  ZONE_COLS.forEach(function (c) {
    ZONES.push({ key: c.k + '-' + r.k, label: c.l + r.l });
  });
});
const ZONE_LABEL = {};
ZONES.forEach(function (z) { ZONE_LABEL[z.key] = z.label; });

const SHOT_TYPES = [
  { key: 'forehand',    label: 'フォアハンド',   short: 'フォア' },
  { key: 'backhand',    label: 'バックハンド',   short: 'バック' },
  { key: 'foreVolley',  label: 'フォアボレー',   short: 'Fボレー' },
  { key: 'backVolley',  label: 'バックボレー',   short: 'Bボレー' },
  { key: 'smash',       label: 'スマッシュ',     short: 'スマッシュ' },
  { key: 'serve',       label: 'サーブ',         short: 'サーブ' },
  { key: 'return',      label: 'リターン',       short: 'リターン' },
  { key: 'drop',        label: 'ドロップショット', short: 'ドロップ' },
  { key: 'lob',         label: 'ロブ',           short: 'ロブ' },
  { key: 'other',       label: 'その他',         short: 'その他' }
];
const SHOT_LABEL = {};
const SHOT_SHORT = {};
SHOT_TYPES.forEach(function (s) { SHOT_LABEL[s.key] = s.label; SHOT_SHORT[s.key] = s.short; });

/** ネットプレー系（ネット志向の判定に使用） */
const NET_SHOTS = ['foreVolley', 'backVolley', 'smash', 'drop'];

const BASE_COURSES = [
  { key: 'cross',    label: 'クロス' },
  { key: 'straight', label: 'ストレート' },
  { key: 'center',   label: 'センター' }
];
const SERVE_COURSES = [
  { key: 'wide', label: 'ワイド' },
  { key: 'body', label: 'ボディ' },
  { key: 't',    label: 'T' }
];
const COURSE_LABEL = {};
BASE_COURSES.concat(SERVE_COURSES).forEach(function (c) { COURSE_LABEL[c.key] = c.label; });

const RESULTS = [
  { key: 'winner',   label: 'Winner',     cls: 'chip-win',   tag: 'tag-win' },
  { key: 'oppError', label: '相手ミス',   cls: 'chip-win',   tag: 'tag-win' },
  { key: 'myError',  label: '自分ミス',   cls: 'chip-lose',  tag: 'tag-lose' },
  { key: 'rally',    label: 'ラリー継続', cls: 'chip-rally', tag: 'tag-rally' }
];
const FAULT_RESULT = { key: 'fault', label: 'フォルト', cls: 'chip-lose', tag: 'tag-fault' };
const RESULT_LABEL = {};
const RESULT_TAG = {};
RESULTS.concat([FAULT_RESULT]).forEach(function (r) { RESULT_LABEL[r.key] = r.label; RESULT_TAG[r.key] = r.tag; });

const RALLY_BUCKETS = [
  { key: '1-3',  label: '1〜3球',   min: 1,  max: 3 },
  { key: '4-6',  label: '4〜6球',   min: 4,  max: 6 },
  { key: '7-10', label: '7〜10球',  min: 7,  max: 10 },
  { key: '11+',  label: '11球以上', min: 11, max: Infinity }
];

/** 分析の目安となる最低ポイント数 */
const MIN_POINTS_FOR_STYLE = 30;

/* ---------------------------------------------------------
   2. データストア（localStorage）
--------------------------------------------------------- */

let DB = { matches: [], activeMatchId: null };

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.matches)) {
        DB = { matches: parsed.matches, activeMatchId: parsed.activeMatchId || null };
      }
    }
  } catch (e) {
    console.error('保存データの読み込みに失敗しました', e);
  }
  DB.matches.forEach(normalizeMatch);
}

function saveDB() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DB));
  } catch (e) {
    console.error('保存に失敗しました', e);
    showToast('保存に失敗しました。ブラウザの空き容量を確認してください');
  }
}

/** 読み込んだデータに欠けているフィールドを補う（将来のスキーマ変更に備える） */
function normalizeMatch(m) {
  if (!Array.isArray(m.points)) m.points = [];
  m.points.forEach(function (p, i) {
    if (typeof p.pointNumber !== 'number') p.pointNumber = i + 1;
    if (!Array.isArray(p.shots)) p.shots = [];
    p.shots.forEach(function (s, j) {
      if (typeof s.shotNumber !== 'number') s.shotNumber = j + 1;
      if (s.fromZone === undefined) s.fromZone = null;
      if (s.toZone === undefined) s.toZone = null;
      if (s.course === undefined) s.course = null;
      if (s.serveNumber === undefined) s.serveNumber = null;
    });
  });
  if (!m.draftPoint) {
    m.draftPoint = { pointNumber: m.points.length + 1, shots: [] };
  }
  if (!m.category) m.category = 'その他';
  if (!m.event) m.event = '';
  return m;
}

function getMatch(id) {
  for (let i = 0; i < DB.matches.length; i++) {
    if (DB.matches[i].matchId === id) return DB.matches[i];
  }
  return null;
}

function getActiveMatch() {
  return DB.activeMatchId ? getMatch(DB.activeMatchId) : null;
}

function createMatchId(dateStr) {
  const base = (dateStr || todayString()).replace(/-/g, '');
  let n = 1;
  let id;
  do {
    id = base + '_' + String(n).padStart(3, '0');
    n++;
  } while (getMatch(id));
  return id;
}

/* ---------------------------------------------------------
   3. 汎用ヘルパー
--------------------------------------------------------- */

const $ = function (sel) { return document.querySelector(sel); };
const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

function todayString() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function pct(n, d, digits) {
  if (!d) return '-';
  const v = (n / d) * 100;
  return v.toFixed(digits === undefined ? 1 : digits) + '%';
}

function ratio(n, d) { return d ? n / d : 0; }

function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

let toastTimer = null;
function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
}

/** Wilson信頼下限：サンプル数が少ないほど控えめな評価になる */
function wilsonLower(success, total) {
  if (!total) return 0;
  const z = 1.96;
  const p = success / total;
  const denom = 1 + (z * z) / total;
  const centre = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
  return Math.max(0, (centre - spread) / denom);
}

/** 22章のサンプル数ルール */
function reliability(count) {
  if (count >= 30) return { level: 3, label: '分析対象' };
  if (count >= 10) return { level: 2, label: 'やや参考' };
  return { level: 1, label: '参考値' };
}

function reliabilityBadge(count) {
  const r = reliability(count);
  return '<span class="rel-badge rel-' + r.level + '">' + r.label + '</span>';
}

function stars(n) {
  let html = '';
  for (let i = 1; i <= 5; i++) {
    html += i <= n ? '<span>★</span>' : '<span class="off">★</span>';
  }
  return html;
}

function clampStar(v) {
  return Math.min(5, Math.max(1, Math.round(v)));
}

/* ---------------------------------------------------------
   4. 画面切り替え
--------------------------------------------------------- */

function showScreen(id) {
  $$('.screen').forEach(function (s) { s.classList.toggle('is-active', s.id === id); });
  $$('.nav-btn').forEach(function (b) { b.classList.toggle('is-active', b.dataset.screen === id); });
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (id === 'screen-record') renderRecordScreen();
  if (id === 'screen-history') renderHistory();
  if (id === 'screen-analysis') { refreshAnalysisFilters(); renderAnalysis(); }
  if (id === 'screen-match') renderActiveMatchBox();
}

function initNav() {
  $$('.nav-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { showScreen(btn.dataset.screen); });
  });
  $$('[data-goto]').forEach(function (btn) {
    btn.addEventListener('click', function () { showScreen(btn.dataset.goto); });
  });
}

function updateHeaderStatus() {
  const m = getActiveMatch();
  $('#headerStatus').textContent = m
    ? '記録中：' + m.date + '　vs ' + m.opponent + '（' + m.surface + '）'
    : '記録中の試合なし';
}

/* ---------------------------------------------------------
   5. 試合登録画面
--------------------------------------------------------- */

function initMatchForm() {
  $('#matchDate').value = todayString();

  $('#startMatchBtn').addEventListener('click', function () {
    const date = $('#matchDate').value;
    const opponent = $('#matchOpponent').value.trim();
    if (!date) { $('#matchFormNote').textContent = '試合日を入力してください。'; return; }
    if (!opponent) { $('#matchFormNote').textContent = '対戦相手を入力してください。'; return; }

    const match = normalizeMatch({
      matchId: createMatchId(date),
      date: date,
      opponent: opponent,
      category: $('#matchCategory').value,
      event: $('#matchEvent').value.trim(),
      surface: $('#matchSurface').value,
      myHand: $('#matchMyHand').value,
      opponentHand: $('#matchOpponentHand').value,
      createdAt: new Date().toISOString(),
      points: []
    });

    DB.matches.push(match);
    DB.activeMatchId = match.matchId;
    saveDB();

    $('#matchFormNote').textContent = '';
    $('#matchOpponent').value = '';
    $('#matchEvent').value = '';
    resetDraftInput();
    updateHeaderStatus();
    showToast('試合を開始しました');
    showScreen('screen-record');
  });
}

function renderActiveMatchBox() {
  const box = $('#activeMatchBox');
  const m = getActiveMatch();
  if (!m) {
    box.innerHTML = '<p class="empty-note">記録中の試合はありません。左のフォームから試合を開始してください。</p>';
    return;
  }
  const s = matchSummary(m);
  box.innerHTML =
    '<div class="active-match">' +
      '<div class="am-title">vs ' + escapeHtml(m.opponent) + '</div>' +
      '<div class="am-meta">' + escapeHtml(m.date) + '　/　' + escapeHtml(m.category) +
        (m.event ? '（' + escapeHtml(m.event) + '）' : '') +
        '　/　' + escapeHtml(m.surface) + '　/　自分:' + escapeHtml(m.myHand) + '利き　相手:' + escapeHtml(m.opponentHand) + '利き</div>' +
      '<div class="am-meta">スコア ' + s.myPoints + ' - ' + s.oppPoints +
        '　/　ポイント取得率 ' + s.rateText + '　/　総ラリー数 ' + s.totalShots + '球</div>' +
    '</div>';
  const btnRow = document.createElement('div');
  btnRow.className = 'btn-row';
  const go = document.createElement('button');
  go.className = 'btn btn-primary';
  go.textContent = 'ショット記録を続ける';
  go.addEventListener('click', function () { showScreen('screen-record'); });
  const fin = document.createElement('button');
  fin.className = 'btn';
  fin.textContent = 'この試合の記録を終える';
  fin.addEventListener('click', function () {
    DB.activeMatchId = null;
    saveDB();
    updateHeaderStatus();
    renderActiveMatchBox();
    showToast('記録を終了しました。履歴から再開できます');
  });
  btnRow.appendChild(go);
  btnRow.appendChild(fin);
  box.appendChild(btnRow);
}

/* ---------------------------------------------------------
   6. ショット記録画面
--------------------------------------------------------- */

let draft = {
  fromZone: null,
  toZone: null,
  shotType: null,
  serveNumber: null,
  course: null,
  result: null
};

function resetDraftInput(keepPosition) {
  draft = {
    fromZone: keepPosition ? draft.fromZone : null,
    toZone: null,
    shotType: null,
    serveNumber: null,
    course: null,
    result: null
  };
}

function initRecordScreen() {
  buildZoneGrid($('#zoneGridOpponent'), 'to');
  buildZoneGrid($('#zoneGridMe'), 'from');
  buildChipGroup($('#shotTypeGroup'), SHOT_TYPES.map(function (s) { return { key: s.key, label: s.label }; }), 'shotType');
  buildChipGroup($('#serveNumGroup'), [{ key: 1, label: '1stサーブ' }, { key: 2, label: '2ndサーブ' }], 'serveNumber');
  buildChipGroup($('#resultGroup'), RESULTS, 'result');
  renderCourseGroup();

  $('#recordShotBtn').addEventListener('click', recordShot);
  $('#undoBtn').addEventListener('click', undoLast);
  $('#endPointBtn').addEventListener('click', function () { openPointModal(true); });

  $$('#pointModal [data-winner]').forEach(function (btn) {
    btn.addEventListener('click', function () { finishPoint(btn.dataset.winner); });
  });
  $('#pointModalCancel').addEventListener('click', function () { $('#pointModal').hidden = true; });
}

function buildZoneGrid(container, kind) {
  container.innerHTML = '';
  const rows = kind === 'to' ? ZONE_ROWS : ZONE_ROWS.slice().reverse();
  rows.forEach(function (r) {
    ZONE_COLS.forEach(function (c) {
      const key = c.k + '-' + r.k;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zone';
      btn.dataset.zone = key;
      btn.dataset.kind = kind;
      btn.textContent = ZONE_LABEL[key];
      btn.addEventListener('click', function () {
        if (kind === 'to') {
          draft.toZone = (draft.toZone === key) ? null : key;
        } else {
          draft.fromZone = (draft.fromZone === key) ? null : key;
        }
        updateRecordForm();
      });
      container.appendChild(btn);
    });
  });
}

function buildChipGroup(container, items, field) {
  container.innerHTML = '';
  items.forEach(function (it) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (it.cls ? ' ' + it.cls : '');
    btn.dataset.value = it.key;
    btn.dataset.field = field;
    btn.textContent = it.label;
    btn.addEventListener('click', function () {
      const val = (field === 'serveNumber') ? Number(it.key) : it.key;
      draft[field] = (draft[field] === val) ? null : val;
      if (field === 'shotType') {
        draft.course = null;
        draft.serveNumber = (val === 'serve') ? 1 : null;
        if (draft.result === 'fault' && val !== 'serve') draft.result = null;
        renderCourseGroup();
      }
      updateRecordForm();
    });
    container.appendChild(btn);
  });
}

function renderCourseGroup() {
  const isServe = draft.shotType === 'serve';
  const list = isServe ? SERVE_COURSES.concat(BASE_COURSES) : BASE_COURSES;
  buildChipGroup($('#courseGroup'), list, 'course');
  // サーブ時のみ「フォルト」を結果に追加
  const results = isServe ? RESULTS.concat([FAULT_RESULT]) : RESULTS;
  buildChipGroup($('#resultGroup'), results, 'result');
}

function updateRecordForm() {
  // ゾーン選択状態
  $$('#zoneGridOpponent .zone').forEach(function (b) {
    b.classList.toggle('is-selected-to', b.dataset.zone === draft.toZone);
  });
  $$('#zoneGridMe .zone').forEach(function (b) {
    b.classList.toggle('is-selected-from', b.dataset.zone === draft.fromZone);
  });
  // チップ選択状態
  $$('.chip').forEach(function (b) {
    const field = b.dataset.field;
    const val = (field === 'serveNumber') ? Number(b.dataset.value) : b.dataset.value;
    b.classList.toggle('is-selected', draft[field] === val);
  });
  // サーブ本数ブロックの表示
  $('#serveNumBlock').hidden = draft.shotType !== 'serve';

  // 入力サマリ
  const parts = [];
  parts.push('打点：<strong>' + (draft.fromZone ? ZONE_LABEL[draft.fromZone] : '未選択') + '</strong>');
  parts.push('着弾：<strong>' + (draft.toZone ? ZONE_LABEL[draft.toZone] : '未選択') + '</strong>');
  parts.push('ショット：<strong>' + (draft.shotType ? SHOT_LABEL[draft.shotType] : '未選択') + '</strong>');
  if (draft.shotType === 'serve') {
    const sn = draft.serveNumber === 1 ? '1st' : (draft.serveNumber === 2 ? '2nd' : '未選択');
    parts.push('本数：<strong>' + sn + '</strong>');
  }
  parts.push('コース：<strong>' + (draft.course ? COURSE_LABEL[draft.course] : '－') + '</strong>');
  parts.push('結果：<strong>' + (draft.result ? RESULT_LABEL[draft.result] : '未選択') + '</strong>');
  $('#selectedSummary').innerHTML = parts.join('　/　');
}

function recordShot() {
  const match = getActiveMatch();
  if (!match) { showToast('記録中の試合がありません'); return; }

  if (!draft.fromZone) { showToast('自分コートで打った位置を選んでください'); return; }
  if (!draft.shotType) { showToast('ショット種類を選んでください'); return; }
  if (!draft.result) { showToast('結果を選んでください'); return; }

  const noLandingOk = (draft.result === 'myError' || draft.result === 'fault');
  if (!draft.toZone && !noLandingOk) {
    showToast('相手コートで着弾位置を選んでください');
    return;
  }

  const shot = {
    shotNumber: match.draftPoint.shots.length + 1,
    fromZone: draft.fromZone,
    toZone: draft.toZone || null,
    shotType: draft.shotType,
    serveNumber: draft.shotType === 'serve' ? (draft.serveNumber || 1) : null,
    course: draft.course || null,
    result: draft.result,
    recordedAt: new Date().toISOString()
  };
  match.draftPoint.shots.push(shot);

  const result = draft.result;
  resetDraftInput(false);

  // 結果に応じてポイントを自動終了
  if (result === 'winner' || result === 'oppError') {
    finishPoint('me', true);
    return;
  }
  if (result === 'myError') {
    finishPoint('opponent', true);
    return;
  }
  if (result === 'fault' && shot.serveNumber === 2) {
    finishPoint('opponent', true, 'ダブルフォルト');
    return;
  }

  saveDB();
  renderCourseGroup();
  updateRecordForm();
  renderRecordScreen();
}

function openPointModal(manual) {
  const match = getActiveMatch();
  if (!match) return;
  const n = match.draftPoint.shots.length;
  if (manual && n === 0) {
    if (!confirm('このポイントにはまだ1球も記録されていません。ショットなしでポイントを確定しますか？')) return;
  }
  $('#pointModalSub').textContent = 'ポイント #' + match.draftPoint.pointNumber + '（記録済み ' + n + '球）';
  $('#pointModal').hidden = false;
}

function finishPoint(winner, auto, reason) {
  const match = getActiveMatch();
  if (!match) return;

  const point = {
    pointNumber: match.draftPoint.pointNumber,
    winner: winner,
    shots: match.draftPoint.shots,
    endedAt: new Date().toISOString()
  };
  match.points.push(point);
  match.draftPoint = { pointNumber: match.points.length + 1, shots: [] };

  saveDB();
  $('#pointModal').hidden = true;
  resetDraftInput(false);
  renderCourseGroup();
  updateRecordForm();
  renderRecordScreen();

  const who = winner === 'me' ? '自分' : '相手';
  showToast((reason ? reason + '：' : '') + 'ポイント#' + point.pointNumber + ' は' + who + 'の得点' + (auto ? '（自動確定）' : ''));
}

function undoLast() {
  const match = getActiveMatch();
  if (!match) return;

  if (match.draftPoint.shots.length > 0) {
    const removed = match.draftPoint.shots.pop();
    saveDB();
    renderRecordScreen();
    showToast('#' + removed.shotNumber + ' の記録を取り消しました');
    return;
  }
  if (match.points.length > 0) {
    const last = match.points.pop();
    match.draftPoint = { pointNumber: last.pointNumber, shots: last.shots };
    saveDB();
    renderRecordScreen();
    showToast('ポイント#' + last.pointNumber + ' の終了を取り消しました');
    return;
  }
  showToast('取り消せる記録がありません');
}

function renderRecordScreen() {
  const match = getActiveMatch();
  $('#recordNoMatch').hidden = !!match;
  $('#recordBody').style.display = match ? 'block' : 'none';
  updateHeaderStatus();
  if (!match) return;

  const s = matchSummary(match);
  $('#scoreMeta').textContent =
    match.date + '　vs ' + match.opponent + '　/　' + match.category +
    (match.event ? '（' + match.event + '）' : '') + '　/　' + match.surface +
    '　/　相手：' + match.opponentHand + '利き';
  $('#scoreMe').textContent = s.myPoints;
  $('#scoreOpp').textContent = s.oppPoints;
  $('#scoreRate').textContent = s.rateText;
  $('#scorePointNo').textContent = '#' + match.draftPoint.pointNumber;
  $('#scoreRally').textContent = match.draftPoint.shots.length + '球';

  // 記録中ポイントのショット一覧
  const cur = $('#currentShotList');
  cur.innerHTML = '';
  if (match.draftPoint.shots.length === 0) {
    cur.innerHTML = '<li class="list-empty">まだ記録がありません。コートと項目を選んで「この1球を記録」を押してください。</li>';
  } else {
    match.draftPoint.shots.forEach(function (sh) {
      cur.appendChild(shotListItem(sh));
    });
  }

  // 直近の終了ポイント
  const recent = $('#recentPointList');
  recent.innerHTML = '';
  const last5 = match.points.slice(-5).reverse();
  if (last5.length === 0) {
    recent.innerHTML = '<li class="list-empty">終了したポイントはまだありません。</li>';
  } else {
    last5.forEach(function (p) {
      const li = document.createElement('li');
      const won = p.winner === 'me';
      li.innerHTML =
        '<span class="shot-no">#' + p.pointNumber + '</span>' +
        '<span class="tag ' + (won ? 'tag-win' : 'tag-lose') + '">' + (won ? '自分の得点' : '相手の得点') + '</span>' +
        '<span>' + p.shots.length + '球</span>' +
        '<span class="shot-arrow">' +
          escapeHtml(p.shots.map(function (sh) { return sh.toZone ? ZONE_LABEL[sh.toZone] : '×'; }).join('→')) +
        '</span>';
      recent.appendChild(li);
    });
  }
}

function shotListItem(sh) {
  const li = document.createElement('li');
  li.innerHTML =
    '<span class="shot-no">#' + sh.shotNumber + '</span>' +
    '<span>' + escapeHtml(SHOT_SHORT[sh.shotType] || sh.shotType) +
      (sh.serveNumber ? '(' + sh.serveNumber + ')' : '') + '</span>' +
    '<span class="shot-arrow">' + escapeHtml(ZONE_LABEL[sh.fromZone] || '?') + ' → ' +
      escapeHtml(sh.toZone ? ZONE_LABEL[sh.toZone] : '×') + '</span>' +
    (sh.course ? '<span class="tag">' + escapeHtml(COURSE_LABEL[sh.course]) + '</span>' : '') +
    '<span class="tag ' + (RESULT_TAG[sh.result] || '') + '">' + escapeHtml(RESULT_LABEL[sh.result] || sh.result) + '</span>';
  return li;
}

/* ---------------------------------------------------------
   7. 試合サマリ・履歴画面
--------------------------------------------------------- */

function matchSummary(m) {
  let myPoints = 0;
  let oppPoints = 0;
  let totalShots = 0;
  m.points.forEach(function (p) {
    if (p.winner === 'me') myPoints++; else oppPoints++;
    totalShots += p.shots.length;
  });
  const total = myPoints + oppPoints;
  return {
    myPoints: myPoints,
    oppPoints: oppPoints,
    totalPoints: total,
    totalShots: totalShots,
    rate: ratio(myPoints, total),
    rateText: total ? pct(myPoints, total, 1) : '-'
  };
}

function renderHistory() {
  const tbody = $('#historyBody');
  tbody.innerHTML = '';
  const sorted = DB.matches.slice().sort(function (a, b) {
    return (b.date + b.matchId).localeCompare(a.date + a.matchId);
  });

  $('#historyEmpty').hidden = sorted.length > 0;

  sorted.forEach(function (m) {
    const s = matchSummary(m);
    const tr = document.createElement('tr');
    tr.className = 'row-click';
    tr.innerHTML =
      '<td>' + escapeHtml(m.date) + '</td>' +
      '<td class="strong-cell">' + escapeHtml(m.opponent) + '</td>' +
      '<td>' + escapeHtml(m.category) + (m.event ? '<br><span class="rel-badge rel-1">' + escapeHtml(m.event) + '</span>' : '') + '</td>' +
      '<td>' + escapeHtml(m.surface) + '</td>' +
      '<td class="num">' + s.myPoints + ' - ' + s.oppPoints + '</td>' +
      '<td class="num">' + s.rateText + '</td>' +
      '<td class="num">' + s.totalShots + '</td>' +
      '<td class="num"></td>';
    tr.addEventListener('click', function (ev) {
      if (ev.target.tagName === 'BUTTON') return;
      renderMatchDetail(m.matchId);
    });

    const actionCell = tr.lastElementChild;
    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'btn btn-sm';
    resumeBtn.textContent = (DB.activeMatchId === m.matchId) ? '記録中' : '記録を再開';
    resumeBtn.addEventListener('click', function () {
      DB.activeMatchId = m.matchId;
      saveDB();
      updateHeaderStatus();
      showScreen('screen-record');
    });
    actionCell.appendChild(resumeBtn);
    tbody.appendChild(tr);
  });
}

function renderMatchDetail(matchId) {
  const m = getMatch(matchId);
  if (!m) return;
  const card = $('#matchDetailCard');
  card.hidden = false;
  $('#detailTitle').textContent = m.date + '　vs ' + m.opponent;

  const s = matchSummary(m);
  const meta = $('#detailMeta');
  meta.innerHTML =
    '<div>' + escapeHtml(m.category) + (m.event ? '（' + escapeHtml(m.event) + '）' : '') +
    '　/　' + escapeHtml(m.surface) + '　/　自分:' + escapeHtml(m.myHand) + '利き　相手:' + escapeHtml(m.opponentHand) + '利き' +
    '　/　スコア ' + s.myPoints + ' - ' + s.oppPoints + '　/　取得率 ' + s.rateText + '　/　総ラリー ' + s.totalShots + '球</div>';

  // 編集フォーム
  const form = document.createElement('div');
  form.className = 'form-grid';
  form.innerHTML =
    '<label class="field"><span class="field-label">試合日</span><input type="date" id="editDate" value="' + escapeHtml(m.date) + '"></label>' +
    '<label class="field"><span class="field-label">対戦相手</span><input type="text" id="editOpponent" value="' + escapeHtml(m.opponent) + '"></label>' +
    '<label class="field"><span class="field-label">大会名・メモ</span><input type="text" id="editEvent" value="' + escapeHtml(m.event) + '"></label>' +
    '<label class="field"><span class="field-label">サーフェス</span><select id="editSurface">' +
      ['ハード', 'オムニ', 'クレー', 'その他'].map(function (v) {
        return '<option value="' + v + '"' + (m.surface === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select></label>' +
    '<label class="field"><span class="field-label">自分の利き手</span><select id="editMyHand">' +
      ['右', '左'].map(function (v) { return '<option value="' + v + '"' + (m.myHand === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') +
      '</select></label>' +
    '<label class="field"><span class="field-label">相手の利き手</span><select id="editOppHand">' +
      ['右', '左'].map(function (v) { return '<option value="' + v + '"' + (m.opponentHand === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') +
      '</select></label>';
  meta.appendChild(form);

  const row = document.createElement('div');
  row.className = 'btn-row';
  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn-primary btn-sm';
  saveBtn.textContent = '試合情報を保存';
  saveBtn.addEventListener('click', function () {
    m.date = $('#editDate').value || m.date;
    m.opponent = $('#editOpponent').value.trim() || m.opponent;
    m.event = $('#editEvent').value.trim();
    m.surface = $('#editSurface').value;
    m.myHand = $('#editMyHand').value;
    m.opponentHand = $('#editOppHand').value;
    saveDB();
    renderHistory();
    renderMatchDetail(matchId);
    updateHeaderStatus();
    showToast('試合情報を保存しました');
  });
  const delBtn = document.createElement('button');
  delBtn.className = 'btn btn-danger btn-sm';
  delBtn.textContent = 'この試合を削除';
  delBtn.addEventListener('click', function () {
    if (!confirm('この試合のデータをすべて削除します。よろしいですか？')) return;
    DB.matches = DB.matches.filter(function (x) { return x.matchId !== matchId; });
    if (DB.activeMatchId === matchId) DB.activeMatchId = null;
    saveDB();
    card.hidden = true;
    renderHistory();
    updateHeaderStatus();
    showToast('試合を削除しました');
  });
  row.appendChild(saveBtn);
  row.appendChild(delBtn);
  meta.appendChild(row);

  // ポイント詳細
  const wrap = $('#detailPoints');
  wrap.innerHTML = '';
  if (m.points.length === 0) {
    wrap.innerHTML = '<p class="empty-note">記録されたポイントがありません。</p>';
    return;
  }
  m.points.forEach(function (p, idx) {
    const div = document.createElement('div');
    div.className = 'point-card';
    const won = p.winner === 'me';
    let html =
      '<div class="point-card-head"><span>ポイント #' + p.pointNumber + '</span>' +
      '<span class="tag ' + (won ? 'tag-win' : 'tag-lose') + '">' + (won ? '自分' : '相手') + '</span></div><ul>';
    p.shots.forEach(function (sh) {
      html +=
        '<li><span class="shot-no">#' + sh.shotNumber + '</span>' +
        '<span>' + escapeHtml(SHOT_SHORT[sh.shotType] || sh.shotType) + '</span>' +
        '<span>' + escapeHtml(ZONE_LABEL[sh.fromZone] || '?') + '→' + escapeHtml(sh.toZone ? ZONE_LABEL[sh.toZone] : '×') + '</span>' +
        '<span class="tag ' + (RESULT_TAG[sh.result] || '') + '">' + escapeHtml(RESULT_LABEL[sh.result] || '') + '</span></li>';
    });
    if (p.shots.length === 0) html += '<li><span class="empty-note">ショット記録なし</span></li>';
    html += '</ul>';
    div.innerHTML = html;

    const pdel = document.createElement('button');
    pdel.className = 'btn btn-sm mt-16';
    pdel.textContent = 'このポイントを削除';
    pdel.addEventListener('click', function () {
      if (!confirm('ポイント#' + p.pointNumber + ' を削除しますか？')) return;
      m.points.splice(idx, 1);
      m.points.forEach(function (pp, i) { pp.pointNumber = i + 1; });
      m.draftPoint.pointNumber = m.points.length + 1;
      saveDB();
      renderHistory();
      renderMatchDetail(matchId);
      showToast('ポイントを削除しました');
    });
    div.appendChild(pdel);
    wrap.appendChild(div);
  });
}

function initHistoryScreen() {
  $('#closeDetailBtn').addEventListener('click', function () { $('#matchDetailCard').hidden = true; });
}

/* ---------------------------------------------------------
   8. 分析：データ抽出
--------------------------------------------------------- */

function refreshAnalysisFilters() {
  const sel = $('#filterMatch');
  const cur = sel.value;
  sel.innerHTML = '<option value="all">すべての試合</option>';
  DB.matches.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).forEach(function (m) {
    const o = document.createElement('option');
    o.value = m.matchId;
    o.textContent = m.date + '　vs ' + m.opponent;
    sel.appendChild(o);
  });
  sel.value = getMatch(cur) ? cur : 'all';

  const surfSel = $('#filterSurface');
  const curS = surfSel.value;
  const surfaces = [];
  DB.matches.forEach(function (m) { if (surfaces.indexOf(m.surface) === -1) surfaces.push(m.surface); });
  surfSel.innerHTML = '<option value="all">すべて</option>';
  surfaces.forEach(function (s) {
    const o = document.createElement('option');
    o.value = s; o.textContent = s;
    surfSel.appendChild(o);
  });
  surfSel.value = surfaces.indexOf(curS) >= 0 ? curS : 'all';
}

function getFilteredMatches() {
  const mId = $('#filterMatch').value;
  const surface = $('#filterSurface').value;
  const hand = $('#filterHand').value;
  return DB.matches.filter(function (m) {
    if (mId !== 'all' && m.matchId !== mId) return false;
    if (surface !== 'all' && m.surface !== surface) return false;
    if (hand !== 'all' && m.opponentHand !== hand) return false;
    return true;
  });
}

/** 分析用にショットを平坦化する */
function collectShots(matches) {
  const shots = [];
  matches.forEach(function (m) {
    m.points.forEach(function (p) {
      const pointKey = m.matchId + '#' + p.pointNumber;
      p.shots.forEach(function (s) {
        shots.push({
          matchId: m.matchId,
          pointKey: pointKey,
          pointWon: p.winner === 'me',
          rallyLength: p.shots.length,
          shotNumber: s.shotNumber,
          fromZone: s.fromZone,
          toZone: s.toZone,
          shotType: s.shotType,
          serveNumber: s.serveNumber,
          course: s.course,
          result: s.result,
          opponentHand: m.opponentHand,
          surface: m.surface
        });
      });
    });
  });
  return shots;
}

function collectPoints(matches) {
  const points = [];
  matches.forEach(function (m) {
    m.points.forEach(function (p) {
      points.push({ matchId: m.matchId, pointNumber: p.pointNumber, won: p.winner === 'me', shots: p.shots });
    });
  });
  return points;
}

function newAgg() {
  return { count: 0, winner: 0, oppError: 0, myError: 0, rally: 0, fault: 0, points: new Map() };
}

function addToAgg(agg, s) {
  agg.count++;
  if (s.result === 'winner') agg.winner++;
  else if (s.result === 'oppError') agg.oppError++;
  else if (s.result === 'myError') agg.myError++;
  else if (s.result === 'fault') agg.fault++;
  else agg.rally++;
  agg.points.set(s.pointKey, s.pointWon);
}

function finalizeAgg(agg) {
  let pointsTotal = 0;
  let pointsWon = 0;
  agg.points.forEach(function (won) { pointsTotal++; if (won) pointsWon++; });
  return {
    count: agg.count,
    winner: agg.winner,
    oppError: agg.oppError,
    myError: agg.myError,
    rally: agg.rally,
    fault: agg.fault,
    winnerRate: ratio(agg.winner, agg.count),
    oppErrorRate: ratio(agg.oppError, agg.count),
    myErrorRate: ratio(agg.myError, agg.count),
    pointsTotal: pointsTotal,
    pointsWon: pointsWon,
    pointRate: ratio(pointsWon, pointsTotal),
    score: wilsonLower(pointsWon, pointsTotal)
  };
}

/* ---------------------------------------------------------
   9. 分析：描画
--------------------------------------------------------- */

function initAnalysisScreen() {
  ['#filterMatch', '#filterSurface', '#filterHand'].forEach(function (sel) {
    $(sel).addEventListener('change', renderAnalysis);
  });
}

function renderAnalysis() {
  const matches = getFilteredMatches();
  const shots = collectShots(matches);
  const points = collectPoints(matches);

  $('#filterSummary').textContent =
    '対象：' + matches.length + '試合 / ' + points.length + 'ポイント / ' + shots.length + '球';

  const hasData = shots.length > 0;
  $('#analysisEmpty').hidden = hasData;
  $('#analysisBody').style.display = hasData ? 'block' : 'none';
  if (!hasData) return;

  renderPlayStyle(shots, points);
  renderHeatmaps(shots);
  renderRallyChart(points);
  renderZoneTable(shots);
  renderPatternTable(shots);
  renderShotTable(shots);
  renderSequenceTable(points, matches);
  renderServeTables(shots, matches);
  renderCourseChart(shots);
}

/* ---- 21. プレースタイル ---- */
function renderPlayStyle(shots, points) {
  const total = shots.length;
  let winner = 0, oppError = 0, myError = 0, cross = 0, straight = 0, center = 0, net = 0;
  shots.forEach(function (s) {
    if (s.result === 'winner') winner++;
    else if (s.result === 'oppError') oppError++;
    else if (s.result === 'myError') myError++;
    if (s.course === 'cross') cross++;
    else if (s.course === 'straight') straight++;
    else if (s.course === 'center') center++;
    if (NET_SHOTS.indexOf(s.shotType) >= 0) net++;
  });

  const directional = cross + straight + center;
  const shortPoints = points.filter(function (p) { return p.shots.length > 0 && p.shots.length <= 3; }).length;
  const pointsWithShots = points.filter(function (p) { return p.shots.length > 0; }).length;

  const aggression = ratio(winner + 0.5 * oppError, total);          // 目安上限 0.35
  const stability  = 1 - ratio(myError, total);                       // 0.60〜1.00 を1〜5に
  const shortGame  = ratio(shortPoints, pointsWithShots);             // 0〜1
  const crossRate  = ratio(cross, directional);                       // 目安上限 0.70
  const netRate    = ratio(net, total);                               // 目安上限 0.30

  const items = [
    { name: '攻撃性',    star: clampStar(aggression / 0.35 * 5), val: 'Winner ' + pct(winner, total, 1) + '／相手ミス誘発 ' + pct(oppError, total, 1) },
    { name: '安定性',    star: clampStar((stability - 0.6) / 0.4 * 5), val: '自分ミス率 ' + pct(myError, total, 1) },
    { name: '短期決戦',  star: clampStar(shortGame * 5), val: '3球以内で終了 ' + pct(shortPoints, pointsWithShots, 1) },
    { name: 'クロス傾向', star: clampStar(crossRate / 0.70 * 5), val: 'クロス ' + pct(cross, directional, 1) },
    { name: 'ネット志向', star: clampStar(netRate / 0.30 * 5), val: 'ボレー・スマッシュ ' + pct(net, total, 1) }
  ];

  $('#styleGrid').innerHTML = items.map(function (it) {
    return '<div class="style-item">' +
      '<div class="style-name">' + it.name + '</div>' +
      '<div class="style-stars">' + stars(it.star) + '</div>' +
      '<div class="style-val">' + it.val + '</div>' +
      '</div>';
  }).join('');

  const alertBox = $('#styleAlert');
  if (points.length < MIN_POINTS_FOR_STYLE) {
    alertBox.hidden = false;
    alertBox.textContent = 'データ不足：あと' + (MIN_POINTS_FOR_STYLE - points.length) + 'ポイント記録すると分析精度が向上します。';
  } else {
    alertBox.hidden = true;
  }
  $('#styleNote').textContent =
    '★は「使用回数と結果の比率」から算出しています（' + points.length + 'ポイント / ' + total + '球）。';
}

/* ---- 14. ヒートマップ ---- */
function renderHeatmaps(shots) {
  const toCounts = {};
  const fromCounts = {};
  let toTotal = 0, fromTotal = 0;
  ZONES.forEach(function (z) { toCounts[z.key] = 0; fromCounts[z.key] = 0; });
  shots.forEach(function (s) {
    if (s.toZone) { toCounts[s.toZone]++; toTotal++; }
    if (s.fromZone) { fromCounts[s.fromZone]++; fromTotal++; }
  });
  drawHeatmap($('#heatmapTo'), toCounts, toTotal, false);
  drawHeatmap($('#heatmapFrom'), fromCounts, fromTotal, true);
}

function drawHeatmap(container, counts, total, reverseRows) {
  container.innerHTML = '';
  let max = 0;
  ZONES.forEach(function (z) { if (counts[z.key] > max) max = counts[z.key]; });
  const rows = reverseRows ? ZONE_ROWS.slice().reverse() : ZONE_ROWS;

  rows.forEach(function (r) {
    ZONE_COLS.forEach(function (c) {
      const key = c.k + '-' + r.k;
      const n = counts[key];
      const intensity = max ? n / max : 0;
      const cell = document.createElement('div');
      cell.className = 'heat-cell' + (intensity > 0.6 ? ' is-dark' : '');
      cell.style.background = 'rgba(15,107,79,' + (0.06 + intensity * 0.88).toFixed(3) + ')';
      cell.innerHTML =
        '<span class="heat-zone">' + ZONE_LABEL[key] + '</span>' +
        '<span class="heat-pct">' + (total ? ((n / total) * 100).toFixed(0) : 0) + '%</span>' +
        '<span class="heat-count">' + n + '球</span>';
      container.appendChild(cell);
    });
  });
}

/* ---- 18. ラリー分析 ---- */
function renderRallyChart(points) {
  const buckets = RALLY_BUCKETS.map(function (b) {
    const list = points.filter(function (p) { return p.shots.length >= b.min && p.shots.length <= b.max; });
    const won = list.filter(function (p) { return p.won; }).length;
    return { label: b.label, key: b.key, total: list.length, won: won, rate: ratio(won, list.length) };
  });

  $('#rallyChart').innerHTML = buckets.map(function (b) {
    const w = (b.rate * 100).toFixed(0);
    return '<div class="bar-row">' +
      '<div class="bar-label">' + b.label + '</div>' +
      '<div class="bar-track"><div class="bar-fill' + (b.total < 10 ? ' low' : '') + '" style="width:' + w + '%"></div></div>' +
      '<div class="bar-value">' + (b.total ? w + '%' : '-') + '<small>' + b.total + 'P</small></div>' +
      '</div>';
  }).join('');

  const valid = buckets.filter(function (b) { return b.total >= 5; });
  const most = buckets.slice().sort(function (a, b) { return b.total - a.total; })[0];
  let text;
  if (valid.length === 0) {
    text = 'ラリー傾向を判定するにはデータが不足しています（各区分5ポイント以上で判定）。';
  } else {
    const best = valid.slice().sort(function (a, b) { return b.rate - a.rate; })[0];
    const typeMap = { '1-3': '短期決戦型', '4-6': '中距離ラリー型', '7-10': 'ロングラリー型', '11+': 'ロングラリー型' };
    text = '最も多いのは「' + most.label + '」（' + most.total + 'ポイント）。取得率が最も高いのは「' +
      best.label + '」の' + (best.rate * 100).toFixed(1) + '%です。傾向：' + typeMap[best.key] + '。';
  }
  $('#rallyVerdict').textContent = text;
}

/* ---- 15. ゾーン別 ---- */
function renderZoneTable(shots) {
  const map = {};
  ZONES.forEach(function (z) { map[z.key] = newAgg(); });
  let total = 0;
  shots.forEach(function (s) {
    if (!s.toZone) return;
    addToAgg(map[s.toZone], s);
    total++;
  });

  const rows = ZONES.map(function (z) {
    const a = finalizeAgg(map[z.key]);
    return { zone: z, a: a };
  }).sort(function (x, y) { return y.a.score - x.a.score || y.a.count - x.a.count; });

  $('#zoneTableBody').innerHTML = rows.map(function (r) {
    const a = r.a;
    return '<tr>' +
      '<td class="strong-cell">' + r.zone.label + '</td>' +
      '<td class="num">' + a.count + '</td>' +
      '<td class="num">' + pct(a.count, total, 1) + '</td>' +
      '<td class="num">' + (a.count ? pct(a.winner, a.count, 1) : '-') + '</td>' +
      '<td class="num">' + (a.count ? pct(a.oppError, a.count, 1) : '-') + '</td>' +
      '<td class="num">' + (a.count ? pct(a.myError, a.count, 1) : '-') + '</td>' +
      '<td class="num strong-cell">' + (a.pointsTotal ? pct(a.pointsWon, a.pointsTotal, 1) : '-') + '</td>' +
      '<td class="num">' + (a.pointsTotal ? (a.score * 100).toFixed(1) : '-') + '</td>' +
      '<td>' + reliabilityBadge(a.count) + '</td>' +
      '</tr>';
  }).join('');
}

/* ---- 16. 自分の位置 → 着弾位置 ---- */
function renderPatternTable(shots) {
  const map = {};
  shots.forEach(function (s) {
    if (!s.fromZone || !s.toZone) return;
    const key = s.fromZone + '>' + s.toZone;
    if (!map[key]) map[key] = newAgg();
    addToAgg(map[key], s);
  });

  const rows = Object.keys(map).map(function (k) {
    const parts = k.split('>');
    return { label: ZONE_LABEL[parts[0]] + ' → ' + ZONE_LABEL[parts[1]], a: finalizeAgg(map[k]) };
  }).filter(function (r) { return r.a.count >= 2; })
    .sort(function (x, y) { return y.a.score - x.a.score || y.a.count - x.a.count; })
    .slice(0, 12);

  if (rows.length === 0) {
    $('#patternTableBody').innerHTML = '<tr><td colspan="7" class="empty-note">同じパターンが2回以上出現すると表示されます。</td></tr>';
    return;
  }

  $('#patternTableBody').innerHTML = rows.map(function (r, i) {
    const a = r.a;
    return '<tr>' +
      '<td class="strong-cell"><span class="rank-no">' + (i + 1) + '</span>' + r.label + '　' + reliabilityBadge(a.count) + '</td>' +
      '<td class="num">' + a.count + '</td>' +
      '<td class="num">' + pct(a.winner, a.count, 1) + '</td>' +
      '<td class="num">' + pct(a.oppError, a.count, 1) + '</td>' +
      '<td class="num">' + pct(a.myError, a.count, 1) + '</td>' +
      '<td class="num strong-cell">' + pct(a.pointsWon, a.pointsTotal, 1) + '</td>' +
      '<td class="num">' + (a.score * 100).toFixed(1) + '</td>' +
      '</tr>';
  }).join('');
}

/* ---- 17. ショット別 ---- */
function renderShotTable(shots) {
  const map = {};
  shots.forEach(function (s) {
    if (!map[s.shotType]) map[s.shotType] = newAgg();
    addToAgg(map[s.shotType], s);
  });

  const rows = SHOT_TYPES.filter(function (t) { return map[t.key]; })
    .map(function (t) { return { label: t.label, a: finalizeAgg(map[t.key]) }; })
    .sort(function (x, y) { return y.a.count - x.a.count; });

  $('#shotTableBody').innerHTML = rows.map(function (r) {
    const a = r.a;
    return '<tr>' +
      '<td class="strong-cell">' + r.label + '</td>' +
      '<td class="num">' + a.count + '</td>' +
      '<td class="num">' + pct(a.winner, a.count, 1) + '</td>' +
      '<td class="num">' + pct(a.oppError, a.count, 1) + '</td>' +
      '<td class="num">' + pct(a.myError, a.count, 1) + '</td>' +
      '<td class="num strong-cell">' + pct(a.pointsWon, a.pointsTotal, 1) + '</td>' +
      '<td>' + reliabilityBadge(a.count) + '</td>' +
      '</tr>';
  }).join('');
}

/* ---- 19. 連続パターン ---- */
function renderSequenceTable(points) {
  const map = {};
  points.forEach(function (p) {
    const zones = p.shots.map(function (s) { return s.toZone; }).filter(function (z) { return !!z; });
    [2, 3].forEach(function (len) {
      for (let i = 0; i + len <= zones.length; i++) {
        const key = zones.slice(i, i + len).join('>');
        if (!map[key]) map[key] = { count: 0, won: 0, len: len };
        map[key].count++;
        if (p.won) map[key].won++;
      }
    });
  });

  const rows = Object.keys(map).map(function (k) {
    const v = map[k];
    return {
      label: k.split('>').map(function (z) { return ZONE_LABEL[z]; }).join(' → '),
      count: v.count,
      won: v.won,
      rate: ratio(v.won, v.count),
      score: wilsonLower(v.won, v.count),
      len: v.len
    };
  }).filter(function (r) { return r.count >= 3; })
    .sort(function (a, b) { return b.score - a.score || b.count - a.count; })
    .slice(0, 12);

  if (rows.length === 0) {
    $('#seqTableBody').innerHTML = '<tr><td colspan="4" class="empty-note">同じ連続パターンが3回以上出現すると表示されます。</td></tr>';
    return;
  }

  $('#seqTableBody').innerHTML = rows.map(function (r, i) {
    return '<tr>' +
      '<td class="strong-cell"><span class="rank-no">' + (i + 1) + '</span>' + r.label + '　' + reliabilityBadge(r.count) + '</td>' +
      '<td class="num">' + r.count + '</td>' +
      '<td class="num strong-cell">' + (r.rate * 100).toFixed(1) + '%</td>' +
      '<td class="num">' + (r.score * 100).toFixed(1) + '</td>' +
      '</tr>';
  }).join('');
}

/* ---- 20. サーブ分析 ---- */
function renderServeTables(shots, matches) {
  const serves = shots.filter(function (s) { return s.shotType === 'serve'; });
  const body = $('#serveTableBody');
  const nextBody = $('#serveNextTableBody');

  if (serves.length === 0) {
    body.innerHTML = '<tr><td colspan="5" class="empty-note">サーブの記録がありません。</td></tr>';
    nextBody.innerHTML = '<tr><td colspan="4" class="empty-note">サーブの記録がありません。</td></tr>';
    return;
  }

  const courses = SERVE_COURSES.concat([{ key: null, label: 'コース未入力' }]);
  const map = {};
  const firstServe = {};
  courses.forEach(function (c) {
    map[String(c.key)] = newAgg();
    firstServe[String(c.key)] = { total: 0, ok: 0 };
  });

  serves.forEach(function (s) {
    const key = String(SERVE_COURSES.some(function (c) { return c.key === s.course; }) ? s.course : null);
    addToAgg(map[key], s);
    if (s.serveNumber === 1) {
      firstServe[key].total++;
      if (s.result !== 'fault') firstServe[key].ok++;
    }
  });

  body.innerHTML = courses.map(function (c) {
    const a = finalizeAgg(map[String(c.key)]);
    if (a.count === 0) return '';
    const fs = firstServe[String(c.key)];
    return '<tr>' +
      '<td class="strong-cell">' + c.label + '　' + reliabilityBadge(a.count) + '</td>' +
      '<td class="num">' + pct(a.count, serves.length, 1) + '<small> (' + a.count + ')</small></td>' +
      '<td class="num">' + (fs.total ? pct(fs.ok, fs.total, 1) : '-') + '</td>' +
      '<td class="num">' + pct(a.winner, a.count, 1) + '</td>' +
      '<td class="num strong-cell">' + pct(a.pointsWon, a.pointsTotal, 1) + '</td>' +
      '</tr>';
  }).join('');

  // サーブ → 次の1球
  const nextMap = {};
  courses.forEach(function (c) { nextMap[String(c.key)] = { total: 0, winner: 0, points: new Map() }; });
  matches.forEach(function (m) {
    m.points.forEach(function (p) {
      p.shots.forEach(function (s, i) {
        if (s.shotType !== 'serve' || s.result === 'fault') return;
        const nxt = p.shots[i + 1];
        if (!nxt) return;
        const key = String(SERVE_COURSES.some(function (c) { return c.key === s.course; }) ? s.course : null);
        const e = nextMap[key];
        e.total++;
        if (nxt.result === 'winner') e.winner++;
        e.points.set(m.matchId + '#' + p.pointNumber, p.winner === 'me');
      });
    });
  });

  const nextRows = courses.map(function (c) {
    const e = nextMap[String(c.key)];
    if (!e.total) return '';
    let pt = 0, pw = 0;
    e.points.forEach(function (won) { pt++; if (won) pw++; });
    return '<tr>' +
      '<td class="strong-cell">' + c.label + '</td>' +
      '<td class="num">' + e.total + '</td>' +
      '<td class="num">' + pct(e.winner, e.total, 1) + '</td>' +
      '<td class="num strong-cell">' + pct(pw, pt, 1) + '</td>' +
      '</tr>';
  }).join('');
  nextBody.innerHTML = nextRows || '<tr><td colspan="4" class="empty-note">サーブの次の1球が記録されていません。</td></tr>';
}

/* ---- コース方向別 ---- */
function renderCourseChart(shots) {
  const list = BASE_COURSES.concat(SERVE_COURSES);
  const map = {};
  list.forEach(function (c) { map[c.key] = newAgg(); });
  shots.forEach(function (s) { if (s.course && map[s.course]) addToAgg(map[s.course], s); });

  const rows = list.map(function (c) { return { label: c.label, a: finalizeAgg(map[c.key]) }; })
    .filter(function (r) { return r.a.count > 0; });

  if (rows.length === 0) {
    $('#courseChart').innerHTML = '<p class="empty-note">コースが入力された記録がありません。</p>';
    return;
  }

  $('#courseChart').innerHTML = rows.map(function (r) {
    const w = (r.a.pointRate * 100).toFixed(0);
    return '<div class="bar-row">' +
      '<div class="bar-label">' + r.label + '</div>' +
      '<div class="bar-track"><div class="bar-fill' + (r.a.count < 10 ? ' low' : '') + '" style="width:' + w + '%"></div></div>' +
      '<div class="bar-value">' + w + '%<small>' + r.a.count + '球</small></div>' +
      '</div>';
  }).join('');
}

/* ---------------------------------------------------------
   10. データ管理（書き出し・読み込み・全削除）
--------------------------------------------------------- */

function initDataTools() {
  $('#exportBtn').addEventListener('click', function () {
    const blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tennis-shot-log-' + todayString() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('JSONを書き出しました');
  });

  $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });

  $('#importFile').addEventListener('change', function (ev) {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const data = JSON.parse(reader.result);
        const incoming = Array.isArray(data) ? data : (data.matches || []);
        if (!Array.isArray(incoming)) throw new Error('形式が違います');
        let added = 0;
        incoming.forEach(function (m) {
          if (!m || !m.matchId) return;
          if (getMatch(m.matchId)) return;
          DB.matches.push(normalizeMatch(m));
          added++;
        });
        saveDB();
        renderHistory();
        renderActiveMatchBox();
        refreshAnalysisFilters();
        showToast(added + '件の試合を読み込みました');
      } catch (e) {
        showToast('読み込みに失敗しました。JSONの形式を確認してください');
      }
      ev.target.value = '';
    };
    reader.readAsText(file);
  });

  $('#clearAllBtn').addEventListener('click', function () {
    if (!confirm('保存されているすべての試合データを削除します。元に戻せません。よろしいですか？')) return;
    DB = { matches: [], activeMatchId: null };
    saveDB();
    updateHeaderStatus();
    renderActiveMatchBox();
    renderHistory();
    renderRecordScreen();
    refreshAnalysisFilters();
    showToast('すべてのデータを削除しました');
  });
}

/* ---------------------------------------------------------
   11. 起動
--------------------------------------------------------- */

function init() {
  loadDB();
  initNav();
  initMatchForm();
  initRecordScreen();
  initHistoryScreen();
  initAnalysisScreen();
  initDataTools();

  updateHeaderStatus();
  renderActiveMatchBox();
  renderCourseGroup();
  updateRecordForm();
  renderRecordScreen();
  renderHistory();
  refreshAnalysisFilters();

  if (getActiveMatch()) showScreen('screen-record');
}

document.addEventListener('DOMContentLoaded', init);