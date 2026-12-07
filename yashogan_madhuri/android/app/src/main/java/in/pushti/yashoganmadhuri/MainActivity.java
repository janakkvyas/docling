package in.pushti.yashoganmadhuri;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;
import androidx.annotation.VisibleForTesting;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * The app's only activity: a full-screen WebView showing the bundled site (see {@link Site}), plus the native
 * half of the bridge (sharing, saving, clipboard), system back and the colours behind the system bars.
 *
 * <p>Lifecycle: rotation, resizing and keyboard changes are handled in place ({@code android:configChanges} in the
 * manifest), so the page is never reloaded for them. When Android recreates the activity anyway (dark-mode or
 * locale change, or after the process was killed in the background) the page is reopened at the URL it showed,
 * including its #route; the page itself keeps its settings in localStorage.
 */
public class MainActivity extends Activity implements PageClient.Host, WebAppBridge.Target {
    private static final String TAG = "YashoganMadhuri";

    static final String STATE_URL = "yashogan.url";
    static final String STATE_PENDING_SAVE = "yashogan.pendingSave";
    static final int REQUEST_SAVE_DOCUMENT = 41;
    static final String FILE_PROVIDER_SUFFIX = ".fileprovider";
    /** A back press that the page has not answered within this time lets the next back press leave the app. */
    static final long BACK_ANSWER_TIMEOUT_MS = 2000;
    /**
     * A renderer that dies again within {@link #RENDERER_CRASH_LOOP_MS} of the last restart counts towards this
     * limit; once it is passed the activity gives up instead of looping. Restarts further apart (a low-memory phone
     * killing the renderer each time the app is in the background) start the count afresh.
     */
    static final int MAX_RENDERER_RESTARTS = 3;
    static final long RENDERER_CRASH_LOOP_MS = 60_000;
    private static final long PENDING_SAVE_MAX_AGE_MS = 24L * 60L * 60L * 1000L;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final SystemBars.Background barsBackground = new SystemBars.Background();
    private ExecutorService io;
    private FrameLayout root;
    @Nullable
    private WebView webView;
    @Nullable
    private WebAppBridge bridge;
    @Nullable
    private String lastSiteUrl;
    private String pageTheme = SystemBars.THEME_LIGHT;
    private boolean pageColorsApplied;
    private int rendererRestarts;
    private long lastRendererRestartAt;
    private long backAskedAt;
    @Nullable
    private File pendingSave;
    @Nullable
    private Object backInvokedCallback;
    private boolean backCallbackRegistered;
    /** What the page last said through setCanGoBack; null while it has said nothing (then it is always asked). */
    @Nullable
    private Boolean pageCanGoBack;
    /** What the page last asked through setKeepScreenOn; applied to the window only while the activity is started. */
    private boolean keepScreenOnRequested;
    private boolean started;

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        io = Executors.newSingleThreadExecutor(runnable -> new Thread(runnable, "yashogan-io"));

        root = new FrameLayout(this);
        setContentView(root);
        // Edge to edge on every version (Android 15 enforces it for targetSdk 35): the bars are transparent (theme)
        // and the WebView is inset by their size, so no content is ever drawn under them.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            barsBackground.setTopHeight(bars.top);
            return WindowInsetsCompat.CONSUMED;
        });

        String url = Site.START_URL;
        if (savedInstanceState != null) {
            String savedUrl = savedInstanceState.getString(STATE_URL);
            if (Site.isSiteUrl(savedUrl)) {
                url = savedUrl;
            }
            String savedPending = savedInstanceState.getString(STATE_PENDING_SAVE);
            if (savedPending != null) {
                pendingSave = new File(savedPending);
            }
        }

        registerBackCallback();
        openSite(url);

        File cache = getCacheDir();
        runOnIo(() -> {
            long now = System.currentTimeMillis();
            SharedFiles.deleteStale(new File(cache, SharedFiles.SHARE_DIR), now, SharedFiles.MAX_AGE_MS);
            SharedFiles.deleteStale(new File(cache, SharedFiles.PENDING_SAVE_DIR), now, PENDING_SAVE_MAX_AGE_MS);
        });
    }

    /** Creates the WebView and loads {@code url}; shows a message instead when the device has no usable WebView. */
    private void openSite(@NonNull String url) {
        WebView view;
        try {
            if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                WebView.setWebContentsDebuggingEnabled(true);
            }
            view = new WebView(this);
        } catch (RuntimeException e) {
            // The WebView provider is missing, disabled or in the middle of an update.
            Log.e(TAG, "WebView unavailable", e);
            showWebViewUnavailable();
            return;
        }
        WebViewSetup.configure(view.getSettings());
        // Transparent until the page has loaded, so the splash (the window background) stays visible meanwhile.
        view.setBackgroundColor(pageColorsApplied ? SystemBars.paletteColor(pageTheme) : Color.TRANSPARENT);
        view.setWebViewClient(new PageClient(this, this));
        view.setWebChromeClient(new WebChromeClient()); // alert()/confirm() dialogs
        WebAppBridge newBridge = new WebAppBridge(this, ui, BuildConfig.VERSION_NAME);
        view.addJavascriptInterface(newBridge, WebAppBridge.JS_NAME);
        root.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView = view;
        bridge = newBridge;
        lastSiteUrl = url;
        resetPageRequests();
        view.loadUrl(url);
    }

    private void showWebViewUnavailable() {
        TextView message = new TextView(this);
        message.setText(R.string.webview_unavailable);
        message.setTextColor(getColor(R.color.gold_light));
        message.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        message.setGravity(Gravity.CENTER);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        message.setPadding(padding, padding, padding, padding);
        root.setBackgroundColor(getColor(R.color.maroon));
        root.addView(message, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void discardWebView() {
        WebView view = webView;
        webView = null;
        if (bridge != null) {
            bridge.detach();
            bridge = null;
        }
        if (view != null) {
            root.removeView(view);
            view.destroy();
        }
        applyKeepScreenOn();
    }

    @Override
    protected void onStart() {
        super.onStart();
        started = true;
        applyKeepScreenOn();
    }

    @Override
    protected void onStop() {
        // Off the screen the app is not being read: let the device sleep. Coming back re-applies the page's request.
        started = false;
        applyKeepScreenOn();
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        // Only the URL is kept, not WebView.saveState(): its back/forward list can outgrow the binder limit for
        // saved state (TransactionTooLargeException), and the page restores its view from the URL's #route.
        String url = webView != null ? webView.getUrl() : null;
        if (!Site.isSiteUrl(url)) {
            url = lastSiteUrl;
        }
        if (Site.isSiteUrl(url)) {
            outState.putString(STATE_URL, url);
        }
        if (pendingSave != null) {
            outState.putString(STATE_PENDING_SAVE, pendingSave.getAbsolutePath());
        }
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backCallbackRegistered) {
            Api33.unregister(this, backInvokedCallback);
            backCallbackRegistered = false;
        }
        ui.removeCallbacksAndMessages(null);
        discardWebView();
        io.shutdown();
        super.onDestroy();
    }

    // ----------------------------------------------------------------------------------------------------------
    // System back
    // ----------------------------------------------------------------------------------------------------------

    private void registerBackCallback() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback = Api33.create(this::onSystemBack);
        }
        updateBackCallback();
    }

    /**
     * Android 13+: the host's back callback is registered only while the page may still want the gesture. Once the
     * page has said it cannot go back (its home screen), no app callback is registered, so the system handles back
     * itself, with its own back-to-home animation (predictive back).
     */
    private void updateBackCallback() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || backInvokedCallback == null || isDestroyed()) {
            return;
        }
        boolean wanted = !Boolean.FALSE.equals(pageCanGoBack);
        if (wanted && !backCallbackRegistered) {
            Api33.register(this, backInvokedCallback);
        } else if (!wanted && backCallbackRegistered) {
            Api33.unregister(this, backInvokedCallback);
        }
        backCallbackRegistered = wanted;
    }

    /** A new document (or a new WebView) has not told the host anything yet. */
    private void resetPageRequests() {
        backAskedAt = 0;
        pageCanGoBack = null;
        updateBackCallback();
        keepScreenOnRequested = false;
        applyKeepScreenOn();
    }

    private void applyKeepScreenOn() {
        if (keepScreenOnRequested && started && webView != null) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    /**
     * Android 7–12. From Android 13 on, back arrives through the OnBackInvokedCallback registered in
     * {@link #registerBackCallback} (the manifest opts in with enableOnBackInvokedCallback), and Android no longer
     * calls this method. Lint's suggested replacement, OnBackPressedDispatcher, needs androidx.activity, which this
     * app does not use.
     */
    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        if (Boolean.FALSE.equals(pageCanGoBack)) {
            super.onBackPressed(); // the page is on its home screen: the platform's own behaviour
            return;
        }
        onSystemBack();
    }

    /** Asks the page first; leaves only when it does not consume the back gesture. */
    @VisibleForTesting
    void onSystemBack() {
        WebView view = webView;
        if (view == null) {
            leave();
            return;
        }
        long now = SystemClock.uptimeMillis();
        if (backAskedAt != 0 && now - backAskedAt > BACK_ANSWER_TIMEOUT_MS) {
            // The page has not answered the previous back press (busy or gone): never trap the user.
            backAskedAt = 0;
            leave();
            return;
        }
        backAskedAt = now;
        view.evaluateJavascript(Js.ASK_BACK, value -> {
            backAskedAt = 0;
            if (view == webView && !isFinishing()) {
                onBackAnswer(Js.parseBackAnswer(value));
            }
        });
    }

    private void onBackAnswer(int answer) {
        if (answer == Js.BACK_CONSUMED) {
            return;
        }
        WebView view = webView;
        if (answer == Js.BACK_NO_HANDLER && view != null && view.canGoBack()) {
            view.goBack();
            return;
        }
        leave();
    }

    /**
     * The platform's default for back: since Android 12 a launcher's root activity is moved to the background
     * (and keeps its state) rather than finished; otherwise the activity finishes.
     */
    private void leave() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && isTaskRoot()) {
            moveTaskToBack(false);
        } else {
            finish();
        }
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private static final class Api33 {
        static Object create(Runnable onBack) {
            OnBackInvokedCallback callback = onBack::run;
            return callback;
        }

        static void register(Activity activity, Object callback) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) callback);
        }

        static void unregister(Activity activity, Object callback) {
            activity.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) callback);
        }
    }

    // ----------------------------------------------------------------------------------------------------------
    // PageClient.Host
    // ----------------------------------------------------------------------------------------------------------

    @Override
    public void onSitePageStarted(@NonNull String url) {
        resetPageRequests();
    }

    @Override
    public void onSitePageFinished(@NonNull String url) {
        lastSiteUrl = url;
        if (!pageColorsApplied) {
            int color = SystemBars.paletteColor(pageTheme);
            applyBarColors(color, color);
        }
        sampleBarColors(50);
    }

    @Override
    public void onSiteUrlChanged(@NonNull String url) {
        lastSiteUrl = url;
    }

    @Override
    public void openExternalLink(@NonNull Uri uri) {
        Intent intent = "mailto".equalsIgnoreCase(uri.getScheme())
                ? new Intent(Intent.ACTION_SENDTO, uri)
                : new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onRendererGone(@NonNull WebView view) {
        if (view != webView) {
            return;
        }
        String url = lastSiteUrl != null ? lastSiteUrl : Site.START_URL;
        discardWebView();
        long now = SystemClock.elapsedRealtime();
        if (lastRendererRestartAt != 0 && now - lastRendererRestartAt > RENDERER_CRASH_LOOP_MS) {
            rendererRestarts = 0;
        }
        lastRendererRestartAt = now;
        if (isFinishing() || ++rendererRestarts > MAX_RENDERER_RESTARTS) {
            finish();
            return;
        }
        openSite(url);
    }

    // ----------------------------------------------------------------------------------------------------------
    // Bar colours
    // ----------------------------------------------------------------------------------------------------------

    private void applyBarColors(int top, int bottom) {
        int navigation = SystemBars.navigationAreaColor(bottom);
        barsBackground.setColors(top, navigation);
        if (!pageColorsApplied) {
            pageColorsApplied = true;
            root.setBackground(barsBackground);
        }
        // Replaces the splash drawable behind everything (and avoids drawing it under the page).
        getWindow().setBackgroundDrawable(new ColorDrawable(bottom));
        if (webView != null) {
            webView.setBackgroundColor(bottom);
        }
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(SystemBars.isLight(top));
        controller.setAppearanceLightNavigationBars(SystemBars.isLight(navigation));
    }

    /** Reads the page's colours at its top and bottom edge and paints the bars with them. */
    private void sampleBarColors(long delayMs) {
        ui.postDelayed(() -> {
            WebView view = webView;
            if (view == null) {
                return;
            }
            view.evaluateJavascript(Js.SAMPLE_EDGE_COLORS, value -> {
                if (view != webView) {
                    return;
                }
                Integer[] colors = Js.parseEdgeColors(value);
                int fallback = SystemBars.paletteColor(pageTheme);
                int bottom = colors[1] != null ? colors[1] : colors[0] != null ? colors[0] : fallback;
                int top = colors[0] != null ? colors[0] : bottom;
                applyBarColors(top, bottom);
            });
        }, delayMs);
    }

    // ----------------------------------------------------------------------------------------------------------
    // WebAppBridge.Target (UI thread)
    // ----------------------------------------------------------------------------------------------------------

    @Override
    public boolean isShowingSite() {
        return webView != null && Site.isSiteUrl(webView.getUrl());
    }

    @Override
    public void setPageTheme(@NonNull String theme) {
        pageTheme = theme;
        sampleBarColors(0);
        sampleBarColors(400); // again after a CSS colour transition, if the page animates the change
    }

    @Override
    public void setPageCanGoBack(boolean canGoBack) {
        pageCanGoBack = canGoBack;
        updateBackCallback();
    }

    @Override
    public void setPageKeepsScreenOn(boolean keepOn) {
        keepScreenOnRequested = keepOn;
        applyKeepScreenOn();
    }

    @Override
    public void shareText(@NonNull String text, @NonNull String subject) {
        launchChooser(WebAppBridge.SHARE_TEXT, ShareIntents.text(text, subject, getText(R.string.share_title)));
    }

    @Override
    public void shareImage(@NonNull String base64, @NonNull String fileName, @NonNull String caption) {
        Context app = getApplicationContext();
        String authority = app.getPackageName() + FILE_PROVIDER_SUFFIX;
        CharSequence title = getText(R.string.share_title);
        runImageJob(WebAppBridge.SHARE_IMAGE, () -> {
            ImagePayload image = ImagePayload.parse(base64);
            File cache = app.getCacheDir();
            SharedFiles.deleteStale(new File(cache, SharedFiles.SHARE_DIR), System.currentTimeMillis(),
                    SharedFiles.MAX_AGE_MS);
            File file = SharedFiles.newShareFile(cache, SharedFiles.safeName(fileName, image.type.extension));
            image.writeTo(file);
            Uri uri = FileProvider.getUriForFile(app, authority, file);
            ui.post(() -> {
                if (!isDestroyed()) {
                    launchChooser(WebAppBridge.SHARE_IMAGE,
                            ShareIntents.image(uri, image.type.mime, caption, file.getName(), title));
                }
            });
        });
    }

    @Override
    public void saveImage(@NonNull String base64, @NonNull String fileName) {
        Context app = getApplicationContext();
        runImageJob(WebAppBridge.SAVE_IMAGE, () -> {
            ImagePayload image = ImagePayload.parse(base64);
            String name = SharedFiles.safeName(fileName, image.type.extension);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ImageStore.saveToPictures(app.getContentResolver(), image, name);
                ui.post(() -> reportResult(WebAppBridge.SAVE_IMAGE, true, ImageStore.RELATIVE_PATH + "/" + name));
            } else {
                File file = SharedFiles.newPendingSaveFile(app.getCacheDir(), name);
                image.writeTo(file);
                ui.post(() -> askWhereToSave(file, image.type.mime));
            }
        });
    }

    /** Android 7–9: the system "save as" dialog; the copy happens in {@link #onActivityResult}. */
    private void askWhereToSave(@NonNull File file, @NonNull String mime) {
        if (isDestroyed()) {
            SharedFiles.deleteWithDirectory(file);
            return;
        }
        if (pendingSave != null && pendingSave.isFile()) {
            // A "save as" dialog is already open (a second tap on Save): its result would be paired with this
            // file and the second dialog's with none, leaving an empty file where the user chose to save.
            SharedFiles.deleteWithDirectory(file);
            reportResult(WebAppBridge.SAVE_IMAGE, false, "a save dialog is already open");
            return;
        }
        pendingSave = file;
        try {
            startActivityForResult(ImageStore.createDocumentIntent(file.getName(), mime), REQUEST_SAVE_DOCUMENT);
        } catch (ActivityNotFoundException e) {
            pendingSave = null;
            SharedFiles.deleteWithDirectory(file);
            reportResult(WebAppBridge.SAVE_IMAGE, false, "no app on this device can save files");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, @Nullable Intent data) {
        if (requestCode != REQUEST_SAVE_DOCUMENT) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        File file = pendingSave;
        pendingSave = null;
        Uri target = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (file == null || !file.isFile()) {
            if (target != null) {
                // The dialog has already created an empty document; do not leave it behind.
                ContentResolver resolver = getContentResolver();
                runOnIo(() -> deleteDocumentQuietly(resolver, target));
                reportResult(WebAppBridge.SAVE_IMAGE, false, "the image to save was lost; please try again");
            }
            return;
        }
        if (target == null) {
            SharedFiles.deleteWithDirectory(file);
            reportResult(WebAppBridge.SAVE_IMAGE, false, "cancelled");
            return;
        }
        ContentResolver resolver = getContentResolver();
        runImageJob(WebAppBridge.SAVE_IMAGE, () -> {
            try {
                ImageStore.copy(file, resolver, target);
            } catch (IOException e) {
                deleteDocumentQuietly(resolver, target);
                throw e;
            } finally {
                SharedFiles.deleteWithDirectory(file);
            }
            ui.post(() -> reportResult(WebAppBridge.SAVE_IMAGE, true, "saved"));
        });
    }

    private static void deleteDocumentQuietly(ContentResolver resolver, Uri document) {
        try {
            DocumentsContract.deleteDocument(resolver, document);
        } catch (Exception e) {
            Log.w(TAG, "Could not remove the incomplete document", e);
        }
    }

    @Override
    public void copyText(@NonNull String text) {
        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
        if (clipboard == null) {
            reportResult(WebAppBridge.COPY_TEXT, false, "no clipboard");
            return;
        }
        try {
            clipboard.setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), text));
            reportResult(WebAppBridge.COPY_TEXT, true, "copied");
        } catch (RuntimeException e) {
            Log.w(TAG, "copyText failed", e);
            reportResult(WebAppBridge.COPY_TEXT, false, "the clipboard refused the text");
        }
    }

    /**
     * Calls {@code window.onAndroidResult(action, ok, message)}; when the page does not define it, a short native
     * message is shown for the outcomes the user would otherwise not notice.
     */
    @Override
    public void reportResult(@NonNull String action, boolean ok, @NonNull String message) {
        if (isDestroyed()) {
            return;
        }
        WebView view = webView;
        if (view == null) {
            nativeFeedback(action, ok, message);
            return;
        }
        view.evaluateJavascript(Js.resultCall(action, ok, message), handled -> {
            if (!"true".equals(handled)) {
                nativeFeedback(action, ok, message);
            }
        });
    }

    private void nativeFeedback(String action, boolean ok, String message) {
        if (isDestroyed() || "cancelled".equals(message)) {
            return;
        }
        int text;
        switch (action) {
            case WebAppBridge.SAVE_IMAGE:
                text = !ok ? R.string.save_failed
                        : Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? R.string.saved_to_pictures : R.string.saved;
                break;
            case WebAppBridge.COPY_TEXT:
                if (ok && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    return; // Android 13+ confirms copies itself
                }
                text = ok ? R.string.copied : R.string.copy_failed;
                break;
            default:
                if (ok) {
                    return; // the share sheet is its own feedback
                }
                text = R.string.share_failed;
        }
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private void launchChooser(@NonNull String action, @NonNull Intent chooser) {
        try {
            startActivity(chooser);
            reportResult(action, true, "share sheet opened");
        } catch (RuntimeException e) { // no share target, or an intent too large for the binder
            Log.w(TAG, action + " failed", e);
            reportResult(action, false, "the share sheet could not be opened");
        }
    }

    // ----------------------------------------------------------------------------------------------------------
    // Background work
    // ----------------------------------------------------------------------------------------------------------

    private interface ImageJob {
        void run() throws IOException;
    }

    /** Runs {@code job} on the I/O thread; a failure is reported to the page as {@code action} failing. */
    private void runImageJob(@NonNull String action, @NonNull ImageJob job) {
        runOnIo(() -> {
            try {
                job.run();
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, action + " failed", e);
                String message = e instanceof IOException && e.getMessage() != null ? e.getMessage() : "failed";
                ui.post(() -> reportResult(action, false, message));
            }
        });
    }

    private void runOnIo(@NonNull Runnable work) {
        try {
            io.execute(work);
        } catch (RejectedExecutionException e) {
            Log.w(TAG, "Activity is closing; background work dropped");
        }
    }

    @VisibleForTesting
    boolean isBackCallbackRegisteredForTest() {
        return backCallbackRegistered;
    }

    @VisibleForTesting
    @Nullable
    WebView webViewForTest() {
        return webView;
    }
}
