export function createPiano(context) {
  const buffers = new Map();
  let active = [];
  return {
    async load(keys) {
      await Promise.all(keys.filter(midi => !buffers.has(midi)).map(async midi => {
        const response = await fetch('./piano/' + midi + '.wav');
        if (!response.ok) throw new Error('piano');
        buffers.set(midi, await context.decodeAudioData(await response.arrayBuffer()));
      }));
    },
    stop() {
      const now = context.currentTime;
      for (const { voice, envelope, when } of active) {
        if (when > now) {
          voice.stop(now);
        } else {
          envelope.gain.cancelAndHoldAtTime(now);
          envelope.gain.setTargetAtTime(0.0005, now, 0.014);
          voice.stop(now + 0.07);
        }
      }
      active = [];
    },
    play(sequence, seconds) {
      const start = context.currentTime + 0.015;
      const spacing = 0.55;
      const release = 0.28;
      const duration = Math.min(seconds, 0.72);
      sequence.forEach((midi, i) => {
        const buffer = buffers.get(midi);
        if (!buffer) return;
        const when = start + i * spacing;
        const voice = context.createBufferSource();
        const envelope = context.createGain();
        voice.buffer = buffer;
        envelope.gain.setValueAtTime(0.74, when);
        envelope.gain.setValueAtTime(0.74, when + duration);
        envelope.gain.setTargetAtTime(0.0005, when + duration, 0.056);
        voice.connect(envelope).connect(context.destination);
        voice.start(when);
        voice.stop(when + duration + release);
        const entry = { voice, envelope, when };
        active.push(entry);
        voice.onended = () => {
          voice.disconnect();
          envelope.disconnect();
          active = active.filter(item => item !== entry);
        };
      });
      return ((sequence.length - 1) * spacing + duration + release + 0.06) * 1000;
    },
  };
}
