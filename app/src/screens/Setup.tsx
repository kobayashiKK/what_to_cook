import { useState } from 'react';
import { connect } from '../lib/store';

/** 初回接続（S1）。接続情報はこの端末の localStorage にだけ保存する */
export function Setup() {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(u: string, t: string, n: string) {
    setBusy(true);
    setError(null);
    const err = await connect({ url: u.trim(), token: t.trim(), name: n.trim() });
    setBusy(false);
    if (err) setError(err);
  }

  const valid = /^https:\/\/script\.google\.com\/.+\/exec$/.test(url.trim()) && token.trim() && name.trim();

  return (
    <div className="setup">
      <h1>なにたべ？</h1>
      <p style={{ marginTop: 0 }}>食べたいもの・献立・買い物リスト</p>
      <p>Google スプレッドシートにつないで使います。つなぎ方は docs/setup-gas.md を見てください。</p>
      <div className="field">
        <label>ウェブアプリの URL</label>
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" inputMode="url" />
      </div>
      <div className="field">
        <label>合言葉</label>
        <input className="input" value={token} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" autoCorrect="off" />
      </div>
      <div className="field">
        <label>名前（誰が変えたかの記録に使います）</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例：ゆう" />
      </div>
      {error && <p style={{ color: 'var(--red)' }}>{error}</p>}
      <button className="btn primary block" disabled={!valid || busy} onClick={() => go(url, token, name)}>
        {busy ? 'つないでいます…' : 'つなぐ'}
      </button>
      <p className="note">URL・合言葉・名前はこの端末にだけ保存します。</p>
      <div className="or">または</div>
      <button className="btn block" disabled={busy} onClick={() => go('demo', '', name.trim() || 'デモ')}>
        デモモードで試す
      </button>
      <p className="note">サンプルのデータで、すべての機能を試せます。データはこの端末にだけ残ります。</p>
    </div>
  );
}
