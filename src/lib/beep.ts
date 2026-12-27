/** Safari only has the vendor-prefixed constructor. */
function audioContextCtor(): typeof AudioContext | undefined {
  const safariWindow: Window & { webkitAudioContext?: typeof AudioContext } = window;
  return window.AudioContext ?? safariWindow.webkitAudioContext;
}

function beep(frequency: number, seconds: number): void {
  try {
    const Ctx = audioContextCtor();
    if (!Ctx) throw new Error("AudioContext not supported");
    const audio = new Ctx();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const end = audio.currentTime + seconds;

    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.3, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, end);
    oscillator.start(audio.currentTime);
    oscillator.stop(end);
  } catch (e) {
    // Sound is extra: a browser that blocks it must not stop the scan.
    console.warn("Could not play beep sound:", e);
  }
}

export const playSuccessBeep = () => beep(1200, 0.15);
export const playErrorBeep = () => beep(300, 0.3);
