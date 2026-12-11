// 状態管理。全データを端末に持ち、編集は「未保存の変更」に溜めて、保存でまとめて送る。

import { useSyncExternalStore } from 'react';
import { ApiError, call, type Change, type Conflict, type Conn, type SavedRow } from './api';
import { defaultWeek } from './dates';
import { rangeAround } from './model';
import { COLUMNS, DATE_COL, emptyData, KEY, SHEET_NAMES, type Data, type RowOf, type SheetName } from './types';

export interface Pending {
  sheet: SheetName;
  op: 'upsert' | 'delete';
  key: string;
  row?: Record<string, string>;
  /** 編集を始めたときの updated_at。新しい行は undefined */
  base?: string;
}

export interface Range {
  from: string;
  to: string;
}

export interface State {
  conn: Conn | null;
  server: Data; // サーバーから読んだ行
  data: Data; // server に未保存の変更を重ねたもの（画面はこれを見る）
  pending: Record<string, Pending>;
  range: Range | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  conflicts: Conflict[] | null;
  missingColumns: string[];
  lastLoaded: string | null;
}

/** チェックと手で追加した物は、押してから少し待って自動で保存する（設計書 §6.3） */
export const AUTO_SAVE_SHEETS: SheetName[] = ['checks', 'extras'];
/** 自動で保存する変更か（チェック・手で追加・「次の土曜分も含める」） */
export const isAutoSave = (p: Pending) => AUTO_SAVE_SHEETS.includes(p.sheet) || (p.sheet === 'settings' && p.key.startsWith('next_sat:'));
const AUTO_SAVE_DELAY = 3000;

const LS_CONN = 'wtc_conn';
const LS_CACHE = 'wtc_cache';
const LS_PENDING = 'wtc_pending';

const pkey = (sheet: SheetName, key: string) => `${sheet}:${key}`;

function readJson<T>(k: string): T | null {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

/** server に pending を重ねる */
export function applyPending(server: Data, pending: Record<string, Pending>): Data {
  const out = { ...server } as Data;
  const bySheet = new Map<SheetName, Pending[]>();
  for (const p of Object.values(pending)) {
    const arr = bySheet.get(p.sheet) ?? [];
    arr.push(p);
    bySheet.set(p.sheet, arr);
  }
  for (const [sheet, ps] of bySheet) {
    const k = KEY[sheet];
    const rows = (server[sheet] as unknown as Record<string, string>[]).slice();
    const index = new Map(rows.map((r, i) => [r[k], i]));
    const removed = new Set<number>();
    for (const p of ps) {
      const i = index.get(p.key);
      if (p.op === 'delete') {
        if (i !== undefined) removed.add(i);
      } else if (i !== undefined) {
        rows[i] = { ...rows[i], ...p.row };
      } else {
        index.set(p.key, rows.length);
        rows.push({ ...p.row! });
      }
    }
    (out as unknown as Record<string, unknown>)[sheet] = rows.filter((_, i) => !removed.has(i));
  }
  return out;
}

/** 期間のあるシートの [from, to] の行を、新しく読んだ行で置き換える */
function mergeRange(server: Data, fresh: Partial<Data>, from: string, to: string): Data {
  const out = { ...server } as Data;
  for (const sheet of Object.keys(fresh) as SheetName[]) {
    const dc = DATE_COL[sheet];
    const incoming = fresh[sheet] as unknown as Record<string, string>[];
    if (!dc) {
      (out as unknown as Record<string, unknown>)[sheet] = incoming;
      continue;
    }
    const keep = (server[sheet] as unknown as Record<string, string>[]).filter((r) => !(r[dc] >= from && r[dc] <= to));
    (out as unknown as Record<string, unknown>)[sheet] = [...keep, ...incoming];
  }
  return out;
}

// ───────────────────────── store ─────────────────────────

const cache = readJson<{ server: Data; range: Range | null; lastLoaded: string | null }>(LS_CACHE);
const initialServer = { ...emptyData(), ...(cache?.server ?? {}) };
const initialPending = readJson<Record<string, Pending>>(LS_PENDING) ?? {};

let state: State = {
  conn: readJson<Conn>(LS_CONN),
  server: initialServer,
  data: applyPending(initialServer, initialPending),
  pending: initialPending,
  range: cache?.range ?? null,
  loading: false,
  saving: false,
  error: null,
  conflicts: null,
  missingColumns: [],
  lastLoaded: cache?.lastLoaded ?? null,
};

const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  const next = { ...state, ...patch };
  if (patch.server || patch.pending) next.data = applyPending(next.server, next.pending);
  state = next;
  if (patch.server || patch.range || patch.lastLoaded !== undefined) {
    localStorage.setItem(LS_CACHE, JSON.stringify({ server: state.server, range: state.range, lastLoaded: state.lastLoaded }));
  }
  if (patch.pending) localStorage.setItem(LS_PENDING, JSON.stringify(state.pending));
  if (patch.conn !== undefined) {
    if (state.conn) localStorage.setItem(LS_CONN, JSON.stringify(state.conn));
    else localStorage.removeItem(LS_CONN);
  }
  listeners.forEach((l) => l());
}

export function getState(): State {
  return state;
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState);
}

function serverRow(sheet: SheetName, key: string): Record<string, string> | undefined {
  return (state.server[sheet] as unknown as Record<string, string>[]).find((r) => r[KEY[sheet]] === key);
}

// ───────────────────────── 編集 ─────────────────────────

let batchDepth = 0;
let batchPending: Record<string, Pending> | null = null;

/** 複数の編集をまとめて 1 回で反映する */
export function batch(fn: () => void) {
  batchDepth++;
  if (!batchPending) batchPending = { ...state.pending };
  try {
    fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) {
      const p = batchPending!;
      batchPending = null;
      set({ pending: p });
      maybeScheduleAutoSave();
    }
  }
}

function editPending(fn: (p: Record<string, Pending>) => void) {
  if (batchPending) {
    fn(batchPending);
    // batch の途中でも、続く操作が最新のデータを読めるようにする（通知と保存は batch の最後）
    state = { ...state, data: applyPending(state.server, batchPending) };
    return;
  }
  const p = { ...state.pending };
  fn(p);
  set({ pending: p });
  maybeScheduleAutoSave();
}

export function upsert<S extends SheetName>(sheet: S, row: RowOf<S>) {
  const r = row as unknown as Record<string, string>;
  const key = r[KEY[sheet]];
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) if (k !== 'updated_at' && k !== 'updated_by') clean[k] = v ?? '';
  editPending((p) => {
    const prev = p[pkey(sheet, key)];
    const base = prev ? prev.base : serverRow(sheet, key)?.updated_at;
    p[pkey(sheet, key)] = { sheet, op: 'upsert', key, row: { ...(prev?.row ?? {}), ...clean }, base };
  });
}

export function remove(sheet: SheetName, key: string) {
  editPending((p) => {
    const prev = p[pkey(sheet, key)];
    const sr = serverRow(sheet, key);
    if (!sr) {
      delete p[pkey(sheet, key)];
      return;
    }
    p[pkey(sheet, key)] = { sheet, op: 'delete', key, base: prev ? prev.base : sr.updated_at };
  });
}

/** 設定（key/value）を書く。value が null なら消す */
export function setSetting(key: string, value: string | null) {
  if (value == null) remove('settings', key);
  else upsert('settings', { key, value });
}

/** 未保存の変更を捨てる */
export function discardPending() {
  set({ pending: {} });
}

// ───────────────────────── 読込 ─────────────────────────

function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);
}

export async function connect(conn: Conn): Promise<string | null> {
  try {
    const res = await call(conn, 'ping');
    if (!res.ok) return res.error;
  } catch (e) {
    return errorMessage(e);
  }
  const switching = !state.conn || state.conn.url !== conn.url;
  set({ conn, ...(switching ? { server: emptyData(), pending: {}, range: null, lastLoaded: null } : {}) });
  await reload();
  return null;
}

export function disconnect() {
  set({ conn: null, server: emptyData(), pending: {}, range: null, lastLoaded: null, error: null, conflicts: null });
}

export function setName(name: string) {
  if (state.conn) set({ conn: { ...state.conn, name } });
}

export async function reload(): Promise<void> {
  const conn = state.conn;
  if (!conn || state.loading) return;
  const range = state.range ?? rangeAround(defaultWeek());
  set({ loading: true, error: null });
  try {
    const res = await call(conn, 'getAll', { ...range });
    if (!res.ok) throw new ApiError(res.error);
    const server = { ...emptyData(), ...(res.data ?? {}) } as Data;
    const missing: string[] = [];
    if (res.columns) {
      for (const s of SHEET_NAMES) {
        const have = res.columns[s] ?? [];
        if (!have.length) missing.push(`${s}（シートごと）`);
        else for (const c of COLUMNS[s]) if (!have.includes(c)) missing.push(`${s}.${c}`);
      }
    }
    set({ server, range, loading: false, lastLoaded: res.now, missingColumns: missing });
  } catch (e) {
    set({ loading: false, error: errorMessage(e) });
  }
}

const DATE_SHEETS = SHEET_NAMES.filter((s) => DATE_COL[s]);

/** 表示する週が読込範囲の外なら、範囲を広げて読み足す */
export async function ensureRange(from: string, to: string): Promise<void> {
  const conn = state.conn;
  const r = state.range;
  if (!conn || !r) return;
  if (from >= r.from && to <= r.to) return;
  const nf = from < r.from ? from : r.from;
  const nt = to > r.to ? to : r.to;
  try {
    const res = await call(conn, 'getRange', { sheets: DATE_SHEETS, from: nf, to: nt });
    if (!res.ok) throw new ApiError(res.error);
    set({ server: mergeRange(state.server, res.data ?? {}, nf, nt), range: { from: nf, to: nt } });
  } catch (e) {
    set({ error: errorMessage(e) });
  }
}

/** 指定したシートだけ読み直す（買い物リストでもう 1 人のチェックを反映する）。そのシートに未保存があれば何もしない */
export async function refreshSheets(sheets: SheetName[], from: string, to: string): Promise<void> {
  const conn = state.conn;
  if (!conn || state.saving || state.loading) return;
  if (Object.values(state.pending).some((p) => sheets.includes(p.sheet))) return;
  try {
    const res = await call(conn, 'getRange', { sheets, from, to });
    if (!res.ok) return;
    if (Object.values(state.pending).some((p) => sheets.includes(p.sheet))) return;
    set({ server: mergeRange(state.server, res.data ?? {}, from, to) });
  } catch {
    // 買い物中の電波切れはよくあるので、黙って次の機会を待つ
  }
}

// ───────────────────────── 保存 ─────────────────────────

function toChange(p: Pending, force: boolean): Change {
  const c: Change = { sheet: p.sheet, op: p.op, key: p.key };
  if (p.row) c.row = p.row;
  if (!force && p.base !== undefined) c.base_updated_at = p.base;
  return c;
}

/** 保存が成功したら server に反映し、送った分の pending を消す（送信中に変わった分は残す） */
function applySaved(sent: Record<string, Pending>, saved: SavedRow[]) {
  const server = { ...state.server } as Data;
  const pending = { ...state.pending };
  for (const s of saved) {
    const k = pkey(s.sheet, s.key);
    const sentP = sent[k];
    if (!sentP) continue;
    const keyCol = KEY[s.sheet];
    const rows = (server[s.sheet] as unknown as Record<string, string>[]).filter((r) => r[keyCol] !== s.key);
    if (!s.deleted) {
      const before = (state.server[s.sheet] as unknown as Record<string, string>[]).find((r) => r[keyCol] === s.key);
      rows.push({ ...(before ?? {}), ...sentP.row, [keyCol]: s.key, updated_at: s.updated_at ?? '', updated_by: s.updated_by ?? '' });
    }
    (server as unknown as Record<string, unknown>)[s.sheet] = rows;
    const cur = pending[k];
    if (cur === sentP) delete pending[k];
    else if (cur) pending[k] = { ...cur, base: s.deleted ? undefined : s.updated_at };
  }
  set({ server, pending });
}

export async function save(force = false): Promise<boolean> {
  const conn = state.conn;
  if (!conn || state.saving) return false;
  const sent = { ...state.pending };
  if (!Object.keys(sent).length) return true;
  set({ saving: true, error: null });
  try {
    const res = await call(conn, 'save', { changes: Object.values(sent).map((p) => toChange(p, force)), user: conn.name });
    if (!res.ok) {
      if (res.error === 'conflict') {
        set({ saving: false, conflicts: res.conflicts ?? [] });
        return false;
      }
      throw new ApiError(res.error);
    }
    set({ saving: false, conflicts: null });
    applySaved(sent, res.saved ?? []);
    return true;
  } catch (e) {
    set({ saving: false, error: errorMessage(e) });
    return false;
  }
}

/** 競合：最新を読み込み、自分の変更を最新の上に載せ直す（もう一度保存が必要） */
export async function resolveByReload() {
  set({ conflicts: null });
  await reload();
  const pending: Record<string, Pending> = {};
  for (const [k, p] of Object.entries(state.pending)) {
    const sr = serverRow(p.sheet, p.key);
    if (p.op === 'delete' && !sr) continue;
    pending[k] = { ...p, base: sr?.updated_at };
  }
  set({ pending });
}

/** 競合：自分の変更で上書きする */
export async function resolveByOverwrite() {
  set({ conflicts: null });
  await save(true);
}

export function dismissError() {
  set({ error: null });
}

// ───────────────────────── 自動保存（チェック・手で追加） ─────────────────────────

let autoTimer: ReturnType<typeof setTimeout> | null = null;

function maybeScheduleAutoSave() {
  if (!Object.values(state.pending).some(isAutoSave)) return;
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    autoTimer = null;
    void autoSave();
  }, AUTO_SAVE_DELAY);
}

/** チェック・手で追加・次の土曜分だけを送る。最後に押した人が正なので、競合は判定しない */
export async function autoSave(): Promise<void> {
  const conn = state.conn;
  if (!conn) return;
  if (state.saving) {
    maybeScheduleAutoSave();
    return;
  }
  const sent: Record<string, Pending> = {};
  for (const [k, p] of Object.entries(state.pending)) if (isAutoSave(p)) sent[k] = p;
  if (!Object.keys(sent).length) return;
  set({ saving: true });
  try {
    const res = await call(conn, 'save', { changes: Object.values(sent).map((p) => toChange(p, true)), user: conn.name });
    set({ saving: false });
    if (res.ok) applySaved(sent, res.saved ?? []);
  } catch {
    set({ saving: false });
  }
}

export function pendingCount(): number {
  return Object.keys(state.pending).length;
}

/** テスト用 */
export function __resetForTest(patch: Partial<State> = {}) {
  const server = patch.server ?? emptyData();
  const pending = patch.pending ?? {};
  state = {
    conn: null,
    server,
    data: applyPending(server, pending),
    pending,
    range: null,
    loading: false,
    saving: false,
    error: null,
    conflicts: null,
    missingColumns: [],
    lastLoaded: null,
    ...patch,
  };
}
