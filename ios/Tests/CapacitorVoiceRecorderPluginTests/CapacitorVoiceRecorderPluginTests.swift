import AVFoundation
import XCTest
@testable import CapacitorVoiceRecorderPlugin

class CapacitorVoiceRecorderTests: XCTestCase {
    func testUnknownLanguagesFallBackToEnglish() {
        let translations = Translations()
        XCTAssertEqual(translations.getTranslation("xx"), translations.getTranslation("en"))
        XCTAssertNotEqual(translations.getTranslation("de"), translations.getTranslation("en"))
    }

    func testAnalysesBuffersOfAnySize() {
        let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
        for frames: AVAudioFrameCount in [0, 4800, 8192, 16384] {
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 16384)!
            buffer.frameLength = frames
            XCTAssertEqual(FrequencyAnalyzer(8192).process(buffer: buffer).count, 4096)
        }
    }

    /// The expected values come from an AnalyserNode in Chrome; must match FrequencyAnalyserTest.java
    func testGivesTheValuesOfTheWeb() {
        let expected = [
            0: 0, 97: 0, 98: 159, 99: 210, 100: 224, 101: 210, 102: 159, 103: 0, 999: 146, 1000: 160, 1001: 146, 1500: 0,
            1999: 146, 2000: 176, 2001: 176, 2002: 146, 2999: 82, 3000: 96, 3001: 82, 4095: 0
        ]
        let analyzer = FrequencyAnalyzer(8192)
        XCTAssertEqual(analyzer.process(buffer: tones(0..<4096)).count, 4096)
        let frequencies = analyzer.process(buffer: tones(4096..<8192))
        for (bin, value) in expected {
            XCTAssertEqual(Double(frequencies[bin]), Double(value), accuracy: 1, "bin \(bin)")
        }
        XCTAssertEqual(FrequencyAnalyzer.level(of: tones(0..<8192)), -8.82, accuracy: 0.01)
        XCTAssertEqual(FrequencyAnalyzer.level(of: tones(0..<0)), -100)
    }

    private func tones(_ range: Range<Int>) -> AVAudioPCMBuffer {
        let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 1)!
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8192)!
        buffer.frameLength = AVAudioFrameCount(range.count)
        for (index, sample) in range.enumerated() {
            let t = 2 * Double.pi * Double(sample) / 8192
            let loud = 0.5 * sin(t * 100) + 0.05 * sin(t * 1000)
            let quiet = 0.005 * sin(t * 3000) + 0.1 * sin(t * 2000.5)
            buffer.floatChannelData![0][index] = Float(loud + quiet)
        }
        return buffer
    }
}
