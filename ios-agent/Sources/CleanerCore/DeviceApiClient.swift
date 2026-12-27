import Foundation

public struct DeviceRegistration: Codable {
    public let success: Bool
    public let deviceId: String
    public let deviceToken: String
    public let tokenExpiresAt: String
    public let pollIntervalMs: Int
}

public struct CommandEnvelope: Codable {
    public let commandId: String
    public let type: String
    public let payload: [String: AnyCodableValue]
}

// Simple JSON value enum for flexible payloads.
public enum AnyCodableValue {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case array([AnyCodableValue])
    case dictionary([String: AnyCodableValue])
}

/// HTTPS client for the WebZoneBW device API.
/// Uses URLSession with default (App Store-approved) TLS handling.
public actor DeviceApiClient {

    private let baseURL: URL
    private var token: String?
    private let session: URLSession

    public init(baseURL: URL) {
        self.baseURL = baseURL
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.waitsForConnectivity = true
        self.session = URLSession(configuration: config)
    }

    public func setToken(_ newToken: String?) {
        token = newToken
    }

    private struct APIError: Error {
        let code: Int
        let message: String
    }

    private func post(path: String, body: [String: Any], requiresAuth: Bool = true) async throws -> [String: Any] {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        if requiresAuth {
            guard let token = token else {
                throw APIError(code: 0, message: "Not paired")
            }
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw APIError(code: 0, message: "Not an HTTP response")
        }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError(code: http.statusCode, message: "Server error")
        }

        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    // MARK: - Device API endpoints

    public func register(code: String, platform: String = "ios", deviceName: String, model: String, osVersion: String, appVersion: String, capabilities: [String], permissions: [String: Bool]) async throws -> DeviceRegistration {
        let response = try await post(path: "api/pc-cleaner/device/register", body: [
            "code": code,
            "platform": platform,
            "deviceName": deviceName,
            "model": model,
            "osVersion": osVersion,
            "appVersion": appVersion,
            "capabilities": capabilities,
            "permissions": permissions
        ], requiresAuth: false)

        return DeviceRegistration(
            success: response["success"] as? Bool ?? false,
            deviceId: response["deviceId"] as? String ?? "",
            deviceToken: response["deviceToken"] as? String ?? "",
            tokenExpiresAt: response["tokenExpiresAt"] as? String ?? "",
            pollIntervalMs: response["pollIntervalMs"] as? Int ?? 15000
        )
    }

    public func pollCommands() async throws -> [CommandEnvelope] {
        let response = try await post(path: "api/pc-cleaner/device/poll", body: [:])
        guard let commands = response["commands"] as? [[String: Any]] else { return [] }
        return commands.compactMap { dict in
            guard let id = dict["commandId"] as? String,
                  let type = dict["type"] as? String else { return nil }
            let payload = dict["payload"] as? [String: Any] ?? [:]
            return CommandEnvelope(commandId: id, type: type, payload: payload.mapValues { AnyCodableValue.from($0) })
        }
    }

    public func submitResult(commandId: String, success: Bool, result: [String: Any]) async throws {
        _ = try await post(path: "api/pc-cleaner/device/result", body: [
            "commandId": commandId,
            "status": success ? "completed" : "failed",
            "result": result
        ])
    }

    public func updatePermissions(_ permissions: [String: Bool]) async throws {
        _ = try await post(path: "api/pc-cleaner/device/permissions", body: ["permissions": permissions])
    }
}
