// YIN difference function over decimated PCM. The first confident minimum
// preserves the fundamental when the second harmonic is stronger.
export function pitch(samples, sampleRate, work) {
  const d = 4;
  const rate = sampleRate / d;
  const minLag = Math.floor(rate / 650);
  const maxLag = Math.ceil(rate / 75);
  const span = Math.floor(samples.length / d) - maxLag;
  if (span < maxLag || work.length <= maxLag) return null;
  let energy = 0;
  let mean = 0;
  for (let i = 0; i < span; i++) {
    const sample = samples[i * d];
    energy += sample * sample;
    mean += sample;
  }
  if (energy / span - (mean / span) ** 2 < 0.000018) return null;
  let sum = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    let squared = 0;
    for (let i = 0; i < span; i++) {
      const first = i * d;
      const delta = samples[first] - samples[first + lag * d];
      squared += delta * delta;
    }
    sum += squared;
    work[lag] = sum > 0 ? squared * lag / sum : 1;
  }
  for (let lag = minLag; lag < maxLag; lag++) {
    if (work[lag] >= 0.18) continue;
    while (lag < maxLag && work[lag + 1] < work[lag]) lag++;
    const a = work[lag - 1], b = work[lag], c = work[lag + 1];
    const correction = lag < maxLag && a + c > 2 * b ? (a - c) / (2 * (a + c - 2 * b)) : 0;
    return rate / (lag + correction);
  }
  return null;
}

export const toMidi = frequency => 69 + 12 * Math.log2(frequency / 440);
