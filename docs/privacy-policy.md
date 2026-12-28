# Privacy Policy — Pitch Shifter / プライバシーポリシー

Last updated: 2026-12-26

## English

**Pitch Shifter collects no data.**

- The extension does not collect, store, or transmit any personal information, browsing history, page content, or audio.
- The extension makes **no network requests**. All audio processing runs locally inside your browser using the Web Audio API.
- No analytics, no cookies, no third-party services, no accounts.
- Settings are not persisted; they live only in the current tab and are discarded when the tab is reloaded.

### Why the extension asks for permissions

| Permission | Reason |
|---|---|
| `activeTab` | To act only on the tab you are viewing when you click the extension icon. |
| `scripting` | To load the audio-processing script into that tab when you move a control. The script only attaches to `<video>` / `<audio>` elements that are playing; it does not read, modify, or send page content. |

The extension has no host permissions: it cannot access tabs on which you have not clicked its icon.

### Contact

Open an issue at https://github.com/TTMK7777/pitch-shifter/issues

---

## 日本語

**Pitch Shifter はいかなるデータも収集しません。**

- 個人情報・閲覧履歴・ページ内容・音声のいずれも、収集・保存・送信しません。
- 本拡張は**ネットワーク通信を一切行いません**。音声処理はすべてブラウザ内の Web Audio API で完結します。
- 解析ツール・Cookie・第三者サービス・アカウント登録はありません。
- 設定は永続化されず、現在のタブ内にのみ保持され、タブの再読み込みで破棄されます。

### 権限を要求する理由

| 権限 | 理由 |
|---|---|
| `activeTab` | アイコンを押したときに表示しているタブだけを操作するため。 |
| `scripting` | つまみを動かしたときに、そのタブへ音声処理スクリプトを入れるため。スクリプトは再生中の `<video>` / `<audio>` 要素にのみ接続し、ページ内容の読み取り・改変・送信は行いません。 |

ホスト権限は持たないため、アイコンを押していないタブには触れられません。

### 連絡先

https://github.com/TTMK7777/pitch-shifter/issues
