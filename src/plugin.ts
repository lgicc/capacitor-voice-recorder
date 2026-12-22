import { registerPlugin } from '@capacitor/core';

import type { CapacitorVoiceRecorderPlugin } from './definitions';

export const PLUGIN = 'CapacitorVoiceRecorder';

let plugin: CapacitorVoiceRecorderPlugin | undefined;

/** Capacitor registers a plugin only once. `web` is missing where only the native part is asked, never on the web */
export function pluginWith(web?: () => Promise<any>): CapacitorVoiceRecorderPlugin {
  return (plugin = plugin ?? registerPlugin<CapacitorVoiceRecorderPlugin>(PLUGIN, web ? { web } : undefined));
}
