package work.osmosis.homeapp;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import java.time.Instant;

/**
 * Single-row table: the whole apartment layout (furniture list + view/sun settings) is one
 * JSON blob owned entirely by the frontend. The backend never parses its shape, only stores it
 * — this is a single-user, throwaway tool, so there's nothing to gain from a normalized schema.
 */
@Entity
public class LayoutEntity {

    @Id
    private Long id = 1L;

    @Lob
    @Column(columnDefinition = "CLOB")
    private String data;

    private Instant updatedAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getData() {
        return data;
    }

    public void setData(String data) {
        this.data = data;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
