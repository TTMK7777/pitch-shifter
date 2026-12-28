// content.js — ページに注入され、再生中メディアのピッチをリアルタイム変更する
//
// 2エンジン切替式:
//   - jungle : Chris Wilson / Google 2012 のグラニュラー・ディレイ式（軽量・ネイティブノードのみ）
//   - wsola  : SoundTouchJS（WSOLA方式）の公式 AudioWorklet（高音質・要 worklet 同梱, LGPL）
//
// createMediaElementSource は要素ごとに1回しか呼べないため、source は保持し、
// 下流（jungle / wsola）の配線だけを張り替えてエンジンを切り替える。

(function () {
  'use strict';

  // ポップアップの操作が続くと同じタブへ重ねて注入されることがある。2 回目以降は何もしない
  if (globalThis.__pitchShifterLoaded) return;
  globalThis.__pitchShifterLoaded = true;

  // ===================================================================
  // エンジン1: Jungle — delay-based pitch shifter
  // Copyright 2012, Google Inc.  (BSD 3-Clause)
  // https://github.com/cwilso/Audio-Input-Effects/blob/master/js/jungle.js
  // ===================================================================

  function createFadeBuffer(context, activeTime, fadeTime) {
    const length1 = activeTime * context.sampleRate;
    const length2 = (activeTime - 2 * fadeTime) * context.sampleRate;
    const length = length1 + length2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const p = buffer.getChannelData(0);

    const fadeLength = fadeTime * context.sampleRate;
    const fadeIndex1 = fadeLength;
    const fadeIndex2 = length1 - fadeLength;

    for (let i = 0; i < length1; ++i) {
      let value;
      if (i < fadeIndex1) {
        value = Math.sqrt(i / fadeLength);
      } else if (i >= fadeIndex2) {
        value = Math.sqrt(1 - (i - fadeIndex2) / fadeLength);
      } else {
        value = 1;
      }
      p[i] = value;
    }
    for (let i = length1; i < length; ++i) p[i] = 0;
    return buffer;
  }

  function createDelayTimeBuffer(context, activeTime, fadeTime, shiftUp) {
    const length1 = activeTime * context.sampleRate;
    const length2 = (activeTime - 2 * fadeTime) * context.sampleRate;
    const length = length1 + length2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const p = buffer.getChannelData(0);

    for (let i = 0; i < length1; ++i) {
      if (shiftUp) p[i] = (length1 - i) / length; // シフトアップ
      else p[i] = i / length1;                    // シフトダウン
    }
    for (let i = length1; i < length; ++i) p[i] = 0;
    return buffer;
  }

  const JUNGLE_DELAY_TIME = 0.100;
  const JUNGLE_FADE_TIME = 0.050;
  const JUNGLE_BUFFER_TIME = 0.100;

  function Jungle(context) {
    this.context = context;
    const input = context.createGain();
    const output = context.createGain();
    this.input = input;
    this.output = output;

    const mod1 = context.createBufferSource();
    const mod2 = context.createBufferSource();
    const mod3 = context.createBufferSource();
    const mod4 = context.createBufferSource();
    this.shiftDownBuffer = createDelayTimeBuffer(context, JUNGLE_BUFFER_TIME, JUNGLE_FADE_TIME, false);
    this.shiftUpBuffer = createDelayTimeBuffer(context, JUNGLE_BUFFER_TIME, JUNGLE_FADE_TIME, true);
    mod1.buffer = this.shiftDownBuffer;
    mod2.buffer = this.shiftDownBuffer;
    mod3.buffer = this.shiftUpBuffer;
    mod4.buffer = this.shiftUpBuffer;
    mod1.loop = true; mod2.loop = true; mod3.loop = true; mod4.loop = true;

    const mod1Gain = context.createGain();
    const mod2Gain = context.createGain();
    const mod3Gain = context.createGain(); mod3Gain.gain.value = 0;
    const mod4Gain = context.createGain(); mod4Gain.gain.value = 0;

    mod1.connect(mod1Gain);
    mod2.connect(mod2Gain);
    mod3.connect(mod3Gain);
    mod4.connect(mod4Gain);

    const modGain1 = context.createGain();
    const modGain2 = context.createGain();

    const delay1 = context.createDelay();
    const delay2 = context.createDelay();
    mod1Gain.connect(modGain1);
    mod2Gain.connect(modGain2);
    mod3Gain.connect(modGain1);
    mod4Gain.connect(modGain2);
    modGain1.connect(delay1.delayTime);
    modGain2.connect(delay2.delayTime);

    const fade1 = context.createBufferSource();
    const fade2 = context.createBufferSource();
    const fadeBuffer = createFadeBuffer(context, JUNGLE_BUFFER_TIME, JUNGLE_FADE_TIME);
    fade1.buffer = fadeBuffer;
    fade2.buffer = fadeBuffer;
    fade1.loop = true; fade2.loop = true;

    const mix1 = context.createGain();
    const mix2 = context.createGain();
    mix1.gain.value = 0; mix2.gain.value = 0;

    fade1.connect(mix1.gain);
    fade2.connect(mix2.gain);

    input.connect(delay1);
    input.connect(delay2);
    delay1.connect(mix1);
    delay2.connect(mix2);
    mix1.connect(output);
    mix2.connect(output);

    const t = context.currentTime + 0.050;
    const t2 = t + JUNGLE_BUFFER_TIME - JUNGLE_FADE_TIME;
    mod1.start(t); mod2.start(t2);
    mod3.start(t); mod4.start(t2);
    fade1.start(t); fade2.start(t2);

    this.loops = [mod1, mod2, mod3, mod4, fade1, fade2];
    this.mod1Gain = mod1Gain;
    this.mod2Gain = mod2Gain;
    this.mod3Gain = mod3Gain;
    this.mod4Gain = mod4Gain;
    this.modGain1 = modGain1;
    this.modGain2 = modGain2;

    this.setDelay(JUNGLE_DELAY_TIME);
  }

  // ループ音源は止めない限り動き続けるので、使い終わったら止める
  Jungle.prototype.stop = function () {
    this.loops.forEach(node => node.stop());
  };

  Jungle.prototype.setDelay = function (delayTime) {
    this.modGain1.gain.setTargetAtTime(0.5 * delayTime, this.context.currentTime, 0.010);
    this.modGain2.gain.setTargetAtTime(0.5 * delayTime, this.context.currentTime, 0.010);
  };

  Jungle.prototype.setPitchOffset = function (mult) {
    if (mult > 0) { // ピッチアップ
      this.mod1Gain.gain.value = 0;
      this.mod2Gain.gain.value = 0;
      this.mod3Gain.gain.value = 1;
      this.mod4Gain.gain.value = 1;
    } else { // ピッチダウン
      this.mod1Gain.gain.value = 1;
      this.mod2Gain.gain.value = 1;
      this.mod3Gain.gain.value = 0;
      this.mod4Gain.gain.value = 0;
    }
    this.setDelay(JUNGLE_DELAY_TIME * Math.abs(mult));
  };

  // ピッチ係数 → Jungle mult。
  // ディレイ時間を毎秒 d だけ伸縮させると音程は (1 - d) 倍になり、Jungle では d = -mult/2 なので厳密に解ける。
  function factorToJungleMult(factor) {
    return 2 * (factor - 1);
  }

  // ===================================================================
  // 共通: コンテキスト・状態
  // ===================================================================

  let audioCtx = null;
  const elementMap = new Map();     // 使用中の el → { source, dry, wet, jungle, stNode }
  // createMediaElementSource は要素ごとに 1 回きりなので、source は要素が消えるまで覚えておく
  const sources = new WeakMap();    // el → MediaElementAudioSourceNode
  const takenElements = new WeakSet(); // 他の拡張や更新前のこの拡張が既に掴んでいる要素
  let currentFactor = 1.0;          // ピッチ係数 (2^(cents/1200))
  let currentEngine = 'jungle';     // 'jungle' | 'wsola'
  let workletReadyPromise = null;

  // 音質強化レイヤー（全要素で共有: engineOut → EQ → ステレオ拡張 → destination）
  const currentEQ = { bass: 0, mid: 0, treble: 0 }; // dB
  let currentWidth = 1.0;            // ステレオ広がり (0=モノ, 1=原音, 2=最大)
  let chainInput = null;             // エンジン出力の合流先
  let bassFilter = null, midFilter = null, trebleFilter = null;
  let widthA = [], widthB = [];      // M/S マトリクス用ゲイン

  function ensureContext() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
  }

  function ensureWorklet() {
    if (!workletReadyPromise) {
      ensureContext();
      const url = chrome.runtime.getURL('soundtouch-worklet.js');
      // https でないページには audioWorklet 自体が無い
      workletReadyPromise = (audioCtx.audioWorklet
        ? audioCtx.audioWorklet.addModule(url)
        : Promise.reject(new Error('AudioWorklet が使えないページ'))
      ).catch(e => {
        workletReadyPromise = null; // 次に押したとき読み込み直せるようにする
        throw e;
      });
    }
    return workletReadyPromise;
  }

  // ===================================================================
  // 音質強化チェーン（全要素共有・遅延構築）
  //   chainInput → bass(lowshelf) → mid(peaking) → treble(highshelf)
  //             → ステレオワイドナー(M/S マトリクス) → destination
  // ===================================================================

  function ensureChain() {
    if (chainInput) return chainInput;
    ensureContext();
    const ctx = audioCtx;

    chainInput = ctx.createGain();

    bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowshelf';
    bassFilter.frequency.value = 200;
    bassFilter.gain.value = currentEQ.bass;

    midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 0.9;
    midFilter.gain.value = currentEQ.mid;

    trebleFilter = ctx.createBiquadFilter();
    trebleFilter.type = 'highshelf';
    trebleFilter.frequency.value = 3500;
    trebleFilter.gain.value = currentEQ.treble;

    chainInput.connect(bassFilter);
    bassFilter.connect(midFilter);
    midFilter.connect(trebleFilter);

    // ステレオワイドナー: outL = a·L + b·R, outR = b·L + a·R
    //   a = 0.5(1+width), b = 0.5(1-width)  ⇒ width=1 で原音, 0 でモノ, 2 で最大
    // モノラル音源対策: splitter は discrete アップミックスで R を無音化するため、
    //   手前で speakers アップミックス(L=R 複製)を強制して両ch に音を行き渡らせる。
    const stereoize = ctx.createGain();
    stereoize.channelCount = 2;
    stereoize.channelCountMode = 'explicit';
    stereoize.channelInterpretation = 'speakers';

    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    trebleFilter.connect(stereoize);
    stereoize.connect(splitter);

    const gLa = ctx.createGain(); // L → outL (a)
    const gRb = ctx.createGain(); // R → outL (b)
    const gLb = ctx.createGain(); // L → outR (b)
    const gRa = ctx.createGain(); // R → outR (a)

    splitter.connect(gLa, 0); gLa.connect(merger, 0, 0);
    splitter.connect(gRb, 1); gRb.connect(merger, 0, 0);
    splitter.connect(gLb, 0); gLb.connect(merger, 0, 1);
    splitter.connect(gRa, 1); gRa.connect(merger, 0, 1);

    widthA = [gLa, gRa];
    widthB = [gRb, gLb];
    applyStereoWidth(currentWidth);

    merger.connect(ctx.destination);
    return chainInput;
  }

  function setEQ(eq) {
    if (typeof eq.bass === 'number') currentEQ.bass = eq.bass;
    if (typeof eq.mid === 'number') currentEQ.mid = eq.mid;
    if (typeof eq.treble === 'number') currentEQ.treble = eq.treble;
    if (bassFilter) bassFilter.gain.value = currentEQ.bass;
    if (midFilter) midFilter.gain.value = currentEQ.mid;
    if (trebleFilter) trebleFilter.gain.value = currentEQ.treble;
  }

  function applyStereoWidth(width) {
    currentWidth = width;
    const a = 0.5 * (1 + width);
    const b = 0.5 * (1 - width);
    widthA.forEach(g => { g.gain.value = a; });
    widthB.forEach(g => { g.gain.value = b; });
  }

  // ===================================================================
  // ピッチ適用（エンジン別）
  // ===================================================================

  function applyPitch(entry) {
    if (entry.stNode) {
      // factor がそのままピッチ比
      entry.stNode.parameters.get('pitch').value = Math.min(4.0, Math.max(0.25, currentFactor));
      return;
    }
    // Jungle は 0 セントでも 2 本のディレイの重なりで音量が揺れるので、そのときは原音を通す
    const bypass = currentFactor === 1;
    const now = audioCtx.currentTime;
    entry.dry.gain.setTargetAtTime(bypass ? 1 : 0, now, 0.010);
    entry.wet.gain.setTargetAtTime(bypass ? 0 : 1, now, 0.010);
    entry.jungle.setPitchOffset(factorToJungleMult(currentFactor));
  }

  // ===================================================================
  // エンジン構築・配線
  // ===================================================================

  function unwire(entry) {
    entry.source.disconnect();
    if (entry.jungle) {
      entry.jungle.stop();
      entry.jungle.output.disconnect();
      entry.dry.disconnect();
      entry.wet.disconnect();
    }
    if (entry.stNode) entry.stNode.disconnect();
    entry.jungle = entry.dry = entry.wet = entry.stNode = null;
  }

  // source → currentEngine → 強化チェーン で繋ぎ直す。WSOLA は worklet の読み込み後に呼ぶこと
  function wireEngine(entry) {
    const dest = ensureChain();
    unwire(entry);
    if (currentEngine === 'wsola') {
      // worklet は先頭の 2ch しか読まない。5.1ch の中央（セリフ）が消えないよう、手前でステレオに混ぜる
      entry.stNode = new AudioWorkletNode(audioCtx, 'soundtouch-processor', {
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers'
      });
      entry.source.connect(entry.stNode);
      entry.stNode.connect(dest);
    } else {
      entry.jungle = new Jungle(audioCtx);
      entry.dry = audioCtx.createGain();
      entry.wet = audioCtx.createGain();
      entry.dry.gain.value = currentFactor === 1 ? 1 : 0;
      entry.wet.gain.value = currentFactor === 1 ? 0 : 1;
      entry.source.connect(entry.dry);
      entry.source.connect(entry.jungle.input);
      entry.jungle.output.connect(entry.wet);
      entry.dry.connect(dest);
      entry.wet.connect(dest);
    }
    applyPitch(entry);
  }

  // ===================================================================
  // メディア要素アタッチ
  // ===================================================================

  // 別オリジンの音源で crossorigin 属性が無いものは、Web Audio に繋ぐと仕様で無音になる。
  // 音を消してしまうより、ピッチが変わらないまま鳴り続ける方がよいので繋がない。
  function wouldBeSilenced(el) {
    if (el.srcObject || el.crossOrigin !== null) return false;
    const url = new URL(el.currentSrc, location.href);
    if (!/^https?:$/.test(url.protocol)) return false;
    if (url.origin !== location.origin) return true;
    // 同一オリジンの URL でも、別オリジンへ転送されていれば無音になる。currentSrc は転送前の URL のままなので、
    // 別オリジンの中身だと SecurityError になる captureStream で見分ける（音源の読み込み後でないと判定できない）
    try {
      el.captureStream().getTracks().forEach(track => track.stop());
      return false;
    } catch (e) {
      return e.name === 'SecurityError';
    }
  }

  // 通話やライブ配信など。繋いでも加工用のグラフに音が流れない
  function isStream(el) {
    return el.srcObject instanceof MediaStream;
  }

  function canAttach(el) {
    if (elementMap.has(el) || takenElements.has(el)) return false;
    if (sources.has(el)) return true; // 一度繋いだ要素は、繋ぎ直さないと音が出ない
    // 'play' の時点では音源が未確定・未読込のことがある。読み込み後の 'playing' で繋ぐ
    if (el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false;
    return !isStream(el) && !wouldBeSilenced(el);
  }

  async function attachElement(el) {
    if (!canAttach(el)) return;

    ensureContext();
    if (audioCtx.state === 'suspended') {
      try { await audioCtx.resume(); } catch (_) {}
      if (!canAttach(el)) return; // 待つ間に音源が変わることがある
    }

    let source = sources.get(el);
    if (!source) {
      try {
        source = audioCtx.createMediaElementSource(el);
      } catch (e) {
        takenElements.add(el);
        return;
      }
      sources.set(el, source);
      // ページから外された要素の再生は document に届かないので、要素自身でも受ける
      el.addEventListener('play', () => attachElement(el));
    }

    releaseUnused();
    const entry = { source, dry: null, wet: null, jungle: null, stNode: null };
    elementMap.set(el, entry);
    wireEngine(entry);
    console.log('[PitchShifter] attached to', el.tagName, '(', currentEngine, ')');
  }

  // 動画が次々入れ替わるページで溜まらないよう、ページから消えて止まっている要素を手放す。
  // また再生されたら attachElement が繋ぎ直す
  function releaseUnused() {
    for (const [el, entry] of elementMap) {
      if (el.isConnected || !el.paused) continue;
      unwire(entry);
      elementMap.delete(el);
    }
  }

  // ===================================================================
  // 要素探し（Web Components の shadow root の中も見る）
  // ===================================================================

  const roots = new Set();

  function addRoot(root) {
    if (roots.has(root)) return;
    roots.add(root);
    // 再生イベントは shadow root の外へ出ないので、root ごとに受ける
    for (const type of ['play', 'playing']) {
      root.addEventListener(type, e => {
        if (e.target instanceof HTMLMediaElement) attachElement(e.target);
      }, true);
    }
  }

  function findRoots() {
    for (const root of roots) {
      if (root !== document && !root.host.isConnected) roots.delete(root);
    }
    addRoot(document);
    // Set の反復は途中で足した分も回るので、入れ子の shadow root もたどれる
    for (const root of roots) {
      for (const el of root.querySelectorAll('*')) {
        const shadow = el instanceof HTMLElement && chrome.dom.openOrClosedShadowRoot(el);
        if (shadow) addRoot(shadow);
      }
    }
  }

  function findPlayingElements() {
    return [...roots].flatMap(root => [...root.querySelectorAll('audio, video')]).filter(el => !el.paused);
  }

  function attachPlayingElements() {
    findPlayingElements().forEach(attachElement);
  }

  // ポップアップに出す案内。操作が音に効かない理由があれば返す
  function getNotice() {
    const playing = findPlayingElements();
    if (playing.some(el => sources.has(el) && wouldBeSilenced(el))) return 'silenced';
    if (playing.some(el => takenElements.has(el))) return 'taken';
    if (playing.some(el => elementMap.has(el))) return null;
    if (playing.some(isStream)) return 'stream';
    if (playing.some(wouldBeSilenced)) return 'crossorigin';
    return playing.length === 0 ? 'none' : null;
  }

  // ===================================================================
  // 制御
  // ===================================================================

  function updatePitch(factor) {
    currentFactor = factor;
    elementMap.forEach(applyPitch);
  }

  let wantedEngine = currentEngine;

  async function setEngine(engine) {
    if (engine !== 'jungle' && engine !== 'wsola') return;
    wantedEngine = engine;
    if (engine === 'wsola') {
      try {
        await ensureWorklet();
      } catch (e) {
        console.warn('[PitchShifter] WSOLA worklet 読込失敗, Jungle のまま続けます:', e.message);
        return;
      }
    }
    // 読み込みを待つ間に別のエンジンが選ばれていたら、そちらに任せる
    if (wantedEngine !== engine || currentEngine === engine) return;
    currentEngine = engine;
    elementMap.forEach(wireEngine);
  }

  // ===================================================================
  // イベント / メッセージ
  // ===================================================================

  findRoots();
  attachPlayingElements();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'SET_PITCH') {
      updatePitch(msg.factor);
      attachPlayingElements();
      sendResponse({ ok: true });
    } else if (msg.type === 'SET_ENGINE') {
      setEngine(msg.engine).then(() => sendResponse({ ok: true, engine: currentEngine }));
      attachPlayingElements();
      return true; // 非同期応答
    } else if (msg.type === 'SET_EQ') {
      ensureChain();
      setEQ(msg.eq);
      sendResponse({ ok: true });
    } else if (msg.type === 'SET_STEREO') {
      ensureChain();
      applyStereoWidth(msg.width);
      sendResponse({ ok: true });
    } else if (msg.type === 'GET_STATE') {
      findRoots(); // 後から足されたプレーヤーを拾う。重めなので、ドラッグ中に続けて届く SET_* では探さない
      sendResponse({
        factor: currentFactor,
        engine: currentEngine,
        eq: { bass: currentEQ.bass, mid: currentEQ.mid, treble: currentEQ.treble },
        width: currentWidth,
        notice: getNotice()
      });
    }
    return true;
  });
})();
