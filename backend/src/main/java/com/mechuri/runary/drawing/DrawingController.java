package com.mechuri.runary.drawing;

import java.time.LocalDate;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.mechuri.runary.drawing.DrawingService.Again;
import com.mechuri.runary.drawing.DrawingService.BoardPage;
import com.mechuri.runary.drawing.DrawingService.BoardView;
import com.mechuri.runary.drawing.DrawingService.CellRequest;
import com.mechuri.runary.drawing.DrawingService.Photo;
import com.mechuri.runary.drawing.DrawingService.Preview;

/** 합동 그리기 FRD. 오류는 {"error": 코드}로 돌려 준다. */
@RestController
class DrawingController {

    /** 이름과 기간은 비울 수 있다. 이미 나간 앱은 layout만 보내고, 이때는 이번 주가 된다. */
    record CreateRequest(Board.Layout layout, String name, LocalDate startDate, LocalDate endDate) {}
    record AgainRequest(String name, LocalDate startDate, LocalDate endDate) {}
    record NameRequest(String name) {}
    record ReportRequest(String reason) {}
    record CheerRequest(String kind) {}

    private final DrawingService service;
    private final BoardAlarm alarm;

    DrawingController(DrawingService service, BoardAlarm alarm) {
        this.service = service;
        this.alarm = alarm;
    }

    private static Long me(Jwt jwt) {
        return Long.valueOf(jwt.getSubject());
    }

    @PostMapping("/boards")
    ResponseEntity<BoardView> create(@AuthenticationPrincipal Jwt jwt, @RequestBody CreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(me(jwt), request.layout(), request.name(), request.startDate(), request.endDate()));
    }

    @GetMapping("/boards/current")
    List<BoardView> current(@AuthenticationPrincipal Jwt jwt) {
        return service.mineThisWeek(me(jwt));
    }

    /** 보관함. before가 없으면 진행 중인 것과 끝난 것의 첫 묶음, 있으면 끝난 것의 다음 묶음이다. */
    @GetMapping("/boards/mine")
    BoardPage mine(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String before,
                   @RequestParam(defaultValue = "30") int limit) {
        return service.mine(me(jwt), before, limit);
    }

    /** 초대받은 화면. 로그인하지 않아도 볼 수 있다(SecurityConfig, FRD §3). */
    @GetMapping("/boards/{id}/preview")
    Preview preview(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return service.preview(jwt == null ? null : me(jwt), id);
    }

    @PostMapping("/boards/{id}/join")
    ResponseEntity<Void> join(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        service.join(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    /** 내가 볼 이름을 바꾼다. 비우면 처음 이름으로 돌아간다. */
    @PutMapping("/boards/{id}/name")
    BoardView rename(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @RequestBody NameRequest request) {
        return service.rename(me(jwt), id, request.name());
    }

    /** 진행 중인 것에서 나간다(FRD §7). */
    @DeleteMapping("/boards/{id}/membership")
    ResponseEntity<Void> leave(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        service.leave(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    /** 끝난 것을 내 목록에서만 지운다(FRD §1). */
    @DeleteMapping("/boards/{id}/listing")
    ResponseEntity<Void> removeFromList(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        service.removeFromList(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    /** 같은 친구들과 한 번 더(FRD §8). 누가 먼저 시작했으면 그것을 200으로 돌려준다. */
    @PostMapping("/boards/{id}/again")
    ResponseEntity<BoardView> again(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @RequestBody AgainRequest request) {
        Again again = service.again(me(jwt), id, request.name(), request.startDate(), request.endDate());
        if (again.created()) {
            alarm.startedAgain(me(jwt), again.board().id());
        }
        return ResponseEntity.status(again.created() ? HttpStatus.CREATED : HttpStatus.OK).body(again.board());
    }

    @GetMapping("/boards/{id}")
    BoardView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return service.get(me(jwt), id);
    }

    @PutMapping("/boards/{id}/cells/{slot}")
    BoardView fill(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                   @RequestBody CellRequest request) {
        BoardView board = service.fill(me(jwt), id, slot, request);
        // 1.1.0은 사진을 뒤에 따로 올린다. 그때는 사진까지 올라온 뒤에 알린다. 먼저 알리면 친구가 사진 없는 칸을 본다
        if (!request.background().equals("photo") || request.photoKey() != null) {
            alarm.uploaded(me(jwt), id);
        }
        return board;
    }

    /** 칸에 쓸 사진을 먼저 받는다(FRD §5 올리기). 받은 key를 칸을 올릴 때 photoKey로 보낸다. */
    @PostMapping(value = "/boards/{id}/photos", consumes = MediaType.ALL_VALUE)
    Map<String, String> stagePhoto(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @RequestBody byte[] bytes) {
        return Map.of("key", service.stagePhoto(me(jwt), id, bytes));
    }

    /** 1.1.0이 칸을 올린 뒤에 부른다. 새 앱은 위의 것을 쓴다. */
    @PutMapping(value = "/boards/{id}/cells/{slot}/photo", consumes = MediaType.ALL_VALUE)
    ResponseEntity<Void> uploadPhoto(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                     @PathVariable int slot, @RequestBody byte[] bytes) {
        service.uploadPhoto(me(jwt), id, slot, bytes);
        alarm.uploaded(me(jwt), id);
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
                                @RequestParam(required = false) String cell, @RequestBody ReportRequest request) {
        service.report(me(jwt), id, slot, cell, request.reason());
        return ResponseEntity.noContent().build();
    }

    /** 칸으로 숨긴다. 다른 사람의 계정 번호를 앱에 내려 주지 않기 위해서다. cell은 칸의 key다. */
    @PostMapping("/boards/{id}/cells/{slot}/hide")
    ResponseEntity<Void> hide(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                              @RequestParam(required = false) String cell) {
        service.hideCell(me(jwt), id, slot, cell, true);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/boards/{id}/cells/{slot}/hide")
    ResponseEntity<Void> unhide(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                                @RequestParam(required = false) String cell) {
        service.hideCell(me(jwt), id, slot, cell, false);
        return ResponseEntity.noContent().build();
    }

    /** 응원을 보내거나 다른 말로 바꾼다(FRD §15). */
    @PutMapping("/boards/{id}/cells/{slot}/cheer")
    ResponseEntity<Void> cheer(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                               @RequestParam(required = false) String cell, @RequestBody CheerRequest request) {
        service.cheer(me(jwt), id, slot, cell, request.kind());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/boards/{id}/cells/{slot}/cheer")
    ResponseEntity<Void> takeCheer(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable int slot,
                                   @RequestParam(required = false) String cell) {
        service.takeCheer(me(jwt), id, slot, cell);
        return ResponseEntity.noContent().build();
    }

    /** 내 러닝 화면을 열었다. 받은 응원을 본 것으로 두고 지금 모습을 돌려준다. */
    @PostMapping("/boards/{id}/cheers/seen")
    BoardView seeCheers(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return service.seeCheers(me(jwt), id);
    }

    @ExceptionHandler(DrawingException.class)
    ResponseEntity<Map<String, String>> failed(DrawingException e) {
        return ResponseEntity.status(e.status()).body(Map.of("error", e.code()));
    }
}
