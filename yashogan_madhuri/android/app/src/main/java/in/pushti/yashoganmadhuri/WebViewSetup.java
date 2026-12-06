package in.pushti.yashoganmadhuri;

import android.annotation.SuppressLint;
import android.os.Build;
import android.webkit.WebSettings;

import androidx.annotation.NonNull;

/** WebView settings: what the bundled site needs and nothing more. */
final class WebViewSetup {
    private WebViewSetup() {
    }

    /**
     * JavaScript is required (the site is a JavaScript app). Lint's XSS warning does not apply: the WebView only
     * ever shows files from this APK (PageClient), never content from the web or from other apps.
     * The deprecated file-URL switches and setForceDark are set explicitly on the API levels where they still
     * apply, as Android's WebView hardening guidance recommends.
     */
    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    static void configure(@NonNull WebSettings s) {
        // The site is a JavaScript app that keeps favourites and settings in localStorage.
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);

        // Content comes only from the virtual https origin (PageClient); no file:// or content:// access at all.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false); // target=_blank and window.open go through shouldOverrideUrlLoading
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Nothing is ever loaded from the web, so there is nothing to check (also off in the manifest).
            s.setSafeBrowsingEnabled(false);
        }

        // The page has its own font-size control: ignore the system font scale and never zoom.
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);

        // The page has its own light, sepia and dark themes: never darken it algorithmically.
        // (Framework calls, not WebSettingsCompat: on Android 13+ WebViewFeature reports ALGORITHMIC_DARKENING as
        // supported by the framework, yet WebSettingsCompat's setter only works through the WebView APK and throws
        // UnsupportedOperationException when that is older.)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            s.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            s.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
    }
}
