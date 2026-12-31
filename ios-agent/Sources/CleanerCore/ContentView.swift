import SwiftUI
import UIKit
import UniformTypeIdentifiers

@main
struct CleanerAgentApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    @State private var pairingCode = ""
    @State private var statusMessage = "Not paired"
    @State private var snapshot: StorageSnapshot?
    @State private var batteryPercent: Int?
    @State private var batteryState = "Unavailable"
    @State private var showFilePicker = false
    @State private var showCacheConfirmation = false
    @State private var cacheActionMessage = ""
    @State private var pickedFiles: [PickedFile] = []
    @State private var largeFiles: [PickedFile] = []
    @State private var duplicateGroups: [[PickedFile]] = []
    @State private var isAnalyzingFiles = false

    var body: some View {
        NavigationStack {
            List {
                Section("Device dashboard") {
                    Text("iOS / iPadOS device")
                    Text("Model: \(UIDevice.current.model)")
                    Text("System: \(UIDevice.current.systemName) \(UIDevice.current.systemVersion)")
                    Text("Device name: \(UIDevice.current.name)")
                }

                Section("Battery") {
                    if let batteryPercent {
                        Text("Current charge: \(batteryPercent)%")
                    } else {
                        Text("Current charge unavailable")
                    }
                    Text("Power state: \(batteryState)")
                    Text("Battery design and full-charge capacity are not exposed by this screen.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                Section("Pairing") {
                    SecureField("Pairing code (from website)", text: $pairingCode)
                    Button("Pair device") {
                        Task { await pair() }
                    }
                    .disabled(pairingCode.count != 8)
                }

                Section("Status") {
                    Text(statusMessage)
                }

                Section("Storage") {
                    if let snapshot = snapshot {
                        Text("Cache: \(formatBytes(snapshot.cacheBytes))")
                        Text("Free: \(formatBytes(snapshot.freeBytes))")
                        Text("Measured: \(snapshot.generatedAt.formatted())")
                    } else {
                        Button("Analyze storage") {
                            let engine = StorageEngine()
                            snapshot = engine.storageSnapshot()
                        }
                    }
                    Button("Refresh device report") { refreshReport() }
                    Button("Clear this app's temporary cache") { showCacheConfirmation = true }
                        .disabled(snapshot?.cacheBytes == nil || snapshot?.cacheBytes == 0)
                    if !cacheActionMessage.isEmpty { Text(cacheActionMessage).font(.footnote) }
                }

                Section("Large and duplicate files") {
                    Text("Pick files using the iOS document picker. This app inspects only your selection; exact duplicate candidates are verified with SHA-256.")
                        .font(.footnote).foregroundStyle(.secondary)
                    Button(isAnalyzingFiles ? "Measuring selected files…" : "Choose files to analyze") {
                        showFilePicker = true
                    }
                    .disabled(isAnalyzingFiles)
                    if !pickedFiles.isEmpty {
                        let apkCount = pickedFiles.filter { $0.name.lowercased().hasSuffix(".apk") }.count
                        Text("Selected: \(pickedFiles.count) · APK files: \(apkCount) · Large (≥100 MiB): \(largeFiles.count) · Exact duplicate groups: \(duplicateGroups.count)")
                            .font(.footnote)
                        ForEach(Array(largeFiles.prefix(25).enumerated()), id: \.offset) { entry in
                            Text("Large · \(entry.element.name) · \(formatBytes(entry.element.sizeBytes))")
                                .font(.footnote)
                        }
                        ForEach(Array(duplicateGroups.enumerated()), id: \.offset) { index, group in
                            Text("Exact duplicate group \(index + 1): \(group.map(\.name).joined(separator: ", ")) · \(formatBytes(group.first?.sizeBytes))")
                                .font(.footnote)
                        }
                    }
                }

                Section("Trash and Recently Deleted") {
                    Text("iOS controls Photos and Files trash. Review Photos → Recently Deleted and Files → Browse → Recently Deleted. This app cannot inspect or empty those protected locations.")
                }

                Section("Unused apps") {
                    Text("Review Settings → General → iPhone/iPad Storage to see app storage and use Apple's offload or delete controls. iOS does not let this app inspect or uninstall other apps.")
                }

                Section("Maintenance guidance") {
                    Text("Review iOS Settings → General → iPhone/iPad Storage for device-wide storage. This app can measure its own sandbox and user-picked files only; it cannot clear other apps' caches or protected system data.")
                    Text("Battery design capacity and full-charge capacity require a supported battery report source and are not measured here.")
                }

                Section("Reports") {
                    if let snapshot {
                        ShareLink(item: reportText(snapshot)) {
                            Label("Export local device report", systemImage: "square.and.arrow.up")
                        }
                    } else {
                        Text("Run a storage analysis to create a local device report.")
                    }
                }

                Section("Help and support") {
                    Text("Windows repair tools are not available on iPhone or iPad. No unrestricted device cleaning is offered.")
                }

                Section("Documents") {
                    Text("Picked files are analyzed only. This app does not delete user documents or claim a Recycle Bin workflow.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("WebZoneBW Cleaner")
            .onAppear { refreshBattery() }
            .fileImporter(isPresented: $showFilePicker, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
                guard case .success(let urls) = result else { return }
                isAnalyzingFiles = true
                Task {
                    let analysis = await Task.detached(priority: .userInitiated) {
                        StorageEngine().inspectPickedFiles(urls)
                    }.value
                    pickedFiles = analysis.files
                    largeFiles = analysis.large
                    duplicateGroups = analysis.duplicates
                    isAnalyzingFiles = false
                }
            }
            .alert("Clear this app's cache?", isPresented: $showCacheConfirmation) {
                Button("Clear app cache", role: .destructive) {
                    let result = StorageEngine().clearOwnCache(confirm: true)
                    cacheActionMessage = "\(result.status) · removed \(formatBytes(result.bytesRemoved)) · remaining \(formatBytes(result.bytesRemaining)) · device-wide space reclaimed unavailable"
                    snapshot = StorageEngine().storageSnapshot()
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Remove only this app's measured temporary cache (\(formatBytes(snapshot?.cacheBytes))). Other apps and personal documents are not targeted.")
            }
        }
    }

    private func pair() async {
        statusMessage = "Pairing..."
        do {
            let client = DeviceApiClient(baseURL: URL(string: "https://webzonebw.in")!)
            let registration = try await client.register(
                code: pairingCode,
                deviceName: UIDevice.current.name,
                model: UIDevice.current.model,
                osVersion: UIDevice.current.systemVersion,
                appVersion: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0",
                capabilities: ["storage-analysis", "app-storage-report", "cache-inspect", "picked-file-analysis"],
                permissions: ["documentPicker": true]
            )
            statusMessage = "Paired as \(registration.deviceId)"
        } catch {
            statusMessage = "Pairing failed: \(error)"
        }
    }

    private func refreshReport() {
        snapshot = StorageEngine().storageSnapshot()
        refreshBattery()
    }

    private func refreshBattery() {
        let device = UIDevice.current
        device.isBatteryMonitoringEnabled = true
        let level = device.batteryLevel
        batteryPercent = (0.0...1.0).contains(level) ? Int((level * 100).rounded()) : nil
        switch device.batteryState {
        case .charging: batteryState = "Charging"
        case .full: batteryState = "Full"
        case .unplugged: batteryState = "Unplugged"
        case .unknown: batteryState = "Unavailable"
        @unknown default: batteryState = "Unavailable"
        }
    }

    private func reportText(_ snapshot: StorageSnapshot) -> String {
        let charge = batteryPercent.map { "\($0)%" } ?? "Unavailable"
        return [
            "WebZoneBW iOS device report",
            "Generated: \(snapshot.generatedAt.ISO8601Format())",
            "Device: \(UIDevice.current.model)",
            "System: \(UIDevice.current.systemName) \(UIDevice.current.systemVersion)",
            "App cache: \(formatBytes(snapshot.cacheBytes))",
            "Available volume: \(formatBytes(snapshot.freeBytes))",
            "Total volume: \(formatBytes(snapshot.totalBytes))",
            "Battery charge: \(charge)",
            "Scope: app sandbox and OS-reported volume values only."
        ].joined(separator: "\n")
    }

    private func formatBytes(_ bytes: Int64?) -> String {
        guard let bytes else { return "Unavailable" }
        return ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
    }
}
