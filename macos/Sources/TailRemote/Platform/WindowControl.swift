import AppKit
import ApplicationServices

/// Resizes the window that has the keyboard, for viewers too small to drag its edges.
actor WindowControl {
    enum Action: String, Sendable {
        /// Fills the screen without covering the menu bar or the Dock. Again puts the window back.
        case fill
        case fullScreen
    }

    static let shared = WindowControl()

    private var filled: (window: AXUIElement, original: CGRect)?

    /// `visible` holds each screen's usable area in Accessibility's top-left coordinates.
    func perform(_ action: Action, pid: pid_t, visible: [CGRect]) throws {
        guard AXIsProcessTrusted() else { throw PlatformError("Accessibility access is off.", status: 409) }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        guard let window = Self.window(of: app), let frame = Self.frame(of: window) else {
            throw PlatformError("No window to resize.", status: 409)
        }
        let isFullScreen = Self.value(window, "AXFullScreen") as? Bool ?? false
        if action == .fullScreen || isFullScreen {
            try Self.set(window, "AXFullScreen", (!isFullScreen) as CFBoolean)
            return
        }
        guard let screen = Self.screen(for: frame, in: visible) else {
            throw PlatformError("No window to resize.", status: 409)
        }
        if Self.fills(frame, screen), let filled, CFEqual(filled.window, window) {
            self.filled = nil
            try Self.move(window, to: filled.original)
        } else {
            try Self.move(window, to: screen)
            filled = (window, frame)
        }
    }

    @MainActor
    static func visibleFrames() -> [CGRect] {
        guard let primary = NSScreen.screens.first else { return [] }
        return NSScreen.screens.map { flip($0.visibleFrame, primaryHeight: primary.frame.height) }
    }

    /// AppKit measures from the bottom left of the primary screen, Accessibility from its top left.
    static func flip(_ rect: CGRect, primaryHeight: CGFloat) -> CGRect {
        CGRect(x: rect.minX, y: primaryHeight - rect.maxY, width: rect.width, height: rect.height)
    }

    /// The screen showing most of the window.
    static func screen(for frame: CGRect, in screens: [CGRect]) -> CGRect? {
        func shared(_ screen: CGRect) -> CGFloat {
            let overlap = screen.intersection(frame)
            return overlap.isNull ? 0 : overlap.width * overlap.height
        }
        return screens.max { shared($0) < shared($1) }
    }

    /// Terminals and the like only resize in steps, so close counts.
    static func fills(_ frame: CGRect, _ screen: CGRect) -> Bool {
        abs(frame.minX - screen.minX) < 4 && abs(frame.minY - screen.minY) < 4 &&
            abs(frame.width - screen.width) < 32 && abs(frame.height - screen.height) < 32
    }

    private static func window(of app: AXUIElement) -> AXUIElement? {
        for attribute in [kAXFocusedWindowAttribute, kAXMainWindowAttribute] {
            if let found = value(app, attribute), CFGetTypeID(found) == AXUIElementGetTypeID() {
                return unsafeBitCast(found, to: AXUIElement.self)
            }
        }
        return nil
    }

    private static func value(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
        var value: CFTypeRef?
        return AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success ? value : nil
    }

    private static func frame(of window: AXUIElement) -> CGRect? {
        guard let position = value(window, kAXPositionAttribute), CFGetTypeID(position) == AXValueGetTypeID(),
              let size = value(window, kAXSizeAttribute), CFGetTypeID(size) == AXValueGetTypeID() else { return nil }
        var frame = CGRect.zero
        guard AXValueGetValue(unsafeBitCast(position, to: AXValue.self), .cgPoint, &frame.origin),
              AXValueGetValue(unsafeBitCast(size, to: AXValue.self), .cgSize, &frame.size) else { return nil }
        return frame
    }

    private static func set(_ window: AXUIElement, _ attribute: String, _ value: CFTypeRef) throws {
        guard AXUIElementSetAttributeValue(window, attribute as CFString, value) == .success else {
            throw PlatformError("This window can't be resized.", status: 409)
        }
    }

    /// A window is kept on its screen while it moves, so the size only fits once it is in place.
    private static func move(_ window: AXUIElement, to frame: CGRect) throws {
        var origin = frame.origin
        var size = frame.size
        guard let position = AXValueCreate(.cgPoint, &origin), let extent = AXValueCreate(.cgSize, &size) else { return }
        try set(window, kAXPositionAttribute, position)
        try set(window, kAXSizeAttribute, extent)
        try set(window, kAXPositionAttribute, position)
    }
}
