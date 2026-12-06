package in.pushti.yashoganmadhuri;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Base64;
import java.util.Random;

/**
 * The base64 path of shareImage/saveImage, run against android.util.Base64 as it ships in Android (Robolectric):
 * multi-megabyte payloads decoded chunk by chunk must come out byte-identical, in every form the page may send.
 */
@RunWith(RobolectricTestRunner.class)
public class ImagePayloadTest {

    static byte[] fakePng(int size, long seed) {
        byte[] bytes = new byte[size];
        new Random(seed).nextBytes(bytes);
        byte[] signature = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        System.arraycopy(signature, 0, bytes, 0, signature.length);
        return bytes;
    }

    private static byte[] decode(String text) throws IOException {
        ImagePayload payload = ImagePayload.parse(text);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        long written = payload.writeTo(out);
        assertEquals(out.size(), written);
        return out.toByteArray();
    }

    @Test
    public void decodesASixMegabytePayloadExactly() throws IOException {
        // 6 MB of incompressible data: about 8 million base64 characters, 170 decoding chunks.
        byte[] png = fakePng(6 * 1024 * 1024 + 7, 1);
        String base64 = Base64.getEncoder().encodeToString(png);
        ImagePayload payload = ImagePayload.parse(base64);
        assertEquals(ImagePayload.Type.PNG, payload.type);
        assertArrayEquals(png, decode(base64));
    }

    @Test
    public void acceptsDataUrlPrefixLineBreaksAndMissingPadding() throws IOException {
        for (int size : new int[] {ImagePayload.CHUNK_CHARS / 4 * 3 - 1, ImagePayload.CHUNK_CHARS / 4 * 3,
                ImagePayload.CHUNK_CHARS / 4 * 3 + 1, 100_001}) {
            byte[] png = fakePng(size, size);
            String plain = Base64.getEncoder().encodeToString(png);
            assertArrayEquals(png, decode("data:image/png;base64," + plain));
            assertArrayEquals(png, decode(Base64.getMimeEncoder().encodeToString(png)));
            assertArrayEquals(png, decode(Base64.getEncoder().withoutPadding().encodeToString(png)));
        }
    }

    @Test
    public void recognisesJpegAndWebp() throws IOException {
        byte[] jpeg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 1, 2, 3, 4, 5, 6, 7, 8};
        assertEquals(ImagePayload.Type.JPEG, ImagePayload.parse(Base64.getEncoder().encodeToString(jpeg)).type);
        byte[] webp = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' '};
        assertEquals(ImagePayload.Type.WEBP, ImagePayload.parse(Base64.getEncoder().encodeToString(webp)).type);
    }

    @Test
    public void rejectsWhatIsNotAnImage() {
        assertThrows(IOException.class, () -> ImagePayload.parse(null));
        assertThrows(IOException.class, () -> ImagePayload.parse(""));
        assertThrows(IOException.class, () -> ImagePayload.parse("undefined"));
        assertThrows(IOException.class,
                () -> ImagePayload.parse(Base64.getEncoder().encodeToString("plain text".getBytes())));
        assertThrows(IOException.class, () -> ImagePayload.parse("data:image/png,not-base64"));
    }

    @Test
    public void rejectsCorruptBase64InsteadOfWritingGarbage() throws IOException {
        String good = Base64.getEncoder().encodeToString(fakePng(200_000, 3));
        String badLetter = good.substring(0, 150_000) + "*" + good.substring(150_001);
        assertThrows(IOException.class, () -> decode(badLetter));
        String dataAfterPadding = Base64.getEncoder().encodeToString(fakePng(10, 4)) + good;
        assertThrows(IOException.class, () -> decode(dataAfterPadding));
    }

    @Test
    public void failedWriteLeavesNoPartialFile() throws IOException {
        String good = Base64.getEncoder().encodeToString(fakePng(300_000, 5));
        ImagePayload payload = ImagePayload.parse(good.substring(0, 200_000) + "#" + good.substring(200_001));
        File file = Files.createTempFile("partial", ".png").toFile();
        assertThrows(IOException.class, () -> payload.writeTo(file));
        assertFalse(file.exists());
    }
}
