package in.pushti.yashoganmadhuri;

import android.os.Handler;
import android.util.Log;
import android.webkit.JavascriptInterface;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.UiThread;

import java.util.function.Consumer;

/**
 * {@code window.AndroidBridge}: the page's way to the share sheet, the gallery and the clipboard (DESIGN.md,
 * contract 3), plus the optional {@code setTheme} (bar colours), {@code setCanGoBack} (system back) and
 * {@code setKeepScreenOn}.
 *
 * <p>Threading: WebView calls these methods on its "JavaBridge" thread while the page's JavaScript waits for the
 * return. Each method therefore only checks its arguments and posts the work to the UI thread; images are then
 * decoded on the activity's I/O executor. Results reach the page later through {@code window.onAndroidResult}.
 *
 * <p>Exposure: the object is added to the app's one WebView, which can only ever show the bundled site
 * ({@link PageClient} refuses every other navigation and answers every other request with a 404, and the app has
 * no INTERNET permission). As a second line, each call is dropped unless the WebView's current page is the
 * bundled site, checked on the UI thread.
 *
 * <p>Arguments: JavaScript {@code undefined} reaches Java as the string "undefined" and null as null; both count
 * as "not given". Shorter overloads accept calls that leave out the optional trailing arguments, which would
 * otherwise fail with "method not found".
 */
final class WebAppBridge {
    static final String JS_NAME = "AndroidBridge";

    static final String SHARE_TEXT = "shareText";
    static final String SHARE_IMAGE = "shareImage";
    static final String SAVE_IMAGE = "saveImage";
    static final String COPY_TEXT = "copyText";

    /** Larger texts would not fit through the binder into the share sheet or the clipboard. */
    static final int MAX_TEXT_CHARS = 100_000;
    /** About 30 MB of image; far above what a kirtan card needs, well below what the I/O path can stream. */
    static final int MAX_IMAGE_CHARS = 40_000_000;

    private static final String TAG = "YashoganMadhuri";

    /** What the bridge drives; every method is called on the UI thread. */
    interface Target {
        boolean isShowingSite();

        void shareText(@NonNull String text, @NonNull String subject);

        void shareImage(@NonNull String base64, @NonNull String fileName, @NonNull String caption);

        void saveImage(@NonNull String base64, @NonNull String fileName);

        void copyText(@NonNull String text);

        void setPageTheme(@NonNull String theme);

        void setPageCanGoBack(boolean canGoBack);

        void setPageKeepsScreenOn(boolean keepOn);

        void reportResult(@NonNull String action, boolean ok, @NonNull String message);
    }

    private final Handler ui;
    private final String versionName;
    @Nullable
    private volatile Target target;

    WebAppBridge(@NonNull Target target, @NonNull Handler ui, @NonNull String versionName) {
        this.target = target;
        this.ui = ui;
        this.versionName = versionName;
    }

    /** Stops all further calls (the WebView is being destroyed). */
    @UiThread
    void detach() {
        target = null;
    }

    @JavascriptInterface
    public void shareText(String text) {
        shareText(text, null);
    }

    @JavascriptInterface
    public void shareText(String text, String subject) {
        String body = arg(text);
        String title = arg(subject);
        if (body.isEmpty()) {
            reject(SHARE_TEXT, "nothing to share");
        } else if (body.length() > MAX_TEXT_CHARS || title.length() > MAX_TEXT_CHARS) {
            reject(SHARE_TEXT, "text too long");
        } else {
            post(t -> t.shareText(body, title));
        }
    }

    @JavascriptInterface
    public void shareImage(String base64Png) {
        shareImage(base64Png, null, null);
    }

    @JavascriptInterface
    public void shareImage(String base64Png, String fileName) {
        shareImage(base64Png, fileName, null);
    }

    @JavascriptInterface
    public void shareImage(String base64Png, String fileName, String caption) {
        String data = arg(base64Png);
        String name = arg(fileName);
        String text = arg(caption);
        if (data.isEmpty()) {
            reject(SHARE_IMAGE, "no image data");
        } else if (data.length() > MAX_IMAGE_CHARS) {
            reject(SHARE_IMAGE, "image too large");
        } else if (text.length() > MAX_TEXT_CHARS) {
            reject(SHARE_IMAGE, "caption too long");
        } else {
            post(t -> t.shareImage(data, name, text));
        }
    }

    @JavascriptInterface
    public void saveImage(String base64Png) {
        saveImage(base64Png, null);
    }

    @JavascriptInterface
    public void saveImage(String base64Png, String fileName) {
        String data = arg(base64Png);
        String name = arg(fileName);
        if (data.isEmpty()) {
            reject(SAVE_IMAGE, "no image data");
        } else if (data.length() > MAX_IMAGE_CHARS) {
            reject(SAVE_IMAGE, "image too large");
        } else {
            post(t -> t.saveImage(data, name));
        }
    }

    @JavascriptInterface
    public void copyText(String text) {
        String body = arg(text);
        if (body.isEmpty()) {
            reject(COPY_TEXT, "nothing to copy");
        } else if (body.length() > MAX_TEXT_CHARS) {
            reject(COPY_TEXT, "text too long");
        } else {
            post(t -> t.copyText(body));
        }
    }

    @JavascriptInterface
    public String appVersion() {
        return versionName;
    }

    /** Optional: the page tells which of its themes ("light", "dark", "sepia") it shows. */
    @JavascriptInterface
    public void setTheme(String theme) {
        if (SystemBars.isTheme(theme)) {
            post(t -> t.setPageTheme(theme));
        }
    }

    /**
     * Optional: whether the page can still go back (a sheet is open, or it is not on its home screen). While it
     * says false, the host does not intercept the system back gesture, so Android's own back behaviour and
     * animation take the user out of the app. A page that never calls this is asked on every back gesture.
     */
    @JavascriptInterface
    public void setCanGoBack(boolean canGoBack) {
        post(t -> t.setPageCanGoBack(canGoBack));
    }

    /** Optional: keep the screen awake (while a pada is open and the reader asked for it) or let it sleep again. */
    @JavascriptInterface
    public void setKeepScreenOn(boolean keepOn) {
        post(t -> t.setPageKeepsScreenOn(keepOn));
    }

    @NonNull
    static String arg(@Nullable String value) {
        return value == null || value.equals("undefined") ? "" : value;
    }

    private void reject(String action, String message) {
        post(t -> t.reportResult(action, false, message));
    }

    private void post(Consumer<Target> call) {
        ui.post(() -> {
            Target t = target;
            if (t == null) {
                return;
            }
            if (!t.isShowingSite()) {
                Log.w(TAG, "Bridge call ignored: the WebView is not showing the bundled site");
                return;
            }
            call.accept(t);
        });
    }
}
