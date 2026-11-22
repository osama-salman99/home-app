package work.osmosis.homeapp;

import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * The page's script and stylesheet, as Vite builds them into /assets/. Each file name carries a hash of its
 * contents, so a changed file always arrives under a new name and the phone may keep every one for a year.
 * Without this they went out as "no-store", and every opening of the app downloaded the 1.6 MB 3D bundle again.
 */
@Configuration
class Bundle implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/assets/**")
                .addResourceLocations("classpath:/static/assets/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable());
        // The models' Draco decoder, in a folder named after the three.js release it came with (/draco/r187/).
        registry.addResourceHandler("/draco/**")
                .addResourceLocations("classpath:/static/draco/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable());
    }
}
