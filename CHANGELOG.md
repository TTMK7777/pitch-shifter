# 変更履歴

このプロジェクトの主な変更を記録します。
形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に準じ、
バージョンは [セマンティック バージョニング](https://semver.org/lang/ja/) に従います。

## [Unreleased]

## [1.2] - 2026-12-26

### Fixed
- **拡張を使っていないページの音まで消えることがあった**のを修正。全サイトの再生に自動で割り込んでいたため、
  別オリジンの音源（`crossorigin` 属性なし）が仕様で無音になっていた。そうした音源には繋がないようにした
  同じサイトの URL から別オリジンへ転送される音源も、つまみを動かすと無音になっていたため対象外にした
- **Jungle エンジンで上げたときの音程が大きくずれていた**のを修正（+100 セントの指定で約 +200 セント）。
  校正の 5 次多項式をやめ、厳密な式に置き換えた
- 続けて操作したときに `content.js` が重複して動かないようにした
- WSOLA を押した直後に Jungle へ戻すと、両方の音が重なって鳴り続けるのを修正（ポップアップからの送信を 1 件ずつ順番にした）
- 5.1ch の動画を WSOLA で聴くと、中央チャンネル（セリフ）が消えるのを修正
- Jungle エンジンで 0 セントのときも音量が細かく揺れるのを修正（0 セントでは原音をそのまま通す）
- Web Components（shadow root）の中のプレーヤーでも効くようにした
- WSOLA を使えないページで、ポップアップが WSOLA のまま表示されるのを修正。読み込みに失敗しても押し直せるようにした
- 動画が次々入れ替わるページで、消えた動画の音声処理が動き続けるのを修正
- −1〜−4 セントの半音表示が「+-0.0」と崩れるのを修正
- 拡張を使っていないサイトから、この拡張が入っているか調べられるのを防いだ（`use_dynamic_url`。Chrome 130 以降で有効）
- 配布 zip に Jungle の BSD 3-Clause ライセンス本文を同梱

### Changed
- ホスト権限 `<all_urls>` と自動注入をやめ、アイコンを押したタブだけで動くようにした（権限は `activeTab`・`scripting` のみ）
- `manifest.json` の名前と説明をストア掲載用の文面にした（ストアはこの値をそのまま使う）

### Added
- 操作が音に効かない理由（サイト側の制限・通話やライブ配信・再読み込みが必要など）をポップアップに表示
- `licenses/LGPL-2.1.txt` — 同梱 SoundTouchJS worklet のライセンス本文。配布 zip にも同梱（`scripts/package.py`）
- `SECURITY.md` / `CONTRIBUTING.md` / `CODE_OF_CONDUCT.md` — 公開リポジトリとしての窓口と規約
- `scripts/package.py` が生成 zip の sha256 を表示
- `THIRD_PARTY_NOTICES.md` に上流 npm パッケージ名・同梱ファイルの sha256 を記録

### Changed
- `todo.md` を git 管理外へ（ローカル作業メモ）。`AGENTS.md` の参照を更新
- `store/listing.md` の提出前チェックが存在しない `scripts/package.sh` を指していたのを `scripts/package.py` に修正

## [1.1] - 2026-09-09

Chrome ウェブストア初回申請に向けた整備。拡張本体の挙動に変更なし。

### Added
- `docs/privacy-policy.md` — プライバシーポリシー（日英）。ストア申請の必須 URL
- `store/listing.md` — ストア掲載文・権限の理由・提出前チェックリスト
- `store/screenshot-1-1280x800.png` — スクリーンショット（ポップアップ実画面を合成）
- `scripts/package.py` — 提出用 zip 生成（manifest 参照ファイルの同梱漏れを検査）
- `scripts/build-screenshot.sh` — スクリーンショットを headless Chrome だけで再生成
- リポジトリ整備: `LICENSE`(MIT) / `THIRD_PARTY_NOTICES.md` / `docs/architecture.md` /
  `CHANGELOG.md` / `.gitignore` を追加
- README を全面拡充（権限とプライバシー、既知の制限、メッセージ契約、想定ユースケースを追記）

- 拡張アイコンを追加（`assets/icon.svg` が原本、`icons/icon{16,32,48,128}.png` を書き出し）。
  `manifest.json` に `icons` と `action.default_icon` / `default_title` を配線
- ウェブストア用の小プロモーション画像 440×280（`assets/promo-small.svg` →
  `store/promo-small-440x280.png`）
- スクリーンショット（1280×800）の合成テンプレート `assets/screenshot-template.html`
- `assets/README.md` — 画像のサイズ要件と headless Chrome での書き出し手順、既知の罠
- `.gitattributes` — 改行を LF に固定。複数 PC 間で `core.autocrlf` の差により
  「clone しただけで全行差分になる」事故を防ぐ。PNG 等はバイナリとして明示し、
  同梱の `soundtouch-worklet.js` は `linguist-vendored` を付与
- `.github/workflows/version-check.yml` — タグ push 時に `manifest.json` の
  `version` とタグを突合し、不一致なら失敗させる（ストアは manifest の version
  でしか更新を判定しないため、上げ忘れると更新が届かない）

### Removed
- **未使用だった `storage` 権限を `manifest.json` から削除**。コード上 `chrome.storage` は
  一度も呼ばれておらず、宣言だけが残っていた。要求する権限を実際に使う分だけに絞る

### Known Issues
- 設定は永続化されない。タブのリロードでピッチ・EQ は初期値へ戻る

## [1.0] - 2026-06-20

### Added
- ピッチのリアルタイム変更（−1200〜+1200 セント、1 セント刻み）
- ピッチエンジン 2 種の切替（Jungle / WSOLA）と、WSOLA 失敗時の Jungle フォールバック
- 音質強化: 3 バンド EQ（低音/中音/高音、各 ±12 dB）
- 音質強化: ステレオの広がり調整（0〜200%、M/S マトリクス）
- ポップアップを開いた際の状態復元（`GET_STATE`）

[Unreleased]: https://github.com/TTMK7777/pitch-shifter/compare/v1.2...HEAD
[1.2]: https://github.com/TTMK7777/pitch-shifter/compare/v1.1...v1.2
[1.1]: https://github.com/TTMK7777/pitch-shifter/compare/v1.0...v1.1
[1.0]: https://github.com/TTMK7777/pitch-shifter/releases/tag/v1.0
