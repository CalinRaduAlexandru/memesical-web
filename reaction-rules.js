const pools = {
  misses3: ['cat', 'really', 'dog', 'cricket', 'train', 'kid', 'yellow', 'squint', 'new-grin', 'new-mike'],
  misses6: ['new-confused', 'new-puzzle', 'new-hart'],
  drift: ['drift-captain', 'drift-school', 'drift-dog', 'drift-cat', 'drift-smile', 'drift-chloe', 'drift-harold', 'drift-side-eye'],
  far: ['new-doll', 'new-justin', 'new-jim', 'far-nick'],
};

const images = Object.fromEntries([...new Set(Object.values(pools).flat())].map(name => {
  const image = new Image();
  image.src = './reactions/' + name + '.webp';
  return [name, image];
}));

function pick(rule, target, last) {
  const candidates = pools[rule].filter(name => name !== last && (name !== 'cat' || [0, 7].includes(target % 12)));
  const weighted = candidates.includes('cat') ? [...candidates, 'cat'] : candidates;
  return weighted[Math.floor(Math.random() * weighted.length)];
}

export function createPitchReactions(view) {
  let timer;
  let nextAt = 0;
  let lastImage;
  let misses = 0;
  let attempt;
  try { lastImage = localStorage.getItem('memesical-last-pitch-reaction'); } catch {}

  function show(rule, target, now) {
    if (!view.hidden || now < nextAt) return;
    const asset = pick(rule, target, lastImage);
    if (!asset) return;
    lastImage = asset;
    try { localStorage.setItem('memesical-last-pitch-reaction', asset); } catch {}
    nextAt = now + 4500;
    view.src = images[asset].src;
    view.dataset.rule = rule;
    view.hidden = false;
    timer = setTimeout(hide, 2500);
  }

  function hide() {
    clearTimeout(timer);
    view.hidden = true;
    delete view.dataset.rule;
  }

  function finish(now, target) {
    if (attempt && !attempt.entered && attempt.lastVoice - attempt.started >= 220) {
      misses++;
      if (misses === 3) show('misses3', target, now);
      if (misses === 6) {
        show('misses6', target, now);
        misses = 0;
      }
    }
    attempt = undefined;
  }

  return {
    sample(cents, target, now) {
      if (cents === null) {
        if (!attempt) return;
        attempt.farSince = undefined;
        attempt.candidate = undefined;
        if (now - attempt.lastVoice >= 180) finish(now, target);
        return;
      }

      attempt ??= { started: now, entered: false, exits: 0 };
      attempt.lastVoice = now;
      const inBand = Math.abs(cents) <= 40;
      if (inBand) {
        attempt.entered = true;
        misses = 0;
      }
      if (Math.abs(cents) >= 300) {
        attempt.farSince ??= now;
        if (!attempt.farShown && now - attempt.farSince >= 550) {
          attempt.farShown = true;
          show('far', target, now);
        }
      } else {
        attempt.farSince = undefined;
      }

      if (attempt.candidate !== inBand) {
        attempt.candidate = inBand;
        attempt.candidateSince = now;
      } else if (now - attempt.candidateSince >= 120 && attempt.inBand !== inBand) {
        const previous = attempt.inBand;
        attempt.inBand = inBand;
        if (previous === undefined) attempt.beganOutside = !inBand;
        if (previous === true && !inBand && ++attempt.exits === (attempt.beganOutside ? 2 : 3)) {
          show('drift', target, now);
        }
      }
    },
    discardAttempt() { attempt = undefined; },
    reset() {
      attempt = undefined;
      misses = 0;
      hide();
    },
  };
}
