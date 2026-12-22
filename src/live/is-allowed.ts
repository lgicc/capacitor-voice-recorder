import { Capacitor } from '@capacitor/core';

import { isMicrophoneAllowed } from '../microphone';
import { PLUGIN, pluginWith } from '../plugin';

/** The web view of an app calls the microphone not granted even when the app has the permission, the system knows */
export async function isAllowed(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable(PLUGIN)) {
    return isMicrophoneAllowed();
  }
  try {
    return (await pluginWith().canRecord()).status === 'GRANTED';
  } catch {
    return false;
  }
}
