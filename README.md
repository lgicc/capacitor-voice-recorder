<p align="center">
  <img src="https://github.com/lgicc/capacitor-voice-recorder/blob/main/logo.png?raw=true" width="128" height="128" />
</p>
<h3 align="center">Capacitor Voice Recorder</h3>
<p align="center"><strong><code>@lgicc/capacitor-voice-recorder</code></strong></p>
<p align="center">Simple Voice Recording with capacitor and the capability of receiving frequency data to show cool graphs</p>

<p align="center">
  <img src="https://img.shields.io/maintenance/yes/9999" />
  <a href="https://www.npmjs.com/package/@lgicc/capacitor-voice-recorder"><img src="https://img.shields.io/npm/l/capacitor-voice-recorder" /></a>
<br>
  <a href="https://www.npmjs.com/package/@lgicc/capacitor-voice-recorder"><img src="https://img.shields.io/npm/dw/@lgicc/capacitor-voice-recorder" /></a>
  <a href="https://www.npmjs.com/package/@lgicc/capacitor-voice-recorder"><img src="https://img.shields.io/npm/v/@lgicc/capacitor-voice-recorder" /></a>
</p>



## Installation

```bash
npm i @lgicc/capacitor-voice-recorder
npx cap sync
```

## Configuration

### On Android

Android 7 or newer. With Capacitor 6 and 7 set this in `android/variables.gradle`:

```gradle
minSdkVersion = 24
```

### On iOS

You need to add this to your `Info.plist`:

```xml

<key>NSMicrophoneUsageDescription</key>
<string>This app uses the microphone to record audio.</string>
```
*bdw. if you wanna know how to localize this in Info.plist I asked myself the same. [This good old stack overflow](https://stackoverflow.com/a/25736915) was cool*

## Supported methods

| Name                                                    | Android | iOS | Web |
|:--------------------------------------------------------|:--------|:----|:----|
| [canRecord](#canRecord)                                 | ✅       | ✅   | ✅   |
| [requestPermission](#requestPermission)                 | ✅       | ✅   | ✅   |
| [startRecording](#startRecording)                       | ✅       | ✅   | ✅   |
| [stopRecording](#stopRecording)                         | ✅       | ✅   | ✅   |
| [pauseRecording](#pauseRecording)                       | ✅       | ✅   | ✅   |
| [resumeRecording](#resumeRecording)                     | ✅       | ✅   | ✅   |
| [getCurrentStatus](#getCurrentStatus)                   | ✅       | ✅   | ✅   |
| [addListener('frequencyData')](#how-to-draw-cool-graph) | ✅       | ✅   | ✅   |
| [LiveMicrophone](#live-microphone)                      | ✅       | ✅   | ✅   |

## Overview

The `@lgicc/capacitor-voice-recorder` plugin allows you to record audio on Android, iOS, and Web platforms.
With the addition of recieving a `frequencyData` stream with the loudness and the frequencies to show a visual graph of the audio.


## Functions

### canRecord

Check if the device/browser can record audio.

```typescript
(async () => {
  const { status } = await CapacitorVoiceRecorder.canRecord();
  console.log(status);
})();
```

| Return Value                          | Description                                                 |
|---------------------------------------|-------------------------------------------------------------|
| `{ status: 'NOT_GRANTED' }`           | The device/browser don't have the permission to record.     |
| `{ status: 'DISABLED_BY_USER' }`      | The permission to record in the device/browser got blocked. |
| `{ status: 'DEVICE_NOT_SUPPORTED' }`  | The device/browser is not supported to record.              |
| `{ status: 'GRANTED' }`               | The device/browser does have the permission to record.      |

### requestPermission

Request audio recording permission from the user.

```typescript
(async () => {
  const { isGranted } = await CapacitorVoiceRecorder.requestPermission();
  console.log(isGranted);
})();
```

***💡hint:*** On Android and iOS it opens a Alert to ask if there is no permission granted.  
If your hyped to deactivate it you can pass `{showQuickLink: false}` as param.

| Return Value                     | Description                                            |
|----------------------------------|--------------------------------------------------------|
| `{ isGranted: true }`            | Permission granted.                                    |
| `{ isGranted: false }`           | Permission denied (Android).                           |

| Error Code             | Description                                            |
|------------------------|--------------------------------------------------------|
| `DEVICE_NOT_SUPPORTED`          | The device/browser is not supported to record. |
| `MISSING_MICROPHONE_PERMISSION` | Permission denied (iOS and web).               |

### startRecording

Start the audio recording.

```typescript
(async () => {
    try {
        await CapacitorVoiceRecorder.startRecording();
    } catch (error) {
        console.log(error);
    }
})();
```

##### On Success:
Promise resolves

##### On Error:

| Error Code                      | Description                              |
|---------------------------------|------------------------------------------|
| `MISSING_MICROPHONE_PERMISSION` | Required permission is missing.          |
| `MICROPHONE_IN_USE`             | Microphone is already in use.            |
| `UNKNOWN_ERROR`                 | Unknown error occurred during recording. |

### stopRecording

Stops the audio recording and returns the recording data.

```typescript
(async () => {
  try {
    // retrieving audio data
    const result = await CapacitorVoiceRecorder.stopRecording();
    
    // parsing the data to a Uint8Array
    const data = new Uint8Array(atob(result.base64).split('').map(c => c.charCodeAt(0)));

    // now for example we can play the recorded audio
    const audioBlob = new Blob([data], { type: 'audio/wav' });
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);

    audio.play();
    audio.onended = () => {
      console.log('Audio has finished playing');
    };
    audio.onerror = (err) => {
      console.error('Error playing audio:', err);
    };
  } catch (error) {
    console.log(error);
  }
})();
```

| Return Value | Description                                    |
|--------------|------------------------------------------------|
| `base64`     | The recorded audio data in Base64 format.      |
| `msDuration` | The duration of the recording in milliseconds. |
| `size`       | The size of the recorded audio.                |

| Error Code        | Description                                          |
|-------------------|------------------------------------------------------|
| `NOT_RECORDING`   | No recording in progress.                            |
| `UNKNOWN_ERROR`   | Unknown error occurred while fetching the recording. |

### pauseRecording

Pause the ongoing audio recording.

```typescript
(async () => {
  try { 
    await CapacitorVoiceRecorder.pauseRecording();
  } catch (error) {
    console.log(error);
  }
})();
```
#### On Success:
Promise resolves

#### On Error:

| Error Code      | Description                                          |
|-----------------|------------------------------------------------------|
| `NOT_RECORDING` | No recording in progress.                            |
| `UNKNOWN_ERROR` | Unknown error occurred while fetching the recording. |

### resumeRecording

Resumes a paused audio recording.

```typescript
(async () => {
  try {
    await CapacitorVoiceRecorder.resumeRecording();
  } catch (error) {
    console.log(error);
  }
})();
```

#### On Success:
Promise resolves

#### On Error:

| Error Code          | Description                                          |
|---------------------|------------------------------------------------------|
| `MICROPHONE_IN_USE` | The recording is not paused.                         |
| `NOT_RECORDING`     | No recording in progress.                            |
| `UNKNOWN_ERROR`     | Unknown error occurred while fetching the recording. |

#### getCurrentStatus

Retrieves the current status of the recorder.

```typescript
(async () => {
  const { status } = await CapacitorVoiceRecorder.getCurrentStatus();
  console.log(status);
})();
```

| Status Code     | Description           |
|-----------------|-----------------------|
| `NOT_RECORDING` | Not recording.        |
| `RECORDING`     | Currently recording.  |
| `PAUSED`        | Recording is paused.  |

## Live microphone
`LiveMicrophone` gives you the audio while someone speaks, e.g. to stream it to a speech recognition.
It is the same code on each platform (it runs in the web view) and does not record: for a file use `startRecording`.

```typescript
import { LiveMicrophone } from '@lgicc/capacitor-voice-recorder/live';

const microphone = new LiveMicrophone({ sampleRate: 16000, frameMs: 100, levelMs: 20 }); // the defaults
const off = new AbortController();

await microphone.open({
  frame: (pcm, level) => socket.send(pcm), // ArrayBuffer, 16-bit PCM, one channel
  level: (level) => drawBar(level),        // dB as in the graph below, every 20 ms
  lost: () => console.log('taken away, e.g. by a call'),
}, off.signal);

off.abort(); // turns it off, also while it still starts
```

- `open` asks for the permission when needed. It fails with the same error codes as `startRecording`, or with an `AbortError` when it was turned off before it heard.
- `warmUp()` gets the sound ready while the microphone stays off, so the next `open` hears at once. Call it within a click or key press.
- `isAllowed()` tells whether it starts without asking.
- `release()` lets go of the sound that is kept ready for the next `open`.
- With a Content Security Policy allow `blob:` in `script-src` and `worker-src`.

## How-to draw cool graph
If you want to draw cool graph you can use the addListener method. About ten times a second you get:

| Field    | Description                                                                                                  |
|----------|--------------------------------------------------------------------------------------------------------------|
| `level`  | The loudness in dB: `0` is the loudest, `-100` silence. A voice is mostly between `-50` and `-15`.             |
| `base64` | 4096 bytes: the strength of the frequencies from 0 Hz to half the sample rate, `0` (-90 dB) to `255` (-10 dB). |

Both are computed the same way on each platform, only the microphones differ. For bars that follow the voice `level` is all you need.  
As how to draw is not the scope of this project, but your anyway want to know how to draw cool graphs, feel free to contact me.
```typescript
(async () => {
  CapacitorVoiceRecorder.addListener('frequencyData', ({level, base64}) => {
    // 0 to 1, move your bar smoothly towards it
    const height = Math.min(1, Math.max(0, (level + 50) / 35));
    const frequencyData = new Uint8Array(atob(base64).split('').map(c => c.charCodeAt(0)));
    // frequencyData is a array of numbers between 0 and 255
    console.log(frequencyData);
  });
})();
```

### Coming from version 6
The values in `base64` are now the same on each platform, computed like the `AnalyserNode` of browsers.
Everything else works as before.

| Platform | Before                                                                 |
|----------|------------------------------------------------------------------------|
| Android  | 2048 bytes, the loudest frequency was always `255`                     |
| iOS      | another scale, the lowest 128 frequencies were always `0`              |
| Web      | 8192 bytes, the second half was always `0`, so averages are now double |

## Format and MIME-type

The plugin will return the recording in `audio/wav` format.
As this plugin focuses on the recording aspect, it does not provide any conversion between formats.

## Compatibility
| Plugin Version | Capacitor Version | Branch |
|----------------|-------------------|--------|
| 7.*            | 6, 7, 8, 9        | main   |

## License

This project is licensed under the MIT License - see the [LICENSE](./LICENSE) file for details.
