package work.osmosis.homeapp;

import static org.assertj.core.api.Assertions.assertThat;

import eu.osmosis.auth.core.PublicEndpoint;
import eu.osmosis.auth.core.RequiresPrivilege;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * Every endpoint the app serves says who may use it, and the public ones are exactly the planner's own
 * calls. auth-core refuses to start a service with an undeclared endpoint; this walks the running app's
 * handler mappings as well, so the list of what is public, and what needs which privilege, is pinned here
 * and a change to it shows up as a failing test, not as a quiet change in who can see the flat.
 *
 * <p>Same properties as {@link OwnerWithoutOsmosisAuthTest}, so both run on one application context.
 */
@SpringBootTest(properties = {"SSO_SIGNING_KEY=" + OwnerWithoutOsmosisAuthTest.KEY, "management.server.port=0",
        "spring.datasource.url=jdbc:h2:mem:owner-test", "osmosis.auth.lookup-url=http://127.0.0.1:1/api/me"})
@AutoConfigureMockMvc
class EndpointDeclarationsTest {

    /** The library's own two endpoints: /version (public) and /osmosis/me (home:*), decided by auth-core. */
    private static final List<String> LIBRARY_CONTROLLERS = List.of(
            "eu.osmosis.version.core.VersionController", "eu.osmosis.auth.core.OsmosisMeController");

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mappings;

    @Test
    void everyEndpointSaysWhoMayUseIt() {
        List<String> undeclared = new ArrayList<>();
        Map<String, String> rules = new TreeMap<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> e : mappings.getHandlerMethods().entrySet()) {
            HandlerMethod hm = e.getValue();
            String type = hm.getBeanType().getName();
            if (type.startsWith("org.springframework.") || LIBRARY_CONTROLLERS.contains(type)) continue;
            String rule = ruleOf(hm);
            if (rule == null) undeclared.add(e.getKey() + " " + type + "#" + hm.getMethod().getName());
            for (String method : methods(e.getKey())) {
                for (String path : e.getKey().getPatternValues()) rules.put(method + " " + path, rule);
            }
        }
        assertThat(undeclared).as("endpoints with neither @RequiresPrivilege nor @PublicEndpoint").isEmpty();
        Map<String, String> expected = new TreeMap<>(Map.ofEntries(
                // The public planner: reading designs, the session check, sign-in, and the two private
                // reads, which answer every visitor without home:view with a quiet 401 of their own.
                Map.entry("GET /api/designs", "public"),
                Map.entry("GET /api/designs/{id}", "public"),
                Map.entry("GET /api/session", "public"),
                Map.entry("GET /api/start", "public"),
                Map.entry("GET /sign-in", "public"),
                Map.entry("GET /api/place", "public"),
                Map.entry("GET /api/place/aerial.jpg", "public"),
                // The flat this planner draws, which every visitor walks around in; the real one, with where it
                // is, only for home:view, checked by hand.
                Map.entry("GET /api/site.js", "public"),
                Map.entry("GET /api/site-full.js", "public"),
                // The flat's own data: its address, apartment file and aerial photo.
                Map.entry("PUT /api/place", "home:edit"),
                Map.entry("PUT /api/site/apartment", "home:edit"),
                Map.entry("PUT /api/site/aerial", "home:edit"),
                // Every change to a design.
                Map.entry("POST /api/designs", "home:edit"),
                Map.entry("PUT /api/designs/{id}", "home:edit"),
                Map.entry("PATCH /api/designs/{id}", "home:edit"),
                Map.entry("DELETE /api/designs/{id}", "home:edit"),
                Map.entry("PUT /api/default-design", "home:edit")));
        assertThat(rules).isEqualTo(expected);
    }

    /** The effective declaration, the way auth-core reads it: the method's own, else the class's. */
    private static String ruleOf(HandlerMethod hm) {
        RequiresPrivilege onMethod = hm.getMethodAnnotation(RequiresPrivilege.class);
        if (onMethod != null) return String.join(" or ", onMethod.value());
        if (hm.hasMethodAnnotation(PublicEndpoint.class)) return "public";
        RequiresPrivilege onClass = AnnotatedElementUtils.findMergedAnnotation(hm.getBeanType(), RequiresPrivilege.class);
        if (onClass != null) return String.join(" or ", onClass.value());
        if (AnnotatedElementUtils.hasAnnotation(hm.getBeanType(), PublicEndpoint.class)) return "public";
        return null;
    }

    private static List<String> methods(RequestMappingInfo info) {
        List<String> out = new ArrayList<>();
        info.getMethodsCondition().getMethods().forEach(m -> out.add(m.name()));
        if (out.isEmpty()) out.add("ANY");
        return out;
    }
}
