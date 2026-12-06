package in.pushti.yashoganmadhuri;

import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * An image handed over by the page as base64 (the output of {@code canvas.toDataURL()}, with or without its
 * {@code data:image/png;base64,} prefix).
 *
 * <p>The payload can be several megabytes. It is decoded in fixed 48 KiB chunks straight into the destination
 * stream, so besides the string itself no buffer of the image's size is ever allocated. Decoding runs on the I/O
 * executor, never on the UI thread or on the JavaBridge thread (a bridge call blocks the page's JavaScript until
 * it returns).
 */
final class ImagePayload {
    /** Base64 characters decoded per chunk; a multiple of 4 so every chunk is whole quantums. */
    static final int CHUNK_CHARS = 48 * 1024;

    enum Type {
        PNG("image/png", "png"),
        JPEG("image/jpeg", "jpg"),
        WEBP("image/webp", "webp");

        final String mime;
        final String extension;

        Type(String mime, String extension) {
            this.mime = mime;
            this.extension = extension;
        }
    }

    private final String source;
    private final int start;
    final Type type;

    private ImagePayload(String source, int start, Type type) {
        this.source = source;
        this.start = start;
        this.type = type;
    }

    /**
     * Checks the header and the image signature without decoding the whole payload.
     *
     * @throws IOException if the text is not base64 or not a PNG, JPEG or WebP image
     */
    @NonNull
    static ImagePayload parse(@Nullable String text) throws IOException {
        if (text == null) {
            throw new IOException("no image data");
        }
        int start = 0;
        if (text.regionMatches(true, 0, "data:", 0, 5)) {
            int comma = text.indexOf(',');
            if (comma < 0 || !text.substring(0, comma).toLowerCase(java.util.Locale.ROOT).endsWith(";base64")) {
                throw new IOException("not a base64 data URL");
            }
            start = comma + 1;
        }
        Type type = sniff(decodePrefix(text, start, 16));
        if (type == null) {
            throw new IOException("not a PNG, JPEG or WebP image");
        }
        return new ImagePayload(text, start, type);
    }

    /** Decodes the whole image into {@code out} and returns the number of bytes written. */
    long writeTo(@NonNull OutputStream out) throws IOException {
        return decode(source, start, out);
    }

    /** Decodes the whole image into a new file at {@code file}; a partly written file is deleted. */
    void writeTo(@NonNull File file) throws IOException {
        boolean done = false;
        try (OutputStream out = new BufferedOutputStream(new FileOutputStream(file), 64 * 1024)) {
            writeTo(out);
            done = true;
        } finally {
            if (!done) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        }
    }

    /**
     * Strict streaming base64 decoder: standard alphabet, padding optional, whitespace ignored, anything else
     * (including data after a padding character) rejected.
     */
    static long decode(@NonNull String text, int start, @NonNull OutputStream out) throws IOException {
        byte[] chunk = new byte[CHUNK_CHARS];
        int filled = 0;
        long written = 0;
        boolean padded = false;
        int length = text.length();
        for (int i = start; i < length; i++) {
            char c = text.charAt(i);
            if (c == ' ' || c == '\n' || c == '\r' || c == '\t') {
                continue;
            }
            if (c == '=') {
                padded = true;
            } else if (padded || !isBase64Letter(c)) {
                throw new IOException("invalid base64 at offset " + i);
            }
            chunk[filled++] = (byte) c;
            if (filled == CHUNK_CHARS) {
                written += flush(chunk, filled, out);
                filled = 0;
            }
        }
        if (filled > 0) {
            written += flush(chunk, filled, out);
        }
        if (written == 0) {
            throw new IOException("empty image");
        }
        return written;
    }

    private static int flush(byte[] chunk, int count, OutputStream out) throws IOException {
        byte[] bytes;
        try {
            bytes = Base64.decode(chunk, 0, count, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            throw new IOException("invalid base64", e);
        }
        out.write(bytes);
        return bytes.length;
    }

    private static boolean isBase64Letter(char c) {
        return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '+' || c == '/';
    }

    /** Decodes the first {@code chars} base64 letters after {@code start} (enough for a file signature). */
    private static byte[] decodePrefix(String text, int start, int chars) throws IOException {
        StringBuilder prefix = new StringBuilder(chars);
        for (int i = start; i < text.length() && prefix.length() < chars; i++) {
            char c = text.charAt(i);
            if (isBase64Letter(c)) {
                prefix.append(c);
            } else if (c != ' ' && c != '\n' && c != '\r' && c != '\t') {
                break;
            }
        }
        int whole = prefix.length() - prefix.length() % 4;
        if (whole == 0) {
            throw new IOException("no image data");
        }
        try {
            return Base64.decode(prefix.substring(0, whole), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            throw new IOException("invalid base64", e);
        }
    }

    @Nullable
    static Type sniff(@NonNull byte[] head) {
        if (startsWith(head, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A)) {
            return Type.PNG;
        }
        if (startsWith(head, 0xFF, 0xD8, 0xFF)) {
            return Type.JPEG;
        }
        if (head.length >= 12 && startsWith(head, 'R', 'I', 'F', 'F')
                && head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P') {
            return Type.WEBP;
        }
        return null;
    }

    private static boolean startsWith(byte[] data, int... signature) {
        if (data.length < signature.length) {
            return false;
        }
        for (int i = 0; i < signature.length; i++) {
            if ((data[i] & 0xFF) != signature[i]) {
                return false;
            }
        }
        return true;
    }
}
