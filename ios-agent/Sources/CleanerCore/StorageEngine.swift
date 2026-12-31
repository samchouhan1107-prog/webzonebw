import Foundation
import CryptoKit

/// Storage analysis and selective cleanup for the iOS agent.
///
/// DESIGN PRINCIPLES (Phase 6 safety):
/// - Only accesses: the app sandbox, and files/folders the user
///   explicitly picks via UIDocumentPicker (security-scoped resources).
/// - Never touches system or other-app storage — iOS physically forbids it.
/// - Every deletion requires an explicit `confirm: true` and is previewed
///   first. Deletion of picked files is user-visible in the app UI.
public struct StorageSnapshot: Codable {
    public let cacheBytes: Int64?
    public let freeBytes: Int64?
    public let totalBytes: Int64?
    public let generatedAt: Date
}

public final class StorageEngine {

    private let fileManager = FileManager.default

    public init() {}

    public struct CacheCleanupResult {
        public let status: String
        public let bytesBefore: Int64?
        public let bytesRemoved: Int64?
        public let bytesRemaining: Int64?
    }

    // MARK: - App sandbox analysis (no permission needed)

    public func storageSnapshot() -> StorageSnapshot {
        let cacheBytes = directorySize(url: cacheDirectory())
        let free = freeDiskSpace()
        let total = totalDiskSpace()

        return StorageSnapshot(
            cacheBytes: cacheBytes,
            freeBytes: free,
            totalBytes: total,
            generatedAt: Date()
        )
    }

    private func cacheDirectory() -> URL {
        let urls = fileManager.urls(for: .cachesDirectory, in: .userDomainMask)
        return urls.first ?? fileManager.temporaryDirectory
    }

    private func directorySize(url: URL) -> Int64? {
        var total: Int64 = 0
        guard let enumerator = fileManager.enumerator(at: url, includingPropertiesForKeys: [.fileSizeKey, .isDirectoryKey, .isSymbolicLinkKey]) else {
            return nil
        }
        for case let fileURL as URL in enumerator {
            do {
                let values = try fileURL.resourceValues(forKeys: [.fileSizeKey, .isDirectoryKey, .isSymbolicLinkKey])
                if values.isSymbolicLink == true { return nil }
                if values.isDirectory == true { continue }
                guard let size = values.fileSize else { return nil }
                total += Int64(size)
            } catch {
                return nil
            }
        }
        return total
    }

    private func itemSize(url: URL) -> Int64? {
        guard let values = try? url.resourceValues(forKeys: [.isRegularFileKey, .isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey]),
              values.isSymbolicLink != true else { return nil }
        if values.isRegularFile == true { return values.fileSize.map(Int64.init) }
        if values.isDirectory == true { return directorySize(url: url) }
        return nil
    }

    private func freeDiskSpace() -> Int64? {
        let url = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first
        guard let url = url else { return nil }
        do {
            let values = try url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
            return values.volumeAvailableCapacityForImportantUsage
        } catch {
            return nil
        }
    }

    private func totalDiskSpace() -> Int64? {
        let url = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first
        guard let url = url else { return nil }
        do {
            let values = try url.resourceValues(forKeys: [.volumeTotalCapacityKey])
            return values.volumeTotalCapacity.map(Int64.init)
        } catch {
            return nil
        }
    }

    /// Removes only contents of this app's cache directory, after an explicit UI confirmation.
    /// Device-wide reclaimed space cannot be attributed to this operation and is not reported.
    public func clearOwnCache(confirm: Bool) -> CacheCleanupResult {
        let root = cacheDirectory().standardizedFileURL
        guard confirm, let children = try? fileManager.contentsOfDirectory(at: root, includingPropertiesForKeys: [.fileSizeKey, .isDirectoryKey]) else {
            return CacheCleanupResult(status: confirm ? "failed" : "cancelled", bytesBefore: nil, bytesRemoved: nil, bytesRemaining: nil)
        }
        var before: Int64 = 0
        var removed: Int64 = 0
        var measured = true
        var failed = false
        for child in children {
            guard child.standardizedFileURL.deletingLastPathComponent() == root else { failed = true; continue }
            let size = itemSize(url: child)
            if let size { before += size } else { measured = false }
            do {
                try fileManager.removeItem(at: child)
                if let size { removed += size }
            } catch { failed = true }
        }
        let remaining = directorySize(url: root)
        return CacheCleanupResult(
            status: failed ? "partial-or-failed" : "completed",
            bytesBefore: measured ? before : nil,
            bytesRemoved: measured && !failed ? removed : nil,
            bytesRemaining: remaining
        )
    }
}

// MARK: - Security-scoped (user-picked) file operations

extension StorageEngine {

    /// Enumerates files within a user-picked (security-scoped) folder.
    /// Caller must call startAccessingSecurityScopedResource on the URL
    /// before invoking, and stopAccessing afterwards.
    public func listPickedFiles(in folderURL: URL) -> [PickedFile] {
        var results: [PickedFile] = []
        let keys: [URLResourceKey] = [.fileSizeKey, .isDirectoryKey, .contentModificationDateKey]

        if let enumerator = fileManager.enumerator(at: folderURL, includingPropertiesForKeys: keys) {
            for case let fileURL as URL in enumerator {
                guard let values = try? fileURL.resourceValues(forKeys: Set(keys)) else { continue }
                if values.isDirectory == true { continue }
                let size = values.fileSize.map(Int64.init)
                results.append(
                    PickedFile(
                        url: fileURL,
                        name: fileURL.lastPathComponent,
                        sizeBytes: size,
                        modifiedAt: values.contentModificationDate ?? Date.distantPast
                    )
                )
            }
        }
        return results
    }

    /// Duplicate detection using size pre-filter + SHA-256 streaming hash.
    public func inspectPickedFiles(_ urls: [URL], largeThresholdBytes: Int64 = 100 * 1024 * 1024) -> (files: [PickedFile], large: [PickedFile], duplicates: [[PickedFile]]) {
        var files: [PickedFile] = []
        for url in urls {
            let granted = url.startAccessingSecurityScopedResource()
            defer { if granted { url.stopAccessingSecurityScopedResource() } }
            let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
            files.append(PickedFile(url: url, name: url.lastPathComponent,
                                    sizeBytes: values?.fileSize.map(Int64.init),
                                    modifiedAt: values?.contentModificationDate ?? Date.distantPast,
                                    sha256: sha256(of: url)))
        }
        return (files, files.filter { ($0.sizeBytes ?? -1) >= largeThresholdBytes }, findDuplicates(in: files))
    }

    public func findDuplicates(in files: [PickedFile]) -> [[PickedFile]] {
        var bySize: [Int64: [PickedFile]] = [:]
        for file in files {
            guard let size = file.sizeBytes, size > 0 else { continue }
            bySize[size, default: []].append(file)
        }

        var groups: [[PickedFile]] = []
        for (_, sameSize) in bySize where sameSize.count > 1 {
            var byHash: [String: [PickedFile]] = [:]
            for file in sameSize {
                let granted = file.url.startAccessingSecurityScopedResource()
                let hash = file.sha256 ?? sha256(of: file.url)
                if granted { file.url.stopAccessingSecurityScopedResource() }
                if let hash {
                    byHash[hash, default: []].append(file)
                }
            }
            for (_, matches) in byHash where matches.count > 1 {
                groups.append(matches)
            }
        }
        return groups
    }

    private func sha256(of url: URL) -> String? {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }
        var hasher = SHA256()
        do {
            while true {
                let chunk = try handle.read(upToCount: 64 * 1024) ?? Data()
                if chunk.isEmpty { break }
                hasher.update(data: chunk)
            }
            return hasher.finalize().map { String(format: "%02x", $0) }.joined()
        } catch { return nil }
    }
}

public struct PickedFile {
    public let url: URL
    public let name: String
    public let sizeBytes: Int64?
    public let modifiedAt: Date
    public let sha256: String?

    public init(url: URL, name: String, sizeBytes: Int64?, modifiedAt: Date, sha256: String? = nil) {
        self.url = url
        self.name = name
        self.sizeBytes = sizeBytes
        self.modifiedAt = modifiedAt
        self.sha256 = sha256
    }
}
