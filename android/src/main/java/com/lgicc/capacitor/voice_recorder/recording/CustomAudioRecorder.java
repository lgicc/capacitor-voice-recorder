package com.lgicc.capacitor.voice_recorder.recording;


import static com.lgicc.capacitor.voice_recorder.PcmToWavConverter.convertPCMToWAV;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;

import com.lgicc.capacitor.voice_recorder.error_messages.ErrorMessage;

import java.io.ByteArrayOutputStream;
import java.util.function.Consumer;

public class CustomAudioRecorder {

    private final int SAMPLE_RATE = 44100; // Sample rate in Hz
    private final int CHANNEL_CONFIG = AudioFormat.CHANNEL_IN_MONO; // Mono channel
    private final int AUDIO_FORMAT = AudioFormat.ENCODING_PCM_16BIT; // 16-bit PCM format
    private final int BUFFER_SIZE = 8192;


    private volatile CurrentRecordingStatus status = CurrentRecordingStatus.NONE;
    private AudioRecord recorder;
    private Thread recordingThread;
    private Consumer<short[]> callback;
    private long startedRecordingAt = 0;

    private final ByteArrayOutputStream recording = new ByteArrayOutputStream();

    public int getSampleRate() {
        return this.SAMPLE_RATE;
    }

    public int getChannelConfig() {
        return this.CHANNEL_CONFIG;
    }

    public int getAudioFormat() {
        return this.AUDIO_FORMAT;
    }

    public CurrentRecordingStatus currentRecordingStatus() {
        return status;
    }

    @SuppressLint("MissingPermission")
    public synchronized void startRecording(Consumer<short[]> callback) throws Exception {
        if (status != CurrentRecordingStatus.NONE) {
            throw new RecorderException(ErrorMessage.MICROPHONE_IN_USE);
        }

        this.callback = callback;
        recording.reset();
        recorder = new AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
                .setAudioFormat(new AudioFormat.Builder()
                        .setEncoding(AUDIO_FORMAT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(CHANNEL_CONFIG)
                        .build())
                .setBufferSizeInBytes(Math.max(BUFFER_SIZE, AudioRecord.getMinBufferSize(SAMPLE_RATE, CHANNEL_CONFIG, AUDIO_FORMAT)))
                .build();

        try {
            record();
        } catch (Exception exp) {
            release();
            throw exp;
        }
        startedRecordingAt = System.currentTimeMillis();
    }

    public synchronized RecordingResult stopRecording() throws Exception {
        if (status == CurrentRecordingStatus.NONE) {
            throw new RecorderException(ErrorMessage.NOT_RECORDING);
        }

        if (status == CurrentRecordingStatus.RECORDING) {
            pauseRecording();
        }

        try {
            long durationMs = System.currentTimeMillis() - startedRecordingAt;
            byte[] wavData = convertPCMToWAV(recording.toByteArray(), SAMPLE_RATE, 1);
            return new RecordingResult(wavData, durationMs, recording.size());
        } finally {
            release();
        }
    }

    public synchronized void pauseRecording() throws Exception {
        if (status != CurrentRecordingStatus.RECORDING) {
            throw new RecorderException(ErrorMessage.NOT_RECORDING);
        }

        status = CurrentRecordingStatus.PAUSED;
        recorder.stop();
        // The thread may still write what it has read last
        recordingThread.join();
    }

    public synchronized void resumeRecording() throws Exception {
        if (status == CurrentRecordingStatus.RECORDING) {
            throw new RecorderException(ErrorMessage.MICROPHONE_IN_USE);
        }
        if (status == CurrentRecordingStatus.NONE) {
            throw new RecorderException(ErrorMessage.NOT_RECORDING);
        }

        record();
    }

    private void record() throws Exception {
        recorder.startRecording();
        // Android does not throw when another app holds the microphone
        if (recorder.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
            throw new RecorderException(ErrorMessage.MICROPHONE_IN_USE);
        }

        status = CurrentRecordingStatus.RECORDING;
        recordingThread = new Thread(this::readWhileRecording);
        recordingThread.start();
    }

    private void readWhileRecording() {
        byte[] buffer = new byte[BUFFER_SIZE];

        while (status == CurrentRecordingStatus.RECORDING) {
            int bytesRead = recorder.read(buffer, 0, buffer.length);
            if (bytesRead < 0) {
                return;
            }
            if (bytesRead == 0) {
                continue;
            }

            recording.write(buffer, 0, bytesRead);

            short[] shortBuffer = new short[bytesRead / 2];

            for (int i = 0; i < shortBuffer.length; i++) {
                shortBuffer[i] = (short) ((buffer[2 * i] & 0xFF) | (buffer[2 * i + 1] << 8));
            }

            callback.accept(shortBuffer);
        }
    }

    private void release() {
        status = CurrentRecordingStatus.NONE;
        recorder.release();
        recorder = null;
        recording.reset();
    }
}
