import { pitch, toMidi } from './pitch.js';
import { missions } from './missions.js';
import { createPitchRails, pitchGraph } from './graph.js?v=canvas1';
import { createPiano } from './piano.js?v=release1';
import { icon, paintRoute } from './map-art.js?v=chartmenu1';
import { createPitchReactions } from './reaction-rules.js';

const $ = id => document.getElementById(id);
const pitchNames = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const octave = midi => Math.floor(midi / 12) - 1;
const colors = { 0: '#73e9c2', 2: '#67ccff', 4: '#9eafff', 5: '#c79eff', 7: '#ffac22', 9: '#ff638a', 10: '#ffafd0', 11: '#ffdf46' };
const noteInfo = midi => ({ name: pitchNames[midi % 12], color: midi === 60 ? '#ff6bbd' : colors[midi % 12] ?? '#e6eefe' });
const sections = ['Note', 'Note consecutive', 'Acorduri', 'Prima melodie', 'A doua melodie'];
const reactions = ['success', 'scott', 'andy', 'jonah', 'gatsby', 'stark', 'clap'];
const rewardImages = reactions.map(name => {
  const image = new Image();
  image.src = './reactions/' + name + '.webp';
  return image;
});
const chartWindow = 5400;
const pitchRails = createPitchRails();
const pitchReactions = createPitchReactions($('pitch-reaction'));
const sectionColors = ['#7df7dc', '#66dfff', '#bdadff', '#ffd06a', '#ff84aa'];
const journeyCount = missions.filter(mission => mission.section < 4).length;
const storageKey = 'memesical-web-journey-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
const scores = missions.map((_, i) => Number.isFinite(saved.scores?.[i]) && saved.scores[i] >= 1 && saved.scores[i] <= 3 ? saved.scores[i] : 0);
let guide = saved.guide !== false;
let displayMode = ['scale', 'individual', 'fluid'].includes(saved.displayMode) ? saved.displayMode : 'individual';
let plot = [];
let plotTime = 0;
let lastVoiced = 0;
let voicedStart = 0;
let sectionQueue = [];
let phraseDemo = null;
let demoToken = 0;
let noteStars = [];
const firstUnfinished = scores.findIndex(score => !score);
let missionIndex = firstUnfinished < 0 ? missions.length - 1 : firstUnfinished;
let step = 0, misses = 0, result = 0, awaitingRelease = false;
let context, analyser, stream, samples, work, starting = false, frame;
let suppressedUntil = 0, lastSample = 0, entered = 0, lastNear = 0, offSince = 0;
let attempted = false, trace = [], shown = null;
let piano, pianoLoading;
const current = () => missions[missionIndex];
const target = () => current().notes[Math.min(step, current().count - 1) % current().notes.length];
const unlocked = i => i >= 0 && i < missions.length && scores.slice(0, i).every(score => score > 0);
const totalStars = () => Math.round(scores.slice(0, journeyCount).reduce((a, b) => a + b, 0));
const playerLevel = () => Math.min(3, Math.floor(totalStars() / journeyCount));
const onSong = () => current().phrases.length > 0;
const noteStep = () => Math.min(step, current().count - 1);
const phraseFor = () => current().phrases.findLast(phrase => phrase.start <= noteStep());
const starsFor = misses => misses === 0 ? 3 : misses <= 2 ? 2 : 1;
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ scores, guide, displayMode })); } catch {}
}

let mapObservers = [];
function drawMap() {
  mapObservers.forEach(observer => observer.disconnect());
  mapObservers = [];
  const map = $('map');
  const top = map.scrollTop;
  const title = document.createElement('h2');
  title.className = 'map-title';
  title.append(icon('note'), 'Do major');
  map.replaceChildren(title);
  sections.forEach((section, index) => {
    const indices = missions.flatMap((mission, i) => mission.section === index ? [i] : []);
    const group = document.createElement('section');
    group.className = 'map-section';
    group.style.setProperty('--section', sectionColors[index]);
    const heading = document.createElement('h2');
    const play = document.createElement('button');
    play.append(icon('play', 16), section);
    play.disabled = !unlocked(indices[0]);
    play.addEventListener('click', () => {
      sectionQueue = indices.slice(1);
      openFromMap(indices[0]);
    });
    heading.append(play);
    group.append(heading);
    const rows = [];
    indices.forEach(i => {
      const count = missions[i].count;
      const previous = rows.at(-1);
      if (count < 4 && previous?.count === count && previous.indices.length < (count === 2 ? 3 : 2)) {
        previous.indices.push(i);
      } else rows.push({ count, indices: [i] });
    });
    const route = document.createElement('div');
    route.className = 'map-route';
    group.append(route);
    rows.forEach((row, rowIndex) => {
      const line = document.createElement('div');
      line.className = 'map-row';
      line.style.height = (row.count > 3 ? 112 : 76) + 'px';
      if (rowIndex > 0) line.style.marginTop = (row.count > 3 ? 21 : rows[rowIndex - 1].count === row.count ? 1 : 13) + 'px';
      row.el = line;
      row.indices.forEach(i => {
        const mission = missions[i];
        const item = document.createElement('div');
        item.style.setProperty('--note-ink', noteInfo(mission.notes[0]).color);
        item.className = 'map-item' + (scores[i] ? ' done' : '') + (mission.phrases.length ? ' song-node' : '');
        const button = document.createElement('button');
        if (mission.phrases.length) button.append(icon(mission.section === 3 ? 'bell' : 'cake', 24));
        const label = document.createElement('span');
        label.textContent = mission.label;
        button.append(label);
        button.disabled = !unlocked(i);
        if (i === missionIndex) {
          button.setAttribute('aria-current', 'step');
          const chevron = icon('chevron', 14);
          chevron.classList.add('current-chevron');
          button.append(chevron);
        } else if (button.disabled) {
          const lock = icon('lock', 11);
          lock.classList.add('mission-lock');
          button.append(lock);
        }
        button.setAttribute('aria-label', mission.title + ', ' + Math.round(scores[i]) + ' din 3 stele');
        button.addEventListener('click', () => {
          sectionQueue = [];
          openFromMap(i);
        });
        const stars = document.createElement('span');
        stars.className = 'map-stars';
        stars.textContent = unlocked(i) && (scores[i] || i === missionIndex) ? starString(Math.round(scores[i])) : '';
        stars.setAttribute('aria-hidden', 'true');
        item.append(button, stars);
        line.append(item);
      });
      route.append(line);
    });
    map.append(group);
    const paint = () => paintRoute(route, rows, sectionColors[index]);
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(route);
    mapObservers.push(observer);
  });
  if (scores[journeyCount - 1]) {
    const restart = document.createElement('button');
    restart.className = 'journey-restart';
    restart.textContent = '↻ Reîncepe călătoria';
    restart.addEventListener('click', () => {
      sectionQueue = Array.from({ length: journeyCount - 1 }, (_, index) => index + 1);
      openFromMap(0);
    });
    map.append(restart);
  }
  map.scrollTop = top;
  const total = totalStars();
  const level = playerLevel();
  const limit = Math.min(3, level + 1) * journeyCount;
  [$('rank'), $('next-rank')].forEach((label, index) => {
    const rank = level + index;
    label.replaceChildren();
    if (rank > 3) { label.textContent = '🏆'; return; }
    const art = document.createElement('img');
    art.src = './ranks/level-' + rank + '.png';
    art.alt = '';
    label.append(art, 'Nivel ' + rank);
  });
  $('total').textContent = '★ ' + total + (level < 3 ? ' / ' + limit : '');
  $('fill').style.width = Math.min(100, total / limit * 100) + '%';
  const progress = document.querySelector('.level');
  progress.setAttribute('aria-valuemax', limit);
  progress.setAttribute('aria-valuenow', total);
}

const starString = score => '★'.repeat(score) + '☆'.repeat(3 - score);

function openFromMap(index) {
  select(index, true);
  if (matchMedia('(max-width: 700px)').matches) {
    $('map').classList.remove('open');
    $('map-toggle').setAttribute('aria-expanded', 'false');
    $('map-toggle').focus();
  } else {
    $('map').querySelector('[aria-current=step]')?.focus({ preventScroll: true });
  }
}

function drawPhrase(demoStep = null) {
  const phrase = phraseFor();
  $('song').hidden = !phrase;
  if (!phrase) return;
  const row = document.createElement('div');
  row.className = 'phrase-part';
  phrase.syllables.forEach((syllable, i) => {
    const index = phrase.start + i;
    const midi = current().notes[index];
    const { name, color } = noteInfo(midi);
    const cell = document.createElement('div');
    cell.className = 'lyric' + (index === (demoStep ?? noteStep()) ? ' active' : '');
    cell.style.setProperty('--ink', color);
    const note = document.createElement('b');
    note.textContent = name;
    const word = document.createElement('span');
    word.textContent = syllable;
    const duration = document.createElement('i');
    duration.style.width = 16 * phrase.beats[i] + 'px';
    cell.append(note, word, duration);
    row.append(cell);
  });
  $('phrase').replaceChildren(row);
}

function drawExercise() {
  const { name, color } = noteInfo(target());
  $('target-name').textContent = name;
  $('target-octave').textContent = name + octave(target());
  $('target').style.setProperty('--note', color);
  $('sequence').replaceChildren(...(current().notes.length > 1 && !onSong() ? current().notes.map((midi, i) => {
    const label = document.createElement('span');
    label.textContent = noteInfo(midi).name;
    label.style.setProperty('--note', noteInfo(midi).color);
    label.classList.toggle('selected', noteStep() === i);
    return label;
  }) : []));
  const slots = Math.min(current().count, onSong() ? current().phrases.length : 3);
  const completed = onSong() ? current().phrases.filter((p, i) => (current().phrases[i+1]?.start ?? current().count) <= step).length : step;
  $('attempts').replaceChildren(...Array.from({ length: slots }, (_, i) => {
    const slot = document.createElement('i');
    slot.classList.toggle('done', i < completed);
    return slot;
  }));
  $('attempts').setAttribute('aria-label', Math.min(step, current().count) + ' din ' + current().count + ' note cântate');
  $('note-ticks').replaceChildren(...Array.from({ length: 9 }, (_, i) => {
    const tick = document.createElement('span');
    const midi = target() + i - 4;
    tick.style.left = i / 8 * 100 + '%';
    tick.classList.toggle('center', i === 4);
    tick.textContent = pitchNames[midi % 12] + octave(midi);
    return tick;
  }));
  drawPhrase();
  renderGraph();
}

function renderGraph(centered = false) {
  $('graph').hidden = displayMode === 'scale';
  document.querySelector('.meter').hidden = displayMode !== 'scale';
  if (displayMode !== 'scale') pitchGraph($('graph'), displayMode, plot, plotTime - chartWindow, chartWindow, noteInfo(target()).color, centered);
}

function clearPitch() {
  pitchRails.reset();
  entered = lastNear = offSince = lastVoiced = voicedStart = 0;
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
  piano?.stop();
  suppressedUntil = performance.now() + 180;
}

function loadPiano() {
  piano ??= createPiano(context);
  const keys = [...new Set(missions.flatMap(mission => mission.notes))];
  pianoLoading ??= piano.load(keys).catch(error => {
    pianoLoading = null;
    throw error;
  });
  return pianoLoading;
}

function sound(sequence = [target()], seconds = 0.36) {
  if (!piano || context.state !== 'running') return;
  stopTones();
  pitchReactions.discardAttempt();
  clearPitch();
  suppressedUntil = performance.now() + piano.play(sequence, seconds);
}

function select(index, preview = false) {
  pitchReactions.reset();
  stopDemo();
  stopTones();
  missionIndex = index;
  plot = [];
  plotTime = 0;
  noteStars = [];
  step = misses = result = 0;
  awaitingRelease = false;
  clearPitch();
  drawMap();
  drawExercise();
  $('result').hidden = true;
  $('celebration').hidden = true;
  const map = $('map');
  if (map.clientHeight) {
    const active = map.querySelector('[aria-current=step]');
    if (active) {
      const area = map.getBoundingClientRect();
      const bounds = active.getBoundingClientRect();
      if (bounds.top < area.top + 44 || bounds.bottom > area.bottom - 20) {
        map.scrollTop += bounds.top + bounds.height / 2 - area.top - area.height / 2;
      }
    }
  }
  $('status').textContent = '';
  if (guide && stream && !(preview && onSong())) sound(preview ? current().notes : [target()]);
}

let levelTimer;
let advanceAfterLevel = false;

function showLevelUp(level, advance) {
  const dialog = $('level-up');
  advanceAfterLevel = advance;
  $('celebration').hidden = true;
  $('level-up-avatar').src = './ranks/level-' + level + '.png';
  $('level-up-title').textContent = 'Nivelul ' + level;
  const colors = ['#7df7dc', '#66dfff', '#bdadff', '#ffd06a', '#ff84aa'];
  $('confetti').replaceChildren(...Array.from({ length: 42 }, (_, i) => {
    const piece = document.createElement('i');
    piece.style.setProperty('--x', i * 41 % 101 + '%');
    piece.style.setProperty('--drift', i * 29 % 150 - 75 + 'px');
    piece.style.setProperty('--turn', i * 113 % 980 - 490 + 'deg');
    piece.style.setProperty('--delay', i * 37 % 500 + 'ms');
    piece.style.setProperty('--confetti', colors[i % colors.length]);
    return piece;
  }));
  dialog.showModal();
  levelTimer = setTimeout(() => dialog.close(), 4600);
}
$('level-up').addEventListener('close', () => {
  clearTimeout(levelTimer);
  if (advanceAfterLevel && result === 3 && unlocked(missionIndex + 1)) continueJourney();
  else if (!$('next').hidden) $('next').focus();
  else $('retry').focus();
  advanceAfterLevel = false;
});

function complete() {
  const priorLevel = playerLevel();
  pitchReactions.reset();
  result = onSong() ? noteStars.reduce((a, b) => a + b, 0) / noteStars.length : starsFor(misses);
  scores[missionIndex] = Math.max(scores[missionIndex], result);
  save();
  $('fill').classList.add('animate');
  drawMap();
  $('reward').textContent = starString(Math.round(result)) + (onSong() ? ' ' + result.toLocaleString('ro', { maximumFractionDigits: 2 }) + '/3' : '');
  $('reward').setAttribute('aria-label', result + ' din 3 stele');
  $('next').hidden = !unlocked(missionIndex + 1);
  const levelAdvanced = playerLevel() > priorLevel;
  if (result === 3 || levelAdvanced) {
    new Audio('./guides/mission-confirmation.wav').play().catch(() => {});
  }
  if (result === 3 && !levelAdvanced) {
    $('celebration').src = rewardImages[missionIndex % rewardImages.length].src;
    $('celebration').hidden = false;
  }
  if (levelAdvanced) {
    showLevelUp(playerLevel(), result === 3 && unlocked(missionIndex + 1));
  } else if (result === 3 && unlocked(missionIndex + 1)) {
    const finishedIndex = missionIndex;
    setTimeout(() => {
      if (missionIndex === finishedIndex && result === 3) continueJourney();
    }, 2900);
  }
  $('result').hidden = false;
  $('status').textContent = missionIndex === journeyCount - 1 ? 'Parcurs introductiv încheiat!' :
    missionIndex === missions.length - 1 ? 'Traseu încheiat!' : '';
}

function update(now) {
  frame = requestAnimationFrame(update);
  if (!analyser || result || phraseDemo || now - lastSample < 32 || now < suppressedUntil) return;
  lastSample = now;
  analyser.getFloatTimeDomainData(samples);
  const hz = pitch(samples, context.sampleRate, work);
  const cents = hz ? (toMidi(hz) - target()) * 100 : null;
  if (awaitingRelease) {
    if (cents === null || Math.abs(cents) > 85) {
      if (!offSince) offSince = now;
      if (now - offSince > 115) {
        awaitingRelease = false;
        plot = [];
        plotTime = 0;
        clearPitch();
        renderGraph();
        if (guide && onSong()) sound();
      }
    } else offSince = 0;
    return;
  }

  pitchReactions.sample(cents, target(), now);
  const rail = pitchRails.update(cents, now);
  if (cents !== null) {
    if (!voicedStart) voicedStart = now;
    lastVoiced = now;
    trace.push(cents);
    if (trace.length > 7) trace.shift();
    const sorted = [...trace].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    shown = shown === null ? median : shown + 0.26 * (median - shown);
    if (Math.abs(shown) < 8) shown = 0;
    $('marker').style.left = Math.max(0, Math.min(100, 50 + shown / 8)) + '%';
    $('marker').hidden = false;
    const midi = Math.round(target() + median / 100);
    $('heard').textContent = pitchNames[midi % 12] + octave(midi);
    if (!plotTime || now - plotTime > chartWindow + 220) plot = [];
    // Start near the center and advance on a fixed time scale.
    if (!plot.length) plotTime = now + chartWindow * 0.46;
    plotTime = Math.max(now, plotTime);
    plot.push({ time: now, value: displayMode === 'individual' ? rail : shown });
    while (plot[0]?.time < plotTime - chartWindow) plot.shift();
  } else if (now - lastVoiced > 180) {
    trace = [];
    shown = null;
    voicedStart = 0;
    $('marker').hidden = true;
    $('heard').textContent = '';
    if (plot.length && plot.at(-1).value !== null) plot.push({ time: now, value: null });
  }
  const near = cents !== null && Math.abs(cents) <= 40 &&
    (shown === null || Math.abs(shown) <= 40);
  const golden = near && Math.abs(shown ?? cents) <= 25;
  renderGraph(golden);
  if (near) {
    if (!entered) entered = now;
    lastNear = now;
    const progress = Math.min(1, (now - entered) / current().hold);
    drawHold(progress, true, golden);
    if (progress === 1) {
      pitchReactions.discardAttempt();
      noteStars.push(starsFor(misses));
      if (onSong()) misses = 0;
      const prior = target();
      step++;
      if (step === current().count || target() === prior) {
        drawExercise();
        drawHold(1, true, true, true);
        if (step === current().count) { complete(); return; }
        awaitingRelease = true;
      } else {
        plot = [];
        plotTime = 0;
        clearPitch();
        drawExercise();
        if (guide) sound();
      }
    }
  } else if (now - lastNear > 195) {
    drawHold(0);
    if (entered && !attempted) {
      misses++;
      attempted = true;
    }
    entered = 0;
    if (cents === null) attempted = false;
    else if (!attempted && now - voicedStart > 230 && Math.abs(cents) > 55) {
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
    try { await loadPiano(); } catch { $('status').textContent = 'Ghidul sonor nu s-a încărcat.'; }
    const inputNode = context.createMediaStreamSource(input);
    analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    inputNode.connect(analyser);
    samples = new Float32Array(analyser.fftSize);
    work = new Float64Array(Math.ceil(context.sampleRate / 4 / 75) + 1);
    stream = input;
    $('listen').hidden = true;
    $('replay').hidden = false;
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
  pitchReactions.reset();
  cancelAnimationFrame(frame);
  stopDemo();
  stopTones();
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  analyser = null;
  $('listen').hidden = false;
  $('replay').hidden = true;
}

function syncSongControls() {
  for (const [id, label, symbol, sung] of [
    ['demo-notes', 'Pe note', 'note', false],
    ['demo-voice', 'Pe versuri', 'speaker', true],
  ]) {
    const active = phraseDemo?.sung === sung;
    const button = $(id);
    button.setAttribute('aria-pressed', String(active));
    button.replaceChildren(icon(active ? 'pause' : symbol, 15), label);
  }
}

function stopDemo() {
  demoToken++;
  if (phraseDemo?.audio) phraseDemo.audio.pause();
  phraseDemo = null;
  syncSongControls();
}
async function playPhrase(sung) {
  const wasSame = phraseDemo?.sung === sung;
  stopDemo();
  stopTones();
  if (wasSame) { drawPhrase(); return; }
  const phrase = phraseFor();
  if (!phrase) return;
  const token = ++demoToken;
  phraseDemo = { sung };
  syncSongControls();
  try {
    if (sung) {
      phraseDemo.audio = new Audio('./guides/' + phrase.guide + '.wav');
      await phraseDemo.audio.play();
    } else {
      const Audio = window.AudioContext || window.webkitAudioContext;
      context ??= new Audio();
      await context.resume();
      await loadPiano();
    }
    for (let i = 0; i < phrase.beats.length; i++) {
      if (demoToken !== token) return;
      const index = phrase.start + i;
      drawPhrase(index);
      if (!sung) sound([current().notes[index]], phrase.beats[i] * 0.62);
      await new Promise(resolve => setTimeout(resolve, phrase.beats[i] * 720));
    }
  } catch {
    if (demoToken === token) $('status').textContent = 'Redarea nu a pornit. Încearcă din nou.';
  }
  if (demoToken === token) {
    stopDemo();
    suppressedUntil = performance.now() + 250;
    drawPhrase();
  }
}
$('demo-notes').addEventListener('click', () => playPhrase(false));
$('demo-voice').addEventListener('click', () => playPhrase(true));
const displayOptions = [...document.querySelectorAll('[data-display]')];
const displayPanel = $('display');
const displayTrigger = displayPanel.querySelector('summary');
displayTrigger.setAttribute('aria-expanded', 'false');

function syncDisplayMenu() {
  for (const option of displayOptions) {
    const selected = option.dataset.display === displayMode;
    option.setAttribute('aria-checked', String(selected));
    option.tabIndex = selected ? 0 : -1;
  }
  const name = displayOptions.find(option => option.dataset.display === displayMode).textContent;
  displayTrigger.setAttribute('aria-label', 'Schimbă graficul. Activ: ' + name);
  displayTrigger.title = name;
  displayTrigger.replaceChildren(icon(displayMode));
}

function chooseDisplay(option, close) {
  displayMode = option.dataset.display;
  syncDisplayMenu();
  renderGraph();
  save();
  if (close) {
    displayPanel.open = false;
    displayTrigger.focus();
  } else option.focus();
}

for (const option of displayOptions) {
  const name = option.textContent;
  const check = icon('check', 17);
  check.classList.add('selected-chart');
  option.replaceChildren(icon(option.dataset.display), name, check);
  option.addEventListener('click', () => chooseDisplay(option, true));
}
syncDisplayMenu();

displayPanel.addEventListener('toggle', () => {
  displayTrigger.setAttribute('aria-expanded', String(displayPanel.open));
  if (displayPanel.open) displayOptions.find(option => option.dataset.display === displayMode).focus();
});
displayPanel.addEventListener('keydown', event => {
  if (!displayPanel.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    displayPanel.open = false;
    displayTrigger.focus();
    return;
  }
  const index = displayOptions.findIndex(option => option.dataset.display === displayMode);
  const delta = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  let next;
  if (delta) next = (index + delta + displayOptions.length) % displayOptions.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = displayOptions.length - 1;
  if (next !== undefined) {
    event.preventDefault();
    chooseDisplay(displayOptions[next], false);
  }
});
document.addEventListener('pointerdown', event => {
  if (displayPanel.open && !displayPanel.contains(event.target)) displayPanel.open = false;
});

$('listen').addEventListener('click', start);
$('replay').addEventListener('click', () => { stopDemo(); drawPhrase(); sound(); });
function continueJourney() {
  const next = sectionQueue.shift() ?? missionIndex + 1;
  if (unlocked(next)) select(next);
}
$('next').addEventListener('click', continueJourney);
$('retry').addEventListener('click', () => select(missionIndex));
$('guide').replaceChildren(icon('note'));
const spaceKey = document.createElement('kbd');
spaceKey.textContent = '⎵';
spaceKey.setAttribute('aria-hidden', 'true');
$('replay').replaceChildren(icon('speaker'), 'Reascultă', spaceKey);
$('replay').setAttribute('aria-keyshortcuts', 'Space');
$('map-toggle').replaceChildren(icon('map'), 'Traseu');
syncSongControls();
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
  if (event.code === 'Space' && stream && !event.repeat && !event.target.closest('button, summary')) {
    event.preventDefault();
    stopDemo();
    drawPhrase();
    sound();
  }
});
window.addEventListener('pagehide', stopInput);
select(missionIndex);
