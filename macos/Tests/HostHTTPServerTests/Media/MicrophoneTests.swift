import Foundation
import XCTest
@testable import TailRemote

final class MicrophoneTests: XCTestCase {
    private func tone(_ start: Int, _ count: Int = 960) -> [Float] {
        (start..<start + count).map { Float(sin(2 * .pi * 440 * Double($0) / 48_000) * 0.5) }
    }

    private func write(_ buffer: MicrophoneBuffer, _ frame: Int, at now: UInt64? = nil) {
        tone(frame).withUnsafeBufferPointer {
            buffer.write($0, timestamp: UInt32(truncatingIfNeeded: frame), now: now ?? UInt64(frame) * 1_000_000 / 48)
        }
    }

    private func read(_ buffer: MicrophoneBuffer, _ count: Int = 480) -> [Float] {
        var out = [Float](repeating: .nan, count: count)
        out.withUnsafeMutableBufferPointer { _ = buffer.read(into: $0.baseAddress!, count: count) }
        return out
    }

    private func level(_ samples: [Float]) -> Float {
        (samples.reduce(0) { $0 + $1 * $1 } / Float(samples.count)).squareRoot()
    }

    private func largestStep(_ samples: [Float]) -> Float {
        zip(samples, samples.dropFirst()).map { abs($1 - $0) }.max() ?? 0
    }

    func testPacketLengths() {
        func frames(_ bytes: [UInt8]) -> Int? { bytes.withUnsafeBytes { MicrophoneDecoder.frameCount($0) } }
        XCTAssertEqual(frames([0x78]), 960)
        XCTAssertEqual(frames([0xF8]), 960)
        XCTAssertEqual(frames([0x18]), 2880)
        XCTAssertEqual(frames([0xF9]), 1920)
        XCTAssertEqual(frames([0xFB, 3]), 2880)
        XCTAssertNil(frames([]))
        XCTAssertNil(frames([0xFB]))
        XCTAssertNil(frames([0xFB, 0]))
        XCTAssertNil(frames([0x1B, 63]))
    }

    func testDecodesVoiceInOrderAndSkipsRedundantCopies() throws {
        let encoder = try XCTUnwrap(AudioToolboxOpusEncoder())
        let decoder = MicrophoneDecoder()
        let buffer = MicrophoneBuffer()
        var heard: [Float] = []
        var previous: (Data, UInt32)?
        for index in 0..<100 {
            let pcm = tone(index * 960).flatMap { [Int16($0 * 32_767), Int16($0 * 32_767)] }
            pcm.withUnsafeBufferPointer { samples in
                encoder.pushPCM(samples, rtpTimestamp: UInt32(index * 960)) { bytes, count, timestamp in
                    let packet = (Data(bytes: bytes, count: count), timestamp)
                    // Every tenth packet is lost and comes back inside the next one.
                    if index % 10 != 5 {
                        for (data, time) in [previous, packet].compactMap({ $0 }) where buffer.needs(timestamp: time) {
                            data.withUnsafeBytes { raw in decoder.decode(raw) { buffer.write($0, timestamp: time) } }
                        }
                    }
                    previous = packet
                }
            }
            heard += read(buffer) + read(buffer)
        }
        let voice = Array(heard[24_000..<90_000])
        XCTAssertEqual(level(voice), 0.354, accuracy: 0.03)
        XCTAssertLessThan(largestStep(voice), 0.06)
        let crossings = zip(voice, voice.dropFirst()).filter { $0 < 0 && $1 >= 0 }.count
        XCTAssertEqual(Double(crossings) * 48_000 / Double(voice.count), 440, accuracy: 4)
    }

    func testMalformedPacketsAreHarmless() {
        let decoder = MicrophoneDecoder()
        var random = SystemRandomNumberGenerator()
        for size in 0..<400 {
            let junk = (0..<size).map { _ in UInt8.random(in: 0...255, using: &random) }
            junk.withUnsafeBytes { raw in decoder.decode(raw) { XCTAssertLessThanOrEqual($0.count, 5760) } }
        }
    }

    func testStartsAfterTheDelayAndStaysClose() {
        let buffer = MicrophoneBuffer()
        write(buffer, 0)
        write(buffer, 960)
        XCTAssertEqual(level(read(buffer)), 0)
        write(buffer, 1920)
        XCTAssertGreaterThan(level(read(buffer)), 0.2)
    }

    func testClockDriftNeverRunsDry() {
        for skew in [0.998, 1.002] {
            let buffer = MicrophoneBuffer()
            var owed = 0.0
            for index in 0..<6_000 {
                write(buffer, index * 960)
                owed += 960 * skew
                while owed >= 480 {
                    owed -= 480
                    let samples = read(buffer)
                    if index > 10 {
                        XCTAssertLessThan(largestStep(samples), 0.05, "skew \(skew) packet \(index)")
                        XCTAssertGreaterThan(level(samples), 0.2, "skew \(skew) packet \(index)")
                    }
                }
            }
            XCTAssertEqual(buffer.delay, MicrophoneBuffer.minimumDelay)
        }
    }

    func testStallDropsOldSpeechAndRaisesTheDelay() {
        let buffer = MicrophoneBuffer()
        for index in 0..<20 { write(buffer, index * 960); _ = read(buffer, 960) }
        for _ in 0..<10 { _ = read(buffer, 960) }
        let resumed = UInt64(19 * 20 + 200) * 1_000_000
        for index in 20..<30 { write(buffer, index * 960, at: resumed) }
        XCTAssertEqual(buffer.delay, MicrophoneBuffer.minimumDelay + 960)
        let samples = read(buffer, 960)
        XCTAssertGreaterThan(level(samples), 0.2)
        var left = 0
        while level(read(buffer, 480)) > 0, left < 100 { left += 1 }
        XCTAssertLessThanOrEqual(left, 7)
    }

    func testPauseInSpeechKeepsTheDelay() {
        let buffer = MicrophoneBuffer()
        for index in 0..<20 { write(buffer, index * 960); _ = read(buffer, 960) }
        for _ in 0..<10 { _ = read(buffer, 960) }
        write(buffer, 20 * 960, at: 10_000_000_000)
        XCTAssertEqual(buffer.delay, MicrophoneBuffer.minimumDelay)
    }

    func testTimestampWrapAndRestart() {
        let buffer = MicrophoneBuffer()
        let samples = tone(0)
        func put(_ timestamp: UInt32) { samples.withUnsafeBufferPointer { buffer.write($0, timestamp: timestamp) } }
        put(UInt32.max - 959)
        XCTAssertTrue(buffer.needs(timestamp: 0))
        XCTAssertFalse(buffer.needs(timestamp: UInt32.max - 959))
        put(0)
        put(960)
        XCTAssertGreaterThan(level(read(buffer)), 0.2)
        XCTAssertTrue(buffer.needs(timestamp: 3_000_000_000))
        put(3_000_000_000)
        XCTAssertEqual(level(read(buffer)), 0)
    }

    func testMissingDriver() {
        let output = MicrophoneOutput(deviceUID: "tailremote-test-no-such-device")
        XCTAssertEqual(output.status, .needsDriver)
        let session = UUID()
        [UInt8(0xF8), 0xFF, 0xFE].withUnsafeBytes { bytes in
            for index in 0..<100 { output.receive(bytes, timestamp: UInt32(index * 960), from: session) }
        }
        output.release(session)
    }
}
