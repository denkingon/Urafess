import Foundation
import CoreHaptics
import AudioToolbox

/// ページの navigator.vibrate(…) を iPhone の振動で鳴らす（iPhone のウェブには振動がない）。
/// 渡されるのはウェブと同じ形：[震える, 休む, 震える, …] のミリ秒。
final class Haptics {
    private var engine: CHHapticEngine?
    private let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    /// 1回の呼び出しで鳴らす長さの上限（秒）
    private let maxTotal = 5.0

    func play(patternMs: [Double]) {
        let pattern = patternMs.map { max(0, $0) / 1000 }
        guard pattern.contains(where: { $0 > 0 }) else { return }
        guard supported else {
            AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
            return
        }
        var events: [CHHapticEvent] = []
        var t = 0.0
        for (i, d) in pattern.enumerated() {
            if t >= maxTotal { break }
            if i % 2 == 0, d > 0 {
                let len = min(d, maxTotal - t)
                let params = [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: 1.0),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.6),
                ]
                if len <= 0.03 {
                    events.append(CHHapticEvent(eventType: .hapticTransient, parameters: params, relativeTime: t))
                } else {
                    events.append(CHHapticEvent(eventType: .hapticContinuous, parameters: params, relativeTime: t, duration: len))
                }
            }
            t += d
        }
        guard !events.isEmpty else { return }
        do {
            let e = try ready()
            let player = try e.makePlayer(with: CHHapticPattern(events: events, parameters: []))
            try player.start(atTime: CHHapticTimeImmediate)
        } catch {
            engine = nil
            AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        }
    }

    private func ready() throws -> CHHapticEngine {
        if let e = engine {
            try e.start()
            return e
        }
        let e = try CHHapticEngine()
        e.isAutoShutdownEnabled = true
        e.playsHapticsOnly = true
        // 裏に回る・電話などで止まったら、次に鳴らすときに作り直す
        e.stoppedHandler = { [weak self] _ in self?.engine = nil }
        e.resetHandler = { [weak self] in self?.engine = nil }
        try e.start()
        engine = e
        return e
    }
}
