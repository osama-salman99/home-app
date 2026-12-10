package work.osmosis.homeapp;

import eu.osmosis.auth.core.Privileges;
import eu.osmosis.auth.core.PublicEndpoint;
import eu.osmosis.auth.core.SsoCookie;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * "Is this the owner's planner?" — the one thing the public page needs to know before it decides
 * whether to show the flat's address and photo and offer saving at all.
 *
 * <p>Deliberately public. It falls through to auth-core's chain, where the SSO cookie filter still
 * runs even though every path is permitted, so a request carrying a valid cookie arrives here already
 * signed in. Asking {@code /api/designs} instead would work but would make a 401 the normal case on
 * first load, which is noise in the console and in the logs for something that is not an error.
 *
 * <p>The page has one switch for both, so {@code authenticated} means holding {@code home:view} and
 * {@code home:edit}. A guest is signed in too, but holds neither, and gets exactly what a signed-out
 * visitor gets (not even their name).
 */
@RestController
@PublicEndpoint
public class SessionController {

    private final String login;

    /**
     * The site's sign-in page: {@code osmosis.auth.url} when set, else {@code https://auth.<domain>/}, the same
     * one auth-core's wall sends visitors to.
     */
    public SessionController(@Value("${osmosis.auth.url:}") String authUrl,
            @Value("${osmosis.auth.domain:${BASE_DOMAIN:}}") String domain) {
        String url = authUrl.isBlank() ? "https://auth." + SsoCookie.siteDomain(domain) + "/" : authUrl.trim();
        this.login = url.endsWith("/") ? url : url + "/";
    }

    @GetMapping("/api/session")
    public Map<String, Object> session() {
        boolean planner = Privileges.has(PlaceController.VIEW) && Privileges.has(DesignController.EDIT);
        return planner
                ? Map.of("authenticated", true,
                        "user", String.valueOf(SecurityContextHolder.getContext().getAuthentication().getName()))
                : Map.of("authenticated", false);
    }

    /**
     * The page's sign-in button. It starts here rather than linking the login page directly because a home-screen
     * app on an iPhone keeps a redirect from its own site inside the app, with the app's own cookies. A link
     * straight to another site opens outside the app, where the login would never reach it. The way back is this
     * site's own front page, as the browser reached it.
     */
    @GetMapping("/sign-in")
    public ResponseEntity<Void> signIn(HttpServletRequest request) {
        String back = request.getScheme() + "://" + request.getServerName()
                + (isDefaultPort(request) ? "" : ":" + request.getServerPort()) + "/";
        URI to = URI.create(login + "?next=" + URLEncoder.encode(back, StandardCharsets.UTF_8));
        return ResponseEntity.status(HttpStatus.FOUND).location(to).build();
    }

    private static boolean isDefaultPort(HttpServletRequest request) {
        int port = request.getServerPort();
        return port <= 0 || ("https".equals(request.getScheme()) && port == 443) || ("http".equals(request.getScheme()) && port == 80);
    }
}
