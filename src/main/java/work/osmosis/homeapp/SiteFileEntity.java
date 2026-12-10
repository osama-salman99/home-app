package work.osmosis.homeapp;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * A file that describes this planner's flat rather than any one design: the apartment file (its geometry,
 * fittings and lights, as JSON) and the aerial photo of its block. Kept in the database, not in the code, so the
 * flat is the owner's data; until one is stored the planner uses a made-up sample flat and no photo.
 */
@Entity
@Table(name = "site_file")
public class SiteFileEntity {

    /** The apartment file, JSON (frontend/src/lib/apartment.ts describes it). */
    public static final String APARTMENT = "apartment.json";
    /** The aerial photo of the flat's block, JPEG, 500 m across with the flat in the middle. */
    public static final String AERIAL = "aerial.jpg";

    @Id
    @Column(name = "name", length = 64)
    private String name;

    @Column(name = "content", nullable = false, length = 50_000_000)
    private byte[] content;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public SiteFileEntity() {}

    public SiteFileEntity(String name, byte[] content) {
        this.name = name;
        this.content = content;
        this.updatedAt = Instant.now();
    }

    public String getName() {
        return name;
    }

    public byte[] getContent() {
        return content;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
