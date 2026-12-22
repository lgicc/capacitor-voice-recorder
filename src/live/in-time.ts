import { RecordingError } from '../definitions';

/** A browser whose sound device hangs neither answers nor fails. What still comes later goes to `late` */
export function inTime<T>(step: Promise<T>, ms: number, name: string, late?: (value: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let isLate = false;
    const deadline = setTimeout(() => {
      isLate = true;
      console.warn(`LiveMicrophone: no answer to ${name}`);
      reject(RecordingError.UNKNOWN_ERROR);
    }, ms);
    step.then(
      (value) => {
        clearTimeout(deadline);
        if (isLate) {
          late?.(value);
        } else {
          resolve(value);
        }
      },
      (error) => {
        clearTimeout(deadline);
        reject(error);
      },
    );
  });
}
