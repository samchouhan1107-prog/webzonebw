import SwiftUI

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

    var body: some View {
        NavigationStack {
            List {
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
                        Text("Cache: \(snapshot.cacheBytes) bytes")
                        Text("Free: \(snapshot.freeBytes) bytes")
                    } else {
                        Button("Analyze storage") {
                            let engine = StorageEngine()
                            snapshot = engine.storageSnapshot()
                        }
                    }
                }

                Section("Documents") {
                    Text("Pick folders with the document picker to enable duplicate scanning. All deletions require your explicit confirmation.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("WebZoneBW Cleaner")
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
                capabilities: ["storage-analysis", "app-storage-report", "cache-inspect"],
                permissions: ["documentPicker": true]
            )
            statusMessage = "Paired as \(registration.deviceId)"
        } catch {
            statusMessage = "Pairing failed: \(error)"
        }
    }
}
