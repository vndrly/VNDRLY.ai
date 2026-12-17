import ExpoModulesCore
import UIKit

public class ExpoDynamicAppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoDynamicAppIcon")

    AsyncFunction("setAppIconSafely") { (name: String, promise: Promise) in
      DispatchQueue.main.async {
        let app = UIApplication.shared
        let target: String? = name == "DEFAULT" ? nil : name
        guard app.supportsAlternateIcons, app.applicationState == .active else {
          promise.resolve(false)
          return
        }
        guard app.alternateIconName != target else {
          promise.resolve(name)
          return
        }
        if let target {
          let icons = Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any]
          let alternatives = icons?["CFBundleAlternateIcons"] as? [String: Any]
          guard alternatives?[target] != nil else {
            promise.resolve(false)
            return
          }
        }
        app.setAlternateIconName(target) { error in
          if let error {
            promise.reject("ERR_APP_ICON", error.localizedDescription)
          } else {
            promise.resolve(name)
          }
        }
      }
    }
  }
}
