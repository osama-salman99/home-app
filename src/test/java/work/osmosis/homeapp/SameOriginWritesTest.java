package work.osmosis.homeapp;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.assertj.core.api.Assertions.assertThat;

import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** With the login, only the planner page itself may change a design; another site's page may not. */
@SpringBootTest(properties = {"SSO_SIGNING_KEY=test-signing-key", "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:same-origin-test"})
@AutoConfigureMockMvc
class SameOriginWritesTest {

    @Autowired
    MockMvc mvc;

    final Cookie signedIn = new Cookie(SsoCookie.NAME,
            SsoCookie.mint("test-signing-key", "owner", System.currentTimeMillis() / 1000 + 3600));

    MockHttpServletRequestBuilder save() {
        return put("/api/designs/999999999").cookie(signedIn).contentType(MediaType.APPLICATION_JSON).content("{}");
    }

    MockHttpServletRequestBuilder remove() {
        return delete("/api/designs/999999999").cookie(signedIn);
    }

    @ParameterizedTest
    @ValueSource(strings = {"cross-site", "same-site", "none"})
    void anotherSitesPageCannotSaveOrDelete(String site) throws Exception {
        mvc.perform(save().header("Sec-Fetch-Site", site)).andExpect(status().isForbidden());
        mvc.perform(remove().header("Sec-Fetch-Site", site)).andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(strings = {"same-origin", ""})
    void thePlannerItselfAndToolsStillReachTheApp(String site) throws Exception {
        MockHttpServletRequestBuilder sv = save(), rm = remove();
        if (!site.isEmpty()) {
            sv.header("Sec-Fetch-Site", site);
            rm.header("Sec-Fetch-Site", site);
        }
        assertThat(mvc.perform(sv).andReturn().getResponse().getStatus()).isNotIn(401, 403);
        assertThat(mvc.perform(rm).andReturn().getResponse().getStatus()).isNotIn(401, 403);
    }

    @ParameterizedTest
    @ValueSource(strings = {"cross-site", "same-site"})
    void readingStaysPublic(String site) throws Exception {
        mvc.perform(get("/api/designs").header("Sec-Fetch-Site", site)).andExpect(status().isOk());
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://evil.example", "null", "https://localhost.evil.example"})
    void anOlderBrowserWithoutTheHeaderIsJudgedByItsOrigin(String origin) throws Exception {
        mvc.perform(save().header("Origin", origin)).andExpect(status().isForbidden());
        mvc.perform(remove().header("Origin", origin)).andExpect(status().isForbidden());
    }

    @Test
    void anOlderBrowserOnThePlannerItselfStillPasses() throws Exception {
        assertThat(mvc.perform(save().header("Origin", "http://localhost")).andReturn().getResponse().getStatus())
                .isNotIn(401, 403);
    }
}
