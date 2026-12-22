package com.lgicc.capacitor.voice_recorder;

import android.Manifest;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.lgicc.capacitor.voice_recorder.error_messages.ErrorMessage;
import com.lgicc.capacitor.voice_recorder.recording.CustomAudioRecorder;
import com.lgicc.capacitor.voice_recorder.recording.FrequencyAnalyser;
import com.lgicc.capacitor.voice_recorder.recording.RecorderException;
import com.lgicc.capacitor.voice_recorder.recording.RecordingResult;

import java.util.Locale;

@CapacitorPlugin(
        name = "CapacitorVoiceRecorder",
        permissions = { @Permission(alias = CapacitorVoiceRecorderPlugin.RECORD_AUDIO_ALIAS, strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class CapacitorVoiceRecorderPlugin extends Plugin {
    static final String RECORD_AUDIO_ALIAS = "voice recording";

    private final CustomAudioRecorder recorder = new CustomAudioRecorder();
    private final FrequencyAnalyser analyser = new FrequencyAnalyser();

    @PermissionCallback
    private void recordAudioPermissionCallback(PluginCall call) {
        // Check if permission was granted after the request
        if (doesUserGaveAudioRecordingPermission()) {
            // If permission granted, start recording
            beginRecording(call);
        } else {
            // If permission denied, reject with an error message
            call.reject(ErrorMessage.MISSING_MICROPHONE_PERMISSION);
        }
    }

    @PermissionCallback
    private void requestAudioPermissionCallback(PluginCall call) {
        boolean isGranted = getPermissionState(RECORD_AUDIO_ALIAS) == PermissionState.GRANTED;
        if (!isGranted && Boolean.TRUE.equals(call.getBoolean("showQuickLink", true))) {
            showDeniedMicrophoneDialog();
        }
        call.resolve(new JSObject().put("isGranted", isGranted));
    }

    private void showDeniedMicrophoneDialog() {
        String language = Locale.getDefault().getLanguage();
        Translations.TranslationEntry translation = Translations.getTranslation(language);

        // Show a dialog explaining why the microphone is needed
        new AlertDialog.Builder(getContext())
                .setTitle(translation.title)
                .setMessage(translation.description)
                .setPositiveButton(translation.goToSettings, (dialog, which) -> {
                    // Redirect to app settings
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    Uri uri = Uri.fromParts("package", getContext().getPackageName(), null);
                    intent.setData(uri);
                    getContext().startActivity(intent);
                })
                .setNegativeButton(translation.decline, null)
                .show();
    }

    @PluginMethod()
    public void canRecord(PluginCall call) {
        JSObject obj = new JSObject();
        obj.put("status", "NOT_GRANTED");

        PermissionState permissionState = getPermissionState(CapacitorVoiceRecorderPlugin.RECORD_AUDIO_ALIAS);

        // 'NOT_GRANTED' | 'DISABLED_BY_USER' | RecordingError.DEVICE_NOT_SUPPORTED | 'GRANTED'
        if (AudioRecord.getMinBufferSize(this.recorder.getSampleRate(), this.recorder.getChannelConfig(), this.recorder.getAudioFormat()) == AudioRecord.ERROR_BAD_VALUE) {
            obj.put("status", ErrorMessage.DEVICE_NOT_SUPPORTED);
        }

        // check if permission request disabled by user
        if (permissionState.equals(PermissionState.DENIED)) {
            obj.put("status", "DISABLED_BY_USER");
        }

        // check if permission request disabled by user
        if (permissionState.equals(PermissionState.PROMPT)) {
            obj.put("status", "NOT_GRANTED");
        }

        // check if permission request disabled by user
        if (permissionState.equals(PermissionState.GRANTED)) {
            obj.put("status", "GRANTED");
        }

        call.resolve(obj);
    }

    @PluginMethod()
    public void requestPermission(PluginCall call) {
        if (getPermissionState(RECORD_AUDIO_ALIAS) == PermissionState.GRANTED) {
            call.resolve(new JSObject().put("isGranted", true));
        } else {
            requestPermissionForAlias(RECORD_AUDIO_ALIAS, call, "requestAudioPermissionCallback");
        }
    }

    @PluginMethod()
    public void startRecording(PluginCall call) {
        // Check if we have permission to record audio
        if (doesUserGaveAudioRecordingPermission()) {
            // If permission is granted, proceed to start recording
            beginRecording(call);
        } else {
            // If permission is not granted, request it
            requestPermissionForAlias(RECORD_AUDIO_ALIAS, call, "recordAudioPermissionCallback");
        }
    }

    @PluginMethod
    public void beginRecording(PluginCall call) {

        if (isMicrophoneOccupied()) {
            call.reject(ErrorMessage.MICROPHONE_IN_USE);
            return;
        }

        try {
            Log.d("VoiceRecorder", "Starting recording");

            recorder.startRecording((buffer) -> {

                //Log.d("VoiceRecorder", Arrays.toString(buffer));

                int[] currentFrequencies = analyser.toFrequencies(buffer);

                JSObject obj = new JSObject();
                obj.put("base64", Base64Encoder.encodeToBase64(currentFrequencies));
                notifyListeners("frequencyData", obj);
            });

            Log.d("VoiceRecorder", "Recording started");
            call.resolve();
        } catch (Exception exp) {
            reject(call, exp, ErrorMessage.DEVICE_NOT_SUPPORTED);
        }
    }

    @PluginMethod()
    public void pauseRecording(PluginCall call) {
        try {
            recorder.pauseRecording();
            call.resolve();
        } catch (Exception exp) {
            reject(call, exp, ErrorMessage.UNKNOWN_ERROR);
        }
    }

    @PluginMethod()
    public void resumeRecording(PluginCall call) {
        try {
            recorder.resumeRecording();
            call.resolve();
        } catch (Exception exp) {
            reject(call, exp, ErrorMessage.UNKNOWN_ERROR);
        }
    }

    @PluginMethod
    public void stopRecording(PluginCall call) {
        try {
            RecordingResult recording = recorder.stopRecording();
            call.resolve(recording.toJSObject());
        } catch (Exception exp) {
            reject(call, exp, ErrorMessage.UNKNOWN_ERROR);
        }
    }


    @PluginMethod
    public void getCurrentStatus(PluginCall call) {
        JSObject obj = new JSObject();
        String status = switch (recorder.currentRecordingStatus()) {
            case RECORDING -> "RECORDING";
            case PAUSED -> "PAUSED";
            case NONE -> "NOT_RECORDING";
        };

        obj.put("status", status);
        call.resolve(obj);
    }

    private boolean doesUserGaveAudioRecordingPermission() {
        if (AudioRecord.getMinBufferSize(this.recorder.getSampleRate(), this.recorder.getChannelConfig(), this.recorder.getAudioFormat()) != AudioRecord.ERROR_BAD_VALUE) {
            return getPermissionState(CapacitorVoiceRecorderPlugin.RECORD_AUDIO_ALIAS).equals(PermissionState.GRANTED);
        }

        return false;
    }

    private void reject(PluginCall call, Exception exp, String otherwise) {
        call.reject(exp instanceof RecorderException ? exp.getMessage() : otherwise, exp);
    }

    private boolean isMicrophoneOccupied() {
        AudioManager audioManager = (AudioManager) this.getContext().getSystemService(Context.AUDIO_SERVICE);
        return audioManager != null && audioManager.getMode() != AudioManager.MODE_NORMAL;
    }
}

