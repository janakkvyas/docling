package in.pushti.yashoganmadhuri;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/**
 * The JavaScript the host runs in the page with {@code evaluateJavascript}, and the parsing of its answers.
 * All scripts are plain ES5 so that they also run in the older WebView versions of Android 7–9 devices.
 */
final class Js {
    static final int BACK_CONSUMED = 1;
    static final int BACK_NOT_CONSUMED = 0;
    static final int BACK_NO_HANDLER = -1;

    /**
     * Asks the page about a system back gesture. Answers 1 when {@code window.onAndroidBack()} returned a truthy
     * value (the page closed a sheet or went up a level), 0 when it returned false or undefined or threw, and -1
     * when the page defines no handler.
     */
    static final String ASK_BACK = "(function(){var f=window.onAndroidBack;"
            + "if(typeof f!=='function')return -1;"
            + "try{return f()?1:0}catch(e){return 0}})()";

    /**
     * Reads the background colour the page shows at the top edge and at the bottom edge of the viewport, as
     * "rrggbb|rrggbb" (a part is empty when no opaque rgb() background is found there). The host paints the
     * status bar and navigation bar areas with these so the bars blend with the page in every theme.
     */
    static final String SAMPLE_EDGE_COLORS = "(function(){"
            + "function hex(v){var n=Math.max(0,Math.min(255,Math.round(parseFloat(v))));"
            + "return (n<16?'0':'')+n.toString(16)}"
            + "function at(x,y){var el=document.elementFromPoint(x,y);"
            + "for(;el&&el.nodeType===1;el=el.parentElement){"
            + "var m=/^rgba?\\(([^)]*)\\)$/.exec(getComputedStyle(el).backgroundColor||'');"
            + "if(!m)continue;var p=m[1].split(/[\\s,\\/]+/);if(p.length<3)continue;"
            + "if(p.length>3&&parseFloat(p[3])<0.99)continue;"
            + "return hex(p[0])+hex(p[1])+hex(p[2])}return ''}"
            + "var w=Math.floor(window.innerWidth/2),h=window.innerHeight;"
            + "if(!w||!h)return '';return at(w,1)+'|'+at(w,h-2)})()";

    private Js() {
    }

    /** Parses the evaluateJavascript result of {@link #ASK_BACK}. */
    static int parseBackAnswer(@Nullable String value) {
        if ("1".equals(value)) {
            return BACK_CONSUMED;
        }
        if ("-1".equals(value)) {
            return BACK_NO_HANDLER;
        }
        return BACK_NOT_CONSUMED;
    }

    /**
     * Parses the evaluateJavascript result of {@link #SAMPLE_EDGE_COLORS} into {top, bottom} opaque ARGB colours;
     * an entry is null when the page gave no usable colour there.
     */
    @NonNull
    static Integer[] parseEdgeColors(@Nullable String value) {
        Integer[] colors = new Integer[2];
        if (value == null || value.length() < 2 || value.charAt(0) != '"' || value.charAt(value.length() - 1) != '"') {
            return colors;
        }
        String[] parts = value.substring(1, value.length() - 1).split("\\|", -1);
        for (int i = 0; i < 2 && i < parts.length; i++) {
            if (parts[i].length() == 6) {
                try {
                    colors[i] = 0xFF000000 | Integer.parseInt(parts[i], 16);
                } catch (NumberFormatException ignored) {
                    // leave null
                }
            }
        }
        return colors;
    }

    /**
     * Calls {@code window.onAndroidResult(action, ok, message)} if the page defines it. The script evaluates to
     * true when the page has the handler, so the host knows whether to give native feedback instead.
     */
    @NonNull
    static String resultCall(@NonNull String action, boolean ok, @NonNull String message) {
        return "(function(){var f=window.onAndroidResult;if(typeof f!=='function')return false;"
                + "try{f(" + quote(action) + "," + ok + "," + quote(message) + ")}catch(e){}return true})()";
    }

    /** A JavaScript string literal for {@code s}; safe for any input, including U+2028/U+2029. */
    @NonNull
    static String quote(@NonNull String s) {
        StringBuilder b = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    b.append("\\\"");
                    break;
                case '\\':
                    b.append("\\\\");
                    break;
                case '\n':
                    b.append("\\n");
                    break;
                case '\r':
                    b.append("\\r");
                    break;
                case '\t':
                    b.append("\\t");
                    break;
                default:
                    if (c < 0x20 || c == ' ' || c == ' ' || c == '<' || c == '>') {
                        b.append(String.format(java.util.Locale.ROOT, "\\u%04x", (int) c));
                    } else {
                        b.append(c);
                    }
            }
        }
        return b.append('"').toString();
    }
}
