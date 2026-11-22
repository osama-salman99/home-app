package work.osmosis.homeapp;

import eu.osmosis.auth.core.PublicEndpoint;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Everything the planner needs to open, in one answer: who is asking, the address (only for the owner's
 * planner), the list of designs and, for the owner, the default design itself.
 *
 * <p>Opening used to ask for these one after another (session, then the list, then the design), and each
 * answer waited behind the page's start-up work before the next question went out: on the phone the design
 * arrived about a second after the list. The page now asks this once, from the top of its head, before its
 * scripts have even loaded.
 *
 * <p>Public, like each of the calls it stands for, and it hands out nothing they don't: the address only to
 * the owner's planner (the same switch as {@code /api/session}), the designs to anyone (they are public by
 * the owner's choice), and the default design only to the owner, because a signed-out visitor always opens
 * Empty.
 */
@RestController
@PublicEndpoint
public class StartController {

    private final SessionController session;
    private final PlaceController place;
    private final DesignController designs;

    public StartController(SessionController session, PlaceController place, DesignController designs) {
        this.session = session;
        this.place = place;
        this.designs = designs;
    }

    @GetMapping("/api/start")
    public ResponseEntity<Map<String, Object>> start() throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        boolean planner = Boolean.TRUE.equals(session.session().get("authenticated"));
        out.put("authenticated", planner);
        Map<String, Object> list = designs.list();
        out.put("designs", list.get("designs"));
        out.put("defaultId", list.get("defaultId"));
        if (planner) {
            ResponseEntity<Map<String, String>> where = place.place();
            if (where.getStatusCode().is2xxSuccessful()) out.put("place", where.getBody());
            String id = String.valueOf(list.get("defaultId"));
            if (!DesignController.EMPTY_ID.equals(id)) {
                ResponseEntity<Map<String, Object>> design = designs.get(id);
                if (design.getStatusCode().is2xxSuccessful()) out.put("design", design.getBody());
            }
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(out);
    }
}
