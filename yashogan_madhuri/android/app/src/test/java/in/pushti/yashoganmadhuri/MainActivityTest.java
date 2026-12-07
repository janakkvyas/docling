package in.pushti.yashoganmadhuri;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.window.OnBackInvokedCallback;

import androidx.core.content.IntentCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity;
import org.robolectric.shadows.ShadowWebView;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.util.Base64;
import java.util.Collections;
import java.util.Map;
import java.util.function.BooleanSupplier;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class MainActivityTest {
    @Rule
    public TemporaryFolder temp = new TemporaryFolder();

    private ActivityController<MainActivity> controller;
    private MainActivity activity;

    @Before
    public void setUp() throws Exception {
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            // The manifest opts in with android:enableOnBackInvokedCallback="true"; Robolectric's manifest parsing
            // does not carry that flag over, so set it as the platform's package parser would (hidden API).
            android.content.pm.ApplicationInfo info =
                    org.robolectric.RuntimeEnvironment.getApplication().getApplicationInfo();
            info.getClass().getMethod("setEnableOnBackInvokedCallback", boolean.class).invoke(info, true);
        }
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
    }

    private ShadowWebView webView() {
        return shadowOf(activity.webViewForTest());
    }

    private WebAppBridge bridge() {
        return (WebAppBridge) webView().getJavascriptInterface(WebAppBridge.JS_NAME);
    }

    private PageClient pageClient() {
        return (PageClient) webView().getWebViewClient();
    }

    /** Runs the main looper until {@code condition} holds; the I/O executor works on its own thread meanwhile. */
    private static void await(BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 30_000;
        while (System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle();
            if (condition.getAsBoolean()) {
                return;
            }
            Thread.sleep(10);
        }
        throw new AssertionError("timed out");
    }

    /**
     * The callbacks registered with the window's back dispatcher (Android 13+), with their priorities, read through
     * the hidden ViewRootImpl API as the system does; the activity itself only exposes a forwarding proxy.
     */
    @SuppressWarnings("unchecked")
    private Map<OnBackInvokedCallback, Integer> windowBackCallbacks() throws Exception {
        Object viewRoot = android.view.View.class.getMethod("getViewRootImpl")
                .invoke(activity.getWindow().getDecorView());
        Object dispatcher = viewRoot.getClass().getMethod("getOnBackInvokedDispatcher").invoke(viewRoot);
        java.lang.reflect.Field all = dispatcher.getClass().getDeclaredField("mAllCallbacks");
        all.setAccessible(true);
        return new java.util.HashMap<>((Map<OnBackInvokedCallback, Integer>) all.get(dispatcher));
    }

    /**
     * The app's own back callback as registered with the window, or null when there is none. (The window may also
     * hold framework callbacks, such as ViewRootImpl's compatibility callback that turns back into KEYCODE_BACK.)
     */
    private OnBackInvokedCallback appBackCallback() throws Exception {
        OnBackInvokedCallback found = null;
        for (Map.Entry<OnBackInvokedCallback, Integer> e : windowBackCallbacks().entrySet()) {
            if (e.getKey().getClass().getName().startsWith(MainActivity.class.getName())) {
                assertEquals(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, (int) e.getValue());
                assertNull("more than one app callback", found);
                found = e.getKey();
            }
        }
        return found;
    }

    private boolean keepsScreenOn() {
        return (activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0;
    }

    private Intent awaitStartedActivity() throws InterruptedException {
        Intent[] started = new Intent[1];
        await(() -> (started[0] = shadowOf(activity).getNextStartedActivity()) != null);
        return started[0];
    }

    private void awaitResult(String action, boolean ok) throws InterruptedException {
        String expected = Js.quote(action) + "," + ok + ",";
        await(() -> {
            String js = webView().getLastEvaluatedJavascript();
            return js != null && js.contains("onAndroidResult") && js.contains(expected);
        });
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[65536];
        int n;
        while ((n = in.read(buffer)) > 0) {
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    // ---------------------------------------------------------------------------------------------------------

    @Test
    public void loadsTheBundledSiteFromTheVirtualHttpsOrigin() {
        assertEquals("https://appassets.androidplatform.net/www/index.html", webView().getLastLoadedUrl());
        assertNotNull(bridge());
        assertEquals("1.0.0", bridge().appVersion());
    }

    @Test
    public void servesSiteFilesAsUtf8AndAnswersEverythingElseWith404() throws IOException {
        WebResourceResponse index = pageClient().intercept(Uri.parse(Site.START_URL));
        assertEquals(200, index.getStatusCode());
        assertEquals("text/html", index.getMimeType());
        assertEquals("utf-8", index.getEncoding());
        String html = new String(readAll(index.getData()), StandardCharsets.UTF_8);
        assertTrue(html.contains("<html"));

        for (String url : new String[] {
                "https://example.org/",
                "http://appassets.androidplatform.net/www/index.html",
                "https://appassets.androidplatform.net/www/no-such-file.js",
                "https://appassets.androidplatform.net/www/../AndroidManifest.xml",
                "https://appassets.androidplatform.net/assets/www/index.html",
                "file:///android_asset/www/index.html"}) {
            WebResourceResponse response = pageClient().intercept(Uri.parse(url));
            assertEquals(url, 404, response.getStatusCode());
        }
    }

    @Test
    public void linksLeavingTheSiteOpenInTheBrowserOnlyWhenTapped() {
        WebView view = activity.webViewForTest();
        assertFalse(pageClient().shouldOverrideUrlLoading(view, request(Site.ORIGIN + "/www/other.html", true)));
        assertNull(shadowOf(activity).getNextStartedActivity());

        assertTrue(pageClient().shouldOverrideUrlLoading(view, request("https://example.org/page", true)));
        Intent browser = shadowOf(activity).getNextStartedActivity();
        assertEquals(Intent.ACTION_VIEW, browser.getAction());
        assertEquals(Uri.parse("https://example.org/page"), browser.getData());
        assertTrue(browser.hasCategory(Intent.CATEGORY_BROWSABLE));

        // A scripted redirect, a file: link and an intent: link are refused without opening anything.
        assertTrue(pageClient().shouldOverrideUrlLoading(view, request("https://example.org/", false)));
        assertTrue(pageClient().shouldOverrideUrlLoading(view, request("file:///etc/hosts", true)));
        assertTrue(pageClient().shouldOverrideUrlLoading(view, request("intent://x#Intent;scheme=y;end", true)));
        assertNull(shadowOf(activity).getNextStartedActivity());
    }

    @Test
    public void shareImageWritesTheFileAndOpensTheShareSheetWithAReadableContentUri() throws Exception {
        byte[] png = ImagePayloadTest.fakePng(3 * 1024 * 1024, 11);
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(png);

        bridge().shareImage(dataUrl, "પદ ૭.png", "પદ ૭ · રાગ ભૈરવ");

        Intent chooser = awaitStartedActivity();
        assertEquals(Intent.ACTION_CHOOSER, chooser.getAction());
        Intent send = IntentCompat.getParcelableExtra(chooser, Intent.EXTRA_INTENT, Intent.class);
        assertEquals(Intent.ACTION_SEND, send.getAction());
        assertEquals("image/png", send.getType());
        assertEquals("પદ ૭ · રાગ ભૈરવ", send.getStringExtra(Intent.EXTRA_TEXT));
        Uri uri = IntentCompat.getParcelableExtra(send, Intent.EXTRA_STREAM, Uri.class);
        assertEquals("content", uri.getScheme());
        assertEquals(activity.getPackageName() + MainActivity.FILE_PROVIDER_SUFFIX, uri.getAuthority());
        assertEquals("પદ_૭.png", uri.getLastPathSegment());

        // The grant and the preview travel in ClipData, on the chooser as well as on the target intent.
        assertTrue((send.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0);
        assertEquals(uri, send.getClipData().getItemAt(0).getUri());
        assertTrue((chooser.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0);
        assertEquals(uri, chooser.getClipData().getItemAt(0).getUri());

        // The URI resolves, through the FileProvider and file_paths.xml of the merged manifest, to the exact bytes.
        try (InputStream in = activity.getContentResolver().openInputStream(uri)) {
            assertArrayEquals(png, readAll(in));
        }
        awaitResult(WebAppBridge.SHARE_IMAGE, true);
    }

    @Test
    public void invalidImageDataIsReportedAndNothingIsShared() throws Exception {
        bridge().shareImage("bm90IGFuIGltYWdl", "bad.png", "");
        awaitResult(WebAppBridge.SHARE_IMAGE, false);
        assertNull(shadowOf(activity).getNextStartedActivity());
    }

    @Test
    public void shareTextTreatsAnUndefinedSubjectAsAbsent() throws Exception {
        bridge().shareText("શ્રી વલ્લભ", "undefined");
        Intent send = IntentCompat.getParcelableExtra(awaitStartedActivity(), Intent.EXTRA_INTENT, Intent.class);
        assertEquals("text/plain", send.getType());
        assertEquals("શ્રી વલ્લભ", send.getStringExtra(Intent.EXTRA_TEXT));
        assertFalse(send.hasExtra(Intent.EXTRA_SUBJECT));

        bridge().shareText("text", "પદ ૭");
        send = IntentCompat.getParcelableExtra(awaitStartedActivity(), Intent.EXTRA_INTENT, Intent.class);
        assertEquals("પદ ૭", send.getStringExtra(Intent.EXTRA_SUBJECT));
    }

    @Test
    public void copyTextPutsTheTextOnTheClipboard() throws Exception {
        bridge().copyText("શ્રી વલ્લભ નામ");
        awaitResult(WebAppBridge.COPY_TEXT, true);
        ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
        assertEquals("શ્રી વલ્લભ નામ", clipboard.getPrimaryClip().getItemAt(0).getText().toString());
    }

    @Test
    public void bridgeCallsAreDroppedWhileTheWebViewShowsAnotherOrigin() throws Exception {
        activity.webViewForTest().loadUrl("https://example.org/");
        bridge().copyText("leak");
        shadowOf(Looper.getMainLooper()).idle();
        ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
        assertFalse(clipboard.hasPrimaryClip());
    }

    @Test
    @Config(sdk = 28)
    public void saveImageBeforeAndroid10UsesTheSaveDialogAndSurvivesProcessDeath() throws Exception {
        byte[] png = ImagePayloadTest.fakePng(1024 * 1024, 12);
        bridge().saveImage(Base64.getEncoder().encodeToString(png), "pada-7.png");

        ShadowActivity.IntentForResult[] asked = new ShadowActivity.IntentForResult[1];
        await(() -> (asked[0] = shadowOf(activity).getNextStartedActivityForResult()) != null);
        Intent dialog = asked[0].intent;
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, dialog.getAction());
        assertEquals("image/png", dialog.getType());
        assertEquals("pada-7.png", dialog.getStringExtra(Intent.EXTRA_TITLE));
        assertEquals(MainActivity.REQUEST_SAVE_DOCUMENT, asked[0].requestCode);

        // Android kills the process while the dialog is open; a new activity receives the result.
        Bundle state = new Bundle();
        controller.saveInstanceState(state);
        controller.pause().stop().destroy();
        controller = Robolectric.buildActivity(MainActivity.class).setup(state);
        activity = controller.get();

        File chosen = temp.newFile("chosen.png");
        shadowOf(activity).receiveResult(dialog, Activity.RESULT_OK, new Intent().setData(Uri.fromFile(chosen)));
        awaitResult(WebAppBridge.SAVE_IMAGE, true);
        assertArrayEquals(png, Files.readAllBytes(chosen.toPath()));
    }

    @Test
    @Config(sdk = 28)
    public void aSecondSaveWhileTheSaveDialogIsOpenIsRefused() throws Exception {
        String png = Base64.getEncoder().encodeToString(ImagePayloadTest.fakePng(64 * 1024, 13));
        bridge().saveImage(png, "pada-7.png");
        ShadowActivity.IntentForResult[] asked = new ShadowActivity.IntentForResult[1];
        await(() -> (asked[0] = shadowOf(activity).getNextStartedActivityForResult()) != null);

        bridge().saveImage(png, "pada-7.png"); // a double tap on Save
        awaitResult(WebAppBridge.SAVE_IMAGE, false);
        assertTrue(webView().getLastEvaluatedJavascript().contains("a save dialog is already open"));
        assertNull(shadowOf(activity).getNextStartedActivityForResult());

        // The first dialog still saves its own image.
        File chosen = temp.newFile("chosen.png");
        shadowOf(activity).receiveResult(asked[0].intent, Activity.RESULT_OK, new Intent().setData(Uri.fromFile(chosen)));
        awaitResult(WebAppBridge.SAVE_IMAGE, true);
        assertArrayEquals(java.util.Base64.getDecoder().decode(png), Files.readAllBytes(chosen.toPath()));
    }

    @Test
    public void aRendererKilledNowAndThenIsAlwaysReplacedButACrashLoopEnds() {
        // Killed in the background once in a while (low memory): replaced every time, never gives up.
        for (int i = 0; i <= MainActivity.MAX_RENDERER_RESTARTS + 1; i++) {
            WebView old = activity.webViewForTest();
            pageClient().onRenderProcessGone(old, rendererGone(false));
            assertFalse(activity.isFinishing());
            assertNotNull(activity.webViewForTest());
            assertTrue(old != activity.webViewForTest());
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(MainActivity.RENDERER_CRASH_LOOP_MS + 1000));
        }
        // Crashing again right after every restart: the activity gives up after MAX_RENDERER_RESTARTS.
        for (int i = 0; i < MainActivity.MAX_RENDERER_RESTARTS; i++) {
            pageClient().onRenderProcessGone(activity.webViewForTest(), rendererGone(true));
            assertFalse(activity.isFinishing());
        }
        pageClient().onRenderProcessGone(activity.webViewForTest(), rendererGone(true));
        assertTrue(activity.isFinishing());
    }

    private static android.webkit.RenderProcessGoneDetail rendererGone(boolean crashed) {
        return new android.webkit.RenderProcessGoneDetail() {
            @Override
            public boolean didCrash() {
                return crashed;
            }

            @Override
            public int rendererPriorityAtExit() {
                return WebView.RENDERER_PRIORITY_BOUND;
            }
        };
    }

    @Test
    @Config(sdk = 28)
    public void backBeforeAndroid13AsksThePageAndLeavesOnlyWhenItDeclines() {
        activity.onBackPressed();
        assertEquals(Js.ASK_BACK, webView().getLastEvaluatedJavascript());
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("1");
        assertFalse(activity.isFinishing());

        activity.onBackPressed();
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("0");
        assertTrue(activity.isFinishing());
    }

    @Test
    public void systemBackOnAndroid15GoesThroughTheRegisteredCallback() throws Exception {
        // Android 13+ invokes the app's OnBackInvokedCallback registered with the window's dispatcher.
        OnBackInvokedCallback callback = appBackCallback();
        assertNotNull(callback);
        callback.onBackInvoked();
        assertEquals(Js.ASK_BACK, webView().getLastEvaluatedJavascript());

        // No handler in the page and no history: the task moves to the background, as Android 12+ does by default.
        shadowOf(activity).setIsTaskRoot(true);
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("-1");
        assertTrue(shadowOf(activity).isTaskMovedToBack());
    }

    @Test
    public void setCanGoBackFalseHandsBackToTheSystemUntilThePageCanGoBackAgain() throws Exception {
        assertNotNull(appBackCallback()); // the page has said nothing yet: it is asked on every back gesture

        bridge().setCanGoBack(false); // home screen
        shadowOf(Looper.getMainLooper()).idle();
        // No app callback: the system handles back itself (to home, with its own animation).
        assertNull(appBackCallback());

        bridge().setCanGoBack(false); // repeated calls change nothing
        bridge().setCanGoBack(true); // a pada or a sheet is open
        bridge().setCanGoBack(true);
        shadowOf(Looper.getMainLooper()).idle();
        OnBackInvokedCallback callback = appBackCallback();
        assertNotNull(callback);
        callback.onBackInvoked();
        assertEquals(Js.ASK_BACK, webView().getLastEvaluatedJavascript());
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("1");
        assertFalse(shadowOf(activity).isTaskMovedToBack());
        assertFalse(activity.isFinishing());
    }

    @Test
    @Config(sdk = 36)
    public void onAndroid16TheBackCallbackFollowsSetCanGoBack() throws Exception {
        assertNotNull(appBackCallback());
        bridge().setCanGoBack(false);
        shadowOf(Looper.getMainLooper()).idle();
        assertNull(appBackCallback());
        bridge().setCanGoBack(true);
        shadowOf(Looper.getMainLooper()).idle();
        appBackCallback().onBackInvoked();
        assertEquals(Js.ASK_BACK, webView().getLastEvaluatedJavascript());
    }

    @Test
    public void aNewDocumentIsAskedAgainUntilItCallsSetCanGoBack() {
        bridge().setCanGoBack(false);
        bridge().setKeepScreenOn(true);
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(activity.isBackCallbackRegisteredForTest());
        assertTrue(keepsScreenOn());

        pageClient().onPageStarted(activity.webViewForTest(), Site.START_URL, null); // reload
        assertTrue(activity.isBackCallbackRegisteredForTest()); // asked again until it says otherwise
        assertFalse(keepsScreenOn());
    }

    @Test
    @Config(sdk = 28)
    public void setCanGoBackFalseBeforeAndroid13LeavesWithoutAskingThePage() {
        bridge().setCanGoBack(true);
        shadowOf(Looper.getMainLooper()).idle();
        activity.onBackPressed();
        assertEquals(Js.ASK_BACK, webView().getLastEvaluatedJavascript());
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("1");
        assertFalse(activity.isFinishing());

        bridge().setCanGoBack(false);
        shadowOf(Looper.getMainLooper()).idle();
        String before = webView().getLastEvaluatedJavascript();
        assertFalse(activity.isFinishing());
        activity.onBackPressed();
        assertTrue(activity.isFinishing()); // Activity.onBackPressed: the platform's default
        assertEquals(before, webView().getLastEvaluatedJavascript()); // the page was not asked
    }

    @Test
    public void keepScreenOnFollowsThePageAndOnlyWhileTheActivityIsInUse() {
        assertFalse(keepsScreenOn()); // never asked: the device sleeps as usual

        bridge().setKeepScreenOn(true);
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(keepsScreenOn());

        controller.pause().stop(); // the user switched away
        assertFalse(keepsScreenOn());
        controller.restart().resume(); // and came back to the same pada
        assertTrue(keepsScreenOn());

        bridge().setKeepScreenOn(false);
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(keepsScreenOn());
    }

    @Test
    public void keepScreenOnFromAnotherOriginIsIgnored() {
        activity.webViewForTest().loadUrl("https://example.org/");
        bridge().setKeepScreenOn(true);
        bridge().setCanGoBack(false);
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(keepsScreenOn());
        assertTrue(activity.isBackCallbackRegisteredForTest());
    }

    @Test
    public void backWithoutAPageHandlerFollowsTheWebViewHistory() {
        webView().setCanGoBack(true);
        activity.onSystemBack();
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("-1");
        assertEquals(1, webView().getGoBackInvocations());
        assertFalse(activity.isFinishing());
        assertFalse(shadowOf(activity).isTaskMovedToBack());
    }

    @Test
    public void anUnansweredBackPressDoesNotTrapTheUser() {
        shadowOf(activity).setIsTaskRoot(true);
        activity.onSystemBack(); // the page never answers
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(MainActivity.BACK_ANSWER_TIMEOUT_MS + 500));
        assertFalse(shadowOf(activity).isTaskMovedToBack());
        activity.onSystemBack();
        assertTrue(shadowOf(activity).isTaskMovedToBack());
    }

    @Test
    public void recreationReopensThePageAtItsRouteButNeverAForeignUrl() {
        String route = Site.START_URL + "#/pada/7";
        activity.webViewForTest().loadUrl(route);
        Bundle state = new Bundle();
        controller.saveInstanceState(state);
        controller.pause().stop().destroy();
        MainActivity restored = Robolectric.buildActivity(MainActivity.class).setup(state).get();
        assertEquals(route, shadowOf(restored.webViewForTest()).getLastLoadedUrl());

        Bundle forged = new Bundle();
        forged.putString(MainActivity.STATE_URL, "https://example.org/");
        MainActivity safe = Robolectric.buildActivity(MainActivity.class).setup(forged).get();
        assertEquals(Site.START_URL, shadowOf(safe.webViewForTest()).getLastLoadedUrl());
    }

    @Test
    public void barColoursFollowThePageTheme() {
        WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(activity.getWindow(), activity.getWindow().getDecorView());

        bridge().setTheme("dark");
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(Js.SAMPLE_EDGE_COLORS, webView().getLastEvaluatedJavascript());
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("\"|\""); // page gave no colours
        assertFalse(bars.isAppearanceLightStatusBars()); // dark palette: light icons

        bridge().setTheme("light");
        shadowOf(Looper.getMainLooper()).idle();
        webView().getLastEvaluatedJavascriptCallback().onReceiveValue("\"ffffff|6b0f1a\"");
        assertTrue(bars.isAppearanceLightStatusBars()); // white top edge: dark status icons
        assertFalse(bars.isAppearanceLightNavigationBars()); // maroon bottom edge: light navigation icons
    }

    // ---------------------------------------------------------------------------------------------------------

    private static WebResourceRequest request(String url, boolean gesture) {
        return new WebResourceRequest() {
            @Override
            public Uri getUrl() {
                return Uri.parse(url);
            }

            @Override
            public boolean isForMainFrame() {
                return true;
            }

            @Override
            public boolean isRedirect() {
                return false;
            }

            @Override
            public boolean hasGesture() {
                return gesture;
            }

            @Override
            public String getMethod() {
                return "GET";
            }

            @Override
            public Map<String, String> getRequestHeaders() {
                return Collections.emptyMap();
            }
        };
    }
}
