import AudioToolbox
import Foundation
import os

/// Turns the viewer's Opus packets into 48 kHz mono samples.
final class MicrophoneDecoder {
    private var converter: AudioConverterRef?
    private var packetFrames = 0
    private var pcm = [Float](repeating: 0, count: 5760)

    deinit { reset() }

    func reset() {
        if let converter { AudioConverterDispose(converter) }
        converter = nil
        packetFrames = 0
    }

    /// Samples in an Opus packet at 48 kHz (RFC 6716 section 3.1), or nil if it is malformed.
    static func frameCount(_ packet: UnsafeRawBufferPointer) -> Int? {
        guard let toc = packet.first else { return nil }
        let config = Int(toc >> 3)
        let frame: Int
        switch config {
        case 0..<12: frame = [480, 960, 1920, 2880][config & 3]
        case 12..<16: frame = [480, 960][config & 1]
        default: frame = [120, 240, 480, 960][config & 3]
        }
        let count: Int
        switch toc & 3 {
        case 0: count = 1
        case 1, 2: count = 2
        default:
            guard packet.count > 1 else { return nil }
            count = Int(packet[1] & 0x3F)
        }
        return (1...5760).contains(frame * count) ? frame * count : nil
    }

    func decode(_ packet: UnsafeRawBufferPointer, _ body: (UnsafeBufferPointer<Float>) -> Void) {
        guard let frames = Self.frameCount(packet), let bytes = packet.baseAddress else { return }
        if frames != packetFrames || converter == nil {
            reset()
            converter = Self.makeConverter(packetFrames: frames)
            packetFrames = frames
        }
        guard let converter else { return }

        var input = Input(
            bytes: bytes,
            size: UInt32(packet.count),
            description: AudioStreamPacketDescription(
                mStartOffset: 0, mVariableFramesInPacket: UInt32(frames), mDataByteSize: UInt32(packet.count)
            )
        )
        var produced = UInt32(frames)
        let status = pcm.withUnsafeMutableBytes { output in
            var list = AudioBufferList(mNumberBuffers: 1, mBuffers: AudioBuffer(
                mNumberChannels: 1, mDataByteSize: UInt32(frames * MemoryLayout<Float>.size), mData: output.baseAddress
            ))
            return AudioConverterFillComplexBuffer(converter, Self.feed, &input, &produced, &list, nil)
        }
        guard status == noErr || status == Self.noMoreInput, produced > 0 else { return }
        pcm.withUnsafeBufferPointer { body(UnsafeBufferPointer(rebasing: $0[..<Int(produced)])) }
    }

    static func makeConverter(packetFrames: Int = 960) -> AudioConverterRef? {
        var opus = AudioStreamBasicDescription(
            mSampleRate: 48_000, mFormatID: kAudioFormatOpus, mFormatFlags: 0, mBytesPerPacket: 0,
            mFramesPerPacket: UInt32(packetFrames), mBytesPerFrame: 0, mChannelsPerFrame: 1, mBitsPerChannel: 0, mReserved: 0
        )
        var output = AudioStreamBasicDescription(
            mSampleRate: 48_000, mFormatID: kAudioFormatLinearPCM,
            mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked,
            mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 1, mBitsPerChannel: 32, mReserved: 0
        )
        var converter: AudioConverterRef?
        guard AudioConverterNew(&opus, &output, &converter) == noErr, let converter else { return nil }
        // Without this the decoder holds back its first samples and every packet comes out late.
        var prime = UInt32(kConverterPrimeMethod_None)
        AudioConverterSetProperty(converter, kAudioConverterPrimeMethod, UInt32(MemoryLayout<UInt32>.size), &prime)
        return converter
    }

    private struct Input {
        let bytes: UnsafeRawPointer
        let size: UInt32
        var description: AudioStreamPacketDescription
        var used = false
    }

    private static let noMoreInput: OSStatus = 0x6E6F_6D6F // 'nomo'
    private static let feed: AudioConverterComplexInputDataProc = { _, count, data, descriptions, context in
        guard let input = context?.assumingMemoryBound(to: Input.self), !input.pointee.used else {
            count.pointee = 0
            return MicrophoneDecoder.noMoreInput
        }
        input.pointee.used = true
        count.pointee = 1
        data.pointee.mBuffers.mNumberChannels = 1
        data.pointee.mBuffers.mDataByteSize = input.pointee.size
        data.pointee.mBuffers.mData = UnsafeMutableRawPointer(mutating: input.pointee.bytes)
        descriptions?.pointee = UnsafeMutableRawPointer(context!)
            .advanced(by: MemoryLayout<Input>.offset(of: \.description)!)
            .assumingMemoryBound(to: AudioStreamPacketDescription.self)
        return noErr
    }
}

/// Jitter buffer between the phone's sample clock and the output device's clock.
/// `read` runs on the audio thread: it never waits and never allocates.
final class MicrophoneBuffer: @unchecked Sendable {
    static let minimumDelay = 2_880
    static let maximumDelay = 9_600
    private static let capacity = 48_000
    private static let packet = 960
    private static let fade = 120

    private struct State {
        var end: Int64 = 0
        var nextTimestamp: UInt32?
        var position = 0.0
        var playing = false
        var ranDry = false
        var writtenAt: UInt64 = 0
        var delay = MicrophoneBuffer.minimumDelay
        var smoothFill = Double(MicrophoneBuffer.minimumDelay)
        var steadyFrames = 0
    }

    private let lock = OSAllocatedUnfairLock(initialState: State())
    private let samples = UnsafeMutablePointer<Float>.allocate(capacity: capacity)

    init() { samples.initialize(repeating: 0, count: Self.capacity) }
    deinit { samples.deallocate() }

    var delay: Int { lock.withLock { $0.delay } }

    func reset() {
        lock.withLock { $0 = State() }
    }

    /// False for audio that already arrived, such as a redundant copy.
    func needs(timestamp: UInt32) -> Bool {
        lock.withLock { state in
            guard let next = state.nextTimestamp else { return true }
            let ahead = Int32(bitPattern: timestamp &- next)
            return ahead >= 0 || ahead < -Int32(Self.capacity)
        }
    }

    func write(_ pcm: UnsafeBufferPointer<Float>, timestamp: UInt32, now: UInt64 = DispatchTime.now().uptimeNanoseconds) {
        lock.withLockUnchecked { state in
            let gap = state.nextTimestamp.map { Int(Int32(bitPattern: timestamp &- $0)) }
            if let gap, (0...Self.maximumDelay).contains(gap) {
                // A longer silence is the speaker pausing, not the network.
                if state.ranDry, now &- state.writtenAt < 500_000_000 {
                    state.delay = min(Self.maximumDelay, state.delay + Self.packet)
                }
                conceal(gap, &state)
            } else {
                state.playing = false
                state.position = Double(state.end)
            }
            state.ranDry = false
            state.writtenAt = now

            for (offset, sample) in pcm.enumerated() {
                let ramp = gap == 0 || offset >= Self.fade ? 1 : Float(offset) / Float(Self.fade)
                samples[slot(state.end + Int64(offset))] = sample * ramp
            }
            state.end += Int64(pcm.count)
            state.nextTimestamp = timestamp &+ UInt32(pcm.count)

            state.steadyFrames += pcm.count
            if state.steadyFrames >= 48_000 * 20 {
                state.steadyFrames = 0
                state.delay = max(Self.minimumDelay, state.delay - Self.packet / 2)
            }
        }
    }

    /// Fills `count` samples. Returns false when it wrote silence only.
    @discardableResult
    func read(into output: UnsafeMutablePointer<Float>, count: Int) -> Bool {
        let filled = lock.withLockIfAvailableUnchecked { state -> Bool in
            var fill = Double(state.end) - state.position
            if !state.playing {
                guard fill >= Double(state.delay) else { return false }
                state.position = Double(state.end) - Double(state.delay)
                state.smoothFill = Double(state.delay)
                fill = state.smoothFill
                state.playing = true
            } else if fill > Double(state.delay + 4_800) {
                // A stall ended and its packets came at once. Old speech is worth less than low delay.
                state.position = Double(state.end) - Double(state.delay)
                state.smoothFill = Double(state.delay)
                fill = state.smoothFill
            }

            state.smoothFill += (fill - state.smoothFill) * 0.02
            let drift = (state.smoothFill - Double(state.delay)) / 96_000
            let step = 1 + max(-0.005, min(0.005, drift))
            let playable = min(count, max(0, Int((fill - 1) / step)))
            for i in 0..<playable {
                let whole = Int64(state.position)
                let part = Float(state.position - Double(whole))
                let a = samples[slot(whole)], b = samples[slot(whole + 1)]
                output[i] = a + (b - a) * part
                state.position += step
            }
            if playable < count {
                let tail = min(playable, Self.fade)
                for i in 0..<tail { output[playable - 1 - i] *= Float(i) / Float(tail) }
                (output + playable).update(repeating: 0, count: count - playable)
                state.playing = false
                state.ranDry = true
                state.steadyFrames = 0
            }
            return playable > 0
        }
        if filled == true { return true }
        output.update(repeating: 0, count: count)
        return false
    }

    /// Covers lost audio with the last few milliseconds mirrored and faded out.
    private func conceal(_ gap: Int, _ state: inout State) {
        for offset in 0..<gap {
            let level = max(0, 1 - Float(offset + 1) / Float(Self.packet))
            let mirrored = state.end - 1 - Int64(offset)
            let sample = level > 0 && mirrored >= 0 ? samples[slot(mirrored)] * level : 0
            samples[slot(state.end + Int64(offset))] = sample
        }
        state.end += Int64(gap)
    }

    private func slot(_ frame: Int64) -> Int { Int(frame % Int64(Self.capacity)) }
}
