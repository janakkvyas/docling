# R8 rules for the release build.

# window.AndroidBridge: WebView finds these methods by name and by the @JavascriptInterface annotation at run
# time. Without these rules R8 would rename or remove them and every bridge call would fail silently.
-keepattributes RuntimeVisibleAnnotations
-keepclassmembers class in.pushti.yashoganmadhuri.WebAppBridge {
    @android.webkit.JavascriptInterface public <methods>;
}
