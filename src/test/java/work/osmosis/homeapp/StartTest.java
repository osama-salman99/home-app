package work.osmosis.homeapp;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Opening asks one question: who is this, which designs are there, and (for the owner) the default one itself. */
@SpringBootTest(properties = {"management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:start-test"})
@AutoConfigureMockMvc
class StartTest {

    static final String KEY = "start-test-key";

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

    @Test
    void theOwnerGetsTheirDefaultDesignAndAddressInOneAnswer() throws Exception {
        TestPlace.store(mvc, owner());
        String created = mvc.perform(post("/api/designs").cookie(owner()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Living\",\"data\":{\"items\":[{\"id\":\"sofa-1\"}]}}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(created, "$.id");
        mvc.perform(put("/api/default-design").cookie(owner()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"id\":\"" + id + "\"}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/start").cookie(owner()))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.place.street").isNotEmpty())
                .andExpect(jsonPath("$.defaultId").value(id))
                .andExpect(jsonPath("$.designs[?(@.id == '" + id + "')].name").value("Living"))
                .andExpect(jsonPath("$.design.id").value(id))
                .andExpect(jsonPath("$.design.updatedAt").isNotEmpty())
                .andExpect(jsonPath("$.design.data.items[0].id").value("sofa-1"));

        // Signed out: the same list, but no address and no design (a visitor always opens Empty).
        mvc.perform(get("/api/start"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false))
                .andExpect(jsonPath("$.designs[?(@.id == '" + id + "')].name").value("Living"))
                .andExpect(jsonPath("$.defaultId").value(id))
                .andExpect(jsonPath("$.place").doesNotExist())
                .andExpect(jsonPath("$.design").doesNotExist());
    }
}
