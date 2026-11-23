package work.osmosis.homeapp;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * The catalogue narrows as you type, so the keyboard's search key has nothing left to do: it must put the
 * keyboard away and leave the products found in view, not sit there doing nothing with the keyboard still up.
 */
class SearchKeyHidesKeyboardTest {

    @Test
    void theCatalogueSearchKeySaysSearchAndLetsTheKeyboardGo() throws Exception {
        String panel = Files.readString(Path.of("frontend/src/ui/LibraryPanel.tsx"));
        assertTrue(panel.contains("enterKeyHint=\"search\""), "the catalogue search's key should read Search");
        assertTrue(panel.contains("if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); return; }"),
                "the search key should put the keyboard away");
    }
}
