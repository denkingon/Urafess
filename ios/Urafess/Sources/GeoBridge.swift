import Foundation
import CoreLocation

/// ページの navigator.geolocation を、iPhone の位置（CoreLocation）で答える。
/// こうすると位置の確認は iPhone の1回だけになる（ページごとの「位置を使ってよいか」は出ない）。
final class GeoBridge: NSObject, CLLocationManagerDelegate {
    /// ページへ返す（JavaScript を1行流す）
    var send: ((String) -> Void)?
    /// 位置の許可が変わった
    var onAuthChange: (() -> Void)?

    private let manager = CLLocationManager()
    private var wanted = false

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = kCLDistanceFilterNone
        manager.activityType = .fitness
        manager.pausesLocationUpdatesAutomatically = false
    }

    /// ページに最初から教える許可の状態
    static func stateName(_ s: CLAuthorizationStatus) -> String {
        switch s {
        case .authorizedAlways, .authorizedWhenInUse: return "granted"
        case .denied, .restricted: return "denied"
        default: return "prompt"
        }
    }

    func start() {
        wanted = true
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            send?("window.__urafessGeo&&window.__urafessGeo.fail(1,'denied')")
        default:
            manager.startUpdatingLocation()
        }
    }

    func stop() {
        wanted = false
        manager.stopUpdatingLocation()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let s = manager.authorizationStatus
        send?("window.__urafessGeo&&window.__urafessGeo.auth('\(GeoBridge.stateName(s))')")
        onAuthChange?()
        guard wanted else { return }
        switch s {
        case .authorizedAlways, .authorizedWhenInUse:
            manager.startUpdatingLocation()
        case .denied, .restricted:
            send?("window.__urafessGeo&&window.__urafessGeo.fail(1,'denied')")
        default:
            break
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, l.horizontalAccuracy >= 0 else { return }
        func num(_ v: Double, ok: Bool) -> String { ok && v.isFinite ? String(v) : "null" }
        let js = "window.__urafessGeo&&window.__urafessGeo.fix({"
            + "latitude:\(l.coordinate.latitude),longitude:\(l.coordinate.longitude),accuracy:\(l.horizontalAccuracy),"
            + "altitude:\(num(l.altitude, ok: l.verticalAccuracy >= 0)),altitudeAccuracy:\(num(l.verticalAccuracy, ok: l.verticalAccuracy >= 0)),"
            + "heading:\(num(l.course, ok: l.course >= 0)),speed:\(num(l.speed, ok: l.speed >= 0)),"
            + "timestamp:\(Int64(l.timestamp.timeIntervalSince1970 * 1000))})"
        send?(js)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if let e = error as? CLError, e.code == .denied {
            send?("window.__urafessGeo&&window.__urafessGeo.fail(1,'denied')")
        } else {
            // 屋内・電波などで取れない。見張りは続ける
            send?("window.__urafessGeo&&window.__urafessGeo.fail(2,'unavailable')")
        }
    }
}
