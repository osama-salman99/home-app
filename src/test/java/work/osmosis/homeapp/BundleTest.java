package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** The hashed script and stylesheet the page loads are kept by the phone; the page itself never is. */
@SpringBootTest(properties = {
        "SSO_SIGNING_KEY=" + BundleTest.KEY, "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:bundle-test"
})
@AutoConfigureMockMvc
class BundleTest {

    static final String KEY = "bundle-test-signing-key-0123456789";

    @Autowired
    MockMvc mvc;

    @Test
    void theHashedFilesAreKeptForAYearAndThePageIsNot() throws Exception {
        String page = mvc.perform(get("/index.html").accept(MediaType.TEXT_HTML))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", not(containsString("immutable"))))
                .andReturn().getResponse().getContentAsString();
        Matcher m = Pattern.compile("/assets/[\\w.-]+\\.(?:js|css)").matcher(page);
        int seen = 0;
        while (m.find()) {
            mvc.perform(get(m.group()))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", containsString("max-age=31536000")))
                    .andExpect(header().string("Cache-Control", containsString("immutable")));
            seen++;
        }
        assertThat(seen).as("hashed files the page loads").isGreaterThanOrEqualTo(2);
    }

    @Test
    void theModelsDecoderIsServedHereAndKeptForAYear() throws Exception {
        Resource[] files = new PathMatchingResourcePatternResolver().getResources("classpath:/static/draco/r*/*");
        assertThat(files).as("the decoder files in the build").hasSize(2);
        for (Resource f : files) {
            String dir = f.getURL().toString().replaceAll(".*/static/draco/", "");
            mvc.perform(get("/draco/" + dir))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", containsString("max-age=31536000")))
                    .andExpect(header().string("Cache-Control", containsString("immutable")));
        }
    }
}
