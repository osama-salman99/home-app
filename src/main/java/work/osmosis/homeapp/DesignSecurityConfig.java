package work.osmosis.homeapp;

import eu.osmosis.auth.core.PrivilegeLookup;
import eu.osmosis.auth.core.Privileges;
import eu.osmosis.auth.core.SsoCookieAuthFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * Walls <i>writing</i> designs. Reading them is public: anyone can open the planner, see every
 * saved layout and walk around inside it — only creating, saving, renaming, deleting and choosing the
 * default need {@code home:edit}. auth-core's chain permits {@code /**} and Spring matches chains
 * in order, so this needs its own higher-precedence chain rather than a later rule.
 *
 * <p>Unlike walled <i>pages</i>, which redirect to the central login, these are XHR
 * endpoints behind a deliberately public page, so a signed-out caller gets <b>401</b> — a redirect
 * would either be followed silently (the frontend would parse the sign-in page's HTML as a design
 * list) or bounce a casual visitor off a page that is supposed to work without an account. On a 401
 * the frontend keeps the design open read-only and offers a sign-in link. Someone signed in without
 * {@code home:edit} (a guest) gets a 403 in auth-core's shape instead: {@code {"error":"no access"}}
 * when they hold nothing in this app, {@code {"error":"forbidden"}} otherwise.
 *
 * <p>The cookie filter is auth-core's, given auth-core's own privilege lookup, so the owner is decided
 * from the cookie alone and a guest's privileges come from the sign-in service, exactly as on the main chain.
 * The method annotations ({@link DesignController}) are checked again by auth-core before each call.
 */
@Configuration
public class DesignSecurityConfig {

    static final String[] PROTECTED = {"/api/designs", "/api/designs/**", "/api/default-design"};

    @Value("${SSO_SIGNING_KEY:}")
    private String ssoKey;

    // The same owner name auth-core's own chain uses, read the same way.
    @Value("${osmosis.auth.username:${ADMIN_USERNAME:}}")
    private String adminUsername;

    @Bean
    @Order(2)
    SecurityFilterChain designSecurityFilterChain(HttpSecurity http, PrivilegeLookup osmosisPrivilegeLookup)
            throws Exception {
        http.securityMatcher(PROTECTED)
                .authorizeHttpRequests(auth -> auth
                        // Looking is free — the list and any single design read out to anyone.
                        .requestMatchers(HttpMethod.GET, "/api/designs", "/api/designs/**").permitAll()
                        // Everything that changes something needs home:edit.
                        .anyRequest().access((authentication, context) ->
                                new AuthorizationDecision(Privileges.has(authentication.get(), DesignController.EDIT))))
                .addFilterBefore(new SsoCookieAuthFilter(ssoKey, adminUsername, osmosisPrivilegeLookup),
                        UsernamePasswordAuthenticationFilter.class)
                .exceptionHandling(e -> e
                        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
                        .accessDeniedHandler(DesignSecurityConfig::refuse))
                // Same-origin JSON from our own page carrying the SSO cookie; there is no CSRF token
                // in play, which is the treatment the layout API already gets. SameOriginWrites
                // refuses a write sent from any other site's page instead.
                .csrf(csrf -> csrf.disable())
                // No session to create: every request re-proves itself with the signed SSO cookie.
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
        return http.build();
    }

    /** Signed in but not allowed to change designs: a 403, never the login (it would only send them back). */
    private static void refuse(HttpServletRequest request, HttpServletResponse response, AccessDeniedException e)
            throws IOException {
        if (response.isCommitted()) return;
        boolean holdsAnything = Privileges.has(SecurityContextHolder.getContext().getAuthentication(), "home:*");
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setHeader("Cache-Control", "no-store");
        response.setContentType("application/json");
        response.getWriter().write(holdsAnything ? "{\"error\":\"forbidden\"}" : "{\"error\":\"no access\"}");
    }
}
