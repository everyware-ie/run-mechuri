package com.mechuri.runary.drawing;

import org.springframework.http.HttpStatus;

class DrawingException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    DrawingException(HttpStatus status, String code) {
        super(code);
        this.status = status;
        this.code = code;
    }

    HttpStatus status() { return status; }
    String code() { return code; }
}
