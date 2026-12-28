# Pitch Shifter

[![License: MIT + third-party](https://img.shields.io/badge/License-MIT_%2B_third--party-yellow.svg)](THIRD_PARTY_NOTICES.md)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)
![No network](https://img.shields.io/badge/network-none-success)
![Dependencies](https://img.shields.io/badge/dependencies-0-success)

**English:** A Chrome extension that shifts the pitch of any playing video or audio in real time **without changing playback speed** — ±1 octave in 1-cent steps, two pitch engines (low-latency / high-quality), plus a simple EQ and stereo widener. Zero dependencies, no network access, no data collection. Install from source: see [インストール](#インストール) (load the folder via `chrome://extensions` → *Load unpacked*).

![Pitch Shifter popup: pitch slider, semitone buttons, engine switch, EQ](store/screenshot-1-1280x800.png)

再生中の動画・音楽の **ピッチ（音程）だけ** をリアルタイムに上下する Chrome 拡張機能。
再生速度は一切変えません。

ブラウザ上で再生される `<video>` / `<audio>` に Web Audio API を挿し込み、
ピッチシフトと簡易 EQ・ステレオ拡張を適用します。**外部通信ゼロ・データ収集ゼロ**、
すべてブラウザ内で完結します。

保守・改修する人は [MAINTAINING.md](MAINTAINING.md)（ファイルの種類・逆引き表・確認手順・トラブル表・用語集）から読んでください。

| 項目 | 内容 |
|------|------|
| 種別 | Chrome 拡張機能 (Manifest V3) |
| バージョン | 1.2 |
| 実装 | 素の JavaScript のみ（ビルド不要・依存パッケージなし） |
| ピッチ可変幅 | −1200 〜 +1200 セント（±1 オクターブ）、1 セント刻み |
| 外部通信 | なし |

---

## 目次

- [想定ユースケース](#想定ユースケース)
- [機能](#機能)
- [インストール](#インストール)
- [使い方](#使い方)
- [権限とプライバシー](#権限とプライバシー)
- [既知の制限](#既知の制限)
- [アーキテクチャ](#アーキテクチャ)
- [開発](#開発)
- [ライセンス](#ライセンス)

---

## 想定ユースケース

- **楽器・歌の練習** — 原曲を自分の声域やギターのチューニングに合わせて移調する
- **耳コピ / 採譜** — 半音単位で動かして音程を確認する
- **語学・聴き取り** — 声の高さを変えて聞き取りやすさを調整する

いずれも「速度を落とさずに音程だけ変えたい」場面を想定しています。
速度変更はブラウザ標準の再生速度機能で行えるため、本拡張は扱いません。

---

## 機能

### ピッチ調整

- スライダーで −1200〜+1200 セントを **1 セント刻み** で調整
- ボタン操作: `▲/▼ 半音`（±100¢）、`±10¢`、`±1¢`、`リセット`
- 現在値をセント値と半音換算の両方で表示

### ピッチエンジンの切替

| エンジン | 方式 | 特性 |
|---------|------|------|
| **Jungle**（既定） | ディレイ変調グラニュラー | 軽量・低遅延。大きくずらすと微かな揺らぎが出る |
| **WSOLA** | 波形相似オーバーラップ加算 | 高音質・揺らぎが少ない。やや高遅延・高負荷。切替直後に一瞬無音 |

WSOLA の AudioWorklet の読み込みに失敗した場合は、自動的に Jungle へフォールバックし、ポップアップに案内が出ます。

### 音質強化

| つまみ | 範囲 | 実装 |
|--------|------|------|
| 低音 | ±12 dB | lowshelf @ 200 Hz |
| 中音 | ±12 dB | peaking @ 1 kHz (Q=0.9) |
| 高音 | ±12 dB | highshelf @ 3.5 kHz |
| ステレオの広がり | 0〜200% | M/S マトリクス（0=モノラル, 100%=原音, 200%=最大） |

`音質強化をリセット` で EQ とステレオ幅のみを初期化します。

---

## インストール

Chrome ウェブストアには未公開のため、開発者モードで読み込みます。

1. `chrome://extensions` を開く
2. 右上の **デベロッパーモード** をオン
3. **パッケージ化されていない拡張機能を読み込む** をクリックし、このフォルダを選択

### 更新（コード変更後）

1. 拡張カードの **⟳（再読み込み）** を押す
2. 対象タブを **F5** でリロードする

---

## 使い方

ツールバーのアイコンからポップアップを開き、つまみを操作するだけです。

**動作の前提**: ピッチ処理は「メディアが再生された瞬間」に対象へアタッチされます。
つまみを動かしても変化しない場合は、**一度再生を開始してから**操作してください。
（ポップアップ操作時にも、その時点で再生中の要素へ改めてアタッチを試みます）

---

## 権限とプライバシー

### 送信されるデータ

**ありません。** 本拡張はネットワークリクエストを一切行いません。
音声データ・閲覧履歴・操作内容のいずれも、収集・保存・送信しません。
音声処理はすべてブラウザ内の Web Audio API 上で完結します。

### 要求している権限

| 権限 | 用途 |
|------|------|
| `activeTab` | アイコンを押したときに、そのとき表示しているタブだけを操作するため |
| `scripting` | つまみを動かしたときに、そのタブへ音声処理のスクリプト（`content.js`）を入れるため |

要求しているのは上記 2 つのみです。`storage`・`tabs`・`downloads` 等は要求しません
（設定の永続化を行わないため。[既知の制限](#既知の制限) #1 参照）。

全サイトへのアクセス権限（ホスト権限）は**持っていません**。アイコンを押していないタブには何も入らず、
音にも触れません。入ったタブでも、用途は再生中の `<video>` / `<audio>` への音声処理だけです。

---

## 既知の制限

| # | 内容 | 状態 |
|---|------|------|
| 1 | **設定が保存されない**。タブをリロードするとピッチ・EQ は初期値へ戻る（設計上、永続化を持たないため `storage` 権限も要求していない） | 確認済み |
| 2 | **設定はタブ単位**。複数タブで別々の値になる | 確認済み |
| 3 | 音質強化（EQ / ステレオ幅）は**ページ内の全メディアで共有**。1 セットのつまみが全要素に効く | 確認済み（設計上の意図） |
| 4 | **リミッター未搭載**。低音を大きく上げると歪む場合がある。歪んだら低音を下げる | 確認済み |
| 5 | WSOLA のピッチ比は内部で 0.25〜4.0 にクランプされる（スライダー範囲 ±1オクターブ = 0.5〜2.0 なので実用上は影響なし） | 確認済み |
| 6 | 1 つのメディア要素に対し `createMediaElementSource` は 1 回しか呼べない。他の拡張が先に掴んでいるときや、再生中に本拡張が更新されたときは効かない（ポップアップに案内が出る。ページを再読み込みする） | 確認済み |
| 7 | **別オリジンの音源で `crossorigin` 属性が無いもの**（別オリジンへ転送されるものを含む）は対象外（音は普通に鳴り、ピッチは変わらない）。Web Audio に繋ぐと仕様で無音になるため。ただし、ピッチを変えて再生していた同じプレイヤーが途中でそうした音源に切り替わると無音になる。その時はページを再読み込みする | 確認済み |
| 8 | **ページに埋め込まれた別フレーム（iframe）の中の動画・音楽**は対象外。元のサイトを直接開いて使う | コード上の仕様 |
| 9 | Jungle エンジンは ±50 セント未満の細かい調整が正確に出ない。細かく合わせるときは WSOLA を使う | 確認済み（正弦波で測定） |
| 10 | DRM 保護コンテンツ（Netflix 等）では無音化する可能性がある — **未検証。Web Audio 一般の挙動からの推測** | 未検証 |
| 11 | **通話・ライブ配信などの MediaStream** と、**ページに置かれずに鳴っている音**（`new Audio()` だけで再生するサイト）は対象外。音はそのまま鳴る | 確認済み |
| 12 | ポップアップを開いた後に足された、部品型（shadow root）のプレーヤーには、ポップアップを開き直してつまみを動かすまで効かない | コード上の仕様 |

### ウェブストア申請

申請フォームの記入内容・画像・チェックリストは [`store/listing.md`](store/listing.md)、
プライバシーポリシーは [`docs/privacy-policy.md`](docs/privacy-policy.md)。

```
python scripts/package.py            # dist/pitch-shifter-<version>.zip を生成（sha256 を表示）
bash scripts/build-screenshot.sh     # store/screenshot-1-1280x800.png を再生成
```

残作業: 開発者アカウント登録（US$5）→ zip アップロード → 掲載情報をコピー → 審査提出。
マーキータイル（1400×560）は任意のため未作成。

---

## アーキテクチャ

```
manifest.json          Manifest V3 定義
content.js             操作したタブに注入。音声グラフの構築と制御（本体）
popup.html / popup.js  操作 UI とメッセージ送信
soundtouch-worklet.js  SoundTouchJS 公式 AudioWorklet（WSOLA エンジン／無改変同梱）
icons/                 拡張に同梱する PNG（16/32/48/128）
assets/                画像の原本（SVG / 合成テンプレート）と書き出し手順
store/                 ウェブストア申請用の画像と掲載文
scripts/               提出用 zip 生成・スクリーンショット生成
docs/                  設計メモとプライバシーポリシー
MAINTAINING.md         保守ガイド（逆引き表・確認手順・トラブル表・用語集）
```

各フォルダ・文書へのリンク: [`assets/`](assets/README.md)・[`store/`](store/listing.md)・[`scripts/`](scripts/package.py)・[`docs/`](docs/architecture.md)・[`MAINTAINING.md`](MAINTAINING.md)

画像素材はすべて `assets/` の SVG から headless Chrome で再生成できます
（追加の依存パッケージなし）。手順とサイズ要件は [`assets/README.md`](assets/README.md) を参照。

### 音声グラフ

```
<video> / <audio>
  └ MediaElementSource
      └ ピッチエンジン（Jungle ネイティブノード群 ⇄ WSOLA worklet を切替）
          └ 低音(lowshelf) → 中音(peaking) → 高音(highshelf)
              └ ステレオ拡張(M/S マトリクス)
                  └ destination
```

設計上の要点は 2 つです。

1. `createMediaElementSource` は要素ごとに 1 回しか呼べないため、エンジン切替時は
   **ソースを保持したまま下流の配線だけを張り替える**
2. 音質強化チェーンは **全要素で共有**（1 セットのつまみが全メディアに効く）

より詳しい内部設計は [`docs/architecture.md`](docs/architecture.md) を参照してください。

### ピッチ方式

- **Jungle**: ディレイ変調によるグラニュラー方式。内部パラメータは `2 × (ピッチ係数 − 1)`
- **WSOLA**: SoundTouchJS の波形相似オーバーラップ加算。`pitch` AudioParam に
  ピッチ係数 `2^(cents/1200)` を設定

---

## 開発

ビルド不要です。ファイルを編集し、拡張を再読み込みするだけで反映されます。

```
編集 → chrome://extensions で ⟳ → 対象タブを F5
```

### デバッグ

- **content script**: 対象ページの DevTools コンソール。`[PitchShifter]` プレフィックスで
  アタッチ状況とフォールバックを出力
- **popup**: ポップアップを右クリック →「検証」

### メッセージ契約（popup → content）

| type | ペイロード | 動作 |
|------|-----------|------|
| `SET_PITCH` | `{ factor }` | ピッチ係数を全要素へ適用 |
| `SET_ENGINE` | `{ engine: 'jungle' \| 'wsola' }` | エンジン切替（非同期応答） |
| `SET_EQ` | `{ eq: { bass, mid, treble } }` | EQ を dB で設定 |
| `SET_STEREO` | `{ width }` | ステレオ幅を倍率で設定（1.0=原音） |
| `GET_STATE` | — | 現在の `factor` / `engine` / `eq` / `width` / `notice`（操作が効かない理由。無ければ `null`）を返す |

---

## ライセンス

- 本プロジェクトの独自コード: **MIT**（[`LICENSE`](LICENSE)）
- 同梱・派生した第三者コード: LGPL-2.1+ / BSD-3-Clause / MIT
  → 内訳は [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

`soundtouch-worklet.js` は SoundTouchJS（LGPL）を**無改変**で同梱しています。
差し替え可能かつライセンス表記を保持した形での配布であり、LGPL 本文（[`licenses/LGPL-2.1.txt`](licenses/LGPL-2.1.txt)）も
リポジトリと配布 zip の両方に同梱しています。

セキュリティ報告は [`SECURITY.md`](SECURITY.md)、貢献方法は [`CONTRIBUTING.md`](CONTRIBUTING.md) を参照してください。
