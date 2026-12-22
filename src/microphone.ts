import { RecordingError } from './definitions';

/** Whether it starts without asking; browsers that do not tell count as asking */
export async function isMicrophoneAllowed(): Promise<boolean> {
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as any });
    return state === 'granted';
  } catch {
    return false;
  }
}

/** Fails with a `RecordingError` */
export async function openMicrophone(audio: MediaTrackConstraints | true): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw RecordingError.DEVICE_NOT_SUPPORTED;
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch (error) {
    switch ((error as DOMException).name) {
      case 'NotFoundError':
        throw RecordingError.DEVICE_NOT_SUPPORTED;
      case 'NotReadableError':
        throw RecordingError.MICROPHONE_IN_USE;
      default:
        throw RecordingError.MISSING_MICROPHONE_PERMISSION;
    }
  }
}

export function closeMicrophone(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
