import AudioToolbox
import CoreAudio
import Foundation
import os

/// Plays the viewer's voice into the BlackHole loopback device, which other apps then hear as a microphone.
/// Audio only ever lives in the short jitter buffer.
final class MicrophoneOutput: @unchecked Sendable {
    enum Status: String {
        case unsupported, needsDriver, ready
    }

    static let shared = MicrophoneOutput()

    private static let deviceUID = "BlackHole2ch_UID"
    private static let maxQueuedPackets = 25
    private static let senderTimeoutNs: UInt64 = 1_000_000_000
    private static let idleStopNs: UInt64 = 3_000_000_000
    private static let retryNs: UInt64 = 1_000_000_000
    private static let logger = Logger(subsystem: "com.reddawn.tailremote", category: "Microphone")
    private static let canDecode: Bool = {
        guard let converter = MicrophoneDecoder.makeConverter() else { return false }
        AudioConverterDispose(converter)
        return true
    }()

    private let deviceUID: String
    private let queue = DispatchQueue(label: "tailremote.microphone", qos: .userInteractive)
    private let queued = OSAllocatedUnfairLock(initialState: 0)
    private let decoder = MicrophoneDecoder()
    private let buffer = MicrophoneBuffer()

    private var sender: UUID?
    private var heardAt: UInt64 = 0
    private var startedAt: UInt64 = 0
    private var player: Player?
    private var timer: DispatchSourceTimer?
    private var watching = false
    private var lastStatus: Status?
    private var onStatus: (@Sendable (Status) -> Void)?

    init(deviceUID: String = MicrophoneOutput.deviceUID) {
        self.deviceUID = deviceUID
    }

    var status: Status {
        guard Self.canDecode else { return .unsupported }
        return Self.device(uid: deviceUID) == nil ? .needsDriver : .ready
    }

    /// Calls back whenever the driver appears or goes away.
    func watchStatus(_ handler: @escaping @Sendable (Status) -> Void) {
        queue.async { [self] in
            onStatus = handler
            lastStatus = status
            guard !watching else { return }
            watching = true
            for selector in [kAudioHardwarePropertyDevices, kAudioHardwarePropertyServiceRestarted] {
                var address = Self.address(selector)
                AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &address, queue) { [weak self] _, _ in
                    self?.devicesChanged()
                }
            }
        }
    }

    /// Takes one Opus packet from the session's network thread. One session speaks at a time.
    func receive(_ bytes: UnsafeRawBufferPointer, timestamp: UInt32, from session: UUID) {
        let accepted = queued.withLock { count in
            guard count < Self.maxQueuedPackets else { return false }
            count += 1
            return true
        }
        guard accepted else { return }
        let packet = Data(bytes)
        queue.async { [self] in
            defer { queued.withLock { $0 -= 1 } }
            play(packet, timestamp: timestamp, from: session)
        }
    }

    func release(_ session: UUID) {
        queue.async { [self] in
            if sender == session { stop() }
        }
    }

    private func play(_ packet: Data, timestamp: UInt32, from session: UUID) {
        let now = DispatchTime.now().uptimeNanoseconds
        if sender != session {
            guard sender == nil || now &- heardAt > Self.senderTimeoutNs else { return }
            sender = session
            decoder.reset()
            buffer.reset()
        }
        heardAt = now
        startTimer()
        guard startPlayer(now), buffer.needs(timestamp: timestamp) else { return }
        packet.withUnsafeBytes { bytes in
            decoder.decode(bytes) { buffer.write($0, timestamp: timestamp) }
        }
    }

    private func startPlayer(_ now: UInt64) -> Bool {
        if player != nil { return true }
        guard startedAt == 0 || now &- startedAt > Self.retryNs else { return false }
        startedAt = now
        guard let device = Self.device(uid: deviceUID) else { return false }
        buffer.reset()
        do {
            player = try Player(device: device, buffer: buffer)
        } catch {
            Self.logger.error("Microphone output failed: \(error.localizedDescription, privacy: .public)")
        }
        return player != nil
    }

    private func stop() {
        timer?.cancel()
        timer = nil
        player = nil
        sender = nil
        startedAt = 0
        decoder.reset()
        buffer.reset()
    }

    private func startTimer() {
        guard timer == nil else { return }
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + 1, repeating: 1)
        timer.setEventHandler { [weak self] in self?.check() }
        timer.resume()
        self.timer = timer
    }

    /// Covers what CoreAudio does not always announce: a stalled device, a changed sample rate, a restarted audio service.
    private func check() {
        let now = DispatchTime.now().uptimeNanoseconds
        if now &- heardAt > Self.idleStopNs { return stop() }
        if let player, now &- startedAt > Self.retryNs,
!player.isHealthy || player.device != Self.device(uid: deviceUID) { self.player = nil }
    }

    private func devicesChanged() {
        if let player, player.device != Self.device(uid: deviceUID) { self.player = nil }
        startedAt = 0
        let status = status
        guard status != lastStatus else { return }
        lastStatus = status
        onStatus?(status)
    }

    private static func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }

    private static func device(uid: String) -> AudioDeviceID? {
        var address = address(kAudioHardwarePropertyTranslateUIDToDevice)
        var uid = uid as CFString
        var device = AudioDeviceID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        let status = withUnsafePointer(to: &uid) {
            AudioObjectGetPropertyData(
                AudioObjectID(kAudioObjectSystemObject), &address, UInt32(MemoryLayout<CFString>.size), $0, &size, &device
            )
        }
        return status == noErr && device != kAudioObjectUnknown ? device : nil
    }

    fileprivate static func sampleRate(_ device: AudioDeviceID) -> Double {
        var address = address(kAudioDevicePropertyNominalSampleRate)
        var rate = 0.0
        var size = UInt32(MemoryLayout<Double>.size)
        AudioObjectGetPropertyData(device, &address, 0, nil, &size, &rate)
        return rate
    }
}

/// A CoreAudio output unit bound to one device. The system's default devices are never touched.
private final class Player {
    let device: AudioDeviceID
    private let sampleRate: Double
    private let source: Source
    private var unit: AudioUnit?
    private var lastRenders = 0

    /// What the audio thread touches.
    private final class Source {
        let buffer: MicrophoneBuffer
        let renders = OSAllocatedUnfairLock(initialState: 0)
        init(_ buffer: MicrophoneBuffer) { self.buffer = buffer }
    }

    init(device: AudioDeviceID, buffer: MicrophoneBuffer) throws {
        self.device = device
        sampleRate = MicrophoneOutput.sampleRate(device)
        source = Source(buffer)

        var description = AudioComponentDescription(
            componentType: kAudioUnitType_Output, componentSubType: kAudioUnitSubType_HALOutput,
            componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0
        )
        guard let component = AudioComponentFindNext(nil, &description) else {
            throw MediaError("The audio output component is missing.")
        }
        try Self.check(AudioComponentInstanceNew(component, &unit))
        guard let unit else { throw MediaError("The audio output component is missing.") }

        var target = device
        try Self.check(AudioUnitSetProperty(
            unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &target, UInt32(MemoryLayout<AudioDeviceID>.size)
        ))
        // The unit converts from this to whatever rate the device runs at.
        var format = AudioStreamBasicDescription(
            mSampleRate: 48_000, mFormatID: kAudioFormatLinearPCM,
            mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked | kAudioFormatFlagIsNonInterleaved,
            mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0
        )
        try Self.check(AudioUnitSetProperty(
            unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &format, UInt32(MemoryLayout.size(ofValue: format))
        ))
        var callback = AURenderCallbackStruct(
            inputProc: Self.render, inputProcRefCon: Unmanaged.passUnretained(source).toOpaque()
        )
        try Self.check(AudioUnitSetProperty(
            unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback, UInt32(MemoryLayout.size(ofValue: callback))
        ))
        try Self.check(AudioUnitInitialize(unit))
        try Self.check(AudioOutputUnitStart(unit))
    }

    deinit {
        guard let unit else { return }
        AudioOutputUnitStop(unit)
        AudioUnitUninitialize(unit)
        AudioComponentInstanceDispose(unit)
    }

    /// False when nothing was asked for since the last call, or the device changed its rate.
    var isHealthy: Bool {
        let renders = source.renders.withLock { $0 }
        defer { lastRenders = renders }
        return renders != lastRenders && MicrophoneOutput.sampleRate(device) == sampleRate
    }

    private static func check(_ status: OSStatus) throws {
        if status != noErr { throw MediaError("CoreAudio error \(status).") }
    }

    private static let render: AURenderCallback = { context, _, _, _, frames, data in
        let source = Unmanaged<Source>.fromOpaque(context).takeUnretainedValue()
        source.renders.withLockIfAvailable { $0 &+= 1 }
        guard let channels = UnsafeMutableAudioBufferListPointer(data),
              let first = channels.first?.mData?.assumingMemoryBound(to: Float.self) else { return noErr }
        source.buffer.read(into: first, count: Int(frames))
        for channel in channels.dropFirst() {
            channel.mData?.copyMemory(from: first, byteCount: Int(frames) * MemoryLayout<Float>.size)
        }
        return noErr
    }
}
