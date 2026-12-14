package org.vallabhvani.sankshiptshastrarth;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * The whole app: one screen holding a WebView that shows the reader (assets/www/index.html) and
 * the book packed beside it. Nothing is fetched from the network; the app holds no permission.
 *
 * <p>The page talks to the phone through {@link Bridge} (window.Android in the page) and is called
 * back through a few functions it defines: __back, __page, __sys, __tts, __hush, __restore, __saved.
 */
public class MainActivity extends Activity {

    /** A host that never resolves on the network; pages under it are served from the package. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final String ASSET_ROOT = "www/";
    private static final int REQ_SAVE = 41;
    private static final int REQ_OPEN = 42;
    private static final int MAX_RESTORE_BYTES = 8 * 1024 * 1024;
    private static final String PENDING_FILE = "pending-backup.json";
    private static final String PREFS = "reader";
    private static final String PREF_PLACE = "place";

    private FrameLayout root;
    private WebView web;
    private boolean pageReady;
    private long lastReopen;
    private int reopenCount;
    private volatile boolean volumeKeys;

    private TextToSpeech tts;
    private boolean ttsReady;
    private String[] ttsWaiting;
    private AudioManager audio;
    private AudioFocusRequest focusRequest;
    private boolean hasFocus;
    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            hasFocus = false;   // asked for again when the reader presses play
            silence();
            js("window.__hush && window.__hush()");
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        root = new FrameLayout(this);
        setContentView(root);
        int paper = getColor(R.color.paper);
        root.setBackgroundColor(paper);
        web = newPageView(paper);
        fitSystemBars();
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        applyChrome(paper, night);   // until the page says which colours it is using
        registerBack();

        if (state == null || web.restoreState(state) == null) {
            web.loadUrl(START);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView newPageView(int paper) {
        WebView v = new WebView(this);
        root.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        v.setBackgroundColor(paper);
        v.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);          // the reader is a script; it only ever loads the packed pages
        s.setDomStorageEnabled(true);          // marks, highlights and notes are kept in the page's storage
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        v.addJavascriptInterface(new Bridge(), "Android");
        v.setWebViewClient(new Pages());
        return v;
    }

    /**
     * Android can take away the process that draws the page (low memory), and it can crash. The page
     * is then opened again where it was; marks and notes are in storage and are not affected.
     */
    private void reopenPage(String url) {
        long now = SystemClock.elapsedRealtime();
        if (now - lastReopen < 20_000 && ++reopenCount > 3) {
            finish();   // it keeps failing: closing is better than looping
            return;
        }
        if (now - lastReopen >= 20_000) {
            reopenCount = 1;
        }
        lastReopen = now;
        silence();
        pageReady = false;
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        web = newPageView(getColor(R.color.paper));
        web.loadUrl(url != null && url.startsWith("https://" + HOST + "/") ? url : START);
    }

    // ---------------------------------------------------------------- pages from the package

    private final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost())) {
                return refuse(403, "Forbidden");
            }
            String path = u.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            if (path.contains("..") || path.contains("//")) {
                return refuse(404, "Not Found");
            }
            try {
                InputStream in = getAssets().open(ASSET_ROOT + path.substring(1));
                String mime = mimeOf(path);
                boolean text = mime.startsWith("text/") || mime.equals("application/json");
                return new WebResourceResponse(mime, text ? "utf-8" : null, in);
            } catch (IOException missing) {
                return refuse(404, "Not Found");
            }
        }

        /** Nothing outside the packed pages is ever opened. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageReady = true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) {
                final String url = view.getUrl();
                root.post(() -> reopenPage(url));
            }
            return true;   // handled: the app itself keeps running
        }
    }

    private static WebResourceResponse refuse(int code, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", code, reason, null, new ByteArrayInputStream(new byte[0]));
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".txt")) return "text/plain";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /** Runs a line of script in the page, from any thread. */
    private void js(final String code) {
        runOnUiThread(() -> {
            if (web != null && pageReady) {
                web.evaluateJavascript(code, null);
            }
        });
    }

    // ---------------------------------------------------------------- screen edges, colours

    /** The page is drawn between the status bar, the navigation bar and the keyboard. */
    private void fitSystemBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            w.setDecorFitsSystemWindows(false);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                w.setStatusBarColor(Color.TRANSPARENT);
                w.setNavigationBarColor(Color.TRANSPARENT);
            }
            w.setNavigationBarContrastEnforced(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return WindowInsets.CONSUMED;
            });
        }
        // Before Android 11 the system keeps the page clear of the bars itself (adjustResize for the keyboard).
    }

    private void applyChrome(int paper, boolean dark) {
        Window w = getWindow();
        root.setBackgroundColor(paper);
        web.setBackgroundColor(paper);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(dark ? 0 : light, light);
            }
        } else {
            w.setStatusBarColor(paper);
            int flags = w.getDecorView().getSystemUiVisibility();
            flags = dark ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                w.setNavigationBarColor(paper);
                flags = dark ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            w.getDecorView().setSystemUiVisibility(flags);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        js("window.__sys && window.__sys()");   // the phone may have gone to dark or light
    }

    // ---------------------------------------------------------------- back, volume keys

    private void registerBack() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            OnBackInvokedCallback cb = this::handleBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
        }
    }

    /** The page closes what is open or steps back; only when it has nothing left does the app close. */
    private void handleBack() {
        if (web == null || !pageReady) {
            finish();
            return;
        }
        final boolean[] answered = {false};
        web.evaluateJavascript("(function(){try{return !!(window.__back&&window.__back())}catch(e){return false}})()", r -> {
            answered[0] = true;
            if (!"true".equals(r)) {
                finish();
            }
        });
        // If the page does not answer (it hung, or its process is gone), back still leaves the app.
        root.postDelayed(() -> {
            if (!answered[0] && !isFinishing()) {
                finish();
            }
        }, 2000);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBack();   // Android 12 and older come here
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        boolean vol = k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_UP;
        if (vol && volumeKeys && !(tts != null && tts.isSpeaking())) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) {
                js("window.__page && window.__page(" + (k == KeyEvent.KEYCODE_VOLUME_DOWN ? 1 : -1) + ")");
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    // ---------------------------------------------------------------- reading aloud

    private void speak(final String id, final String text, final float rate) {
        if (tts == null) {
            ttsWaiting = new String[] {id, text, String.valueOf(rate)};
            // The answer can come while the engine is still being made (when the phone has none), so it is
            // always handled a moment later, once the field below is set.
            tts = new TextToSpeech(getApplicationContext(), status -> root.post(() -> {
                if (tts == null) {
                    return;
                }
                if (status != TextToSpeech.SUCCESS) {
                    String[] w = ttsWaiting;
                    ttsWaiting = null;
                    dropTts();
                    if (w != null) {
                        ttsEvent(w[0], "error");
                    }
                    return;
                }
                ttsReady = true;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        ttsEvent(utteranceId, "done");
                    }

                    @SuppressWarnings("deprecation")
                    @Override
                    public void onError(String utteranceId) {
                        ttsEvent(utteranceId, "error");
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        ttsEvent(utteranceId, "error");
                    }
                });
                String[] w = ttsWaiting;
                ttsWaiting = null;
                if (w != null) {
                    speak(w[0], w[1], Float.parseFloat(w[2]));
                }
            }));
            return;
        }
        if (!ttsReady) {
            ttsWaiting = new String[] {id, text, String.valueOf(rate)};
            return;
        }
        int lang = tts.setLanguage(new Locale("hi", "IN"));
        if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
            ttsEvent(id, "lang");
            return;
        }
        tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
        tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
        takeFocus();
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
            ttsEvent(id, "error");
        }
    }

    private void ttsEvent(String id, String what) {
        js("window.__tts && window.__tts(" + JSONObject.quote(id) + "," + JSONObject.quote(what) + ")");
    }

    private void silence() {
        ttsWaiting = null;
        if (tts != null && ttsReady) {
            tts.stop();
        }
    }

    private void dropTts() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ttsReady = false;
    }

    @SuppressWarnings("deprecation")
    private void takeFocus() {
        if (hasFocus || audio == null) {
            return;
        }
        int r;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focusRequest == null) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build())
                        .setOnAudioFocusChangeListener(focusListener)
                        .build();
            }
            r = audio.requestAudioFocus(focusRequest);
        } else {
            r = audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        hasFocus = r == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    @SuppressWarnings("deprecation")
    private void giveFocus() {
        if (!hasFocus || audio == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focusRequest != null) {
                audio.abandonAudioFocusRequest(focusRequest);
            }
        } else {
            audio.abandonAudioFocus(focusListener);
        }
        hasFocus = false;
    }

    // ---------------------------------------------------------------- the reader's own file of marks and notes

    private File pendingFile() {
        return new File(getCacheDir(), PENDING_FILE);
    }

    private void askWhereToSave(String name, String json) {
        try (FileOutputStream out = new FileOutputStream(pendingFile())) {
            out.write(json.getBytes(StandardCharsets.UTF_8));
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("application/json");
            i.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(i, REQ_SAVE);
        } catch (IOException | ActivityNotFoundException e) {
            js("window.__saved && window.__saved(false)");
        }
    }

    private void askWhichToOpen() {
        try {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"application/json", "text/plain", "application/octet-stream"});
            startActivityForResult(i, REQ_OPEN);
        } catch (ActivityNotFoundException e) {
            js("window.__restore && window.__restore('')");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == REQ_SAVE) {
            File pending = pendingFile();
            if (uri == null) {
                pending.delete();
                return;   // the reader changed their mind
            }
            boolean ok = false;
            try (InputStream in = new FileInputStream(pending); OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out != null) {
                    copy(in, out, Integer.MAX_VALUE);
                    ok = true;
                }
            } catch (IOException | SecurityException e) {
                ok = false;
            }
            pending.delete();
            js("window.__saved && window.__saved(" + ok + ")");
        } else if (request == REQ_OPEN && uri != null) {
            String text = "";
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in != null) {
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    copy(in, buf, MAX_RESTORE_BYTES);
                    text = new String(buf.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (IOException | SecurityException e) {
                text = "";
            }
            js("window.__restore && window.__restore(" + JSONObject.quote(text) + ")");
        }
    }

    private static void copy(InputStream in, OutputStream out, int limit) throws IOException {
        byte[] b = new byte[16384];
        int n;
        int total = 0;
        while ((n = in.read(b)) > 0) {
            total += n;
            if (total > limit) {
                throw new IOException("too large");
            }
            out.write(b, 0, n);
        }
        out.flush();
    }

    // ---------------------------------------------------------------- what the page may ask of the phone

    /** Called by the page on a background thread; anything touching the screen moves to the main thread. */
    private final class Bridge {
        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), text));
                }
            });
        }

        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(i, getString(R.string.share_with)));
                } catch (ActivityNotFoundException e) {
                    // no app on this phone takes shared text
                }
            });
        }

        @JavascriptInterface
        public void setChrome(final String paper, final boolean dark) {
            runOnUiThread(() -> {
                try {
                    applyChrome(Color.parseColor(paper), dark);
                } catch (IllegalArgumentException e) {
                    // not a colour: leave the bars as they are
                }
            });
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(() -> {
                if (on) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void volumeKeys(boolean on) {
            volumeKeys = on;
        }

        @JavascriptInterface
        public void ttsSpeak(final String id, final String text, final float rate) {
            runOnUiThread(() -> speak(id, text, rate));
        }

        @JavascriptInterface
        public void ttsStop() {
            runOnUiThread(() -> {
                silence();
                giveFocus();
            });
        }

        @JavascriptInterface
        public boolean systemDark() {
            int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return night == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public String version() {
            try {
                PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode;
                return p.versionName + " (" + code + ")";
            } catch (Exception e) {
                return "";
            }
        }

        /**
         * The place being read, kept outside the page's own storage: that storage reaches the disk a few
         * seconds late, and would lose the last lines read if the app is swiped away at once.
         */
        @JavascriptInterface
        public void savePlace(String json) {
            if (json != null && json.length() < 2000) {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_PLACE, json).apply();
            }
        }

        @JavascriptInterface
        public String loadPlace() {
            return getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_PLACE, "");
        }

        @JavascriptInterface
        public void saveFile(final String name, final String json) {
            runOnUiThread(() -> askWhereToSave(name, json));
        }

        @JavascriptInterface
        public void openFile() {
            runOnUiThread(MainActivity.this::askWhichToOpen);
        }
    }

    // ---------------------------------------------------------------- life of the screen

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) {
            web.saveState(out);
        }
    }

    @Override
    protected void onPause() {
        // Leaving the screen, for a moment or for good: have the page note the line being read.
        js("window.__keep && window.__keep()");
        super.onPause();
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Reading aloud stops when the app leaves the screen; it resumes from the same line on "play".
        if (!isChangingConfigurations()) {
            silence();
            giveFocus();
            js("window.__hush && window.__hush()");
        }
    }

    @Override
    protected void onDestroy() {
        dropTts();
        giveFocus();
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
