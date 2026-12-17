import XCTest

final class NativeSignInProbe: XCTestCase {
  private func enter(_ text: String, into field: XCUIElement) {
    field.tap()
    for character in text {
      field.typeText(String(character))
      Thread.sleep(forTimeInterval: 0.2)
    }
  }
  func testSignInReachesWorkHub() throws {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "com.vndrly.field")
    app.launch()
    let email = app.textFields.firstMatch
    XCTAssertTrue(email.waitForExistence(timeout: 90), "Sign-in never appeared")
    let username = ProcessInfo.processInfo.environment["PROBE_USERNAME"]!
    enter(username, into: email)
    XCTAssertEqual(email.value as? String, username, "Automated email entry was incomplete")
    let password = app.secureTextFields.firstMatch
    enter(ProcessInfo.processInfo.environment["PROBE_PASSWORD"]!, into: password)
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
