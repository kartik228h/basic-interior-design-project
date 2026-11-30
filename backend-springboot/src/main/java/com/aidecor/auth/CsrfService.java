package com.aidecor.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import org.springframework.stereotype.Component;

@Component
public class CsrfService {
    private static final String SESSION_KEY = "decora.csrf-token";
    private final SecureRandom random = new SecureRandom();
    public String token(HttpServletRequest request) {
        HttpSession session = request.getSession(true);
        String token = (String) session.getAttribute(SESSION_KEY);
        if (token == null) {
            byte[] bytes = new byte[32]; random.nextBytes(bytes);
            token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            session.setAttribute(SESSION_KEY, token);
        }
        return token;
    }
    public void requireValid(HttpServletRequest request) {
        String expected = (String) request.getSession(true).getAttribute(SESSION_KEY);
        String provided = request.getHeader("X-CSRF-TOKEN");
        if (expected == null || provided == null || !MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), provided.getBytes(StandardCharsets.UTF_8))) throw new AuthException(403, "Your session expired. Refresh the page and try again.");
    }
}
