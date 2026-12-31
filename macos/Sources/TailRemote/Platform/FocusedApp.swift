import AppKit
import ApplicationServices

/// The app that would receive a key press right now.
struct FocusedApp: Sendable, Equatable {
    let pid: pid_t
    let name: String

    var jsonObject: [String: Any] { ["pid": Int(pid), "name": name] }

    @MainActor
    static func current() async -> FocusedApp? {
        let focused = await Task.detached(priority: .userInitiated) { accessibilityPID() }.value
        guard let app = focused.flatMap(NSRunningApplication.init(processIdentifier:)) ?? NSWorkspace.shared.frontmostApplication else {
            return nil
        }
        return FocusedApp(pid: app.processIdentifier, name: app.localizedName ?? app.bundleIdentifier ?? "App")
    }

    /// Panels such as Spotlight take the keyboard without becoming the frontmost app.
    private static func accessibilityPID() -> pid_t? {
        guard AXIsProcessTrusted() else { return nil }
        let system = AXUIElementCreateSystemWide()
        AXUIElementSetMessagingTimeout(system, 0.15)
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(system, kAXFocusedApplicationAttribute as CFString, &value) == .success,
              let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        var pid: pid_t = 0
        guard AXUIElementGetPid(unsafeBitCast(value, to: AXUIElement.self), &pid) == .success, pid > 0 else { return nil }
        return pid
    }
}
