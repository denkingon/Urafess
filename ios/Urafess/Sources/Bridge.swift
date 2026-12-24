import Foundation
import CoreLocation

/// ページが読み込まれる前に差し込む JavaScript。ページのコードは変えずに、
/// 位置・振動・「ホーム画面のアプリとして開いている」を iPhone アプリ側につなぐ。
enum Bridge {
    static func script(version: String) -> String {
        let geoState = GeoBridge.stateName(CLLocationManager().authorizationStatus)
        return source
            .replacingOccurrences(of: "%VERSION%", with: version)
            .replacingOccurrences(of: "%GEO%", with: geoState)
    }

    private static let source = #"""
    (function () {
      if (window.__urafessNative) return;
      var mh = window.webkit && window.webkit.messageHandlers;
      if (!mh || !mh.geo || !mh.haptic) return;
      window.__urafessNative = { app: 'ios', version: '%VERSION%' };

      // ホーム画面のアプリと同じ扱いにする（置き方の案内を出さない）
      try { Object.defineProperty(navigator, 'standalone', { get: function () { return true; }, configurable: true }); } catch (e) {}

      // ---------- 位置 ----------
      var nextId = 1;
      var watches = new Map();
      var state = '%GEO%';
      var status = { state: state, onchange: null, addEventListener: function () {}, removeEventListener: function () {} };
      function position(f) {
        return {
          coords: {
            latitude: f.latitude, longitude: f.longitude, accuracy: f.accuracy,
            altitude: f.altitude, altitudeAccuracy: f.altitudeAccuracy, heading: f.heading, speed: f.speed
          },
          timestamp: f.timestamp
        };
      }
      function each(fn) {
        Array.from(watches.entries()).forEach(function (e) { try { fn(e[0], e[1]); } catch (err) { console.error(err); } });
      }
      function drop(id) {
        watches.delete(id);
        if (watches.size === 0) mh.geo.postMessage({ op: 'stop' });
      }
      window.__urafessGeo = {
        fix: function (f) {
          var p = position(f);
          each(function (id, w) { if (w.once) drop(id); w.ok(p); });
        },
        fail: function (code, message) {
          var e = { code: code, message: message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
          each(function (id, w) { if (w.once) drop(id); if (w.err) w.err(e); });
        },
        auth: function (s) {
          if (s === status.state) return;
          status.state = s;
          if (typeof status.onchange === 'function') { try { status.onchange({ target: status }); } catch (err) { console.error(err); } }
        }
      };
      function add(ok, err, once) {
        var id = nextId++;
        watches.set(id, { ok: ok, err: err, once: once });
        mh.geo.postMessage({ op: 'start' });
        return id;
      }
      var geo = {
        watchPosition: function (ok, err) { return add(ok, err, false); },
        getCurrentPosition: function (ok, err) { add(ok, err, true); },
        clearWatch: function (id) { if (watches.has(id)) drop(id); }
      };
      try { Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); } catch (e) {}

      // 「前に位置を許可したか」も iPhone の許可から答える
      try {
        var perms = navigator.permissions;
        if (perms && perms.query) {
          var q = perms.query.bind(perms);
          perms.query = function (d) { return d && d.name === 'geolocation' ? Promise.resolve(status) : q(d); };
        }
      } catch (e) {}

      // ---------- 振動 ----------
      try {
        Object.defineProperty(navigator, 'vibrate', {
          value: function (p) {
            var list = Array.isArray(p) ? p : [p];
            mh.haptic.postMessage(list.map(function (n) { return Number(n) || 0; }));
            return true;
          },
          configurable: true
        });
      } catch (e) {}
    })();
    """#
}
