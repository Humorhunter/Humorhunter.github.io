(function () {
  "use strict";

  const BGM_SRC = "assets/sounds/background.mp4";
  const SFX_ATTENUATION_DB = -60;
  const SFX_ATTENUATION_GAIN = Math.pow(10, SFX_ATTENUATION_DB / 20); // 0.0001
  const VOL_MIN_DB = -50;
  const VOL_MAX_DB = 50;

  const audioControlEl = document.getElementById("audio-control");
  const audioToggleBtn = document.getElementById("audio-toggle");
  const volumeSliderEl = document.getElementById("volume-slider");

  let savedVol = parseFloat(localStorage.getItem("hh_volume"));
  if (Number.isNaN(savedVol) || savedVol < 0 || savedVol > 1) {
    savedVol = 0.5;
  }
  let masterVolume = savedVol;
  let lastNonZeroVolume = savedVol > 0 ? savedVol : 0.5;
  let muted = localStorage.getItem("hh_muted") === "1" || masterVolume === 0;

  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let bgmGain = null;
  let bgmRoutedThroughWebAudio = false;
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
  let bgmCurrentGain = 0;
  let userUnlocked = false;
  let humNodes = null;
  let humTargetGain = 0;

  function sliderToGain(norm) {
    if (muted || norm <= 0) return 0;
    const curved = Math.pow(Math.max(0, Math.min(1, norm)), 0.5);
    const db = VOL_MIN_DB + (VOL_MAX_DB - VOL_MIN_DB) * curved;
    return Math.pow(10, db / 20);
  }

  function getEffectiveGain() {
    return sliderToGain(masterVolume);
  }

  function syncMasterGain() {
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(getEffectiveGain(), ctx.currentTime, 0.03);
    }
  }

  function syncAudioUI() {
    const isEffectivelyMuted = muted || masterVolume === 0;
    if (audioControlEl) {
      audioControlEl.classList.toggle("is-muted", isEffectivelyMuted);
    }
    if (volumeSliderEl) {
      volumeSliderEl.value = String(Math.round((muted ? 0 : masterVolume) * 100));
    }
  }

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();

      masterGain = ctx.createGain();
      masterGain.gain.value = getEffectiveGain();
      masterGain.connect(ctx.destination);

      // Attenuate all procedural system/interaction SFX by -80 dB
      sfxGain = ctx.createGain();
      sfxGain.gain.value = SFX_ATTENUATION_GAIN;
      sfxGain.connect(masterGain);

      if (window.location.protocol !== "file:") {
        try {
          const mediaSrc = ctx.createMediaElementSource(bgm);
          bgmGain = ctx.createGain();
          bgmGain.gain.value = bgmCurrentGain;
          mediaSrc.connect(bgmGain);
          bgmGain.connect(masterGain);
          bgm.volume = 1;
          bgmRoutedThroughWebAudio = true;
        } catch (err) {
          bgmRoutedThroughWebAudio = false;
        }
      }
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
    if (!bgmShouldPlay || muted || masterVolume === 0) return;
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

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (!muted && masterVolume === 0) {
      masterVolume = lastNonZeroVolume > 0 ? lastNonZeroVolume : 0.5;
      localStorage.setItem("hh_volume", String(masterVolume));
    }
    localStorage.setItem("hh_muted", muted ? "1" : "0");
    syncMasterGain();
    syncAudioUI();
    if (!muted && bgmShouldPlay && userUnlocked) {
      tryPlayBgm();
    }
  }

  function setVolume(nextVolume) {
    const clamped = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    masterVolume = clamped;
    if (clamped > 0) {
      lastNonZeroVolume = clamped;
      muted = false;
    } else {
      muted = true;
    }
    localStorage.setItem("hh_volume", String(masterVolume));
    localStorage.setItem("hh_muted", muted ? "1" : "0");
    syncMasterGain();
    syncAudioUI();
    if (!muted && bgmShouldPlay && userUnlocked) {
      tryPlayBgm();
    }
  }

  if (audioControlEl) {
    ["mousedown", "click", "pointerdown"].forEach(function (ev) {
      audioControlEl.addEventListener(ev, function (e) {
        e.stopPropagation();
      });
    });
  }

  if (audioToggleBtn) {
    audioToggleBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      unlockAudio();
      setMuted(!muted);
    });
  }

  if (volumeSliderEl) {
    volumeSliderEl.addEventListener("input", function (e) {
      e.stopPropagation();
      unlockAudio();
      setVolume(Number(volumeSliderEl.value) / 100);
    });
  }

  syncAudioUI();
  tryPlayBgm();

  function setSurfaceMode(onSurface) {
    bgmShouldPlay = Boolean(onSurface);
    if (bgmShouldPlay && userUnlocked) {
      tryPlayBgm();
    }
  }

  function update(dt) {
    const targetFactor = bgmShouldPlay && !muted && masterVolume > 0 ? 1 : 0;
    const rate = targetFactor > bgmCurrentGain ? 1.8 : 2.6;
    bgmCurrentGain += (targetFactor - bgmCurrentGain) * Math.min(1, dt * rate);
    if (Math.abs(targetFactor - bgmCurrentGain) < 0.004) {
      bgmCurrentGain = targetFactor;
    }

    if (bgmRoutedThroughWebAudio && bgmGain && ctx) {
      bgm.volume = 1;
      bgmGain.gain.setTargetAtTime(bgmCurrentGain, ctx.currentTime, 0.03);
    } else {
      const elementVol = bgmCurrentGain * getEffectiveGain();
      bgm.volume = Math.max(0, Math.min(1, elementVol));
    }

    if (targetFactor === 0 && bgmCurrentGain <= 0.005 && !bgm.paused) {
      bgm.pause();
    }

    if (humNodes && ctx) {
      humNodes.gain.gain.setTargetAtTime(humTargetGain, ctx.currentTime, 0.14);
    }
  }

  // ---------------------------------------------------------------------------
  // Procedural Sound Effects (Web Audio API routed through -80dB sfxGain)
  // ---------------------------------------------------------------------------
  function playTone(freqStart, freqEnd, duration, gainPeak, type) {
    const c = ensureContext();
    if (!c || !sfxGain || c.state !== "running") return;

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
    gain.connect(sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playFilteredNoise(filterType, freqStart, freqEnd, q, duration, gainPeak) {
    const c = ensureContext();
    if (!c || !sfxGain || c.state !== "running" || !noiseBuffer) return;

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
    gain.connect(sfxGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  function playFootstep(sprinting) {
    const pitchJitter = 0.88 + Math.random() * 0.24;
    const level = sprinting ? 0.14 : 0.1;
    playFilteredNoise("bandpass", 520 * pitchJitter, 340 * pitchJitter, 1.4, 0.065, level);
    playTone(105 * pitchJitter, 46, 0.055, level * 0.75, "triangle");
  }

  function playJump() {
    playFilteredNoise("bandpass", 280, 620, 1.1, 0.12, 0.075);
    playTone(140, 190, 0.09, 0.045, "sine");
  }

  function playLand() {
    playFilteredNoise("lowpass", 420, 160, 0.9, 0.11, 0.14);
    playTone(115, 42, 0.1, 0.11, "triangle");
  }

  function playDialogueNext() {
    playTone(540, 610, 0.075, 0.055, "sine");
  }

  function playDialogueClose() {
    playTone(460, 320, 0.09, 0.045, "sine");
  }

  function playSit() {
    playFilteredNoise("lowpass", 340, 180, 1.0, 0.14, 0.08);
    playTone(150, 88, 0.14, 0.065, "triangle");
  }

  function setElevatorHum(active) {
    const c = ensureContext();
    if (!c || !sfxGain) return;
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
      gain.connect(sfxGain);

      osc1.start();
      osc2.start();
      humNodes = { osc1: osc1, osc2: osc2, gain: gain };
    }
    humTargetGain = active ? 0.075 : 0.0;
  }

  function playCeilingSlide(closing) {
    if (closing) {
      playFilteredNoise("lowpass", 240, 110, 1.2, 0.72, 0.1);
    } else {
      playFilteredNoise("lowpass", 120, 260, 1.2, 0.65, 0.095);
    }
  }

  function playCeilingLock() {
    playTone(95, 48, 0.16, 0.11, "triangle");
    playFilteredNoise("lowpass", 280, 90, 1.4, 0.1, 0.075);
  }

  function playLightsOn() {
    playTone(760, 720, 0.04, 0.04, "square");
    playTone(210, 175, 0.28, 0.055, "sine");
  }

  function playButtonHover() {
    playTone(980, 1020, 0.028, 0.025, "sine");
  }

  function playButtonPress() {
    playTone(660, 880, 0.14, 0.08, "sine");
  }

  function playButtonLocked() {
    playTone(185, 130, 0.12, 0.07, "triangle");
  }

  window.WorldAudio = {
    update: update,
    setSurfaceMode: setSurfaceMode,
    setMuted: setMuted,
    setVolume: setVolume,
    isMuted: function () { return muted; },
    getVolume: function () { return masterVolume; },
    getEffectiveGain: getEffectiveGain,
    getSfxAttenuationGain: function () { return SFX_ATTENUATION_GAIN; },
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
