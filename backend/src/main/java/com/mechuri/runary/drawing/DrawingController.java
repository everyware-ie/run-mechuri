package com.mechuri.runary.drawing;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.mechuri.runary.drawing.DrawingService.BoardView;
import com.mechuri.runary.drawing.DrawingService.CellRequest;
import com.mechuri.runary.drawing.DrawingService.Photo;
import com.mechuri.runary.drawing.DrawingService.Preview;

/** 합동 그리기 FRD. 오류는 {"error": 코드}로 돌려 준다. */
@RestController
class DrawingController {

    record CreateRequest(Board.Layout layout) {}
    record ReportRequest(String reason) {}

    private final DrawingService service;

    DrawingController(DrawingService service) {
        this.service = service;
    }

    private static Long me(Jwt jwt) {
        return Long.valueOf(jwt.getSubject());
    }

    @PostMapping("/boards")
    ResponseEntity<BoardView> create(@AuthenticationPrincipal Jwt jwt, @RequestBody CreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(me(jwt), request.layout()));
    }

    @GetMapping("/boards/current")
    List<BoardView> current(@AuthenticationPrincipal Jwt jwt) {
        return service.mineThisWeek(me(jwt));
    }

    @GetMapping("/boards/{id}/preview")
    Preview preview(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return service.preview(me(jwt), id);
    }

    @PostMapping("/boards/{id}/join")
    ResponseEntity<Void> join(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        service.join(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/boards/{id}")
    BoardView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return service.get(me(jwt), id);
    }

    @PutMapping("/boards/{id}/cells/{slot}")
    BoardView fill(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                   @RequestBody CellRequest request) {
        return service.fill(me(jwt), id, slot, request);
    }

    @PutMapping(value = "/boards/{id}/cells/{slot}/photo", consumes = MediaType.ALL_VALUE)
    ResponseEntity<Void> uploadPhoto(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                     @PathVariable int slot, @RequestBody byte[] bytes) {
        service.uploadPhoto(me(jwt), id, slot, bytes);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/boards/{id}/cells/{slot}/photo")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot) {
        Photo photo = service.photo(me(jwt), id, slot);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(photo.contentType())).body(photo.bytes());
    }

    @DeleteMapping("/boards/{id}/cells/{slot}")
    ResponseEntity<Void> remove(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot) {
        service.remove(me(jwt), id, slot);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/boards/{id}/cells/{slot}/report")
    ResponseEntity<Void> report(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                                @RequestBody ReportRequest request) {
        service.report(me(jwt), id, slot, request.reason());
        return ResponseEntity.noContent().build();
    }

    /** 칸 번호로 숨긴다. 다른 사람의 계정 번호를 앱에 내려 주지 않기 위해서다. */
    @PostMapping("/boards/{id}/cells/{slot}/hide")
    ResponseEntity<Void> hide(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot) {
        service.hideCell(me(jwt), id, slot, true);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/boards/{id}/cells/{slot}/hide")
    ResponseEntity<Void> unhide(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot) {
        service.hideCell(me(jwt), id, slot, false);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(DrawingException.class)
    ResponseEntity<Map<String, String>> failed(DrawingException e) {
        return ResponseEntity.status(e.status()).body(Map.of("error", e.code()));
    }
}
