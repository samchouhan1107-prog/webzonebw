import Foundation
import Security

/// Stores the paired device identity in the iOS Keychain.
///
/// SECURITY:
/// - Token is stored with kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
///   so it never leaves the device via backups or Handoff.
/// - No secrets are hardcoded.
public struct DeviceIdentity {
    public let serverBaseUrl: String
    public let deviceId: String
    public let deviceToken: String
    public let tokenExpiresAt: Date

    public var isPaired: Bool {
        !deviceToken.isEmpty && !deviceId.isEmpty
    }
}

public enum KeychainError: Error {
    case unhandled(OSStatus)
    case notFound
}

public final class KeychainStore {
    private let service = "in.webzonebw.pccleaner.agent"

    public init() {}

    public func save(_ data: Data, account: String) throws {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]

        SecItemDelete(query as CFDictionary)

        query[kSecValueData as String] = data
        query[kSecAttrAccessible as String] =
            kSecAttrAccessibleWhenUnlockedThisDeviceOnly

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError.unhandled(status)
        }
    }

    public func read(account: String) throws -> Data {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess else {
            if status == errSecItemNotFound { throw KeychainError.notFound }
            throw KeychainError.unhandled(status)
        }
        return (result as? Data) ?? Data()
    }

    public func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
