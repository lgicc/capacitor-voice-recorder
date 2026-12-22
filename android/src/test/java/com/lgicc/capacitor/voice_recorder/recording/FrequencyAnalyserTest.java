package com.lgicc.capacitor.voice_recorder.recording;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import org.junit.Test;

/** The expected values come from an AnalyserNode in Chrome; must match the tests for iOS */
public class FrequencyAnalyserTest {

    private static final int FFT_SIZE = 8192;
    private static final int[] BINS = { 0, 97, 98, 99, 100, 101, 102, 103, 999, 1000, 1001, 1500, 1999, 2000, 2001, 2002, 2999, 3000, 3001, 4095 };
    private static final int[] EXPECTED = { 0, 0, 159, 210, 224, 210, 159, 0, 146, 160, 146, 0, 146, 176, 176, 146, 82, 96, 82, 0 };

    private static short[] tones() {
        short[] samples = new short[FFT_SIZE];
        for (int i = 0; i < FFT_SIZE; i++) {
            double t = (2 * Math.PI * i) / FFT_SIZE;
            samples[i] = (short) Math.round(
                32768 * (0.5 * Math.sin(t * 100) + 0.05 * Math.sin(t * 1000) + 0.005 * Math.sin(t * 3000) + 0.1 * Math.sin(t * 2000.5))
            );
        }
        return samples;
    }

    private static void assertExpected(int[] frequencies) {
        assertEquals(FFT_SIZE / 2, frequencies.length);
        for (int i = 0; i < BINS.length; i++) {
            assertEquals("bin " + BINS[i], EXPECTED[i], frequencies[BINS[i]], 1);
        }
    }

    @Test
    public void givesTheFrequenciesOfTheWeb() {
        assertExpected(new FrequencyAnalyser().toFrequencies(tones()));
    }

    @Test
    public void givesTheSameForBuffersOfAnySize() {
        short[] tones = tones();
        FrequencyAnalyser analyser = new FrequencyAnalyser();
        int[] frequencies = analyser.toFrequencies(new short[0]);
        for (int from = 0; from < FFT_SIZE; from += 4096) {
            frequencies = analyser.toFrequencies(Arrays.copyOfRange(tones, from, from + 4096));
        }
        assertExpected(frequencies);

        short[] longer = new short[FFT_SIZE + 1000];
        System.arraycopy(tones, 0, longer, 1000, FFT_SIZE);
        assertExpected(new FrequencyAnalyser().toFrequencies(longer));
    }

    @Test
    public void givesNothingInSilence() {
        assertArrayEquals(new int[FFT_SIZE / 2], new FrequencyAnalyser().toFrequencies(new short[FFT_SIZE]));
        assertEquals(-100, FrequencyAnalyser.toLevel(new short[FFT_SIZE]), 0);
        assertEquals(-100, FrequencyAnalyser.toLevel(new short[0]), 0);
    }

    @Test
    public void givesTheLoudnessInDecibels() {
        assertEquals(-8.82, FrequencyAnalyser.toLevel(tones()), 0.01);
    }
}
