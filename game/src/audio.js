// Sound, made in code only — no audio files. A tiny WebAudio synth: countdown beeps, the
// green-flag chirp, a low engine hum whose pitch follows the player's speed, and a scrape
// hiss. Everything is created lazily on the first user gesture, so autoplay rules never bite.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let scrapeNoise = null;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, seconds, when = 0) {
    if (!ensure() || !context) return;
    const t = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  return {
    unlock() {
      ensure();
      if (context && context.state === 'suspended') void context.resume();
    },
    countdownTick() {
      beep(440, 0.12);
    },
    go() {
      beep(880, 0.35);
    },
    finish() {
      beep(523, 0.16);
      beep(659, 0.16, 0.16);
      beep(784, 0.4, 0.32);
    },
    /** Follow the player's speed with the engine hum; silent on the title screen. */
    engine(speed, racing) {
      if (!ensure() || !context || !engineOsc || !engineGain) return;
      const target = racing ? 0.035 + Math.min(Math.abs(speed) / 620, 1) * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + Math.abs(speed) * 0.16, context.currentTime, 0.08);
    },
    scrape(on) {
      if (!ensure() || !context) return;
      if (on && !scrapeNoise) {
        const length = context.sampleRate * 0.5;
        const buffer = context.createBuffer(1, length, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const filter = context.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 2400;
        const gain = context.createGain();
        gain.gain.value = 0.05;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        source.start();
        scrapeNoise = source;
      } else if (!on && scrapeNoise) {
        try {
          scrapeNoise.stop();
        } catch {
          // Already stopped.
        }
        scrapeNoise = null;
      }
    },
  };
}
