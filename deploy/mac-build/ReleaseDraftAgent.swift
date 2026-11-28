import AppKit
import Foundation

@main
@MainActor
final class ReleaseDraftAgent: NSObject, NSApplicationDelegate {
    private let runner = Process()

    func applicationDidFinishLaunching(_ notification: Notification) {
        let directory = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/AndersonArtifactBuilder/analytics-release-v1")
        do {
            let lockPath = URL(fileURLWithPath: "/Volumes/Storage/General Storage/Builder/exchange/locks/release.lock")
            try FileHandle(forUpdating: lockPath).close()
            let output = try logFile(directory.appendingPathComponent("agent.log"))
            let errors = try logFile(directory.appendingPathComponent("agent-error.log"))
            runner.executableURL = URL(fileURLWithPath: "/bin/bash")
            runner.arguments = [directory.appendingPathComponent("poll-signed-drafts.sh").path]
            runner.currentDirectoryURL = directory
            runner.standardOutput = output
            runner.standardError = errors
            runner.terminationHandler = { process in
                let status = process.terminationStatus
                try? output.write(contentsOf: Data("Release draft task exited: \(status)\n".utf8))
                Task { @MainActor in
                    NSApplication.shared.terminate(nil)
                }
            }
            try runner.run()
        } catch {
            let message = Data("Could not start the Analytics release draft task: \(error)\n".utf8)
            if let errors = try? logFile(directory.appendingPathComponent("agent-error.log")) {
                try? errors.write(contentsOf: message)
            }
            NSApplication.shared.terminate(nil)
        }
    }

    private func logFile(_ url: URL) throws -> FileHandle {
        if !FileManager.default.fileExists(atPath: url.path) {
            _ = FileManager.default.createFile(atPath: url.path, contents: nil, attributes: [
                .posixPermissions: 0o600
            ])
        }
        let file = try FileHandle(forWritingTo: url)
        try file.seekToEnd()
        return file
    }

    static func main() {
        let app = NSApplication.shared
        let delegate = ReleaseDraftAgent()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }
}
