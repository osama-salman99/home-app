package work.osmosis.homeapp;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * On a tablet the shared version badge is a 20px tab 5px off the bottom-left corner. The lock sits in that corner,
 * so on a touch screen the bottom line (lock, piece chip, walk pad) must start above the tab, never at 20px.
 */
class TabletBottomLineClearsBadgeTest {

    @Test
    void onATouchScreenTheLockSitsAboveTheVersionTab() throws Exception {
        String css = Files.readString(Path.of("frontend/src/styles.css"));
        int at = css.indexOf("@media (pointer: coarse) {\n  .select-lock:not(.mobile-app *)");
        assertTrue(at >= 0, "a touch screen should give the lock its own bottom line");
        String block = css.substring(at, css.indexOf("\n}\n", at));
        assertTrue(block.contains("bottom: calc(34px + env(safe-area-inset-bottom));"),
                "the lock should stand clear of the 25px the version tab takes at the bottom");
    }
}
