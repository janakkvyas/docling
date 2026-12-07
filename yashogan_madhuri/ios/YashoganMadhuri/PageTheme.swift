import UIKit

/// The page's three themes (web/css/app.css) and the colours the host shows around the page in each.
enum PageTheme: String, CaseIterable {
    case light, sepia, dark

    /// `--bar` in app.css: the top bar under the status bar (and the splash screen).
    var barHex: UInt32 {
        switch self {
        case .light: return 0x6C1826
        case .sepia: return 0x5B2816
        case .dark: return 0x24120F
        }
    }

    /// `--paper` in app.css: the page background, shown behind the page while it rubber-bands or rotates.
    var paperHex: UInt32 {
        switch self {
        case .light: return 0xFBF5E8
        case .sepia: return 0xF1E2C4
        case .dark: return 0x16110E
        }
    }

    var barColor: UIColor { UIColor(hex: barHex) }
    var paperColor: UIColor { UIColor(hex: paperHex) }

    /// The page draws its dark top bar under the status bar in every theme, so the status bar text is light.
    var statusBarStyle: UIStatusBarStyle { .lightContent }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
