(function () {
  "use strict";

  const BGM_SRC = "assets/sounds/background.mp4";
  const BGM_TARGET_VOL = 0.42;

  let ctx = null;
  let noiseBuffer = null;

  // ---------------------------------------------------------------------------
  // Background Music (<audio> playing MP4 audio track)
  // ---------------------------------------------------------------------------
  const bgm = document.createElement("audio");
  bgm.src = BGM_SRC;
  bgm.loop = true;
  bgm.preload = "auto";
  bgm.volume = 0;

  let bgmShouldPlay = true;
  let bgmCurrentVol = 0;
  let bgmTargetVol = BGM_TARGET_VOL;
  let userUnlocked = false;
  let humNodes = null;
  let humTargetGain = 0;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    if (!noiseBuffer && ctx) {
      const len = ctx.sampleRate * 1.5;
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  function tryPlayBgm() {
    if (!bgmShouldPlay) return;
    if (bgm.paused) {
      const p = bgm.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {});
      }
    }
  }

  function unlockAudio() {
    userUnlocked = true;
    ensureContext();
    tryPlayBgm();
  }

  ["keydown", "mousedown", "pointerdown", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, unlockAudio, { passive: true });
  });

  // Attempt playback immediately in case browser policy permits it
  tryPlayBgm();

  function setSurfaceMode(onSurface) {
    bgmShouldPlay = Boolean(onSurface);
    bgmTargetVol = bgmShouldPlay ? BGM_TARGET_VOL : 0;
    if (bgmShouldPlay && userUnlocked) {
      tryPlayBgm();
    }
  }

  function update(dt) {
    // Smoothly fade BGM in on surface and out when seated/underground
    const rate = bgmShouldPlay ? 1.4 : 2.2;
    bgmCurrentVol += (bgmTargetVol - bgmCurrentVol) * Math.min(1, dt * rate);
    if (Math.abs(bgmTargetVol - bgmCurrentVol) < 0.004) {
      bgmCurrentVol = bgmTargetVol;
    }
    bgm.volume = Math.max(0, Math.min(1, bgmCurrentVol));

    if (!bgmShouldPlay && bgmCurrentVol <= 0.005 && !bgm.paused) {
      bgm.pause();
    }

    if (humNodes && ctx) {
      humNodes.gain.gain.setTargetAtTime(humTargetGain, ctx.currentTime, 0.14);
    }
  }

  // ---------------------------------------------------------------------------
  // Procedural Sound Effects (Web Audio API)
  // ---------------------------------------------------------------------------
  function playTone(freqStart, freqEnd, duration, gainPeak, type) {
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playFilteredNoise(filterType, freqStart, freqEnd, q, duration, gainPeak) {
    const c = ensureContext();
    if (!c || c.state !== "running" || !noiseBuffer) return;

    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  function playFootstep(sprinting) {
    const pitchJitter = 0.88 + Math.random() * 0.24;
    const level = sprinting ? 0.11 : 0.08;
    playFilteredNoise("bandpass", 520 * pitchJitter, 340 * pitchJitter, 1.4, 0.065, level);
    playTone(105 * pitchJitter, 46, 0.055, level * 0.75, "triangle");
  }

  function playJump() {
    playFilteredNoise("bandpass", 280, 620, 1.1, 0.12, 0.055);
    playTone(140, 190, 0.09, 0.035, "sine");
  }

  function playLand() {
    playFilteredNoise("lowpass", 420, 160, 0.9, 0.11, 0.11);
    playTone(115, 42, 0.1, 0.09, "triangle");
  }

  function playDialogueNext() {
    playTone(540, 610, 0.075, 0.04, "sine");
  }

  function playDialogueClose() {
    playTone(460, 320, 0.09, 0.035, "sine");
  }

  function playSit() {
    playFilteredNoise("lowpass", 340, 180, 1.0, 0.14, 0.06);
    playTone(150, 88, 0.14, 0.05, "triangle");
  }

  function setElevatorHum(active) {
    const c = ensureContext();
    if (!c) return;
    if (active && !humNodes) {
      const osc1 = c.createOscillator();
      const osc2 = c.createOscillator();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();

      osc1.type = "sine";
      osc1.frequency.value = 56;
      osc2.type = "triangle";
      osc2.frequency.value = 112;

      filter.type = "lowpass";
      filter.frequency.value = 190;

      gain.gain.value = 0.0001;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);

      osc1.start();
      osc2.start();
      humNodes = { osc1: osc1, osc2: osc2, gain: gain };
    }
    humTargetGain = active ? 0.055 : 0.0;
  }

  function playCeilingSlide(closing) {
    if (closing) {
      playFilteredNoise("lowpass", 240, 110, 1.2, 0.72, 0.08);
    } else {
      playFilteredNoise("lowpass", 120, 260, 1.2, 0.65, 0.075);
    }
  }

  function playCeilingLock() {
    playTone(95, 48, 0.16, 0.09, "triangle");
    playFilteredNoise("lowpass", 280, 90, 1.4, 0.1, 0.06);
  }

  function playLightsOn() {
    playTone(760, 720, 0.04, 0.03, "square");
    playTone(210, 175, 0.28, 0.04, "sine");
  }

  function playButtonHover() {
    playTone(980, 1020, 0.028, 0.02, "sine");
  }

  function playButtonPress() {
    playTone(660, 880, 0.14, 0.06, "sine");
  }

  function playButtonLocked() {
    playTone(185, 130, 0.12, 0.055, "triangle");
  }

  window.WorldAudio = {
    update: update,
    setSurfaceMode: setSurfaceMode,
    playFootstep: playFootstep,
    playJump: playJump,
    playLand: playLand,
    playDialogueNext: playDialogueNext,
    playDialogueClose: playDialogueClose,
    playSit: playSit,
    setElevatorHum: setElevatorHum,
    playCeilingSlide: playCeilingSlide,
    playCeilingLock: playCeilingLock,
    playLightsOn: playLightsOn,
    playButtonHover: playButtonHover,
    playButtonPress: playButtonPress,
    playButtonLocked: playButtonLocked
  };
})();
