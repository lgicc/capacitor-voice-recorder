import { pluginWith } from './plugin';

const CapacitorVoiceRecorder = pluginWith(() => import('./web').then((m) => new m.CapacitorVoiceRecorderWeb()));

export * from './definitions';
export { CapacitorVoiceRecorder };
