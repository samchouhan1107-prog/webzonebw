import Foundation

/// Storage analysis and selective cleanup for the iOS agent.
///
/// DESIGN PRINCIPLES (Phase 6 safety):
/// - Only accesses: the app sandbox, and files/folders the user
///   explicitly picks via UIDocumentPicker (security-scoped resources).
/// - Never touches system or other-app storage — iOS physically forbids it.
/// - Every deletion requires an explicit `confirm: true` and is previewed
///   first. Deletion of picked files is user-visible in the app UI.
public struct StorageSnapshot: Codable {
    public let cacheBytes: Int64
    public let freeBytes: Int64
    public let totalBytes: Int64
    public let generatedAt: Date
}

public final class StorageEngine {

    private let fileManager = FileManager.default

    public init() {}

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

    private func directorySize(url: URL) -> Int64 {
        var total: Int64 = 0
        if let enumerator = fileManager.enumerator(at: url, includingPropertiesForKeys: [.fileSizeKey]) {
            for case let fileURL as URL in enumerator {
                let size = (try? fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                total += Int64(size)
            }
        }
        return total
    }

    private func freeDiskSpace() -> Int64 {
        let url = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first
        guard let url = url else { return 0 }
        do {
            let values = try url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
            return values.volumeAvailableCapacityForImportantUsage ?? 0
        } catch {
            return 0
        }
    }

    private func totalDiskSpace() -> Int64 {
        let url = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first
        guard let url = url else { return 0 }
        do {
            let values = try url.resourceValues(forKeys: [.volumeTotalCapacityKey])
            return Int64(values.volumeTotalCapacity ?? 0)
        } catch {
            return 0
        }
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
                results.append(
                    PickedFile(
                        url: fileURL,
                        name: fileURL.lastPathComponent,
                        sizeBytes: Int64(values.fileSize ?? 0),
                        modifiedAt: values.contentModificationDate ?? Date.distantPast
                    )
                )
            }
        }
        return results
    }

    /// Duplicate detection using size pre-filter + SHA-256 streaming hash.
    public func findDuplicates(in files: [PickedFile]) -> [[PickedFile]] {
        var bySize: [Int64: [PickedFile]] = [:]
        for file in files {
            bySize[file.sizeBytes, default: []].append(file)
        }

        var groups: [[PickedFile]] = []
        for (_, sameSize) in bySize where sameSize.count > 1 {
            var byHash: [String: [PickedFile]] = [:]
            for file in sameSize {
                if let hash = sha256(of: file.url) {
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
        guard let stream = InputStream(url: url) else { return nil }
        defer { stream.close() }

        var context = CC_SHA256_CTX()
        CC_SHA256_Init(&context)

        let bufferSize = 64 * 1024
        var buffer = [UInt8](repeating: 0, count: bufferSize)

        stream.open()
        while stream.hasBytesAvailable {
            let read = stream.read(&buffer, maxLength: bufferSize)
            if read <= 0 { break }
            CC_SHA256_Update(&context, &buffer, CC_LONG(read))
        }

        var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
        CC_SHA256_Final(&digest, &context)
        return digest.map { String(format: "%02x", $0) }.joined()
    }
}

public struct PickedFile {
    public let url: URL
    public let name: String
    public let sizeBytes: Int64
    public let modifiedAt: Date
}
