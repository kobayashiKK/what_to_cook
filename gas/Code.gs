/**
 * 献立と買い物リスト（what_to_cook）— Google Apps Script
 *
 * スプレッドシートをデータベースとして使う JSON API。
 *   - POST だけ。Content-Type: text/plain、本文は JSON。
 *   - 合言葉（スクリプトプロパティ APP_TOKEN）で認証。
 *   - action: ping / getAll / getRange / save
 *
 * 使い方は docs/setup-gas.md を参照。
 * このファイルを変えたら「デプロイを管理」→ 編集 → バージョン「新バージョン」で再デプロイする。
 */

// ───────────────────────── シートの定義（列の正） ─────────────────────────
// key: 主キーの列 / dateCol: 期間で絞る列（YYYY-MM-DD）
var SHEETS = {
  ingredients: { key: 'id', cols: ['id', 'name', 'section', 'seasoning', 'unit', 'archived', 'updated_at', 'updated_by'] },
  dishes: { key: 'id', cols: ['id', 'name', 'url', 'memo', 'archived', 'updated_at', 'updated_by'] },
  dish_items: { key: 'id', cols: ['id', 'dish_id', 'ingredient_id', 'qty', 'unit', 'sort', 'updated_at', 'updated_by'] },
  // leftover：'TRUE' なら残り物（買い物リストに入れない）／eatout：'TRUE' なら外食（dish_id は空、note に場所）／frozen：'TRUE' なら冷凍食品の仮置き（dish_id は空、note にメモ）
  meals: { key: 'id', dateCol: 'date', cols: ['id', 'date', 'slot', 'dish_id', 'scale', 'sort', 'updated_at', 'updated_by', 'leftover', 'eatout', 'note', 'frozen'] },
  extras: { key: 'id', dateCol: 'week', cols: ['id', 'week', 'name', 'qty', 'unit', 'section', 'ingredient_id', 'checked', 'updated_at', 'updated_by', 'from_week'] },
  // have：家にある分（'ALL'＝全部、数字＝その分）
  checks: { key: 'key', dateCol: 'week', cols: ['key', 'week', 'ingredient_id', 'unit', 'checked', 'updated_at', 'updated_by', 'have', 'moved'] },
  settings: { key: 'key', cols: ['key', 'value', 'updated_at', 'updated_by'] },
  // 食べたいもの。献立に割り振ると meal_id と planned_date が入る
  wishes: { key: 'id', cols: ['id', 'dish_id', 'memo', 'meal_id', 'planned_date', 'updated_at', 'updated_by'] },
};

// 列ごとのドロップダウン（シートを手で直すとき用）
var DROPDOWNS = {
  ingredients: { seasoning: ['TRUE', 'FALSE'], archived: ['TRUE', 'FALSE'] },
  dishes: { archived: ['TRUE', 'FALSE'] },
  meals: { slot: ['breakfast', 'lunch', 'dinner'], leftover: ['TRUE', 'FALSE'], eatout: ['TRUE', 'FALSE'], frozen: ['TRUE', 'FALSE'] },
  extras: { checked: ['TRUE', 'FALSE'] },
  checks: { checked: ['TRUE', 'FALSE'] },
};

var TZ = 'Asia/Tokyo';

var DEFAULT_SECTIONS = '果物,パン,野菜,豆腐,魚,日用品,乾物・缶詰,肉,乳製品,卵,冷凍,菓子,米';

// 一般的な食材（名前|売り場|調味料か|よく使う単位）。個人データは入れない。
var SEED_INGREDIENTS = [
  'りんご|果物|FALSE|個', 'バナナ|果物|FALSE|房', 'みかん|果物|FALSE|個', 'いちご|果物|FALSE|パック', 'キウイ|果物|FALSE|個', 'レモン|果物|FALSE|個',
  '食パン|パン|FALSE|斤', 'ロールパン|パン|FALSE|袋',
  '玉ねぎ|野菜|FALSE|個', 'にんじん|野菜|FALSE|本', 'じゃがいも|野菜|FALSE|個', 'キャベツ|野菜|FALSE|玉', '白菜|野菜|FALSE|株',
  '大根|野菜|FALSE|本', 'ほうれん草|野菜|FALSE|束', '小松菜|野菜|FALSE|束', 'ブロッコリー|野菜|FALSE|株', 'トマト|野菜|FALSE|個',
  'ミニトマト|野菜|FALSE|パック', 'きゅうり|野菜|FALSE|本', 'なす|野菜|FALSE|本', 'ピーマン|野菜|FALSE|個', 'もやし|野菜|FALSE|袋',
  '長ねぎ|野菜|FALSE|本', '小ねぎ|野菜|FALSE|束', 'レタス|野菜|FALSE|玉', 'かぼちゃ|野菜|FALSE|個', 'さつまいも|野菜|FALSE|本',
  'ごぼう|野菜|FALSE|本', 'れんこん|野菜|FALSE|節', 'しめじ|野菜|FALSE|パック', 'えのき|野菜|FALSE|袋', 'しいたけ|野菜|FALSE|パック',
  'まいたけ|野菜|FALSE|パック', 'ニラ|野菜|FALSE|束', '三つ葉|野菜|FALSE|束', '大葉|野菜|FALSE|枚', 'しょうが|野菜|FALSE|かけ',
  'にんにく|野菜|FALSE|かけ', 'アボカド|野菜|FALSE|個',
  '豆腐|豆腐|FALSE|丁', '油揚げ|豆腐|FALSE|枚', '厚揚げ|豆腐|FALSE|枚', '納豆|豆腐|FALSE|パック', 'こんにゃく|豆腐|FALSE|枚',
  '鮭|魚|FALSE|切れ', 'さば|魚|FALSE|切れ', 'ぶり|魚|FALSE|切れ', 'たら|魚|FALSE|切れ', 'えび|魚|FALSE|g', 'あさり|魚|FALSE|g',
  'しらす|魚|FALSE|g', 'ちくわ|魚|FALSE|本', 'かまぼこ|魚|FALSE|本',
  'ラップ|日用品|FALSE|本', 'キッチンペーパー|日用品|FALSE|個', 'アルミホイル|日用品|FALSE|本',
  'ツナ缶|乾物・缶詰|FALSE|缶', 'トマト缶|乾物・缶詰|FALSE|缶', 'カレールウ|乾物・缶詰|FALSE|箱', 'パスタ|乾物・缶詰|FALSE|g',
  'うどん（乾麺）|乾物・缶詰|FALSE|g', 'そうめん|乾物・缶詰|FALSE|束', 'わかめ（乾燥）|乾物・缶詰|FALSE|g', 'ひじき|乾物・缶詰|FALSE|g',
  'かつお節|乾物・缶詰|FALSE|袋', '焼きのり|乾物・缶詰|FALSE|枚', 'パン粉|乾物・缶詰|FALSE|g',
  '鶏もも肉|肉|FALSE|g', '鶏むね肉|肉|FALSE|g', 'ささみ|肉|FALSE|本', '豚バラ肉|肉|FALSE|g', '豚こま切れ肉|肉|FALSE|g',
  '豚ロース|肉|FALSE|g', '牛こま切れ肉|肉|FALSE|g', '合いびき肉|肉|FALSE|g', '豚ひき肉|肉|FALSE|g', '鶏ひき肉|肉|FALSE|g',
  'ベーコン|肉|FALSE|パック', 'ハム|肉|FALSE|パック', 'ウインナー|肉|FALSE|袋',
  '牛乳|乳製品|FALSE|本', 'ヨーグルト|乳製品|FALSE|個', 'チーズ|乳製品|FALSE|袋', 'バター|乳製品|FALSE|箱', '生クリーム|乳製品|FALSE|ml',
  '卵|卵|FALSE|個',
  '冷凍うどん|冷凍|FALSE|玉', '冷凍ブロッコリー|冷凍|FALSE|袋', '冷凍餃子|冷凍|FALSE|袋', 'アイス|冷凍|FALSE|個',
  'おやつ|菓子|FALSE|袋',
  '米|米|FALSE|合',
  '塩|乾物・缶詰|TRUE|', 'こしょう|乾物・缶詰|TRUE|', '砂糖|乾物・缶詰|TRUE|大さじ', 'しょうゆ|乾物・缶詰|TRUE|大さじ',
  'みりん|乾物・缶詰|TRUE|大さじ', '酒|乾物・缶詰|TRUE|大さじ', '味噌|乾物・缶詰|TRUE|大さじ', '酢|乾物・缶詰|TRUE|大さじ',
  'サラダ油|乾物・缶詰|TRUE|大さじ', 'ごま油|乾物・缶詰|TRUE|大さじ', 'オリーブオイル|乾物・缶詰|TRUE|大さじ',
  'めんつゆ|乾物・缶詰|TRUE|ml', '顆粒だし|乾物・缶詰|TRUE|小さじ', 'コンソメ|乾物・缶詰|TRUE|個', '鶏がらスープの素|乾物・缶詰|TRUE|小さじ',
  'ケチャップ|乾物・缶詰|TRUE|大さじ', 'マヨネーズ|乾物・缶詰|TRUE|大さじ', 'ソース|乾物・缶詰|TRUE|大さじ', 'オイスターソース|乾物・缶詰|TRUE|大さじ',
  '片栗粉|乾物・缶詰|TRUE|大さじ', '小麦粉|乾物・缶詰|TRUE|大さじ', 'ごま|乾物・缶詰|TRUE|大さじ',
];

// ───────────────────────── セットアップ ─────────────────────────

/** 最初に 1 回だけ実行する。シートを作り、合言葉を作り、初期データを入れる。何度実行しても壊れない。 */
function setup() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (name) {
    var def = SHEETS[name];
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.cols.length).setValues([def.cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      ensureColumns_(sh, name);
    }
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
    applyDropdowns_(sh, name);
  });
  var first = ss.getSheetByName('Sheet1') || ss.getSheetByName('シート1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);

  seed_();

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_TOKEN')) props.setProperty('APP_TOKEN', randomString_(16));
  Logger.log('合言葉: ' + props.getProperty('APP_TOKEN'));
}

/** 合言葉を表示する（忘れたとき用）。 */
function showToken() {
  Logger.log('合言葉: ' + PropertiesService.getScriptProperties().getProperty('APP_TOKEN'));
}

/** 合言葉を作り直す（漏れたとき用）。各端末で入れ直しが必要になる。 */
function resetToken() {
  PropertiesService.getScriptProperties().setProperty('APP_TOKEN', randomString_(16));
  showToken();
}

/**
 * 使っているシートに、新しく増えた列を末尾に足す（既存の列とデータは動かさない）。
 * extra：保存する行に入っていた列名。SHEETS に無くても足す（アプリだけ新しくなったときに値が消えないように）。
 */
function ensureColumns_(sh, name, extra) {
  var last = sh.getLastColumn();
  var header = last ? sh.getRange(1, 1, 1, last).getValues()[0].map(cellToString_) : [];
  var want = SHEETS[name].cols.slice();
  (extra || []).forEach(function (c) {
    if (/^[a-z][a-z0-9_]*$/.test(c) && want.indexOf(c) < 0) want.push(c);
  });
  var missing = want.filter(function (c) { return header.indexOf(c) < 0; });
  if (!missing.length) return header;
  sh.getRange(1, header.length + 1, 1, missing.length).setNumberFormat('@').setValues([missing]).setFontWeight('bold');
  return header.concat(missing);
}

function applyDropdowns_(sh, name) {
  var dd = DROPDOWNS[name];
  if (!dd) return;
  var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
  Object.keys(dd).forEach(function (col) {
    var c = header.indexOf(col);
    if (c < 0) return;
    var rule = SpreadsheetApp.newDataValidation().requireValueInList(dd[col], true).setAllowInvalid(true).build();
    sh.getRange(2, c + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
  });
}

function seed_() {
  var now = nowStamp_();
  var changes = [];
  var ings = readTable_('ingredients');
  var riceId = null, eggId = null;
  if (ings.rows.length === 0) {
    SEED_INGREDIENTS.forEach(function (s) {
      var p = s.split('|');
      var id = newId_('ing');
      if (p[0] === '米') riceId = id;
      if (p[0] === '卵') eggId = id;
      changes.push({ sheet: 'ingredients', row: { id: id, name: p[0], section: p[1], seasoning: p[2], unit: p[3], archived: 'FALSE' } });
    });
  }
  var settings = readTable_('settings');
  var has = {};
  settings.rows.forEach(function (r) { has[r.key] = true; });
  if (!has.sections) changes.push({ sheet: 'settings', row: { key: 'sections', value: DEFAULT_SECTIONS } });

  // いつもの朝食（ごはん＋目玉焼き）。食材を今回入れたときだけ作る。
  if (riceId && eggId && readTable_('dishes').rows.length === 0 && !has.breakfast_default) {
    var rice = newId_('dsh'), egg = newId_('dsh');
    changes.push({ sheet: 'dishes', row: { id: rice, name: 'ごはん', url: '', memo: '', archived: 'FALSE' } });
    changes.push({ sheet: 'dishes', row: { id: egg, name: '目玉焼き', url: '', memo: '', archived: 'FALSE' } });
    changes.push({ sheet: 'dish_items', row: { id: newId_('itm'), dish_id: rice, ingredient_id: riceId, qty: '1', unit: '合', sort: '1' } });
    changes.push({ sheet: 'dish_items', row: { id: newId_('itm'), dish_id: egg, ingredient_id: eggId, qty: '2', unit: '個', sort: '1' } });
    changes.push({ sheet: 'settings', row: { key: 'breakfast_default', value: rice + ':1,' + egg + ':1' } });
  }
  if (changes.length) writeChanges_(changes, now, 'setup');
}

// ───────────────────────── API ─────────────────────────

function doPost(e) {
  var res;
  try {
    var req = JSON.parse(e.postData.contents);
    var token = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
    if (!token || req.token !== token) {
      res = { ok: false, error: 'unauthorized' };
    } else if (req.action === 'ping') {
      res = { ok: true, now: nowStamp_() };
    } else if (req.action === 'getAll') {
      res = getAll_(req.from, req.to);
    } else if (req.action === 'getRange') {
      res = getRange_(req.sheets, req.from, req.to);
    } else if (req.action === 'save') {
      res = save_(req.changes || [], req.user || '');
    } else {
      res = { ok: false, error: 'unknown action' };
    }
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('what_to_cook API は動いています（POST で呼び出してください）');
}

/** シートが無ければ空（新しいシートを足した直後、setup を実行する前でも読めるように） */
function readRowsOrEmpty_(name) {
  return SpreadsheetApp.getActive().getSheetByName(name) ? readTable_(name).rows : [];
}

function getAll_(from, to) {
  var data = {};
  Object.keys(SHEETS).forEach(function (name) {
    var rows = readRowsOrEmpty_(name);
    var dc = SHEETS[name].dateCol;
    data[name] = dc ? rows.filter(function (r) { return inRange_(r[dc], from, to); }) : rows;
  });
  return { ok: true, data: data, columns: actualColumns_(), now: nowStamp_() };
}

function getRange_(sheets, from, to) {
  var data = {};
  (sheets || []).forEach(function (name) {
    if (!SHEETS[name]) return;
    var dc = SHEETS[name].dateCol;
    var rows = readRowsOrEmpty_(name);
    data[name] = dc ? rows.filter(function (r) { return inRange_(r[dc], from, to); }) : rows;
  });
  return { ok: true, data: data, now: nowStamp_() };
}

/**
 * changes: [{ sheet, op: 'upsert'|'delete', row, key, base_updated_at }]
 *   base_updated_at を送ったものだけ、サーバーの値と比べて競合を判定する。
 *   1 件でも競合があれば何も書かずに { ok:false, error:'conflict', conflicts } を返す。
 */
function save_(changes, user) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var tables = {};
    var conflicts = [];
    changes.forEach(function (c) {
      var def = SHEETS[c.sheet];
      if (!def) throw new Error('unknown sheet: ' + c.sheet);
      var t = tables[c.sheet] || (tables[c.sheet] = readTable_(c.sheet));
      var key = c.key || (c.row && c.row[def.key]);
      if (!key) throw new Error('key missing: ' + c.sheet);
      if (c.base_updated_at !== undefined && c.base_updated_at !== null) {
        var cur = t.index[key] !== undefined ? t.rows[t.index[key]] : null;
        var curStamp = cur ? (cur.updated_at || '') : '';
        if (curStamp !== c.base_updated_at) {
          conflicts.push({ sheet: c.sheet, key: key, server: cur });
        }
      }
    });
    if (conflicts.length) return { ok: false, error: 'conflict', conflicts: conflicts };
    var now = nowStamp_();
    var saved = writeChanges_(changes, now, user, tables);
    return { ok: true, saved: saved, now: now };
  } finally {
    lock.releaseLock();
  }
}

// ───────────────────────── 読み書き ─────────────────────────

function readTable_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('シートがありません: ' + name + '（setup を実行してください）');
  var values = sh.getDataRange().getValues();
  var header = (values[0] || []).map(cellToString_);
  var keyCol = SHEETS[name].key;
  var rows = [], index = {};
  for (var i = 1; i < values.length; i++) {
    var r = {};
    var empty = true;
    for (var c = 0; c < header.length; c++) {
      if (!header[c]) continue;
      var v = cellToString_(values[i][c]);
      if (v !== '') empty = false;
      r[header[c]] = v;
    }
    if (empty) continue;
    if (r[keyCol]) index[r[keyCol]] = rows.length;
    rows.push(r);
  }
  return { name: name, sh: sh, header: header, rows: rows, index: index };
}

/** 変更を反映して、触ったシートを書き直す。返り値は保存した行のキーと updated_at。 */
function writeChanges_(changes, now, user, tables) {
  tables = tables || {};
  var touched = {};
  var saved = [];
  changes.forEach(function (c) {
    var def = SHEETS[c.sheet];
    var t = tables[c.sheet] || (tables[c.sheet] = readTable_(c.sheet));
    touched[c.sheet] = true;
    var key = c.key || c.row[def.key];
    var i = t.index[key];
    if (c.op === 'delete') {
      if (i !== undefined) t.rows[i] = null;
      saved.push({ sheet: c.sheet, key: key, deleted: true });
      return;
    }
    var row = i !== undefined && t.rows[i] ? t.rows[i] : {};
    Object.keys(c.row).forEach(function (k) {
      if (k === 'updated_at' || k === 'updated_by') return;
      row[k] = c.row[k] == null ? '' : String(c.row[k]);
    });
    row[def.key] = key;
    row.updated_at = now;
    row.updated_by = user;
    if (i === undefined || !t.rows[i]) {
      t.index[key] = t.rows.length;
      t.rows.push(row);
    }
    saved.push({ sheet: c.sheet, key: key, updated_at: now, updated_by: user });
  });
  Object.keys(touched).forEach(function (name) {
    var t = tables[name];
    var rows = t.rows.filter(function (r) { return r; });
    // 列が足りなければ足してから書く（足りない列の値が黙って消えないように）
    var keys = {};
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { keys[k] = true; }); });
    t.header = t.header.length ? ensureColumns_(t.sh, name, Object.keys(keys)) : SHEETS[name].cols;
    var header = t.header;
    var values = rows.map(function (r) {
      return header.map(function (h) { return h && r[h] != null ? r[h] : ''; });
    });
    var sh = t.sh;
    var last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), header.length)).clearContent();
    if (values.length) {
      var range = sh.getRange(2, 1, values.length, header.length);
      range.setNumberFormat('@');
      range.setValues(values);
    }
    // 次の変更のために索引を作り直す
    t.rows = rows;
    t.index = {};
    rows.forEach(function (r, k) { t.index[r[SHEETS[name].key]] = k; });
  });
  return saved;
}

function actualColumns_() {
  var out = {};
  Object.keys(SHEETS).forEach(function (name) {
    var sh = SpreadsheetApp.getActive().getSheetByName(name);
    out[name] = sh && sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_) : [];
  });
  return out;
}

// ───────────────────────── ユーティリティ ─────────────────────────

function cellToString_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    var hasTime = v.getHours() || v.getMinutes() || v.getSeconds();
    return Utilities.formatDate(v, TZ, hasTime ? "yyyy-MM-dd'T'HH:mm:ss.SSS" : 'yyyy-MM-dd');
  }
  if (v === true) return 'TRUE';
  if (v === false) return 'FALSE';
  return String(v);
}

function inRange_(d, from, to) {
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss.SSS");
}

function newId_(prefix) {
  return prefix + '_' + randomString_(10);
}

function randomString_(n) {
  var chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  var s = '';
  for (var i = 0; i < n; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
