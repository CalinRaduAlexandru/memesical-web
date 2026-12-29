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
      for (const voice of active) {
        try { voice.stop(); } catch {}
      }
      active = [];
    },
    play(sequence, seconds) {
      const start = context.currentTime + 0.015;
      const spacing = 0.43;
      sequence.forEach((midi, i) => {
        const buffer = buffers.get(midi);
        if (!buffer) return;
        const when = start + i * spacing;
        const voice = context.createBufferSource();
        const envelope = context.createGain();
        voice.buffer = buffer;
        envelope.gain.setValueAtTime(0.74, when);
        envelope.gain.setValueAtTime(0.74, when + Math.max(0, seconds - 0.09));
        envelope.gain.exponentialRampToValueAtTime(0.001, when + seconds);
        voice.connect(envelope).connect(context.destination);
        voice.start(when);
        voice.stop(when + seconds);
        active.push(voice);
        voice.onended = () => {
          voice.disconnect();
          envelope.disconnect();
          active = active.filter(item => item !== voice);
        };
      });
      return ((sequence.length - 1) * spacing + seconds + 0.18) * 1000;
    },
  };
}
