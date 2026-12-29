import { pitch, toMidi } from './pitch.js';

const $ = id => document.getElementById(id);
const pitchNames = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const octave = midi => Math.floor(midi / 12) - 1;
const notes = {
  48: { name: 'Do', color: '#73e9e5' },
  50: { name: 'Re', color: '#67ccff' },
};
const missions = [
  { title: 'Do', notes: [48], count: 3, hold: 1300 },
  { title: 'Re', notes: [50], count: 3, hold: 1300 },
  { title: 'Do–Re', notes: [48, 50], count: 2, hold: 720 },
];
let saved = {};
try { saved = JSON.parse(localStorage.getItem('memesical-demo-v1')) || {}; } catch {}
const scores = missions.map((_, i) => [1, 2, 3].includes(saved.scores?.[i]) ? saved.scores[i] : 0);
let guide = saved.guide !== false;
const firstUnfinished = scores.findIndex(score => !score);
let missionIndex = firstUnfinished < 0 ? missions.length - 1 : firstUnfinished;
let step = 0, misses = 0, result = 0, awaitingRelease = false;
let context, analyser, stream, samples, work, starting = false, frame;
let suppressedUntil = 0, lastSample = 0, entered = 0, lastNear = 0, offSince = 0;
let attempted = false, trace = [], shown = null, tones = [];
const current = () => missions[missionIndex];
const target = () => current().notes[Math.min(step, current().count - 1) % current().notes.length];
const unlocked = i => i === 0 || scores[i - 1] > 0;
function save() {
  try { localStorage.setItem('memesical-demo-v1', JSON.stringify({ scores, guide })); } catch {}
}

function drawMap() {
  $('map').replaceChildren(...missions.map((mission, i) => {
    const item = document.createElement('div');
    item.className = 'map-item';
    const button = document.createElement('button');
    button.textContent = mission.title;
    button.disabled = !unlocked(i);
    if (i === missionIndex) button.setAttribute('aria-current', 'step');
    button.setAttribute('aria-label', mission.title + ', ' + scores[i] + ' din 3 stele');
    button.addEventListener('click', () => {
      select(i, true);
      $('map').classList.remove('open');
      $('map-toggle').setAttribute('aria-expanded', 'false');
      if (matchMedia('(max-width: 700px)').matches) $('map-toggle').focus();
    });
    const stars = document.createElement('span');
    stars.className = 'map-stars';
    stars.textContent = unlocked(i) ? '★'.repeat(scores[i]) + '☆'.repeat(3 - scores[i]) : '';
    stars.setAttribute('aria-hidden', 'true');
    item.append(button, stars);
    return item;
  }));
  const total = scores.reduce((a, b) => a + b, 0);
  $('total').textContent = '★ ' + total + ' / 9';
  $('fill').style.width = total / 9 * 100 + '%';
  document.querySelector('.level').setAttribute('aria-valuenow', total);
}

function drawExercise() {
  const { name, color } = notes[target()];
  $('target-name').textContent = name;
  $('target-octave').textContent = name + octave(target());
  $('target').style.setProperty('--note', color);
  $('sequence').replaceChildren(...(current().notes.length > 1 ? current().notes.map((midi, i) => {
    const label = document.createElement('span');
    label.textContent = notes[midi].name;
    label.style.setProperty('--note', notes[midi].color);
    label.classList.toggle('selected', Math.min(step, current().count - 1) % current().notes.length === i);
    return label;
  }) : []));
  $('attempts').replaceChildren(...Array.from({ length: current().count }, (_, i) => {
    const slot = document.createElement('i');
    slot.classList.toggle('done', i < step);
    return slot;
  }));
  $('attempts').setAttribute('aria-label', Math.min(step, current().count) + ' din ' + current().count + ' note cântate');
}

function clearPitch() {
  entered = lastNear = offSince = 0;
  attempted = false;
  trace = [];
  shown = null;
  $('marker').hidden = true;
  drawHold(0);
  $('heard').textContent = '';
}
function drawHold(progress, near = false, golden = false, banked = false) {
  $('hold-ring').style.strokeDasharray = Math.max(0.01, progress * 100) + ' 100';
  $('target').classList.toggle('hit', near);
  $('target').classList.toggle('golden', golden);
  $('target').classList.toggle('banked', banked);
  document.querySelector('.meter').classList.toggle('near', near);
  document.querySelector('.meter').classList.toggle('golden', golden);
}

function stopTones() {
  for (const oscillator of tones) {
    try { oscillator.stop(); } catch {}
  }
  tones = [];
  suppressedUntil = performance.now() + 180;
}

function sound(sequence = [target()]) {
  if (!context || context.state !== 'running') return;
  stopTones();
  clearPitch();
  const start = context.currentTime + 0.015;
  sequence.forEach((midi, i) => {
    const when = start + i * 0.32;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(0.001, when);
    envelope.gain.exponentialRampToValueAtTime(0.21, when + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.001, when + 0.235);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.24);
    tones.push(oscillator);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      tones = tones.filter(item => item !== oscillator);
    };
  });
  suppressedUntil = performance.now() + (sequence.length - 1) * 320 + 490;
}

function select(index, preview = false) {
  stopTones();
  missionIndex = index;
  step = misses = result = 0;
  awaitingRelease = false;
  clearPitch();
  drawMap();
  drawExercise();
  $('result').hidden = true;
  $('status').textContent = '';
  if (guide && stream) sound(preview ? current().notes : [target()]);
}

function complete() {
  result = misses === 0 ? 3 : misses <= 2 ? 2 : 1;
  scores[missionIndex] = Math.max(scores[missionIndex], result);
  save();
  $('fill').classList.add('animate');
  drawMap();
  $('reward').textContent = '★'.repeat(result) + '☆'.repeat(3 - result);
  $('reward').setAttribute('aria-label', result + ' din 3 stele');
  $('next').hidden = missionIndex === missions.length - 1;
  $('result').hidden = false;
  $('status').textContent = missionIndex === missions.length - 1 ? 'Traseu încheiat!' : '';
}

function update(now) {
  frame = requestAnimationFrame(update);
  if (!analyser || result || now - lastSample < 32 || now < suppressedUntil) return;
  lastSample = now;
  analyser.getFloatTimeDomainData(samples);
  const hz = pitch(samples, context.sampleRate, work);
  const cents = hz ? (toMidi(hz) - target()) * 100 : null;
  if (awaitingRelease) {
    if (cents === null || Math.abs(cents) > 85) {
      if (!offSince) offSince = now;
      if (now - offSince > 115) { awaitingRelease = false; clearPitch(); }
    } else offSince = 0;
    return;
  }

  if (cents !== null) {
    trace.push(cents);
    if (trace.length > 5) trace.shift();
    const sorted = [...trace].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    shown = shown === null ? median : shown + 0.38 * (median - shown);
    $('marker').style.left = Math.max(3, Math.min(97, 50 + shown / 4)) + '%';
    $('marker').hidden = false;
    const midi = Math.round(target() + median / 100);
    $('heard').textContent = pitchNames[midi % 12] + octave(midi);
  } else {
    trace = [];
    shown = null;
    $('marker').hidden = true;
    $('heard').textContent = '';
  }
  const near = cents !== null && Math.abs(cents) <= 35 &&
    (shown === null || Math.abs(shown) <= 40);
  if (near) {
    if (!entered) entered = now;
    lastNear = now;
    const progress = Math.min(1, (now - entered) / current().hold);
    drawHold(progress, true, Math.abs(shown ?? cents) <= 25);
    if (progress === 1) {
      step++;
      if (step === current().count || current().notes.length === 1) {
        drawExercise();
        drawHold(1, true, true, true);
        if (step === current().count) { complete(); return; }
        awaitingRelease = true;
      } else {
        clearPitch();
        drawExercise();
        if (guide) sound();
      }
    }
  } else if (now - lastNear > 145) {
    drawHold(0);
    if (entered && !attempted) {
      misses++;
      attempted = true;
    }
    entered = 0;
    if (cents === null) attempted = false;
    else if (!attempted && Math.abs(cents) > 55) {
      misses++;
      attempted = true;
    }
  }
}

async function start() {
  if (starting || stream) return;
  starting = true;
  $('listen').disabled = true;
  let input;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error('audio');
    context ??= new Audio();
    await context.resume();
    input = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    await context.resume();
    const inputNode = context.createMediaStreamSource(input);
    analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    inputNode.connect(analyser);
    samples = new Float32Array(analyser.fftSize);
    work = new Float64Array(Math.ceil(context.sampleRate / 4 / 75) + 1);
    stream = input;
    $('listen').hidden = true;
    $('replay').hidden = false;
    $('status').textContent = '';
    if (guide) sound();
    frame = requestAnimationFrame(update);
  } catch (error) {
    input?.getTracks().forEach(track => track.stop());
    $('status').textContent = error.name === 'NotAllowedError'
      ? 'Permite accesul la microfon din setările browserului și încearcă din nou.'
      : 'Microfonul nu a pornit. Verifică dacă browserul are acces la el.';
  } finally {
    starting = false;
    $('listen').disabled = false;
  }
}

function stopInput() {
  cancelAnimationFrame(frame);
  stopTones();
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  analyser = null;
  $('listen').hidden = false;
  $('replay').hidden = true;
}

$('listen').addEventListener('click', start);
$('replay').addEventListener('click', () => sound());
$('next').addEventListener('click', () => select(Math.min(missionIndex + 1, missions.length - 1)));
$('retry').addEventListener('click', () => select(missionIndex));
$('map-toggle').hidden = false;
$('map-toggle').addEventListener('click', () =>
  $('map-toggle').setAttribute('aria-expanded', String($('map').classList.toggle('open'))));
$('guide').setAttribute('aria-pressed', String(guide));
$('guide').addEventListener('click', () => {
  guide = !guide;
  $('guide').setAttribute('aria-pressed', String(guide));
  if (!guide) stopTones();
  else if (stream) sound();
  save();
});
document.addEventListener('keydown', event => {
  if (event.code === 'Space' && stream && !event.repeat && !event.target.closest('button')) {
    event.preventDefault();
    sound();
  }
});
window.addEventListener('pagehide', stopInput);
select(missionIndex);
