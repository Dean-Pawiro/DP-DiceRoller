const SOUND_URLS = Object.values(import.meta.glob("./assets/sounds/*.mp3", { eager: true, import: "default" }));
const TABLE_SOUNDS = SOUND_URLS.filter((url) => url.includes("surface_felt"));
const WOOD_SOUNDS = SOUND_URLS.filter((url) => url.includes("dicehit_wood"));
const POOL_SIZE = 10;
// Table and wall hits are timed, because the dice engine only reports when a die stops.
const HITS = [
  { delayMs: 130, volume: 0.65 },
  { delayMs: 260, volume: 0.38 },
  { delayMs: 430, volume: 0.38 },
  { delayMs: 620, volume: 0.38 },
];

let masterVolume = 1;
let pool = [];
let cursor = 0;
let hitTimers = [];
let audioContext = null;

export function setMasterVolume(volume) {
  masterVolume = volume;
}

export function initSounds() {
  pool = Array.from({ length: POOL_SIZE }, () => new Audio(randomItem(WOOD_SOUNDS)));
}

export function playDieStop() {
  playSample(WOOD_SOUNDS, 0.5);
}

export function startRollSounds() {
  stopRollSounds();
  hitTimers = HITS.map(({ delayMs, volume }) => window.setTimeout(() => playSample(TABLE_SOUNDS, volume), delayMs));
}

export function stopRollSounds() {
  hitTimers.forEach((timer) => window.clearTimeout(timer));
  hitTimers = [];
}

/** Plays the critical sound. Returns a function that fades it out early. */
export function playCritSound(kind, impactDelaySeconds) {
  if (masterVolume === 0) {
    return () => {};
  }

  audioContext ||= new AudioContext();
  void audioContext.resume();
  const master = audioContext.createGain();
  master.gain.value = masterVolume * 0.5;
  master.connect(audioContext.destination);

  const impact = audioContext.currentTime + impactDelaySeconds;
  if (kind === "success") {
    tone(master, { type: "sine", from: 110, to: 55, start: impact, length: 0.5, gain: 0.7 });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, i) => {
      tone(master, { type: "triangle", from: frequency, to: frequency, start: impact + i * 0.07, length: 1.6, gain: 0.22 });
    });
  } else {
    tone(master, { type: "sine", from: 120, to: 32, start: impact, length: 1.1, gain: 0.9 });
    [155.56, 146.83, 110].forEach((frequency, i) => {
      tone(master, { type: "sawtooth", from: frequency, to: frequency * 0.94, start: impact + 0.1 + i * 0.28, length: 0.9, gain: 0.12 });
    });
  }

  return () => master.gain.setTargetAtTime(0, audioContext.currentTime, 0.06);
}

function tone(destination, { type, from, to, start, length, gain }) {
  const oscillator = audioContext.createOscillator();
  const envelope = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + length + 0.05);
}

function playSample(urls, volume) {
  const slot = pool[cursor];
  if (!slot || masterVolume === 0) {
    return;
  }
  cursor = (cursor + 1) % pool.length;
  slot.src = randomItem(urls);
  slot.volume = volume * masterVolume;
  slot.play().catch(() => {
    // Browsers block sound until the first click on the page.
  });
}

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}
