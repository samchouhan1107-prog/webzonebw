import XCTest
@testable import CleanerCore

final class SafetyRulesTests: XCTestCase {

    func testClearOwnCacheWithoutConfirmationIsCancelled() {
        let engine = StorageEngine()
        let result = engine.clearOwnCache(confirm: false)
        XCTAssertEqual(result.status, "cancelled")
        XCTAssertNil(result.bytesRemoved)
    }

    func testDeviceIdentityRequiresTokenAndId() {
        let empty = DeviceIdentity(
            serverBaseUrl: "https://webzonebw.in",
            deviceId: "",
            deviceToken: "",
            tokenExpiresAt: Date().addingTimeInterval(3600)
        )
        XCTAssertFalse(empty.isPaired)

        let paired = DeviceIdentity(
            serverBaseUrl: "https://webzonebw.in",
            deviceId: "dev-123",
            deviceToken: "tok-456",
            tokenExpiresAt: Date().addingTimeInterval(3600)
        )
        XCTAssertTrue(paired.isPaired)
    }

    func testFindDuplicatesMatchesIdenticalContentOnly() throws {
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: tmp) }

        let a = tmp.appendingPathComponent("a.txt")
        let b = tmp.appendingPathComponent("b.txt")
        let c = tmp.appendingPathComponent("c.txt")
        try Data("same-bytes-12345".utf8).write(to: a)
        try Data("same-bytes-12345".utf8).write(to: b)
        try Data("diff-bytes-67890".utf8).write(to: c)

        let engine = StorageEngine()
        let analysis = engine.inspectPickedFiles([a, b, c], largeThresholdBytes: 100 * 1024 * 1024)
        XCTAssertEqual(analysis.files.count, 3)
        XCTAssertEqual(analysis.large.count, 0)
        XCTAssertEqual(analysis.duplicates.count, 1)
        XCTAssertEqual(analysis.duplicates.first?.count, 2)
    }

    func testStorageSnapshotHasTimestamp() {
        let snapshot = StorageEngine().storageSnapshot()
        XCTAssertLessThanOrEqual(snapshot.generatedAt.timeIntervalSinceNow, 1.0)
    }
}
