package work.osmosis.homeapp;

import java.net.URI;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * "Am I signed in?" — the one thing the public page needs to know before it decides whether to offer
 * saving at all.
 *
 * <p>Deliberately public. It falls through to auth-core's chain, where the SSO cookie filter still
 * runs even though every path is permitted, so a request carrying a valid cookie arrives here already
 * authenticated. Asking {@code /api/designs} instead would work but would make a 401 the normal case
 * on first load, which is noise in the console and in the logs for something that is not an error.
 */
@RestController
public class SessionController {

    private static final URI LOGIN = URI.create("https://auth.example.test/?next=https%3A%2F%2Fhome.example.test%2F");

    @GetMapping("/api/session")
    public Map<String, Object> session() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean signedIn = auth != null && auth.isAuthenticated()
                && !"anonymousUser".equals(String.valueOf(auth.getPrincipal()));
        return signedIn
                ? Map.of("authenticated", true, "user", String.valueOf(auth.getName()))
                : Map.of("authenticated", false);
    }

    /**
     * The page's sign-in button. It starts here rather than linking the login page directly because a home-screen
     * app on an iPhone keeps a redirect from its own site inside the app, with the app's own cookies. A link
     * straight to another site opens outside the app, where the login would never reach it.
     */
    @GetMapping("/sign-in")
    public ResponseEntity<Void> signIn() {
        return ResponseEntity.status(HttpStatus.FOUND).location(LOGIN).build();
    }
}
