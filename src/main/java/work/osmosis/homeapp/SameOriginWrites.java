package work.osmosis.homeapp;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Only this site's own page may save, rename or delete a design. The login cookie covers every
 * *.example.test site and the design API carries no CSRF token, so without this a page on any
 * sibling site could change or delete designs from the visitor's browser. Browsers mark the page's
 * own fetches Sec-Fetch-Site: same-origin; tools that send no header still pass. Same rule as
 * vps-health's sameOriginOnly, session-controller's do_POST and media-app's SameOriginWrites.
 */
@Component
public class SameOriginWrites extends OncePerRequestFilter {

    private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String site = request.getHeader("Sec-Fetch-Site");
        if (!READS.contains(request.getMethod()) && site != null && !site.equals("same-origin")) {
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "cross-origin request refused");
            return;
        }
        chain.doFilter(request, response);
    }
}
