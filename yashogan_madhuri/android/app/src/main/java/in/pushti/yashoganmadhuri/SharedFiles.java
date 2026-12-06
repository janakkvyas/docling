package in.pushti.yashoganmadhuri;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.io.File;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Files written for sharing and saving, all inside the app's cache directory.
 *
 * <p>Each shared image gets its own sub-directory of {@code cache/shared/} so that the receiving app sees exactly
 * the file name the page asked for, and a second share never overwrites a file another app may still be reading.
 * {@code cache/shared/} is the only directory the FileProvider exposes ({@code res/xml/file_paths.xml}). Entries
 * older than {@link #MAX_AGE_MS} are deleted at start-up and before every new share; Android may also clear the
 * cache on its own.
 */
final class SharedFiles {
    /** Must match the {@code cache-path} in {@code res/xml/file_paths.xml}. */
    static final String SHARE_DIR = "shared";
    /** Images waiting for the user to pick a destination (Android 7–9); never exposed to other apps. */
    static final String PENDING_SAVE_DIR = "pending-save";
    static final long MAX_AGE_MS = 60L * 60L * 1000L;
    static final int MAX_NAME_CODE_POINTS = 80;
    static final String DEFAULT_NAME = "kirtan";

    private static final AtomicLong SEQUENCE = new AtomicLong();

    private SharedFiles() {
    }

    @NonNull
    static File newShareFile(@NonNull File cacheDir, @NonNull String fileName) throws IOException {
        return newFileIn(new File(cacheDir, SHARE_DIR), fileName);
    }

    @NonNull
    static File newPendingSaveFile(@NonNull File cacheDir, @NonNull String fileName) throws IOException {
        return newFileIn(new File(cacheDir, PENDING_SAVE_DIR), fileName);
    }

    private static File newFileIn(File parent, String fileName) throws IOException {
        File dir = new File(parent, System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet());
        if (!dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("cannot create " + dir);
        }
        return new File(dir, fileName);
    }

    /** Deletes the entries of {@code root} last modified more than {@code maxAgeMs} before {@code now}. */
    static void deleteStale(@NonNull File root, long now, long maxAgeMs) {
        File[] entries = root.listFiles();
        if (entries == null) {
            return;
        }
        for (File entry : entries) {
            if (now - newestModification(entry) > maxAgeMs) {
                deleteRecursively(entry);
            }
        }
    }

    /** Deletes {@code file} and, if it is the only file in its per-share directory, that directory too. */
    static void deleteWithDirectory(@Nullable File file) {
        if (file == null) {
            return;
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
        File parent = file.getParentFile();
        if (parent != null) {
            //noinspection ResultOfMethodCallIgnored
            parent.delete(); // only succeeds when empty
        }
    }

    private static long newestModification(File entry) {
        long newest = entry.lastModified();
        File[] children = entry.listFiles();
        if (children != null) {
            for (File child : children) {
                newest = Math.max(newest, child.lastModified());
            }
        }
        return newest;
    }

    private static void deleteRecursively(File entry) {
        File[] children = entry.listFiles();
        if (children != null) {
            for (File child : children) {
                deleteRecursively(child);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        entry.delete();
    }

    /**
     * A file name that is safe on every file system and to put into a content URI: the last path segment of
     * {@code requested}, its own extension replaced by {@code extension}, letters (any script, with their vowel
     * signs), digits, '-' and '_' kept, every other run of characters turned into one '_', at most
     * {@value #MAX_NAME_CODE_POINTS} code points, never hidden, never empty.
     */
    @NonNull
    static String safeName(@Nullable String requested, @NonNull String extension) {
        String base = requested == null || requested.equals("undefined") ? "" : requested.trim();
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        base = base.substring(slash + 1);
        int dot = base.lastIndexOf('.');
        if (dot > 0) {
            base = base.substring(0, dot);
        }
        StringBuilder name = new StringBuilder();
        int codePoints = 0;
        boolean pendingSeparator = false;
        for (int i = 0; i < base.length() && codePoints < MAX_NAME_CODE_POINTS; ) {
            int cp = base.codePointAt(i);
            i += Character.charCount(cp);
            if (isNameCharacter(cp)) {
                if (pendingSeparator && name.length() > 0) {
                    name.append('_');
                    codePoints++;
                }
                pendingSeparator = false;
                name.appendCodePoint(cp);
                codePoints++;
            } else {
                pendingSeparator = true;
            }
        }
        String result = name.toString();
        while (result.startsWith("-") || result.startsWith("_")) {
            result = result.substring(1);
        }
        if (result.isEmpty()) {
            result = DEFAULT_NAME;
        }
        return result + "." + extension;
    }

    private static boolean isNameCharacter(int cp) {
        if (cp == '-' || cp == '_') {
            return true;
        }
        if (Character.isLetterOrDigit(cp)) {
            return true;
        }
        int type = Character.getType(cp);
        return type == Character.NON_SPACING_MARK || type == Character.COMBINING_SPACING_MARK;
    }
}
