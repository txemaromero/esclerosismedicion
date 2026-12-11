import { InjectionToken } from '@angular/core';
import { isE2eMode } from './test-catalog';

/** Sounds used by the tests: PASAT digits and the CLNT-II "speak now" beep. */
export interface DigitAudio {
  /** Loads the digit recordings (falls back to speech synthesis). Safe to call repeatedly. */
  preload(): Promise<void>;
  playDigit(digit: number): void;
  beep(): void;
  stop(): void;
}

interface AudioManifest {
  files: Record<string, string>;
}

/**
 * Pre-recorded digits through Web Audio (precise timing, decoded before the countdown). If the
 * manifest or a file is missing, digits are spoken with `speechSynthesis` in es-ES.
 */
class BrowserDigitAudio implements DigitAudio {
  private context: AudioContext | null = null;
  private readonly buffers = new Map<number, AudioBuffer>();
  private readonly playing = new Set<AudioScheduledSourceNode>();
  private useSynthesis = false;
  private loading: Promise<void> | null = null;

  private audioContext(): AudioContext {
    this.context ??= new AudioContext();
    return this.context;
  }

  preload(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    const context = this.audioContext();
    await context.resume().catch(() => undefined);
    try {
      const response = await fetch('assets/audio/pasat/manifest.json');
      if (!response.ok) throw new Error('No audio manifest');
      const manifest = (await response.json()) as AudioManifest;
      for (let digit = 1; digit <= 9; digit++) {
        const file = manifest.files[String(digit)];
        if (!file) throw new Error(`No recording for ${digit}`);
        const data = await fetch(file).then((r) => {
          if (!r.ok) throw new Error(`Missing ${file}`);
          return r.arrayBuffer();
        });
        this.buffers.set(digit, await context.decodeAudioData(data));
      }
    } catch {
      this.buffers.clear();
      this.useSynthesis = true;
      // Load the voice list early; some browsers fill it asynchronously.
      window.speechSynthesis.getVoices();
    }
  }

  playDigit(digit: number): void {
    const buffer = this.buffers.get(digit);
    if (buffer && !this.useSynthesis) {
      const source = this.audioContext().createBufferSource();
      source.buffer = buffer;
      source.connect(this.audioContext().destination);
      this.track(source);
      source.start();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(String(digit));
    utterance.lang = 'es-ES';
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith('es'));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  beep(): void {
    const context = this.audioContext();
    void context.resume().catch(() => undefined);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.3, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18);
    oscillator.connect(gain).connect(context.destination);
    this.track(oscillator);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.2);
  }

  stop(): void {
    for (const source of this.playing) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
    }
    this.playing.clear();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  private track(source: AudioScheduledSourceNode): void {
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
  }
}

/** E2E fake: records what would have been played in `window.__emAudio`. */
class FakeDigitAudio implements DigitAudio {
  private readonly log = { digits: [] as number[], beeps: 0 };

  constructor() {
    (window as { __emAudio?: unknown }).__emAudio = this.log;
  }

  preload(): Promise<void> {
    return Promise.resolve();
  }

  playDigit(digit: number): void {
    this.log.digits.push(digit);
  }

  beep(): void {
    this.log.beeps++;
  }

  stop(): void {
    // Nothing is playing.
  }
}

export const DIGIT_AUDIO = new InjectionToken<DigitAudio>('DIGIT_AUDIO', {
  providedIn: 'root',
  factory: () => (isE2eMode() ? new FakeDigitAudio() : new BrowserDigitAudio()),
});
