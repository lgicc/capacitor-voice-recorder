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
}
