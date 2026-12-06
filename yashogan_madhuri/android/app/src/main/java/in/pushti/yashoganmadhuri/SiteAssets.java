package in.pushti.yashoganmadhuri;

import android.content.res.AssetManager;
import android.webkit.WebResourceResponse;

import androidx.annotation.NonNull;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves files of the bundled site from the APK's assets.
 *
 * <p>Used as the {@code androidx.webkit.WebViewAssetLoader.PathHandler} for {@link Site#PATH_PREFIX} instead of the
 * library's {@code AssetsPathHandler} for three reasons: it is confined to {@link Site#ASSET_DIR} (the library
 * handler would serve any asset of the APK); it gives fonts and scripts their proper MIME types (the library maps
 * {@code .woff2} and {@code .ttf} to {@code text/plain}); and it declares UTF-8 for every text type, so the
 * Gujarati and Devanagari text in scripts and stylesheets decodes correctly even if a file lacks a charset
 * declaration. A missing file is a real 404, never a fall-through to the network.
 */
final class SiteAssets {
    private static final Map<String, String> MIME_TYPES = new HashMap<>();
    private static final Map<String, String> HEADERS =
            Collections.singletonMap("Cache-Control", "no-cache");

    static {
        MIME_TYPES.put("html", "text/html");
        MIME_TYPES.put("htm", "text/html");
        MIME_TYPES.put("js", "text/javascript");
        MIME_TYPES.put("mjs", "text/javascript");
        MIME_TYPES.put("css", "text/css");
        MIME_TYPES.put("json", "application/json");
        MIME_TYPES.put("webmanifest", "application/manifest+json");
        MIME_TYPES.put("txt", "text/plain");
        MIME_TYPES.put("xml", "application/xml");
        MIME_TYPES.put("svg", "image/svg+xml");
        MIME_TYPES.put("png", "image/png");
        MIME_TYPES.put("jpg", "image/jpeg");
        MIME_TYPES.put("jpeg", "image/jpeg");
        MIME_TYPES.put("gif", "image/gif");
        MIME_TYPES.put("webp", "image/webp");
        MIME_TYPES.put("ico", "image/x-icon");
        MIME_TYPES.put("woff2", "font/woff2");
        MIME_TYPES.put("woff", "font/woff");
        MIME_TYPES.put("ttf", "font/ttf");
        MIME_TYPES.put("otf", "font/otf");
        MIME_TYPES.put("wasm", "application/wasm");
    }

    private SiteAssets() {
    }

    /**
     * Opens {@code path} (relative to the site root, as the asset loader passes it) or returns a 404 response.
     * Called on a WebView I/O thread.
     */
    @NonNull
    static WebResourceResponse open(@NonNull AssetManager assets, @NonNull String path) {
        String relative = path.isEmpty() || path.endsWith("/") ? path + "index.html" : path;
        if (!isSafeRelativePath(relative)) {
            return notFound();
        }
        String mime = mimeType(relative);
        try {
            InputStream in = assets.open(Site.ASSET_DIR + relative, AssetManager.ACCESS_STREAMING);
            return new WebResourceResponse(mime, isText(mime) ? "utf-8" : null, 200, "OK", HEADERS, in);
        } catch (IOException e) {
            return notFound();
        }
    }

    /** The answer to every request that is not a file of the bundled site. */
    @NonNull
    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", HEADERS,
                new ByteArrayInputStream(new byte[0]));
    }

    /** Rejects absolute paths, backslashes, empty segments and any "." or ".." segment. */
    static boolean isSafeRelativePath(@NonNull String path) {
        if (path.isEmpty() || path.startsWith("/") || path.indexOf('\\') >= 0 || path.indexOf('\0') >= 0) {
            return false;
        }
        for (String segment : path.split("/", -1)) {
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) {
                return false;
            }
        }
        return true;
    }

    @NonNull
    static String mimeType(@NonNull String path) {
        int dot = path.lastIndexOf('.');
        int slash = path.lastIndexOf('/');
        if (dot <= slash + 1) {
            return "application/octet-stream";
        }
        String type = MIME_TYPES.get(path.substring(dot + 1).toLowerCase(Locale.ROOT));
        return type != null ? type : "application/octet-stream";
    }

    private static boolean isText(String mime) {
        return mime.startsWith("text/") || mime.equals("application/json") || mime.equals("application/xml")
                || mime.equals("application/manifest+json") || mime.equals("image/svg+xml");
    }
}
