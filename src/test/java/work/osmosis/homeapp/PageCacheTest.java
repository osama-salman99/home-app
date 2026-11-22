package work.osmosis.homeapp;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The page may be kept in the browser's back/forward cache (no-cache: still checked with the server), so coming
 * back to the app shows the planner as it was left. The colour stylesheet is kept by the phone only when asked for
 * with the release in the address; without it it keeps no-store, as does the API.
 */
@SpringBootTest(properties = {"SSO_SIGNING_KEY=" + PageCacheTest.KEY, "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:page-cache-test",
        "osmosis.auth.lookup-url=http://127.0.0.1:9/api/me"})
@AutoConfigureMockMvc
class PageCacheTest {

    static final String KEY = "page-cache-test-key";

    @Autowired private MockMvc mvc;

    @Test
    void thePageMayBeRestoredItsReleasedStylesheetKeptAndTheApiNeverStored() throws Exception {
        for (String page : new String[] {"/", "/index.html"}) {
            mvc.perform(get(page).accept(MediaType.TEXT_HTML, MediaType.ALL))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-cache"));
        }
        for (String file : new String[] {"/brand.css?v=v9", "/favicon.svg?v=v9"}) {
            mvc.perform(get(file).accept(MediaType.ALL))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "private, max-age=31536000, immutable"));
        }
        // The page asks for them that way.
        mvc.perform(get("/index.html").accept(MediaType.TEXT_HTML))
                .andExpect(content().string(Matchers.containsString("/brand.css?v=")))
                .andExpect(content().string(Matchers.containsString("/favicon.svg?v=")));
        for (String kept : new String[] {"/brand.css", "/brand.css?v=", "/favicon.svg", "/api/session", "/api/designs?v=v9"}) {
            mvc.perform(get(kept).accept(MediaType.ALL))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", Matchers.containsString("no-store")));
        }
    }
}
