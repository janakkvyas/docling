import LinkPresentation
import UIKit

/// What goes into the share sheet.
///
/// A picture is shared as a **file URL** to a PNG written in the app's temporary folder, under the name the page
/// suggests (`yashogan-pada-12.png`). Apple's share sheet offers "Save Image" for an image file, and Messages,
/// Mail, WhatsApp and Files receive the file itself with that name and type; a `UIImage` would instead be
/// re-encoded by each target (often as JPEG) under a generic name.
///
/// The caption (the pada heading and the book title) goes along as a second item, but only to targets that send
/// a message: it is withheld from Save Image, Copy, Print, AirDrop, Save to Files and the like, which would
/// otherwise save or copy a stray text alongside the picture. Mail also gets it as the subject.
enum ShareItems {
    static func image(file: URL, typeIdentifier: String, caption: String) -> [Any] {
        var items: [Any] = [ImageFileItem(file: file, typeIdentifier: typeIdentifier, title: caption)]
        if !caption.isEmpty { items.append(CaptionItem(caption: caption)) }
        return items
    }

    static func text(_ text: String, subject: String) -> [Any] {
        [TextItem(text: text, subject: subject)]
    }

    /// Activities that would store the caption as a separate item rather than send it with the picture.
    static let activitiesWithoutCaption: Set<UIActivity.ActivityType> = [
        .saveToCameraRoll, .copyToPasteboard, .print, .assignToContact, .airDrop, .addToReadingList,
        .openInIBooks, .markupAsPDF,
        UIActivity.ActivityType("com.apple.DocumentManagerUICore.SaveToFiles"),
        UIActivity.ActivityType("com.apple.CloudDocsUI.AddToiCloudDrive"),
    ]

    static func captionApplies(to activityType: UIActivity.ActivityType?) -> Bool {
        guard let type = activityType else { return false }
        return !activitiesWithoutCaption.contains(type)
    }
}

final class ImageFileItem: NSObject, UIActivityItemSource {
    let file: URL
    let typeIdentifier: String
    let title: String

    init(file: URL, typeIdentifier: String, title: String) {
        self.file = file
        self.typeIdentifier = typeIdentifier
        self.title = title
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { file }

    func activityViewController(_ controller: UIActivityViewController,
                                itemForActivityType activityType: UIActivity.ActivityType?) -> Any? { file }

    func activityViewController(_ controller: UIActivityViewController,
                                subjectForActivityType activityType: UIActivity.ActivityType?) -> String { title }

    func activityViewController(_ controller: UIActivityViewController,
                                dataTypeIdentifierForActivityType activityType: UIActivity.ActivityType?) -> String {
        typeIdentifier
    }

    /// The header of the share sheet: the picture's thumbnail and the caption.
    func activityViewControllerLinkMetadata(_ controller: UIActivityViewController) -> LPLinkMetadata? {
        let metadata = LPLinkMetadata()
        metadata.title = title.isEmpty ? file.lastPathComponent : title
        metadata.originalURL = file
        metadata.url = file
        let provider = NSItemProvider(contentsOf: file)
        metadata.imageProvider = provider
        metadata.iconProvider = provider
        return metadata
    }
}

final class CaptionItem: NSObject, UIActivityItemSource {
    let caption: String

    init(caption: String) {
        self.caption = caption
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { caption }

    func activityViewController(_ controller: UIActivityViewController,
                                itemForActivityType activityType: UIActivity.ActivityType?) -> Any? {
        ShareItems.captionApplies(to: activityType) ? caption : nil
    }
}

final class TextItem: NSObject, UIActivityItemSource {
    let text: String
    let subject: String

    init(text: String, subject: String) {
        self.text = text
        self.subject = subject
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { text }

    func activityViewController(_ controller: UIActivityViewController,
                                itemForActivityType activityType: UIActivity.ActivityType?) -> Any? { text }

    func activityViewController(_ controller: UIActivityViewController,
                                subjectForActivityType activityType: UIActivity.ActivityType?) -> String { subject }

    /// The header of the share sheet: the pada's heading and the app's icon (without an icon iOS draws a blank grey
    /// square there).
    func activityViewControllerLinkMetadata(_ controller: UIActivityViewController) -> LPLinkMetadata? {
        let metadata = LPLinkMetadata()
        metadata.title = subject.isEmpty ? String(text.prefix(80)) : subject
        if let icon = TextItem.iconFile {
            metadata.iconProvider = NSItemProvider(contentsOf: icon)
        }
        return metadata
    }

    /// The reader's own 192 px icon, bundled with the web app (www/icons/icon-192.png).
    static var iconFile: URL? {
        Bundle.main.url(forResource: "icon-192", withExtension: "png", subdirectory: "www/icons")
    }
}

/// The folder for pictures being shared: one sub-folder per share, so the receiving app sees exactly the
/// suggested name and a second share never overwrites a file another app may still be reading. The folder is
/// emptied when the app starts and each picture is deleted when its share sheet closes.
enum SharedFiles {
    static var root: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("shared", isDirectory: true)
    }

    static func write(_ payload: ImagePayload, suggestedName: String) throws -> URL {
        let dir = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appendingPathComponent(FileNames.safe(suggestedName, extension: payload.kind.fileExtension))
        try payload.data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return file
    }

    static func remove(_ file: URL) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
    }

    static func removeAll() {
        try? FileManager.default.removeItem(at: root)
    }
}
