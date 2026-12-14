/* Procedural campaign UI SFX and gentle regional overworld loops, sharing the BattleAudioController mixer. */
(function () {
  'use strict';

  const SFX_STORAGE_KEY = 'campaign_game_audio_enabled_v1';
  const MUSIC_STORAGE_KEY = 'campaign_map_music_enabled_v1';

  const CUES = Object.freeze({
    click: [
      { at: 0, duration: 0.045, from: 620, to: 520, volume: 0.032, wave: 'triangle' }
    ],
    select: [
      { at: 0, duration: 0.06, from: 523.25, to: 523.25, volume: 0.04, wave: 'triangle' },
      { at: 0.055, duration: 0.09, from: 659.25, to: 783.99, volume: 0.045, wave: 'sine' }
    ],
    cancel: [
      { at: 0, duration: 0.07, from: 440, to: 330, volume: 0.036, wave: 'triangle' }
    ],
    nodeOpen: [
      { at: 0, duration: 0.07, from: 392, to: 523.25, volume: 0.038, wave: 'sine' },
      { at: 0.06, duration: 0.11, from: 587.33, to: 659.25, volume: 0.04, wave: 'triangle' }
    ],
    step: [
      { at: 0, duration: 0.035, from: 190, to: 120, volume: 0.024, wave: 'triangle' }
    ],
    regionChange: [
      { at: 0, duration: 0.14, from: 261.63, to: 329.63, volume: 0.04, wave: 'sine' },
      { at: 0.09, duration: 0.18, from: 392, to: 523.25, volume: 0.042, wave: 'triangle' }
    ],
    equip: [
      { at: 0, duration: 0.055, from: 587.33, to: 587.33, volume: 0.04, wave: 'triangle' },
      { at: 0.05, duration: 0.09, from: 880, to: 1046.5, volume: 0.044, wave: 'sine' }
    ],
    badgeFanfare: [
      { at: 0, duration: 0.11, from: 392, to: 392, volume: 0.055, wave: 'triangle' },
      { at: 0.1, duration: 0.11, from: 493.88, to: 493.88, volume: 0.055, wave: 'triangle' },
      { at: 0.2, duration: 0.11, from: 587.33, to: 587.33, volume: 0.058, wave: 'triangle' },
      { at: 0.31, duration: 0.13, from: 783.99, to: 783.99, volume: 0.062, wave: 'sine' },
      { at: 0.44, duration: 0.36, from: 987.77, to: 987.77, volume: 0.065, wave: 'sine' }
    ],
    recruitFanfare: [
      { at: 0, duration: 0.1, from: 523.25, to: 523.25, volume: 0.05, wave: 'sine' },
      { at: 0.09, duration: 0.1, from: 659.25, to: 659.25, volume: 0.052, wave: 'sine' },
      { at: 0.18, duration: 0.1, from: 783.99, to: 783.99, volume: 0.055, wave: 'triangle' },
      { at: 0.28, duration: 0.28, from: 1046.5, to: 1046.5, volume: 0.06, wave: 'sine' }
    ],
    regionComplete: [
      { at: 0, duration: 0.12, from: 261.63, to: 261.63, volume: 0.05, wave: 'triangle' },
      { at: 0.1, duration: 0.12, from: 329.63, to: 329.63, volume: 0.05, wave: 'triangle' },
      { at: 0.2, duration: 0.12, from: 392, to: 392, volume: 0.055, wave: 'sine' },
      { at: 0.3, duration: 0.14, from: 523.25, to: 523.25, volume: 0.06, wave: 'sine' },
      { at: 0.43, duration: 0.38, from: 659.25, to: 783.99, volume: 0.065, wave: 'sine' }
    ],
    battleLaunch: [
      { at: 0, duration: 0.09, from: 220, to: 440, volume: 0.055, wave: 'sawtooth' },
      { at: 0.08, duration: 0.14, from: 440, to: 880, volume: 0.05, wave: 'triangle' }
    ]
  });

  const REGION_THEMES = Object.freeze({
    'region-1': Object.freeze({
      notes: [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 293.66],
      bass: 130.81,
      beatMs: 680,
      wave: 'sine',
      gain: 0.085
    }),
    'region-2': Object.freeze({
      notes: [220.0, 261.63, 329.63, 293.66, 220.0, 246.94, 293.66, 196.0],
      bass: 110.0,
      beatMs: 640,
      wave: 'triangle',
      gain: 0.075
    }),
    'region-3': Object.freeze({
      notes: [246.94, 293.66, 369.99, 440.0, 369.99, 329.63, 293.66, 246.94],
      bass: 123.47,
      beatMs: 740,
      wave: 'sine',
      gain: 0.08
    }),
    'region-endgame': Object.freeze({
      notes: [196.0, 246.94, 293.66, 392.0, 369.99, 293.66, 261.63, 246.94],
      bass: 98.0,
      beatMs: 700,
      wave: 'triangle',
      gain: 0.08
    }),
    'region-postgame': Object.freeze({
      notes: [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63],
      bass: 146.83,
      beatMs: 720,
      wave: 'sine',
      gain: 0.08
    })
  });

  let _mapMusicActive = false;
  let _mapRegionId = null;
  let _mapIntervalId = null;
  let _mapOutput = null;
  let _mapController = null;
  const _mapNodes = new Set();

  function getDefaultController() {
    if (typeof window !== 'undefined') {
      return window.battleSessionController?.compositeAdapter?.audioController || null;
    }
    return null;
  }

  function readFlag(key, defaultValue = true) {
    try {
      if (typeof localStorage === 'undefined') return defaultValue;
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return defaultValue;
      return raw !== 'false';
    } catch {
      return defaultValue;
    }
  }

  function writeFlag(key, enabled) {
    const val = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, val ? 'true' : 'false');
      }
    } catch { /* ignore storage errors */ }
    return val;
  }

  function isEnabled() {
    return readFlag(SFX_STORAGE_KEY, true);
  }

  function setEnabled(enabled) {
    const next = writeFlag(SFX_STORAGE_KEY, enabled);
    if (!next) {
      stopMapMusic({ fadeDuration: 0.15 });
    }
    return next;
  }

  function isMusicEnabled() {
    return readFlag(MUSIC_STORAGE_KEY, true) && isEnabled();
  }

  function setMusicEnabled(enabled) {
    const next = writeFlag(MUSIC_STORAGE_KEY, enabled);
    if (!next) {
      stopMapMusic({ fadeDuration: 0.15 });
    }
    return next;
  }

  function unlock(controller = getDefaultController()) {
    if (!controller || typeof controller.unlock !== 'function') return Promise.resolve();
    try {
      return Promise.resolve(controller.unlock()).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }

  function play(cue, controller = getDefaultController()) {
    const notes = CUES[cue];
    if (!notes || !isEnabled() || !controller || !controller.isUnlocked?.()) return false;
    if (controller.mixer?.isMuted?.()) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    try {
      const ctx = controller.contextManager?.getContext?.();
      const bus = controller.mixer?.getChannelNode?.('UI');
      if (!ctx || !bus || ctx.state !== 'running') return false;
      for (const note of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + note.at;
        osc.type = note.wave;
        osc.frequency.setValueAtTime(note.from, start);
        osc.frequency.exponentialRampToValueAtTime(Math.max(1, note.to), start + note.duration);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.volume, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
        osc.connect(gain);
        gain.connect(bus);
        osc.onended = () => {
          try { osc.disconnect(); } catch {}
          try { gain.disconnect(); } catch {}
        };
        osc.start(start);
        osc.stop(start + note.duration + 0.02);
      }
      return true;
    } catch {
      return false;
    }
  }

  function stopMapMusic({ fadeDuration = 0.25 } = {}) {
    _mapMusicActive = false;
    _mapRegionId = null;
    if (_mapIntervalId !== null) {
      clearInterval(_mapIntervalId);
      _mapIntervalId = null;
    }
    const output = _mapOutput;
    const ctrl = _mapController;
    _mapOutput = null;
    _mapController = null;
    const cleanup = () => {
      for (const voice of _mapNodes) {
        try { if (voice.osc) voice.osc.onended = null; } catch {}
        try { voice.osc?.stop?.(); } catch {}
        try { voice.osc?.disconnect?.(); } catch {}
        try { voice.gain?.disconnect?.(); } catch {}
      }
      _mapNodes.clear();
      try { output?.disconnect?.(); } catch {}
    };
    if (!output) {
      cleanup();
      return;
    }
    if (fadeDuration <= 0) {
      cleanup();
      return;
    }
    try {
      const ctx = ctrl?.contextManager?.getContext?.();
      if (ctx && output.gain?.linearRampToValueAtTime) {
        output.gain.cancelScheduledValues?.(ctx.currentTime);
        output.gain.setValueAtTime?.(output.gain.value ?? 0.08, ctx.currentTime);
        output.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fadeDuration);
        setTimeout(cleanup, Math.round(fadeDuration * 1000) + 30);
        return;
      }
    } catch { /* fallback to immediate cleanup */ }
    cleanup();
  }

  function startMapMusic(regionId = 'region-1', controller = getDefaultController()) {
    if (!isMusicEnabled() || !controller || !controller.isUnlocked?.()) return false;
    if (controller.mixer?.isMuted?.()) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (controller._isMusicPlaying || controller._dialogueTheme || controller._shadowThemeActive) {
      return false;
    }
    if (_mapMusicActive && _mapRegionId === regionId && _mapController === controller) {
      return true;
    }

    stopMapMusic({ fadeDuration: 0 });
    const theme = REGION_THEMES[regionId] || REGION_THEMES['region-1'];
    try {
      const ctx = controller.contextManager?.getContext?.();
      const bus = controller.mixer?.getChannelNode?.('MUSIC');
      if (!ctx || !bus || ctx.state !== 'running') return false;

      const output = ctx.createGain();
      output.gain.setValueAtTime(0.0001, ctx.currentTime);
      output.gain.linearRampToValueAtTime(theme.gain, ctx.currentTime + 0.35);
      output.connect(bus);

      _mapMusicActive = true;
      _mapRegionId = regionId;
      _mapOutput = output;
      _mapController = controller;

      let step = 0;
      const playNote = (freq, durationSec, vol, wave) => {
        if (!_mapMusicActive || _mapOutput !== output) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime;
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        osc.connect(gain);
        gain.connect(output);
        const voice = { osc, gain };
        _mapNodes.add(voice);
        osc.onended = () => {
          try { osc.disconnect(); } catch {}
          try { gain.disconnect(); } catch {}
          _mapNodes.delete(voice);
        };
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      };

      const tick = () => {
        if (!_mapMusicActive || !isMusicEnabled()) {
          stopMapMusic({ fadeDuration: 0.1 });
          return;
        }
        if (controller._isMusicPlaying || controller._dialogueTheme || controller._shadowThemeActive) {
          stopMapMusic({ fadeDuration: 0.1 });
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) return;
        const noteFreq = theme.notes[step % theme.notes.length];
        playNote(noteFreq, (theme.beatMs / 1000) * 1.4, 0.25, theme.wave);
        if (step % 4 === 0) {
          playNote(theme.bass, (theme.beatMs / 1000) * 3.4, 0.18, 'sine');
        }
        step++;
      };

      tick();
      _mapIntervalId = setInterval(tick, theme.beatMs);
      return true;
    } catch {
      stopMapMusic({ fadeDuration: 0 });
      return false;
    }
  }

  function isMapMusicPlaying() {
    return _mapMusicActive;
  }

  const api = Object.freeze({
    SFX_STORAGE_KEY,
    MUSIC_STORAGE_KEY,
    CUES,
    REGION_THEMES,
    isEnabled,
    setEnabled,
    isMusicEnabled,
    setMusicEnabled,
    unlock,
    play,
    startMapMusic,
    stopMapMusic,
    isMapMusicPlaying
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.PBACampaign = window.PBACampaign || {};
    window.PBACampaign.CampaignGameAudio = api;
  }
})();
