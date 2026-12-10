package work.osmosis.homeapp;

import eu.osmosis.auth.core.PublicEndpoint;
import eu.osmosis.auth.core.RequiresPrivilege;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The flat this planner draws, and the addresses of the services the page talks to, handed to the page as a
 * script it runs before its own code ({@code window.homeSite}): the apartment file from the database (a made-up
 * sample flat until one is stored), the lights service's address ({@code HOME_CONTROL_URL}, empty for none) and
 * the product catalogue's ({@code PRODUCTS_URL}).
 *
 * <p>The apartment file is public, like the planner itself: it is the room every visitor walks around in. Where
 * the flat is (its address and aerial photo) stays behind {@code home:view} in {@link PlaceController}.
 */
@RestController
public class SiteController {

    static final String SAMPLE = "sample/apartment.json";

    private final SiteFileRepository files;
    private final ObjectMapper json;
    private final String homeControl;
    private final String products;

    public SiteController(SiteFileRepository files, ObjectMapper json,
            @Value("${app.home-control-url:}") String homeControl,
            @Value("${app.products-url:/sample-products.json}") String products) {
        this.files = files;
        this.json = json;
        this.homeControl = homeControl.trim();
        this.products = products.trim();
    }

    /**
     * The script the page loads first. Asked for on every opening, so it is revalidated each time and answered
     * with a 304 while nothing has changed.
     */
    @GetMapping(value = "/api/site.js", produces = "text/javascript")
    @PublicEndpoint
    public ResponseEntity<String> site(@RequestHeader(value = "If-None-Match", required = false) String seen)
            throws IOException {
        Map<String, Object> site = new LinkedHashMap<>();
        site.put("apartment", json.readTree(apartment()));
        site.put("homeControl", homeControl);
        site.put("products", products);
        String body = "window.homeSite = " + json.writeValueAsString(site) + ";\n";
        String tag = "\"" + sha256(body) + "\"";
        if (tag.equals(seen)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(tag).cacheControl(CacheControl.noCache()).build();
        }
        return ResponseEntity.ok().eTag(tag).cacheControl(CacheControl.noCache()).body(body);
    }

    /** Replaces the apartment file. It must be a JSON object; what it holds is the page's to read. */
    @PutMapping(value = "/api/site/apartment", consumes = MediaType.APPLICATION_JSON_VALUE)
    @RequiresPrivilege(DesignController.EDIT)
    public ResponseEntity<Void> putApartment(@RequestBody byte[] body) {
        JsonNode tree;
        try {
            tree = json.readTree(body);
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().build();
        }
        if (tree == null || !tree.isObject()) return ResponseEntity.badRequest().build();
        files.save(new SiteFileEntity(SiteFileEntity.APARTMENT, json.writeValueAsBytes(tree)));
        return ResponseEntity.noContent().build();
    }

    /** Replaces the aerial photo of the flat's block (a JPEG). */
    @PutMapping(value = "/api/site/aerial", consumes = MediaType.IMAGE_JPEG_VALUE)
    @RequiresPrivilege(DesignController.EDIT)
    public ResponseEntity<Void> putAerial(@RequestBody byte[] body) {
        if (body.length < 3 || (body[0] & 0xff) != 0xff || (body[1] & 0xff) != 0xd8) {
            return ResponseEntity.badRequest().build();
        }
        files.save(new SiteFileEntity(SiteFileEntity.AERIAL, body));
        return ResponseEntity.noContent().build();
    }

    /** The stored apartment file, else the sample flat that ships with the app. */
    byte[] apartment() throws IOException {
        var stored = files.findById(SiteFileEntity.APARTMENT);
        if (stored.isPresent()) return stored.get().getContent();
        try (InputStream in = new ClassPathResource(SAMPLE).getInputStream()) {
            return in.readAllBytes();
        }
    }

    private static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
