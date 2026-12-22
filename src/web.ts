import { WebPlugin } from '@capacitor/core';
import type { IMediaRecorder} from 'extendable-media-recorder';
import {deregister, MediaRecorder, register} from 'extendable-media-recorder';
import {connect, disconnect} from 'extendable-media-recorder-wav-encoder';

import type {
  CanRecordStatus,
  CapacitorVoiceRecorderPlugin,
  FrequencyData,
  RecordingData,
  RecordStatus,
} from './definitions';
import { RecordingError } from './definitions';
import { toDecibels } from './level';
import { closeMicrophone, isMicrophoneAllowed, openMicrophone } from './microphone';

const INTERVAL_MS = 100;

export class CapacitorVoiceRecorderWeb extends WebPlugin implements CapacitorVoiceRecorderPlugin {
  private _mediaRecorder?: IMediaRecorder;
  private _mediaStream?: MediaStream;
  mimeType: string = 'audio/wav' as const;
  private _chunks: any[] = [];
  private _startedRecordingAt?: Date;
  private _encoder: any;
  private _audioContext?: AudioContext;

  constructor() {
    super();
  }

  public async canRecord(): Promise<{ status: CanRecordStatus }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(RecordingError.DEVICE_NOT_SUPPORTED);
    }

    return { status: (await isMicrophoneAllowed()) ? 'GRANTED' : 'NOT_GRANTED' };
  }

  public async requestPermission(): Promise<{ isGranted: boolean }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(RecordingError.DEVICE_NOT_SUPPORTED);
    }

    const hasPermission = await this.canRecord();

    if (hasPermission.status === 'GRANTED') {
      return { isGranted: true };
    }

    closeMicrophone(await openMicrophone(true));
    return { isGranted: true };
  }

  public async startRecording(): Promise<void> {
    if (this._mediaRecorder != null) {
      return Promise.reject(RecordingError.MICROPHONE_IN_USE);
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(RecordingError.DEVICE_NOT_SUPPORTED);
    }

    // Asks for the permission as the other platforms do; Safari reports it as not granted until then
    this._mediaStream = await openMicrophone(true);
    this._encoder = await connect();
    await register(this._encoder);

    this._mediaRecorder = new MediaRecorder(this._mediaStream, { mimeType: 'audio/wav' });

    this._mediaRecorder.onstart = () => {
      this._startedRecordingAt = new Date();
    };
    const audioContext = new AudioContext();
    this._audioContext = audioContext;
    const analyser = audioContext.createAnalyser();
    // Must match FrequencyAnalyser.java and FrequencyAnalyser.swift
    analyser.fftSize = 8192;
    analyser.minDecibels = -90;
    analyser.maxDecibels = -10;
    analyser.smoothingTimeConstant = 0;

    const source = audioContext.createMediaStreamSource(this._mediaStream);
    source.connect(analyser);

    this._mediaRecorder.ondataavailable = async (event: any) => {
      this._chunks.push(event.data);

      this.notifyListeners('frequencyData', this._analyse(analyser));
    };

    this._mediaRecorder.onerror = () => {
      if (!this._mediaRecorder) {
        return Promise.reject(RecordingError.NOT_RECORDING);
      }

      this._mediaRecorder.stop();
      this._prepareInstanceForNextOperation();

      this._startedRecordingAt = undefined;
      this._mediaStream = undefined;
      this._mediaRecorder = undefined;
      this._chunks = [];
      return Promise.reject(RecordingError.UNKNOWN_ERROR);
    };

    this._mediaRecorder.start(INTERVAL_MS);
  }

  public async stopRecording(): Promise<RecordingData> {
    if (!this._mediaRecorder) {
      return Promise.reject(RecordingError.NOT_RECORDING);
    }

    const mimeType = this.mimeType;

    if (mimeType == null) {
      return Promise.reject(RecordingError.DEVICE_NOT_SUPPORTED);
    }

    this._prepareInstanceForNextOperation();

    const blobVoiceRecording = new Blob(this._chunks, { type: mimeType });

    const recordingDuration = new Date().getTime() - this._startedRecordingAt!.getTime();

    this._startedRecordingAt = undefined;
    this._mediaStream = undefined;
    this._mediaRecorder = undefined;
    this._chunks = [];
    await deregister(this._encoder);
    await disconnect(this._encoder);
    this._encoder = undefined;

    return {
      base64: await this._blobToBase64(blobVoiceRecording),
      msDuration: recordingDuration,
      size: blobVoiceRecording.size,
    };
  }

  public async pauseRecording(): Promise<void> {
    if (!this._mediaRecorder) {
      return Promise.reject(RecordingError.NOT_RECORDING);
    }

    if (this._mediaRecorder.state === 'recording') {
      this._mediaRecorder.pause();
      return;
    }

    return Promise.reject(RecordingError.NOT_RECORDING);
  }

  public async resumeRecording(): Promise<void> {
    if (!this._mediaRecorder) {
      return Promise.reject(RecordingError.NOT_RECORDING);
    }

    if (this._mediaRecorder.state === 'paused') {
      this._mediaRecorder.resume();
      return;
    }

    return Promise.reject(RecordingError.NOT_RECORDING);
  }

  public async getCurrentStatus(): Promise<{ status: RecordStatus }> {
    if (!this._mediaRecorder) {
      return Promise.resolve({ status: 'NOT_RECORDING' });
    }

    if (this._mediaRecorder.state === 'recording') {
      return Promise.resolve({ status: 'RECORDING' });
    } else if (this._mediaRecorder.state === 'paused') {
      return Promise.resolve({ status: 'PAUSED' });
    } else {
      return Promise.resolve({ status: 'NOT_RECORDING' });
    }
  }

  private _analyse(analyser: AnalyserNode): FrequencyData {
    const frequencies = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(frequencies);

    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    const latest = samples.slice(-Math.round((analyser.context.sampleRate * INTERVAL_MS) / 1000));
    const power = latest.reduce((sum, sample) => sum + sample * sample, 0) / latest.length;

    return {
      base64: btoa(String.fromCharCode.apply(null, Array.from(frequencies))),
      level: toDecibels(power),
    };
  }

  private _prepareInstanceForNextOperation(): void {
    // Browsers allow only a few of them at a time
    void this._audioContext?.close();
    this._audioContext = undefined;

    if (this._mediaRecorder != null && this._mediaRecorder.state !== 'inactive') {
      try {
        this._mediaRecorder.stop();
        closeMicrophone(this._mediaStream!);
      } catch (error) {
        console.warn('While trying to stop a media recorder, an error was thrown', error);
      }
    }
  }

  private async _blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const base64Data = dataUrl.split(',')[1]; // Extract base64 part
        resolve(base64Data);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}
