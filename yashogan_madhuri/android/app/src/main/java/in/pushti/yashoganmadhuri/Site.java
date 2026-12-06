package in.pushti.yashoganmadhuri;

import android.net.Uri;

import androidx.annotation.Nullable;
import androidx.webkit.WebViewAssetLoader;

/**
 * Where the bundled site lives.
 *
 * <p>The files of the web app are packaged under {@code assets/www/} and served to the WebView from the virtual
 * origin {@code https://appassets.androidplatform.net}, the domain that {@link WebViewAssetLoader} reserves for
 * in-app content. Requests to it never reach the network: {@link PageClient} answers every one of them from the
 * APK. Keep the origin unchanged across releases: the page keeps favourites and settings in localStorage, which
 * is tied to the origin.
 */
final class Site {
    static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    static final String ORIGIN = "https://" + HOST;
    /** URL path under which {@link #ASSET_DIR} is served; must start and end with a slash. */
    static final String PATH_PREFIX = "/www/";
    /** Directory inside the APK's assets that holds the site (filled by the bundle*WebAssets Gradle task). */
    static final String ASSET_DIR = "www/";
    static final String START_URL = ORIGIN + PATH_PREFIX + "index.html";
    /** Saved page URLs longer than this are not restored (a page URL is a path plus a short #route). */
    static final int MAX_URL_LENGTH = 4096;

    private Site() {
    }

    /** True when {@code url} is a page or resource of the bundled site. */
    static boolean isSiteUrl(@Nullable String url) {
        return url != null && url.length() <= MAX_URL_LENGTH && isSiteUri(Uri.parse(url));
    }

    static boolean isSiteUri(@Nullable Uri uri) {
        if (uri == null) {
            return false;
        }
        String path = uri.getPath();
        return "https".equalsIgnoreCase(uri.getScheme())
                && HOST.equalsIgnoreCase(uri.getHost())
                && uri.getPort() == -1
                && uri.getUserInfo() == null
                && path != null
                && path.startsWith(PATH_PREFIX);
    }
}
