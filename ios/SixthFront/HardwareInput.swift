import GameController
import UIKit
import WebKit

/// A mouse (or trackpad) and a keyboard connected to the iPad or iPhone. A page in an app can't hold the mouse the
/// way a browser on a computer does, so the app does it: while the game asks for it the pointer is locked and hidden,
/// and the game hears how far the mouse moved, its buttons and its wheel (js/input.js, _bindApp). Keys go to the
/// page by themselves; they are also sent from here, for the ones the system keeps, and the game drops the doubles.
final class HardwareInput: NSObject, WKScriptMessageHandler {
    weak var owner: GameViewController?
    weak var web: WKWebView?
    private(set) var locked = false
    private var dx: Float = 0
    private var dy: Float = 0
    private var far: Float = 0
    private var link: CADisplayLink?

    func start() {
        let c = NotificationCenter.default
        c.addObserver(self, selector: #selector(connected(_:)), name: .GCMouseDidConnect, object: nil)
        c.addObserver(self, selector: #selector(mouseGone(_:)), name: .GCMouseDidDisconnect, object: nil)
        c.addObserver(self, selector: #selector(connected(_:)), name: .GCKeyboardDidConnect, object: nil)
        for m in GCMouse.mice() { hook(m) }
        if let k = GCKeyboard.coalesced { hook(k) }
    }

    private func js(_ code: String) {
        web?.evaluateJavaScript(code, completionHandler: nil)
    }

    /// "lock" and "free" from the game
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let op = message.body as? String else { return }
        if op == "lock" {
            let can = !GCMouse.mice().isEmpty
            hold(can)
            js("window.__sfPointer&&window.__sfPointer(\(can))")
        } else if op == "free" {
            hold(false)
        }
    }

    private func hold(_ on: Bool) {
        guard on != locked else { return }
        locked = on
        dx = 0
        dy = 0
        owner?.setNeedsUpdateOfPrefersPointerLocked()
        link?.invalidate()
        link = nil
        if on {
            let l = CADisplayLink(target: self, selector: #selector(flush))
            l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
            l.add(to: .main, forMode: .common)
            link = l
        }
    }

    /// The mouse reports more often than the screen draws: one message a picture is enough
    @objc private func flush() {
        guard dx != 0 || dy != 0 else { return }
        js(String(format: "window.__sfMouse&&window.__sfMouse(%.2f,%.2f)", dx, dy))
        dx = 0
        dy = 0
    }

    @objc private func connected(_ note: Notification) {
        if let m = note.object as? GCMouse { hook(m) }
        if let k = note.object as? GCKeyboard { hook(k) }
    }

    @objc private func mouseGone(_ note: Notification) {
        guard locked, GCMouse.mice().isEmpty else { return }
        hold(false)
        js("window.__sfPointer&&window.__sfPointer(false)")
    }

    private func hook(_ mouse: GCMouse) {
        guard let m = mouse.mouseInput else { return }
        m.mouseMovedHandler = { [weak self] _, x, y in
            guard let self = self else { return }
            if self.locked {
                self.dx += x
                self.dy -= y  // (up is positive here, down in a page)
            } else {
                self.far += abs(x) + abs(y)
                if self.far > 12 {
                    self.far = -200  // (not at every step)
                    self.js("window.__sfMouseSeen&&window.__sfMouseSeen()")
                }
            }
        }
        m.leftButton.pressedChangedHandler = { [weak self] _, _, down in self?.button(0, down) }
        m.rightButton?.pressedChangedHandler = { [weak self] _, _, down in self?.button(2, down) }
        m.scroll.valueChangedHandler = { [weak self] _, x, y in
            // (the wheel comes in on the first axis, down positive)
            let v = abs(x) >= abs(y) ? x : -y
            if v != 0, let self = self, self.locked { self.js("window.__sfWheel&&window.__sfWheel(\(v))") }
        }
    }

    private func button(_ b: Int, _ down: Bool) {
        flush()
        js("window.__sfButton&&window.__sfButton(\(b),\(down))")
    }

    private func hook(_ keyboard: GCKeyboard) {
        keyboard.keyboardInput?.keyChangedHandler = { [weak self] _, _, key, down in
            guard let (code, name) = Self.keys[key.rawValue] else { return }
            self?.js("window.__sfKey&&window.__sfKey('\(code)','\(name)',\(down))")
        }
    }

    /// USB key numbers → a page's names for them
    private static let keys: [Int: (String, String)] = {
        var k: [Int: (String, String)] = [
            40: ("Enter", "Enter"), 41: ("Escape", "Escape"), 43: ("Tab", "Tab"), 44: ("Space", " "),
            79: ("ArrowRight", "ArrowRight"), 80: ("ArrowLeft", "ArrowLeft"), 81: ("ArrowDown", "ArrowDown"),
            82: ("ArrowUp", "ArrowUp"), 224: ("ControlLeft", "Control"), 225: ("ShiftLeft", "Shift"),
            226: ("AltLeft", "Alt"), 228: ("ControlRight", "Control"), 229: ("ShiftRight", "Shift"), 230: ("AltRight", "Alt"),
        ]
        for (i, c) in "abcdefghijklmnopqrstuvwxyz".enumerated() { k[4 + i] = ("Key" + c.uppercased(), String(c)) }
        for (i, c) in "1234567890".enumerated() { k[30 + i] = ("Digit" + String(c), String(c)) }
        for i in 1...12 { k[57 + i] = ("F\(i)", "F\(i)") }
        return k
    }()
}
