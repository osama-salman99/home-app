package work.osmosis.homeapp;

import eu.osmosis.auth.core.Privileges;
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
import tools.jackson.databind.node.ObjectNode;

/**
 * The flat this planner draws, and the addresses of the services the page talks to, handed to the page as a
 * script it runs before its own code ({@code window.homeSite}): the apartment file from the database (a made-up
 * sample flat until one is stored), the lights service's address ({@code HOME_CONTROL_URL}, empty for none) and
 * the product catalogue's ({@code PRODUCTS_URL}).
 *
 * <p>The rooms are public, like the planner itself: they are what every visitor walks around in. What says where
 * the flat is stays with {@code home:view}: {@code /api/site.js} gives everyone the same neutral copy (no name,
 * the position rounded to a tenth of a degree, the facing to the nearest 45 degrees, a round floor height and no
 * neighbouring buildings), which a shared cache may keep, and {@code /api/site-full.js}, never cached, adds the
 * real values on top for a visitor allowed to see them. The address and aerial photo are in {@link PlaceController}.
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
     * The script the page loads first, the same for every visitor: the flat without what says where it is. Asked
     * for on every opening, so it is revalidated each time and answered with a 304 while nothing has changed.
     */
    @GetMapping(value = "/api/site.js", produces = "text/javascript")
    @PublicEndpoint
    public ResponseEntity<String> site(@RequestHeader(value = "If-None-Match", required = false) String seen)
            throws IOException {
        String body = script(neutral(json.readTree(apartment())));
        String tag = "\"" + sha256(body) + "\"";
        if (tag.equals(seen)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(tag).cacheControl(CacheControl.noCache()).build();
        }
        return ResponseEntity.ok().eTag(tag).cacheControl(CacheControl.noCache()).body(body);
    }

    /**
     * The real flat, loaded by the page right after {@code /api/site.js} and replacing it, for a visitor holding
     * {@code home:view}; anyone else gets an empty script and keeps the neutral copy. Checked by hand, like
     * {@link PlaceController}, so a visitor without the privilege is never sent to the login. Never stored by a
     * browser or a shared cache, as its answer depends on who asks.
     */
    @GetMapping(value = "/api/site-full.js", produces = "text/javascript")
    @PublicEndpoint
    public ResponseEntity<String> siteFull() throws IOException {
        String body = Privileges.has(PlaceController.VIEW)
                ? script(json.readTree(apartment()))
                : "// Signed out: the planner uses /api/site.js.\n";
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().cachePrivate())
                .varyBy("Cookie")
                .body(body);
    }

    private String script(JsonNode apartment) {
        Map<String, Object> site = new LinkedHashMap<>();
        site.put("apartment", apartment);
        site.put("homeControl", homeControl);
        site.put("products", products);
        return "window.homeSite = " + json.writeValueAsString(site) + ";\n";
    }

    /**
     * The apartment file without what says where the flat is: no name, latitude and longitude to one decimal (the
     * sun barely moves over ten kilometres), the facing to the nearest 45 degrees, the floor height to the nearest
     * 5 m, and no neighbouring buildings.
     */
    static JsonNode neutral(JsonNode apartment) {
        if (!(apartment instanceof ObjectNode flat)) return apartment;
        ObjectNode out = flat.deepCopy();
        out.remove("name");
        if (out.has("buildings")) out.putArray("buildings");
        if (out.get("site") instanceof ObjectNode site) {
            if (site.has("lat")) site.put("lat", Math.round(site.get("lat").asDouble() * 10) / 10.0);
            if (site.has("lng")) site.put("lng", Math.round(site.get("lng").asDouble() * 10) / 10.0);
            if (site.has("facingDeg")) site.put("facingDeg", (int) (Math.round(site.get("facingDeg").asDouble() / 45) * 45 % 360));
            if (site.has("floorHeight")) site.put("floorHeight", (int) (Math.round(site.get("floorHeight").asDouble() / 5) * 5));
        }
        return out;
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
