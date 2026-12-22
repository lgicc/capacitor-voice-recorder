package com.lgicc.capacitor.voice_recorder.recording;

import org.jtransforms.fft.DoubleFFT_1D;

/**
 * Computes what the AnalyserNode of browsers does, so graphs look the same on every platform.
 * The constants must match FrequencyAnalyser.swift and web.ts.
 */
public class FrequencyAnalyser {

    private static final int FFT_SIZE = 8192;
    private static final double MIN_DB = -90;
    private static final double MAX_DB = -10;
    /** Silence is minus infinity, which JSON cannot carry */
    private static final double SILENCE_DB = -100;

    private final double[] window = blackmanWindow();
    private final DoubleFFT_1D fft = new DoubleFFT_1D(FFT_SIZE);
    /** The last samples, since a buffer may hold fewer than are analysed */
    private final double[] latest = new double[FFT_SIZE];

    /** The strength of FFT_SIZE / 2 frequencies from 0 Hz to half the sample rate, 0 to 255 each */
    public int[] toFrequencies(short[] buffer) {
        int added = Math.min(buffer.length, FFT_SIZE);
        System.arraycopy(latest, added, latest, 0, FFT_SIZE - added);
        for (int i = 0; i < added; i++) {
            latest[FFT_SIZE - added + i] = buffer[buffer.length - added + i] / 32768.0;
        }

        double[] data = new double[FFT_SIZE];
        for (int i = 0; i < FFT_SIZE; i++) {
            data[i] = latest[i] * window[i];
        }
        fft.realForward(data);
        // Holds the highest frequency, which has no place in the result
        data[1] = 0;

        int[] frequencies = new int[FFT_SIZE / 2];
        for (int i = 0; i < frequencies.length; i++) {
            double magnitude = Math.hypot(data[2 * i], data[2 * i + 1]) / FFT_SIZE;
            double scaled = (20 * Math.log10(magnitude) - MIN_DB) * 255 / (MAX_DB - MIN_DB);
            frequencies[i] = (int) Math.min(255, Math.max(0, scaled));
        }
        return frequencies;
    }

    /** The loudness (RMS) in dB, 0 is the loudest */
    public static double toLevel(short[] buffer) {
        double sum = 0;
        for (short sample : buffer) {
            double value = sample / 32768.0;
            sum += value * value;
        }
        return sum == 0 ? SILENCE_DB : Math.max(SILENCE_DB, 10 * Math.log10(sum / buffer.length));
    }

    private static double[] blackmanWindow() {
        double[] window = new double[FFT_SIZE];
        for (int i = 0; i < FFT_SIZE; i++) {
            double angle = 2 * Math.PI * i / FFT_SIZE;
            window[i] = 0.42 - 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle);
        }
        return window;
    }
}
