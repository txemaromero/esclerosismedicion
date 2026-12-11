/** Hooks of the frontend's E2E fakes (development build only, D-056). */
declare global {
  interface Window {
    __EM_E2E__?: boolean;
    __emFakeSpeech?: {
      say(text: string, isFinal?: boolean): void;
      isListening(): boolean;
    };
    __emAudio?: { digits: number[]; beeps: number };
  }
}

export {};
