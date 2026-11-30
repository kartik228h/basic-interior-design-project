package com.aidecor.web;

import com.aidecor.ai.DesignService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class ApiController {
    private final DesignService designService;
    private final RequestRateLimiter rateLimiter;

    public ApiController(DesignService designService, RequestRateLimiter rateLimiter) {
        this.designService = designService;
        this.rateLimiter = rateLimiter;
    }

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        return Map.of("success", true, "message", "AI Decor backend is running.");
    }

    @PostMapping(path = "/api/ai/design", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> design(
            @RequestParam(value = "roomImage", required = false) MultipartFile roomImage,
            @RequestParam(value = "furnitureImages", required = false) MultipartFile[] furnitureImages,
            @RequestParam("style") String style,
            @RequestParam("furniture") String furniture,
            HttpServletRequest request) {
        if (!rateLimiter.allow(request.getRemoteAddr())) {
            return ResponseEntity.status(429).body(Map.of("success", false, "message", "Too many design requests. Please wait a few minutes and try again."));
        }
        return ResponseEntity.ok(designService.design(roomImage, furnitureImages, style, furniture));
    }
}
