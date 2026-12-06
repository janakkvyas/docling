package in.pushti.yashoganmadhuri;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.io.IOException;

/** File names chosen by the page end up on disk and in content URIs; old shared files must not pile up. */
public class SharedFilesTest {
    @Rule
    public TemporaryFolder temp = new TemporaryFolder();

    @Test
    public void namesCannotEscapeTheShareDirectory() {
        assertEquals("passwd.png", SharedFiles.safeName("../../etc/passwd", "png"));
        assertEquals("evil.png", SharedFiles.safeName("..\\..\\evil.exe", "png"));
        assertEquals("kirtan.png", SharedFiles.safeName("..", "png"));
        assertEquals("hidden.png", SharedFiles.safeName(".hidden", "png"));
    }

    @Test
    public void keepsGujaratiAndDevanagariNamesWithTheirVowelSigns() {
        assertEquals("પદ_૭_રાગ_ભૈરવ.png", SharedFiles.safeName("પદ ૭ – રાગ ભૈરવ.png", "png"));
        assertEquals("पद-७.jpg", SharedFiles.safeName("पद-७.png", "jpg"));
    }

    @Test
    public void fallsBackToADefaultNameAndLimitsTheLength() {
        assertEquals("kirtan.png", SharedFiles.safeName(null, "png"));
        assertEquals("kirtan.png", SharedFiles.safeName("undefined", "png"));
        assertEquals("kirtan.png", SharedFiles.safeName("  ***  ", "png"));
        String longName = SharedFiles.safeName("ક".repeat(500), "png");
        assertEquals(SharedFiles.MAX_NAME_CODE_POINTS + ".png".length(), longName.codePointCount(0, longName.length()));
    }

    @Test
    public void eachShareGetsItsOwnDirectoryAndStaleOnesAreDeleted() throws IOException {
        File cache = temp.newFolder("cache");
        File first = SharedFiles.newShareFile(cache, "pada-7.png");
        File second = SharedFiles.newShareFile(cache, "pada-7.png");
        assertFalse(first.getParentFile().equals(second.getParentFile()));
        assertTrue(first.createNewFile());
        assertTrue(second.createNewFile());

        long now = System.currentTimeMillis();
        long old = now - SharedFiles.MAX_AGE_MS - 60_000;
        assertTrue(first.setLastModified(old));
        assertTrue(first.getParentFile().setLastModified(old));

        SharedFiles.deleteStale(new File(cache, SharedFiles.SHARE_DIR), now, SharedFiles.MAX_AGE_MS);
        assertFalse(first.getParentFile().exists());
        assertTrue(second.exists());
    }
}
