package work.osmosis.homeapp;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** A made-up address and a tiny stand-in aerial photo, stored the way the owner stores the real ones. */
final class TestPlace {

    static final String ADDRESS =
            "{\"unit\":\"2B\",\"street\":\"Sample Street 1\",\"postcode\":\"1000 AA\",\"city\":\"Sampletown\"}";
    /** The smallest thing that starts and ends like a JPEG. */
    static final byte[] AERIAL = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, (byte) 0xd9};

    private TestPlace() {}

    static void store(MockMvc mvc, Cookie owner) throws Exception {
        mvc.perform(put("/api/place").cookie(owner).contentType(MediaType.APPLICATION_JSON).content(ADDRESS))
                .andExpect(status().isOk());
        mvc.perform(put("/api/site/aerial").cookie(owner).contentType(MediaType.IMAGE_JPEG).content(AERIAL))
                .andExpect(status().isNoContent());
    }
}
