package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Signed-in people who are not the owner. A guest of the flat (holding only another app's privilege) is signed
 * in now, but must see the planner exactly as a signed-out visitor does: no address, no aerial photo, no
 * saving. Someone with {@code home:view} reads the private parts; only {@code home:edit} changes designs.
 * Each test uses its own name, because the app remembers the sign-in service's answer for 15 seconds.
 */
@SpringBootTest(properties = {"SSO_SIGNING_KEY=" + GuestAccessTest.KEY, "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:guest-test"})
@AutoConfigureMockMvc
class GuestAccessTest {

    static final String KEY = "guest-test-key";
    static final FakeAuthServer AUTH = FakeAuthServer.start();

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

    private static Cookie user(String name) {
        return new Cookie(SsoCookie.NAME, TestCookies.v2(KEY, name, TestCookies.inAnHour()));
    }

    private String ownersDesign() throws Exception {
        String created = mvc.perform(post("/api/designs").cookie(owner())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"The flat\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(created, "$.id");
    }

    /** Status, where it sends you, what kind of answer and the answer itself: everything a page can see. */
    private static String seen(String path, MockHttpServletResponse r) throws Exception {
        return path + " -> " + r.getStatus() + " location=" + r.getHeader("Location") + " type=" + r.getContentType()
                + " body=" + r.getContentAsString();
    }

    @Test
    void aGuestSeesThePlannerExactlyAsASignedOutVisitorDoes() throws Exception {
        AUTH.grant("lina", "lights:switch");
        String design = ownersDesign();
        List<String> anonymous = new ArrayList<>();
        List<String> guest = new ArrayList<>();
        for (String path : new String[] {"/", "/index.html", "/api/session", "/api/start", "/api/place", "/api/place/aerial.jpg",
                "/api/designs", "/api/designs/" + design, "/api/designs/no-such-design", "/sign-in", "/version",
                "/favicon.svg", "/manifest.json", "/no-such-page"}) {
            MockHttpServletRequestBuilder signedOut = get(path).accept(MediaType.TEXT_HTML, MediaType.ALL);
            MockHttpServletRequestBuilder asGuest = get(path).accept(MediaType.TEXT_HTML, MediaType.ALL).cookie(user("lina"));
            anonymous.add(seen(path, mvc.perform(signedOut).andReturn().getResponse()));
            guest.add(seen(path, mvc.perform(asGuest).andReturn().getResponse()));
        }
        assertThat(guest).isEqualTo(anonymous);
        // And what that is, spelled out for the two that matter most.
        mvc.perform(get("/api/session").cookie(user("lina")))
                .andExpect(content().json("{\"authenticated\":false}", JsonCompareMode.STRICT));
        mvc.perform(get("/api/place/aerial.jpg").cookie(user("lina"))).andExpect(status().isUnauthorized());
        assertThat(AUTH.hits("lina")).as("the guest's privileges were really asked for").isPositive();
    }

    @Test
    void aGuestWithNothingHereGetsNoAccessNeverTheLogin() throws Exception {
        AUTH.grant("bob", "lights:switch");
        // What a browser sends when someone opens the address: HTML first, anything else after.
        String html = mvc.perform(get("/osmosis/me").cookie(user("bob")).accept(MediaType.TEXT_HTML, MediaType.ALL))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Location"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
                .andReturn().getResponse().getContentAsString();
        assertThat(html).contains("<h1>Home</h1>", "Ask the owner for access.", "Sign out");
        mvc.perform(get("/osmosis/me").cookie(user("bob")).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Location"))
                .andExpect(content().json("{\"error\":\"no access\"}", JsonCompareMode.STRICT));
        String design = ownersDesign();
        for (MockHttpServletRequestBuilder change : changes(design, user("bob"))) {
            mvc.perform(change)
                    .andExpect(status().isForbidden())
                    .andExpect(header().doesNotExist("Location"))
                    .andExpect(content().json("{\"error\":\"no access\"}", JsonCompareMode.STRICT));
        }
        // The design is untouched.
        mvc.perform(get("/api/designs/" + design)).andExpect(jsonPath("$.name").value("The flat"));
    }

    @Test
    void someoneWhoCanViewReadsThePrivatePartsButChangesNothing() throws Exception {
        AUTH.grant("vera", "home:view");
        TestPlace.store(mvc, owner());
        mvc.perform(get("/api/place").cookie(user("vera")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.street").isNotEmpty());
        mvc.perform(get("/api/place/aerial.jpg").cookie(user("vera")))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));
        mvc.perform(get("/api/designs").cookie(user("vera"))).andExpect(status().isOk());
        mvc.perform(get("/osmosis/me").cookie(user("vera")).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"user\":\"vera\",\"owner\":false,\"privileges\":[\"home:view\"]}",
                        JsonCompareMode.STRICT));
        // The page has one switch for "the owner's planner", which includes saving, so it stays public.
        mvc.perform(get("/api/session").cookie(user("vera")))
                .andExpect(content().json("{\"authenticated\":false}", JsonCompareMode.STRICT));
        String design = ownersDesign();
        for (MockHttpServletRequestBuilder change : changes(design, user("vera"))) {
            mvc.perform(change)
                    .andExpect(status().isForbidden())
                    .andExpect(header().doesNotExist("Location"))
                    .andExpect(content().json("{\"error\":\"forbidden\"}", JsonCompareMode.STRICT));
        }
        mvc.perform(get("/api/designs/" + design)).andExpect(jsonPath("$.name").value("The flat"));
    }

    @Test
    void someoneWhoCanViewAndEditGetsTheOwnersPlanner() throws Exception {
        AUTH.grant("eddie", "home:view", "home:edit");
        mvc.perform(get("/api/session").cookie(user("eddie")))
                .andExpect(content().json("{\"authenticated\":true,\"user\":\"eddie\"}", JsonCompareMode.STRICT));
        mvc.perform(post("/api/designs").cookie(user("eddie"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Eddie's\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void aSignedOutVisitorTryingToChangeADesignGetsA401NotTheLogin() throws Exception {
        String design = ownersDesign();
        for (MockHttpServletRequestBuilder change : changes(design, null)) {
            mvc.perform(change).andExpect(status().isUnauthorized()).andExpect(header().doesNotExist("Location"));
        }
    }

    /** One of every kind of change, made with {@code cookie} (or none). */
    private static List<MockHttpServletRequestBuilder> changes(String design, Cookie cookie) {
        List<MockHttpServletRequestBuilder> all = new ArrayList<>(List.of(
                post("/api/designs").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Mine now\"}"),
                put("/api/designs/" + design).contentType(MediaType.APPLICATION_JSON).content("{\"data\":{\"items\":[]}}"),
                patch("/api/designs/" + design).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Mine now\"}"),
                delete("/api/designs/" + design),
                put("/api/default-design").contentType(MediaType.APPLICATION_JSON).content("{\"id\":\"" + design + "\"}")));
        if (cookie != null) all.forEach(b -> b.cookie(cookie).accept(MediaType.APPLICATION_JSON));
        return all;
    }
}
