import Photos

/// Adds pictures to the Photos library with add-only access: the app can never see the reader's photos.
enum PhotoSaver {
    /// Asks for add-only access if needed (the system shows the localised NSPhotoLibraryAddUsageDescription once),
    /// adds the picture and reports on the main queue: (true, "saved") or (false, the reason).
    static func save(_ payload: ImagePayload, fileName: String, completion: @escaping (Bool, String) -> Void) {
        let finish: (Bool, String) -> Void = { ok, message in DispatchQueue.main.async { completion(ok, message) } }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            switch status {
            case .authorized, .limited:
                PHPhotoLibrary.shared().performChanges({
                    let options = PHAssetResourceCreationOptions()
                    options.originalFilename = fileName
                    options.uniformTypeIdentifier = payload.kind.uniformTypeIdentifier
                    PHAssetCreationRequest.forAsset().addResource(with: .photo, data: payload.data, options: options)
                }, completionHandler: { success, error in
                    if success {
                        finish(true, "saved")
                    } else {
                        finish(false, error?.localizedDescription ?? "the picture could not be saved")
                    }
                })
            case .denied:
                finish(false, "no permission to add to Photos (Settings › Yashogan › Photos)")
            case .restricted:
                finish(false, "adding to Photos is restricted on this device")
            case .notDetermined:
                finish(false, "no permission to add to Photos")
            @unknown default:
                finish(false, "no permission to add to Photos")
            }
        }
    }
}
