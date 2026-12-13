package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.Cookie;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The flat is data, not code: the page gets its apartment file and the site's addresses from the server, which
 * hands out a made-up sample flat until the owner stores theirs, and sends sign-in to the site's own sign-in page.
 */
@SpringBootTest(properties = {"management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:site-test",
        "HOME_CONTROL_URL=https://lights.example.test"})
@AutoConfigureMockMvc
@DirtiesContext
class SiteTest {

    static final String KEY = "site-test-key";

    /** The sign-in service: it checks each cookie against KEY and answers the owner's as the owner. */
    static final FakeAuthServer AUTH = FakeAuthServer.start(KEY);

    @DynamicPropertySource
    static void lookup(DynamicPropertyRegistry registry) {
        registry.add("osmosis.auth.lookup-url", AUTH::url);
    }

    @AfterAll
    static void stop() {
        AUTH.close();
    }

    @Autowired private MockMvc mvc;

    private static Cookie owner() {
        return new Cookie(SsoCookie.NAME, TestCookies.v1(KEY, "owner", TestCookies.inAnHour()));
    }

    /** The JSON inside {@code window.homeSite = …;}. */
    private static String siteJson(MockHttpServletResponse r) throws Exception {
        String js = r.getContentAsString();
        assertThat(js).startsWith("window.homeSite = ").endsWith(";\n");
        return js.substring("window.homeSite = ".length(), js.length() - 2);
    }

    @Test
    void thePageGetsTheSampleFlatAndTheSitesAddressesUntilTheOwnerStoresTheirs() throws Exception {
        MockHttpServletResponse first = mvc.perform(get("/api/site.js"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/javascript"))
                .andExpect(header().string("Cache-Control", Matchers.containsString("no-cache")))
                .andReturn().getResponse();
        String site = siteJson(first);
        assertThat((String) JsonPath.read(site, "$.homeControl")).isEqualTo("https://lights.example.test");
        assertThat((String) JsonPath.read(site, "$.products")).isEqualTo("/sample-products.json");
        assertThat((Double) JsonPath.read(site, "$.apartment.site.lat")).isEqualTo(52.0);
        assertThat((Integer) JsonPath.read(site, "$.apartment.rooms.length()")).isPositive();

        // Opening again with nothing changed costs a 304.
        String tag = first.getHeader("ETag");
        assertThat(tag).isNotBlank();
        mvc.perform(get("/api/site.js").header("If-None-Match", tag)).andExpect(status().isNotModified());

        // Nobody but an editor may replace the flat.
        String flat = "{\"name\":\"Test flat\",\"width\":4,\"depth\":6}";
        int signedOut = mvc.perform(put("/api/site/apartment").contentType(MediaType.APPLICATION_JSON).content(flat))
                .andReturn().getResponse().getStatus();
        assertThat(signedOut).isIn(302, 401, 403);
        mvc.perform(put("/api/site/apartment").cookie(owner()).contentType(MediaType.APPLICATION_JSON).content("[1,2]"))
                .andExpect(status().isBadRequest());

        mvc.perform(put("/api/site/apartment").cookie(owner()).contentType(MediaType.APPLICATION_JSON).content(flat))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/site.js").header("If-None-Match", tag)).andExpect(status().isOk());
        MockHttpServletResponse after = mvc.perform(get("/api/site-full.js").cookie(owner()))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        assertThat((String) JsonPath.read(siteJson(after), "$.apartment.name")).isEqualTo("Test flat");
    }

    @Test
    void theAddressAndPhotoStartEmptyAndAreTheOwners() throws Exception {
        mvc.perform(get("/api/place").cookie(owner()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.street").value(""));
        mvc.perform(get("/api/place/aerial.jpg").cookie(owner())).andExpect(status().isNotFound());
        TestPlace.store(mvc, owner());
        mvc.perform(get("/api/place").cookie(owner()))
                .andExpect(jsonPath("$.street").value("Sample Street 1"))
                .andExpect(jsonPath("$.city").value("Sampletown"));
        mvc.perform(get("/api/place/aerial.jpg").cookie(owner()))
                .andExpect(status().isOk())
                .andExpect(content().bytes(TestPlace.AERIAL));
        mvc.perform(put("/api/site/aerial").cookie(owner()).contentType(MediaType.IMAGE_JPEG).content(new byte[] {1, 2, 3}))
                .andExpect(status().isBadRequest());
    }

    @Test
    void signInGoesToTheSitesOwnSignInAndBackToThisSite() throws Exception {
        mvc.perform(get("/sign-in").header("X-Forwarded-Proto", "https").header("Host", "home.example.test"))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", "https://auth.example.test/?next=https%3A%2F%2Fhome.example.test%2F"));
    }
}
