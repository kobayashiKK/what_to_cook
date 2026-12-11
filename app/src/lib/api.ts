// Apps Script の呼び出し。url が 'demo' のときは demo.ts の疑似サーバーを使う。

import { demoHandle } from './demo';
import type { Data, SheetName } from './types';

export interface Conn {
  url: string;
  token: string;
  name: string;
}

export interface Change {
  sheet: SheetName;
  op: 'upsert' | 'delete';
  key: string;
  row?: Record<string, string>;
  /** 読んだときの updated_at。送ったときだけ競合を判定する */
  base_updated_at?: string;
}

export interface Conflict {
  sheet: SheetName;
  key: string;
  server: Record<string, string> | null;
}

export interface SavedRow {
  sheet: SheetName;
  key: string;
  updated_at?: string;
  updated_by?: string;
  deleted?: boolean;
}

export type ApiResponse =
  | { ok: true; now: string; data?: Partial<Data>; columns?: Record<string, string[]>; saved?: SavedRow[] }
  | { ok: false; error: string; conflicts?: Conflict[] };

export class ApiError extends Error {}

export async function call(conn: Conn, action: string, payload: Record<string, unknown> = {}): Promise<ApiResponse> {
  const req = { ...payload, action, token: conn.token };
  if (conn.url === 'demo') return demoHandle(req);
  let res: Response;
  try {
    res = await fetch(conn.url, {
      method: 'POST',
      // application/json にすると CORS のプリフライトが飛び、Apps Script が応答できない
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
      redirect: 'follow',
    });
  } catch {
    throw new ApiError('通信できませんでした。電波の状態を確認してください。');
  }
  if (!res.ok) throw new ApiError(`サーバーがエラーを返しました（${res.status}）`);
  const text = await res.text();
  let json: ApiResponse;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError('サーバーの応答を読めませんでした。ウェブアプリの URL とデプロイの設定（アクセス：全員）を確認してください。');
  }
  if (!json.ok && json.error === 'unauthorized') throw new ApiError('合言葉が違います。');
  return json;
}
