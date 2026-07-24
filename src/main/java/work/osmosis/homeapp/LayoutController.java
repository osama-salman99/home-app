package work.osmosis.homeapp;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LayoutController {

    private final LayoutRepository repository;
    private final ObjectMapper objectMapper;

    public LayoutController(LayoutRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/api/layout")
    public ResponseEntity<Object> getLayout() throws Exception {
        var entity = repository.findById(1L);
        if (entity.isEmpty()) {
            return ResponseEntity.ok(null);
        }
        return ResponseEntity.ok(objectMapper.readValue(entity.get().getData(), Object.class));
    }

    @PutMapping("/api/layout")
    public ResponseEntity<Void> putLayout(@RequestBody Object body) throws Exception {
        LayoutEntity entity = repository.findById(1L).orElseGet(LayoutEntity::new);
        entity.setData(objectMapper.writeValueAsString(body));
        entity.setUpdatedAt(Instant.now());
        repository.save(entity);
        return ResponseEntity.noContent().build();
    }
}
