# アーキテクチャ詳細

`README.md` の概要より踏み込んだ内部設計のメモ。

## 1. 全体構成

Manifest V3 の 3 コンポーネント構成。background (service worker) は持たない。

```
┌──────────────┐   chrome.tabs.sendMessage    ┌─────────────────┐
│  popup.js    │ ───────────────────────────► │   content.js    │
│  (操作 UI)   │ ◄─────────────────────────── │  (音声グラフ)   │
└──────────────┘        sendResponse          └────────┬────────┘
                                                       │ addModule()
                                              ┌────────▼────────┐
                                              │ soundtouch-     │
                                              │ worklet.js      │
                                              │ (AudioWorklet)  │
                                              └─────────────────┘
```

`content.js` はページへ自動では入らない。つまみを動かすと `popup.js` がまず `sendMessage` を試し、
失敗（＝未注入）なら `chrome.scripting.executeScript` で注入してから再送する。
アイコンを押したタブだけに `activeTab` で権限が付くので、ホスト権限は要らない。
送信は 1 件ずつ順番に行い、待っている間に同じ種類の操作が来たら最新の値だけを送る。
ポップアップを開き直すと注入が重なることがあるため、`content.js` は 2 回目以降の実行では何もしない。

## 2. 状態の所在

状態はすべて `content.js` のクロージャ内に置かれ、**タブ単位**で独立する。
永続化は行っていない（`chrome.storage` を使わず、`storage` 権限も要求していない）。

| 変数 | 意味 | 既定値 |
|------|------|--------|
| `currentFactor` | ピッチ係数 `2^(cents/1200)` | `1.0` |
| `currentEngine` | `'jungle'` / `'wsola'` | `'jungle'` |
| `currentEQ` | `{ bass, mid, treble }`（dB） | 全て `0` |
| `currentWidth` | ステレオ幅倍率 | `1.0` |
| `elementMap` | 使用中の `HTMLMediaElement → { source, dry, wet, jungle, stNode }` | 空 |
| `sources` | 一度繋いだ要素の `MediaElementAudioSourceNode`（`WeakMap`） | 空 |

ポップアップは開くたびに `GET_STATE` を投げ、返ってきた値で UI を復元する。
つまり **UI は状態を持たず、content script が唯一の真実**である。

## 3. アタッチのライフサイクル

```
document と各 shadow root の 'play' / 'playing'（capture）   ← 再生イベントは shadow root の外へ出ないので root ごとに受ける
        │
        ▼
   attachElement(el)
        │
        ├─ elementMap に既存 → 何もしない（冪等）
        ├─ MediaStream（通話・ライブ）→ 繋がない（加工用のグラフに音が流れない）
        ├─ 音源が未確定 → 何もしない（'playing' で再挑戦）
        ├─ 別オリジンで crossorigin 無し → 繋がない（繋ぐと仕様で無音になる）
        │    URL は同一オリジンでも別オリジンへ転送される音源があり、captureStream の SecurityError で見分ける
        ├─ AudioContext を遅延生成 / suspended なら resume
        ├─ createMediaElementSource(el)  ← 失敗したら takenElements に記録し、ポップアップに案内を出す
        └─ wireEngine(entry)
```

補助経路として、以下の 2 箇所で「今再生中の要素」を走査して取りこぼしを拾う。

- 注入直後の `attachPlayingElements()`
- `SET_PITCH` / `SET_ENGINE` 受信時

shadow root は注入時と `GET_STATE` 受信時に探す（`findRoots()`）。
ページから消えて止まっている要素は、次の要素を繋ぐときに `releaseUnused()` が手放す。source は `sources` に残り、再生されたら繋ぎ直す。

### createMediaElementSource の一回性

Web Audio の仕様上、1 つのメディア要素に対して `createMediaElementSource` は
1 回しか成功しない。2 回目は例外になる。ここから 2 つの帰結がある。

1. **エンジン切替でソースを作り直せない** → 下流の配線だけ張り替える設計になる（§4）
2. **他拡張と共存できない** → 先に掴んだ側が勝つ。本拡張は例外を捕まえ、再読み込みが必要とポップアップに出す

## 4. エンジン切替（配線の張り替え）

`setEngine()` は WSOLA なら先に worklet の読み込みを待ち、その間に別のエンジンが選ばれていたら何もしない。
読み込みに失敗したら `currentEngine` を変えず Jungle のまま続ける。ポップアップは `GET_STATE` の応答で表示を戻す。

`wireEngine()` は同期で、以下の順で動く。

```
1. ensureChain()      音質強化チェーンを（未構築なら）作る
2. unwire(entry)      下流を全部切り、Jungle のループ音源を止める
3. 選択エンジンのノードを作る
4. source → engine → chainInput へ繋ぐ
5. 現在の currentFactor を適用
```

- **Jungle**: 原音の経路（`dry`）と並べて繋ぎ、0 セントのときは原音だけを通す。
  0 セントでも 2 本のディレイの重なりで音量が揺れるため
- **WSOLA**: worklet は先頭の 2ch しか読まないので、手前でステレオに混ぜる（5.1ch の中央が消えないように）

## 5. 音質強化チェーン

全メディア要素で **1 セットだけ** 共有する。遅延構築（`ensureChain()`）で、
最初にエンジンが繋がれるまで生成しない。

```
chainInput (Gain)
  → bassFilter   lowshelf  200 Hz
  → midFilter    peaking   1 kHz  Q=0.9
  → trebleFilter highshelf 3.5 kHz
  → stereoize (Gain)          ← channelCountMode='explicit', interpretation='speakers'
  → splitter (2ch)
  → [gLa, gRb, gLb, gRa]      ← M/S マトリクス
  → merger (2ch)
  → destination
```

### ステレオワイドナー

```
outL = a·L + b·R
outR = b·L + a·R
  where  a = 0.5(1 + width),  b = 0.5(1 - width)
```

`width = 0` でモノラル、`1` で原音、`2` で最大拡張。

**モノラル音源対策**: `ChannelSplitter` は discrete アップミックスを行うため、
モノラル入力だと R チャンネルが無音になる。これを避けるため、splitter の手前に
`channelInterpretation='speakers'` の Gain ノード（`stereoize`）を挟み、
L=R の複製アップミックスを強制している。

## 6. ピッチ値の変換

UI はセント、内部はピッチ係数、エンジンごとにさらに別表現を使う。

```
セント (UI, -1200..+1200)
   │  factor = 2^(cents/1200)
   ▼
ピッチ係数 (0.5 .. 2.0)
   ├─ WSOLA : そのまま pitch AudioParam へ（0.25..4.0 にクランプ）
   └─ Jungle: mult = 2 * (factor - 1)
```

Jungle はディレイ時間を一定の速さで伸縮させて音程を変える。伸縮の速さは `-mult/2` なので、
音程は `1 + mult/2` 倍になり、上の式で厳密に求まる（v1.1 までの 5 次多項式は、
+100 セントの指定で約 +200 セント動くなど、上げる側で大きくずれていた）。

## 7. 意図的に持っていないもの

| 機能 | 不採用の理由 |
|------|-------------|
| background service worker | popup ↔ content の 2 者間で完結するため不要 |
| 設定の永続化 | 未実装。あわせて `storage` 権限も要求しない（要求する権限を実際に使う分だけに絞る方針） |
| リミッター / 自動ゲイン | 未実装。EQ を上げすぎるとクリップする |
| 再生速度の変更 | ブラウザ標準機能と重複するため対象外 |
| ビルドツール / npm 依存 | 素の JS で足りるため導入していない |
