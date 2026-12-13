package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The app holds no signing key: whether a cookie is the owner's is the sign-in service's answer alone. Once it
 * has vouched for the owner's cookie, the owner keeps every private read and every change while the service
 * restarts (here it answers 503 from then on). A cookie it never vouched for, or one signed with the wrong key,
 * opens nothing. How long an earlier answer is reused while the service is away is auth-core's own test.
 */
@SpringBootTest(properties = {"management.server.port=0", "spring.datasource.url=jdbc:h2:mem:owner-test"})
@AutoConfigureMockMvc
class OwnerWhileOsmosisAuthRestartsTest {

    /** The contract's test key, the made-up owner {@code owner}, and its valid v1 cookie (expires in 2100). */
    static final String KEY = "test-signing-key-0123456789";
    static final String OWNER_VECTOR =
            "b3duZXI6NDEwMjQ0NDgwMDo0N2RlODcxNDA1MmFlN2VmMzgxMWQ1M2YwMWQ1ZmRmMWMyNGE1ZDc0MThjZjBmYmEzYWFjMTMyNjg5NjFjNzNh";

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

    private final Cookie owner = new Cookie(SsoCookie.NAME, OWNER_VECTOR);

    @BeforeEach
    void serviceUp() {
        AUTH.owner(FakeAuthServer.OWNER);
    }

    /** The service vouches for the owner's cookie once, then goes away. */
    private void vouchedThenRestarting() throws Exception {
        mvc.perform(get("/api/session").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"authenticated\":true,\"user\":\"owner\"}", JsonCompareMode.STRICT));
        assertThat(AUTH.hits(FakeAuthServer.OWNER)).as("the owner was asked about").isPositive();
        AUTH.fail(FakeAuthServer.OWNER, 503);
    }

    @Test
    void theOwnerSeesThePrivatePartsWhileOsmosisAuthRestarts() throws Exception {
        vouchedThenRestarting();
        mvc.perform(get("/api/session").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"authenticated\":true,\"user\":\"owner\"}", JsonCompareMode.STRICT));
        TestPlace.store(mvc, owner);
        mvc.perform(get("/api/place").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.street").isNotEmpty());
        mvc.perform(get("/api/place/aerial.jpg").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));
        mvc.perform(get("/osmosis/me").cookie(owner).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"user\":\"owner\",\"owner\":true,\"privileges\":[\"*\"]}",
                        JsonCompareMode.STRICT));
    }

    @Test
    void theOwnerCanStillChangeEverythingWhileOsmosisAuthRestarts() throws Exception {
        vouchedThenRestarting();
        String created = mvc.perform(post("/api/designs").cookie(owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Owner test\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(created, "$.id");
        mvc.perform(put("/api/designs/" + id).cookie(owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"data\":{\"items\":[]}}"))
                .andExpect(status().isOk());
        mvc.perform(patch("/api/designs/" + id).cookie(owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Renamed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Renamed"));
        mvc.perform(put("/api/default-design").cookie(owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"id\":\"" + id + "\"}"))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/designs/" + id).cookie(owner)).andExpect(status().isNoContent());
    }

    @Test
    void anOwnersCookieSignedWithAnotherKeyOpensNothing() throws Exception {
        Cookie forged = new Cookie(SsoCookie.NAME, TestCookies.v1("not-the-key", "owner", TestCookies.inAnHour()));
        assertForeigner(forged);
    }

    @Test
    void anOwnersCookieNobodyVouchedForOpensNothingWhileOsmosisAuthIsDown() throws Exception {
        AUTH.fail(FakeAuthServer.OWNER, 503);
        // A real owner's cookie, but one the service has never answered for (another expiry, so another cookie).
        Cookie unseen = new Cookie(SsoCookie.NAME, TestCookies.v1(KEY, "owner", TestCookies.inAnHour() + 7));
        assertForeigner(unseen);
    }

    private void assertForeigner(Cookie cookie) throws Exception {
        mvc.perform(get("/api/session").cookie(cookie))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"authenticated\":false}", JsonCompareMode.STRICT));
        mvc.perform(get("/api/place").cookie(cookie)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/designs").cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Not yours\"}"))
                .andExpect(status().isUnauthorized());
        // Looking stays free, signed in or not: the planner is public by design.
        mvc.perform(get("/api/designs").cookie(cookie)).andExpect(status().isOk());
    }
}
