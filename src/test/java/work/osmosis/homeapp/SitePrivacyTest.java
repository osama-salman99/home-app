package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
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
 * The planner is open to everyone, but where the flat is is not: a signed-out visitor gets the rooms without the
 * flat's name, its exact position or facing, or the buildings around it; only a visitor holding home:view gets
 * those, from an address no shared cache keeps.
 */
@SpringBootTest(properties = {"management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:site-privacy-test"})
@AutoConfigureMockMvc
@DirtiesContext
class SitePrivacyTest {

    static final String KEY = "site-privacy-test-key";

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

    /** A made-up flat with a made-up place, given more precisely than a stranger may see. */
    static final String FLAT = """
            {"name":"Sample 9","width":4,"depth":6,"rooms":[{"name":"Room","rects":[]}],
             "site":{"lat":51.234567,"lng":6.123456,"facingDeg":73,"floorHeight":18},
             "buildings":[{"pts":[[1,1],[2,1],[2,2]],"h":12}]}""";

    @Autowired private MockMvc mvc;

    private static Cookie owner() {
        return new Cookie(SsoCookie.NAME, TestCookies.v1(KEY, "owner", TestCookies.inAnHour()));
    }

    private static String siteJson(MockHttpServletResponse r) throws Exception {
        String js = r.getContentAsString();
        assertThat(js).startsWith("window.homeSite = ").endsWith(";\n");
        return js.substring("window.homeSite = ".length(), js.length() - 2);
    }

    @Test
    void aSignedOutVisitorGetsTheRoomsButNotWhereTheFlatIs() throws Exception {
        mvc.perform(put("/api/site/apartment").cookie(owner()).contentType(MediaType.APPLICATION_JSON).content(FLAT))
                .andExpect(status().isNoContent());

        // Signed out, and signed in alike: the shared address never carries the real values.
        for (boolean signedIn : List.of(false, true)) {
            var request = get("/api/site.js");
            if (signedIn) request = request.cookie(owner());
            String site = siteJson(mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse());
            Map<String, Object> flat = JsonPath.read(site, "$.apartment");
            assertThat(flat).doesNotContainKey("name");
            assertThat((Integer) JsonPath.read(site, "$.apartment.rooms.length()")).isEqualTo(1);
            assertThat(((Number) JsonPath.read(site, "$.apartment.site.lat")).doubleValue()).isEqualTo(51.2);
            assertThat(((Number) JsonPath.read(site, "$.apartment.site.lng")).doubleValue()).isEqualTo(6.1);
            assertThat(((Number) JsonPath.read(site, "$.apartment.site.facingDeg")).intValue()).isEqualTo(90);
            assertThat(((Number) JsonPath.read(site, "$.apartment.site.floorHeight")).intValue()).isEqualTo(20);
            assertThat((Integer) JsonPath.read(site, "$.apartment.buildings.length()")).isZero();
        }

        // The full flat: only with home:view, never cached.
        MockHttpServletResponse signedOut = mvc.perform(get("/api/site-full.js"))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertThat(signedOut.getContentAsString()).doesNotContain("homeSite").doesNotContain("Sample 9");
        assertThat(signedOut.getHeader("Cache-Control")).contains("no-store").contains("private");

        MockHttpServletResponse full = mvc.perform(get("/api/site-full.js").cookie(owner()))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertThat(full.getHeader("Cache-Control")).contains("no-store").contains("private");
        assertThat(full.getHeaders("Vary")).anyMatch(v -> v.contains("Cookie"));
        String site = siteJson(full);
        assertThat((String) JsonPath.read(site, "$.apartment.name")).isEqualTo("Sample 9");
        assertThat(((Number) JsonPath.read(site, "$.apartment.site.lat")).doubleValue()).isEqualTo(51.234567);
        assertThat(((Number) JsonPath.read(site, "$.apartment.site.facingDeg")).intValue()).isEqualTo(73);
        assertThat((Integer) JsonPath.read(site, "$.apartment.buildings.length()")).isEqualTo(1);
    }
}
