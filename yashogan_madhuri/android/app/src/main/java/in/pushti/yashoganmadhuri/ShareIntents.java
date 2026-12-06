package in.pushti.yashoganmadhuri;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;

import androidx.annotation.NonNull;

/** The intents behind the share sheet. */
final class ShareIntents {
    private ShareIntents() {
    }

    /** Share sheet for plain text; {@code subject} (may be empty) titles the preview and fills e-mail subjects. */
    @NonNull
    static Intent text(@NonNull String text, @NonNull String subject, @NonNull CharSequence chooserTitle) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        if (!subject.isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, subject);
            send.putExtra(Intent.EXTRA_TITLE, subject);
        }
        return Intent.createChooser(send, chooserTitle);
    }

    /**
     * Share sheet for an image served by the app's FileProvider. The URI is put both in EXTRA_STREAM (read by
     * the receiving app) and in ClipData with FLAG_GRANT_READ_URI_PERMISSION: ClipData is what carries the
     * temporary read grant to whichever app the user picks and what lets the Android 10+ share sheet draw a
     * thumbnail. {@link Intent#createChooser} moves the ClipData and the grant flag onto the chooser intent.
     * {@code caption} (may be empty) goes along as EXTRA_TEXT, which messengers use as the image caption.
     */
    @NonNull
    static Intent image(@NonNull Uri uri, @NonNull String mime, @NonNull String caption, @NonNull String label,
                        @NonNull CharSequence chooserTitle) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(mime);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        if (!caption.isEmpty()) {
            send.putExtra(Intent.EXTRA_TEXT, caption);
        }
        send.setClipData(new ClipData(label, new String[] {mime}, new ClipData.Item(uri)));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return Intent.createChooser(send, chooserTitle);
    }
}
