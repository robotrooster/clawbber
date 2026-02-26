/**
 * Audio capture for Clawbber.
 * Records PCM from glasses mic, then transcribes via Whisper
 * and sends to OpenClaw.
 */

import type { EvenAppBridge, EvenHubEvent } from '@even/g2-lib';
import { getState, setState } from './state';
import { transcribe, isWhisperReady } from './whisper';
import { sendPrompt } from './provider';
import { clearResponse } from './pagination';

let bridge: EvenAppBridge | null = null;
let audioBuffer: Uint8Array[] = [];
let recordingStartTime = 0;
let durationTimer: ReturnType<typeof setInterval> | null = null;

export function initAudio(appBridge: EvenAppBridge): void {
  bridge = appBridge;
}

export function startRecording(): void {
  if (!bridge) return;

  audioBuffer = [];
  recordingStartTime = Date.now();
  clearResponse();

  setState({
    isRecording: true,
    recordingDuration: 0,
    hudMode: 'recording',
    statusMessage: '',
    lastError: null,
  });

  durationTimer = setInterval(() => {
    const duration = Math.floor((Date.now() - recordingStartTime) / 1000);
    setState({ recordingDuration: duration });
  }, 1000);

  try {
    bridge.audioControl(true);
  } catch {
    try {
      (bridge as any).callEvenApp('audioControl', { isOpen: true });
    } catch (e) {
      console.error('Failed to open microphone:', e);
      stopRecording();
    }
  }
}

export function stopRecording(): void {
  if (!bridge) return;

  const wasRecording = getState().isRecording;

  if (durationTimer) {
    clearInterval(durationTimer);
    durationTimer = null;
  }

  try {
    bridge.audioControl(false);
  } catch {
    try {
      (bridge as any).callEvenApp('audioControl', { isOpen: false });
    } catch {}
  }

  setState({ isRecording: false });

  if (wasRecording && audioBuffer.length > 0) {
    processRecording();
  } else if (wasRecording) {
    setState({ hudMode: 'idle', statusMessage: 'No audio captured' });
  }
}

async function processRecording(): Promise<void> {
  setState({ hudMode: 'thinking', statusMessage: 'Transcribing...' });

  // Concatenate all audio frames
  const totalLength = audioBuffer.reduce((sum, buf) => sum + buf.length, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const buf of audioBuffer) {
    combined.set(buf, offset);
    offset += buf.length;
  }
  audioBuffer = [];

  // Convert to base64
  let binary = '';
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  const base64 = btoa(binary);

  if (!isWhisperReady()) {
    setState({ hudMode: 'idle', lastError: 'OpenAI key not set' });
    return;
  }

  try {
    const text = await transcribe(base64);

    if (!text.trim()) {
      setState({ hudMode: 'idle', statusMessage: 'No speech detected' });
      return;
    }

    console.log('Transcribed:', text);
    setState({ hudMode: 'thinking', statusMessage: 'Thinking...' });

    const state = getState();
    await sendPrompt(text, state.currentAgent);

  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('Transcription failed:', msg);
    setState({ hudMode: 'idle', lastError: `Transcription: ${msg.substring(0, 60)}` });
  }
}

export function processAudioEvent(event: EvenHubEvent): void {
  if (!getState().isRecording) return;

  const pcm = event.audioEvent?.audioPcm ?? (event as any).jsonData?.audioPcm;
  if (!pcm) return;

  const bytes = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm);
  audioBuffer.push(bytes);
}
