package in.pushti.yashoganmadhuri;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.ColorUtils;

/**
 * Colours of the status-bar and navigation-bar areas.
 *
 * <p>Since Android 15 an app targeting API 35 is always drawn edge to edge and the bar colours it sets are
 * ignored; the bars show whatever the app draws behind them. The same is arranged on older versions (transparent
 * bars in the theme, {@code setDecorFitsSystemWindows(false)}). The WebView is then inset by the bar sizes, and
 * the root view behind it paints the strips with {@link Background}: the top strip in the colour at the top of the
 * page, the rest in the colour at its bottom.
 */
final class SystemBars {
    static final String THEME_LIGHT = "light";
    static final String THEME_SEPIA = "sepia";
    static final String THEME_DARK = "dark";

    /** Used until the page's own colours have been read. */
    static final int LIGHT = 0xFFFFFCF7;
    static final int SEPIA = 0xFFF4ECD8;
    static final int DARK = 0xFF121212;

    private SystemBars() {
    }

    static boolean isTheme(@Nullable String name) {
        return THEME_LIGHT.equals(name) || THEME_SEPIA.equals(name) || THEME_DARK.equals(name);
    }

    static int paletteColor(@Nullable String theme) {
        if (THEME_DARK.equals(theme)) {
            return DARK;
        }
        if (THEME_SEPIA.equals(theme)) {
            return SEPIA;
        }
        return LIGHT;
    }

    /** True when dark bar icons are needed on {@code color}. */
    static boolean isLight(int color) {
        return ColorUtils.calculateLuminance(color | 0xFF000000) > 0.45;
    }

    /**
     * The colour for the navigation-bar area. Before Android 8.0 the navigation buttons are always white, so a
     * light page gets a black navigation area there.
     */
    static int navigationAreaColor(int pageBottom) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O && isLight(pageBottom)) {
            return 0xFF000000;
        }
        return pageBottom;
    }

    /** Paints the top {@code topHeight} pixels in one colour and everything else in another. */
    static final class Background extends Drawable {
        private final Paint paint = new Paint();
        private int topColor = LIGHT;
        private int otherColor = LIGHT;
        private int topHeight;

        void setColors(int top, int other) {
            if (top != topColor || other != otherColor) {
                topColor = top;
                otherColor = other;
                invalidateSelf();
            }
        }

        void setTopHeight(int height) {
            if (height != topHeight) {
                topHeight = height;
                invalidateSelf();
            }
        }

        @Override
        public void draw(@NonNull Canvas canvas) {
            Rect bounds = getBounds();
            paint.setColor(otherColor);
            canvas.drawRect(bounds, paint);
            if (topHeight > 0) {
                paint.setColor(topColor);
                canvas.drawRect(bounds.left, bounds.top, bounds.right, bounds.top + topHeight, paint);
            }
        }

        @Override
        public void setAlpha(int alpha) {
            // Always opaque.
        }

        @Override
        public void setColorFilter(@Nullable ColorFilter colorFilter) {
            // Not supported.
        }

        @Override
        @SuppressWarnings("deprecation") // still abstract in Drawable; required to compile
        public int getOpacity() {
            return PixelFormat.OPAQUE;
        }
    }
}
