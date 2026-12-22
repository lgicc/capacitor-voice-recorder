package com.lgicc.capacitor.voice_recorder.recording;

/** Its message is one of the codes in ErrorMessage */
public class RecorderException extends Exception {
    public RecorderException(String code) {
        super(code);
    }
}
