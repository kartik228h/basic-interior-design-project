package com.aidecor.web;

import com.aidecor.ai.DesignException;
import com.aidecor.auth.AuthException;
import java.util.HashMap;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(DuplicateKeyException.class)
    public ResponseEntity<Map<String, Object>> duplicateUser(DuplicateKeyException ex) {
        return ResponseEntity.status(409).body(Map.of("success", false, "message", "An account with this email already exists."));
    }

    @ExceptionHandler(AuthException.class)
    public ResponseEntity<Map<String, Object>> authError(AuthException ex) {
        return ResponseEntity.status(ex.status()).body(Map.of("success", false, "message", ex.getMessage()));
    }

    @ExceptionHandler(DesignException.class)
    public ResponseEntity<Map<String, Object>> designError(DesignException ex) {
        Map<String, Object> body = new HashMap<>();
        body.put("success", false);
        body.put("message", ex.getMessage());
        body.put("providerStatus", ex.providerStatus() == 0 ? null : ex.providerStatus());
        body.put("providerCategory", ex.provider());
        body.put("quotaExceeded", ex.quotaExceeded());
        body.put("retryAt", ex.retryAt());
        return ResponseEntity.status(ex.status()).body(body);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, Object>> tooLarge() {
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Each image must be 10 MB or smaller."));
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<Map<String, Object>> missingParameter(MissingServletRequestParameterException ex) {
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing required field: " + ex.getParameterName()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> unexpected(Exception ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("success", false, "message", "Request could not be processed."));
    }
}
