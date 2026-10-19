package work.osmosis.homeapp;

import eu.osmosis.auth.core.Privileges;
import eu.osmosis.auth.core.PublicEndpoint;
import eu.osmosis.auth.core.RequiresPrivilege;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where the flat is: its address and the aerial photo of its block, both kept in the database (the address in
 * the settings table, the photo with the apartment file). The planner itself is public, but these say where
 * someone lives, so only a visitor holding {@code home:view} gets them. They are served from here rather than
 * built into the page so a signed-out visitor's download never contains them at all.
 *
 * <p>Checked by hand rather than by {@code @RequiresPrivilege}, because anyone without the privilege must
 * get the same quiet 401 a signed-out visitor gets: the wall would send a signed-out visitor to the login
 * and a guest to a "no access" page, and the public page asks for these in the background. A guest is
 * signed in too, so the check is the privilege, never "signed in".
 */
@RestController
public class PlaceController {

    static final String VIEW = "home:view";

    /** The address's parts, each a row in the settings table under {@code place.<part>}; empty until set. */
    static final List<String> PARTS = List.of("unit", "street", "postcode", "city");

    private final AppSettingRepository settings;
    private final SiteFileRepository files;

    public PlaceController(AppSettingRepository settings, SiteFileRepository files) {
        this.settings = settings;
        this.files = files;
    }

    @GetMapping("/api/place")
    @PublicEndpoint
    public ResponseEntity<Map<String, String>> place() {
        if (!Privileges.has(VIEW)) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Map<String, String> out = new LinkedHashMap<>();
        for (String part : PARTS) {
            out.put(part, settings.findById("place." + part).map(AppSettingEntity::getValue).orElse(""));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(out);
    }

    /** Sets the address; a part left out keeps its value, an empty one clears it. */
    @PutMapping(value = "/api/place", consumes = MediaType.APPLICATION_JSON_VALUE)
    @RequiresPrivilege(DesignController.EDIT)
    public ResponseEntity<Map<String, String>> setPlace(@RequestBody Map<String, String> body) {
        for (String part : PARTS) {
            String value = body.get(part);
            if (value == null) continue;
            if (value.length() > 200) return ResponseEntity.badRequest().build();
            settings.save(new AppSettingEntity("place." + part, value.trim()));
        }
        return place();
    }

    @GetMapping("/api/place/aerial.jpg")
    @PublicEndpoint
    public ResponseEntity<byte[]> aerial() {
        if (!Privileges.has(VIEW)) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return files.findById(SiteFileEntity.AERIAL)
                // private: a shared cache must never hand this to a signed-out visitor.
                .map(f -> ResponseEntity.ok()
                        .cacheControl(CacheControl.noCache().cachePrivate())
                        .contentType(MediaType.IMAGE_JPEG)
                        .body(f.getContent()))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore()).build());
    }
}
