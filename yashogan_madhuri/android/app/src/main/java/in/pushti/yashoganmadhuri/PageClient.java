package in.pushti.yashoganmadhuri;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import androidx.webkit.WebViewAssetLoader;

/**
 * Keeps the WebView on the bundled site.
 *
 * <ul>
 *   <li>Every request is answered from the APK: files of the site through {@link WebViewAssetLoader} and
 *       {@link SiteAssets}, anything else with an empty 404. Nothing is fetched from the network (the app has no
 *       INTERNET permission in any case).</li>
 *   <li>Navigation away from the site is refused; a link the user taps to an http(s) or mailto address opens in
 *       the browser or mail app instead.</li>
 *   <li>A crashed or killed renderer is reported to the host instead of taking the app down.</li>
 * </ul>
 */
final class PageClient extends WebViewClient {
    private static final String TAG = "YashoganMadhuri";

    interface Host {
        /** UI thread: the main frame started loading a (new) document of the site. */
        void onSitePageStarted(@NonNull String url);

        /** UI thread: the main frame finished loading a page of the site. */
        void onSitePageFinished(@NonNull String url);

        /** UI thread: the page's URL changed, including #route changes inside the page. */
        void onSiteUrlChanged(@NonNull String url);

        /** UI thread: the user followed a link that leaves the site. */
        void openExternalLink(@NonNull Uri uri);

        /** UI thread: the renderer of {@code view} is gone; the view must be destroyed. */
        void onRendererGone(@NonNull WebView view);
    }

    private final WebViewAssetLoader loader;
    private final Host host;

    PageClient(@NonNull Context context, @NonNull Host host) {
        AssetManager assets = context.getApplicationContext().getAssets();
        this.loader = new WebViewAssetLoader.Builder()
                .setDomain(Site.HOST)
                .setHttpAllowed(false)
                .addPathHandler(Site.PATH_PREFIX, path -> SiteAssets.open(assets, path))
                .build();
        this.host = host;
    }

    /** Called on a WebView I/O thread for every subresource and main-frame request. */
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return intercept(request.getUrl());
    }

    @NonNull
    WebResourceResponse intercept(@NonNull Uri url) {
        WebResourceResponse response = Site.isSiteUri(url) ? loader.shouldInterceptRequest(url) : null;
        return response != null ? response : SiteAssets.notFound();
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (Site.isSiteUri(url)) {
            return false;
        }
        // Only a link the user actually tapped in the page itself is handed to another app; frames and scripted
        // redirects that try to leave the site are simply dropped.
        if (request.isForMainFrame() && request.hasGesture() && isExternalLink(url)) {
            host.openExternalLink(url);
        } else {
            Log.w(TAG, "Blocked navigation to " + url.getScheme() + ":");
        }
        return true;
    }

    static boolean isExternalLink(@NonNull Uri url) {
        String scheme = url.getScheme();
        return "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme);
    }

    @Override
    public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
        if (Site.isSiteUrl(url)) {
            host.onSiteUrlChanged(url);
        }
    }

    @Override
    public void onPageStarted(WebView view, String url, Bitmap favicon) {
        if (Site.isSiteUrl(url)) {
            host.onSitePageStarted(url);
        }
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        if (Site.isSiteUrl(url)) {
            host.onSitePageFinished(url);
        }
    }

    @Override
    @RequiresApi(Build.VERSION_CODES.O)
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        Log.e(TAG, "WebView renderer gone (crashed: " + detail.didCrash() + ")");
        host.onRendererGone(view);
        return true;
    }
}
