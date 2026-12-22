import Accelerate
import AVFAudio

/// Computes what the AnalyserNode of browsers does, so graphs look the same on every platform.
/// The constants must match FrequencyAnalyser.java and web.ts.
class FrequencyAnalyzer {
    private let fftSize: Int
    private var fftSetup: FFTSetup?
    private var real: UnsafeMutablePointer<Float>
    private var imaginary: UnsafeMutablePointer<Float>
    private var window: [Float]
    /// The last samples, since a buffer may hold fewer than are analysed
    private var latest: [Float]

    private let minDB: Float = -90
    private let maxDB: Float = -10
    /// Silence is minus infinity, which JSON cannot carry
    private static let silenceDB: Double = -100

    init(_ frameSize: Int) {
        fftSize = frameSize

        real = UnsafeMutablePointer<Float>.allocate(capacity: fftSize / 2)
        imaginary = UnsafeMutablePointer<Float>.allocate(capacity: fftSize / 2)

        window = [Float](repeating: 0.0, count: fftSize)
        latest = [Float](repeating: 0.0, count: fftSize)
        fftSetup = vDSP_create_fftsetup(vDSP_Length(log2(Float(fftSize))), FFTRadix(kFFTRadix2))
        vDSP_blkman_window(&window, vDSP_Length(fftSize), 0)
    }

    /// The loudness (RMS) in dB, 0 is the loudest
    static func level(of buffer: AVAudioPCMBuffer) -> Double {
        guard let samples = buffer.floatChannelData?.pointee, buffer.frameLength > 0 else { return silenceDB }
        var rms: Float = 0.0
        vDSP_rmsqv(samples, 1, &rms, vDSP_Length(buffer.frameLength))
        return rms > 0 ? max(silenceDB, 20 * log10(Double(rms))) : silenceDB
    }

    /// The strength of fftSize / 2 frequencies from 0 Hz to half the sample rate, 0 to 255 each
    func process(buffer: AVAudioPCMBuffer) -> [UInt8] {
        // The size asked for is only a wish: iOS may deliver fewer or more frames
        if let samples = buffer.floatChannelData?.pointee {
            let frames = Int(buffer.frameLength)
            let added = min(frames, fftSize)
            latest.removeFirst(added)
            latest.append(contentsOf: UnsafeBufferPointer(start: samples + (frames - added), count: added))
        }

        var complexBuffer = DSPSplitComplex(realp: real, imagp: imaginary)
        var windowedData = [Float](repeating: 0.0, count: fftSize)
        vDSP_vmul(latest, 1, window, 1, &windowedData, 1, vDSP_Length(fftSize))

        windowedData.withUnsafeBufferPointer { pointer in
            pointer.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: fftSize / 2) { typeConvertedTransferBuffer in
                vDSP_ctoz(typeConvertedTransferBuffer, 2, &complexBuffer, 1, vDSP_Length(fftSize / 2))
            }
        }

        vDSP_fft_zrip(fftSetup!, &complexBuffer, 1, vDSP_Length(log2(Float(fftSize))), FFTDirection(FFT_FORWARD))

        // Holds the highest frequency, which has no place in the result
        imaginary[0] = 0

        let halfSize = fftSize / 2
        var magnitudes = [Float](repeating: 0.0, count: halfSize)
        vDSP_zvabs(&complexBuffer, 1, &magnitudes, 1, vDSP_Length(halfSize))

        // vDSP answers with twice the values of the usual definition
        let scale: Float = 1.0 / Float(2 * fftSize)
        return magnitudes.map { magnitude in
            let scaled = (20 * log10(magnitude * scale) - minDB) * 255 / (maxDB - minDB)
            return UInt8(min(255, max(0, scaled)))
        }
    }

    deinit {
        real.deallocate()
        imaginary.deallocate()
        if let fftSetup = fftSetup {
            vDSP_destroy_fftsetup(fftSetup)
        }
    }
}
