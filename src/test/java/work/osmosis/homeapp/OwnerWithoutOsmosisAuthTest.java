package work.osmosis.homeapp;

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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The owner never depends on the sign-in service: with the privilege lookup pointing at a port that refuses
 * every connection, the owner's cookie (the contract's own test vector) still opens everything, the
 * private reads and every change included.
 */
@SpringBootTest(properties = {"SSO_SIGNING_KEY=" + OwnerWithoutOsmosisAuthTest.KEY, "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:owner-test", "osmosis.auth.lookup-url=http://127.0.0.1:1/api/me"})
@AutoConfigureMockMvc
class OwnerWithoutOsmosisAuthTest {

    /** The contract's test key, the made-up owner {@code owner}, and its valid v1 cookie (expires in 2100). */
    static final String KEY = "test-signing-key-0123456789";
    static final String OWNER_VECTOR =
            "b3duZXI6NDEwMjQ0NDgwMDo0N2RlODcxNDA1MmFlN2VmMzgxMWQ1M2YwMWQ1ZmRmMWMyNGE1ZDc0MThjZjBmYmEzYWFjMTMyNjg5NjFjNzNh";

    @Autowired private MockMvc mvc;

    private final Cookie owner = new Cookie(SsoCookie.NAME, OWNER_VECTOR);

    @Test
    void theOwnerSeesThePrivatePartsWithOsmosisAuthDown() throws Exception {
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
    void theOwnerCanStillChangeEverythingWithOsmosisAuthDown() throws Exception {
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
}
