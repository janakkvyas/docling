package in.pushti.yashoganmadhuri;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Saving an image where the user's gallery and file manager find it, without any storage permission.
 *
 * <ul>
 *   <li>Android 10+ (API 29): inserted into MediaStore under {@code Pictures/YashoganMadhuri}. Apps may add their
 *       own media there without permission.</li>
 *   <li>Android 7–9: writing to shared storage would need WRITE_EXTERNAL_STORAGE, which this app does not
 *       request. The system "save as" dialog (ACTION_CREATE_DOCUMENT) is used instead: the user picks the folder,
 *       the name is pre-filled, and the app may write to the document the user created.</li>
 * </ul>
 */
final class ImageStore {
    static final String PICTURES_SUBDIR = "YashoganMadhuri";
    static final String RELATIVE_PATH = Environment.DIRECTORY_PICTURES + "/" + PICTURES_SUBDIR;

    private ImageStore() {
    }

    /** Writes the image to {@link #RELATIVE_PATH}; returns its MediaStore URI. Runs on the I/O executor. */
    @RequiresApi(Build.VERSION_CODES.Q)
    @NonNull
    static Uri saveToPictures(@NonNull ContentResolver resolver, @NonNull ImagePayload image,
                              @NonNull String displayName) throws IOException {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, displayName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, image.type.mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, RELATIVE_PATH);
        // Hidden from other apps until the bytes are complete.
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri item = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
        if (item == null) {
            throw new IOException("MediaStore refused the image");
        }
        boolean published = false;
        try {
            OutputStream raw = resolver.openOutputStream(item, "w");
            if (raw == null) {
                throw new IOException("cannot write " + item);
            }
            try (OutputStream out = new BufferedOutputStream(raw, 64 * 1024)) {
                image.writeTo(out);
            }
            ContentValues publish = new ContentValues();
            publish.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(item, publish, null, null);
            published = true;
            return item;
        } finally {
            if (!published) {
                resolver.delete(item, null, null);
            }
        }
    }

    /** The system "save as" dialog for Android 7–9, with the file name pre-filled. */
    @NonNull
    static Intent createDocumentIntent(@NonNull String fileName, @NonNull String mime) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        return intent;
    }

    /** Copies {@code from} into the document the user created. Runs on the I/O executor. */
    static void copy(@NonNull File from, @NonNull ContentResolver resolver, @NonNull Uri to) throws IOException {
        try (InputStream in = new FileInputStream(from); OutputStream out = resolver.openOutputStream(to, "w")) {
            if (out == null) {
                throw new IOException("cannot write " + to);
            }
            byte[] buffer = new byte[64 * 1024];
            int n;
            while ((n = in.read(buffer)) > 0) {
                out.write(buffer, 0, n);
            }
        }
    }
}
