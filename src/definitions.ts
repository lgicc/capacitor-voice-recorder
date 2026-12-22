import type { PluginListenerHandle } from '@capacitor/core';

export type RecordStatus = 'RECORDING' | 'PAUSED' | 'NOT_RECORDING';
export type CanRecordStatus = 'NOT_GRANTED' | 'DISABLED_BY_USER' | RecordingError.DEVICE_NOT_SUPPORTED | 'GRANTED';
export type RecordingData = {
  base64: string;
  msDuration: number;
  size: number;
}

export type FrequencyData = {
  /** 4096 bytes: the strength of the frequencies from 0 Hz to half the sample rate, 0 (-90 dB) to 255 (-10 dB) each */
  base64: string;
  /** The loudness (RMS) of about the last 100 ms in dB: 0 is the loudest, -100 silence */
  level: number;
}

export enum RecordingError {
  NOT_RECORDING = 'NOT_RECORDING',
  DEVICE_NOT_SUPPORTED = 'DEVICE_NOT_SUPPORTED',
  MISSING_MICROPHONE_PERMISSION = 'MISSING_MICROPHONE_PERMISSION',
  MICROPHONE_IN_USE = 'MICROPHONE_IN_USE',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}



export interface CapacitorVoiceRecorderPlugin {
  canRecord(): Promise<{ status: CanRecordStatus }>;
  /** `showQuickLink`: whether to offer the way to the settings when the permission is denied */
  requestPermission(options?: { showQuickLink?: boolean }): Promise<{ isGranted: boolean }>;
  startRecording(): Promise<void>;
  stopRecording(): Promise<RecordingData>;
  pauseRecording(): Promise<void>;
  resumeRecording(): Promise<void>;
  getCurrentStatus(): Promise<{
    status: RecordStatus;
  }>;

  addListener(eventName: 'frequencyData', listenerFunc: (data: FrequencyData) => void): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}
