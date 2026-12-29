// Soft welcome chime + cute, warm Web Speech API greeting
const GREETING_PHRASE = 'Welcome to LIFORA – Every Drop Matters!';

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 warm triad
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.11;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.06, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  } catch {
    // AudioContext blocked or unavailable
  }
}

function pickCuteVoice(voices) {
  if (!voices || !voices.length) return null;
  const preferredNames = [
    /Google US English/i,
    /Samantha/i,
    /Zira/i,
    /Aria/i,
    /Ava/i,
    /Jenny/i,
    /Karen/i,
    /Moira/i,
    /Tessa/i,
    /Veena/i,
    /Heera/i,
    /Female/i
  ];
  for (const rx of preferredNames) {
    const found = voices.find((v) => rx.test(v.name) && /en/i.test(v.lang));
    if (found) return found;
  }
  return voices.find((v) => /^en/i.test(v.lang)) || voices[0];
}

export function playWelcomeGreeting(phrase = GREETING_PHRASE) {
  if (localStorage.getItem('lifora_voice_muted') === '1') return false;
  playSoftChime();
  if (!('speechSynthesis' in window)) return false;

  const speakNow = () => {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(phrase);
      const voice = pickCuteVoice(window.speechSynthesis.getVoices());
      if (voice) utter.voice = voice;
      utter.lang = 'en-US';
      utter.pitch = 1.18; // Warm, friendly, cheerful tone
      utter.rate = 0.96;
      utter.volume = 0.95;
      setTimeout(() => {
        window.speechSynthesis.speak(utter);
      }, 260);
    } catch {
      // Ignore autoplay errors gracefully
    }
  };

  if (window.speechSynthesis.getVoices().length === 0) {
    window.speechSynthesis.addEventListener('voiceschanged', speakNow, { once: true });
    setTimeout(speakNow, 400);
  } else {
    speakNow();
  }
  return true;
}

export function isVoiceMuted() {
  return localStorage.getItem('lifora_voice_muted') === '1';
}

export function toggleVoiceMute() {
  const next = !isVoiceMuted();
  localStorage.setItem('lifora_voice_muted', next ? '1' : '0');
  if (next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  return next;
}
