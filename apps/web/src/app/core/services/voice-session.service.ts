import { Injectable, signal } from '@angular/core';
import type { VoiceState } from '@vantage/shared';

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

/**
 * Manages client voice states, microphone permission recovery, Push-to-Talk vs Hands-Free mode,
 * and barge-in speech interruption. LiveKit WebRTC integration plugs in here for Stage 3.
 */
@Injectable({ providedIn: 'root' })
export class VoiceSessionService {
  public readonly voiceState = signal<VoiceState>('idle');
  public readonly mode = signal<'push_to_talk' | 'hands_free'>('push_to_talk');
  public readonly liveTranscript = signal<string>('');
  public readonly micError = signal<string | null>(null);

  private recognition: BrowserSpeechRecognition | null = null;

  public toggleMode(): void {
    this.mode.update((m) => (m === 'push_to_talk' ? 'hands_free' : 'push_to_talk'));
  }

  public startListening(onFinalTranscript: (transcript: string) => void): void {
    this.micError.set(null);
    this.stopSpeaking();

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      this.voiceState.set('error');
      this.micError.set(
        'Browser speech recognition is unavailable here. Use the text bar below or connect LiveKit WebRTC in Stage 3.',
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = 'en-US';
    rec.continuous = this.mode() === 'hands_free';
    rec.interimResults = true;

    rec.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i]?.[0]?.transcript ?? '';
      }
      this.liveTranscript.set(combined.trim());
    };

    rec.onerror = (event) => {
      this.voiceState.set('error');
      if (event.error === 'not-allowed') {
        this.micError.set(
          'Microphone permission blocked — allow microphone access in your browser bar or type below.',
        );
      } else {
        this.micError.set(`Voice capture error (${event.error}). You can edit or type your command below.`);
      }
    };

    rec.onend = () => {
      const captured = this.liveTranscript().trim();
      if (this.voiceState() === 'listening') {
        this.voiceState.set('idle');
        if (captured) {
          onFinalTranscript(captured);
        }
      }
    };

    this.recognition = rec;
    this.liveTranscript.set('');
    this.voiceState.set('listening');
    rec.start();
  }

  public stopListening(): void {
    this.recognition?.stop();
  }

  public speak(text: string): void {
    if (!text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    this.stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    utterance.onstart = () => this.voiceState.set('speaking');
    utterance.onend = () => this.voiceState.set('idle');
    utterance.onerror = () => this.voiceState.set('idle');
    window.speechSynthesis.speak(utterance);
  }

  public stopSpeaking(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.voiceState() === 'speaking') {
      this.voiceState.set('idle');
    }
  }
}
