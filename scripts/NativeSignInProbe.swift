import XCTest

final class NativeSignInProbe: XCTestCase {
  func testSignInReachesWorkHub() throws {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "com.vndrly.field")
    app.launch()
    let email = app.textFields.firstMatch
    XCTAssertTrue(email.waitForExistence(timeout: 90), "Sign-in never appeared")
    email.tap()
    email.typeText(ProcessInfo.processInfo.environment["PROBE_USERNAME"]!)
    let password = app.secureTextFields.firstMatch
    password.tap()
    password.typeText(ProcessInfo.processInfo.environment["PROBE_PASSWORD"]!)
    let submit = app.buttons["Sign in to VNDRLY.ai"].firstMatch
    XCTAssertTrue(submit.waitForExistence(timeout: 10), "Sign-in action missing")
    submit.tap()
    let dashboard = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", "Workhub Dashboard")).firstMatch
    let arrived = dashboard.waitForExistence(timeout: 90)
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = "After sign-in"
    screenshot.lifetime = .keepAlways
    add(screenshot)
    if !arrived { print("POST_LOGIN_ACCESSIBILITY_TREE\n" + app.debugDescription) }
    XCTAssertTrue(arrived, "Work Hub did not appear; inspect simulator crash reports and test logs")
    sleep(15)
    XCTAssertTrue(app.state == .runningForeground, "App exited after dashboard appeared")
    app.terminate()
    app.launch()
    XCTAssertTrue(dashboard.waitForExistence(timeout: 90), "Work Hub did not survive a signed-in cold launch")
    sleep(15)
    XCTAssertTrue(app.state == .runningForeground, "App exited after restoring sign-in")
  }
}
