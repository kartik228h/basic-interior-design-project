package com.aidecor.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private static final String USER_ID = "decora.user-id";
    private final AuthService authService;
    private final CsrfService csrfService;
    private final UserRepository users;
    public AuthController(AuthService authService, CsrfService csrfService, UserRepository users) { this.authService = authService; this.csrfService = csrfService; this.users = users; }

    @GetMapping("/csrf")
    public ResponseEntity<Map<String, String>> csrf(HttpServletRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of("token", csrfService.token(request)));
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Credentials body, HttpServletRequest request) {
        csrfService.requireValid(request);
        AppUser user = authService.register(body.name(), body.email(), body.password());
        startSession(request, user);
        return ResponseEntity.status(201).body(Map.of("success", true, "user", publicUser(user)));
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Credentials body, HttpServletRequest request) {
        csrfService.requireValid(request);
        AppUser user = authService.login(body.email(), body.password());
        startSession(request, user);
        return Map.of("success", true, "user", publicUser(user));
    }

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> me(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null || session.getAttribute(USER_ID) == null) return ResponseEntity.ok(Map.of("authenticated", false));
        Object sessionUserId = session.getAttribute(USER_ID);
        if (!(sessionUserId instanceof Number userId)) return ResponseEntity.ok(Map.of("authenticated", false));
        return users.findById(userId.longValue())
                .map(user -> ResponseEntity.ok(Map.of("authenticated", true, "user", publicUser(user))))
                .orElseGet(() -> ResponseEntity.ok(Map.of("authenticated", false)));
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(HttpServletRequest request) {
        csrfService.requireValid(request);
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        return Map.of("success", true);
    }

    private void startSession(HttpServletRequest request, AppUser user) {
        HttpSession old = request.getSession(false); if (old != null) old.invalidate();
        HttpSession session = request.getSession(true);
        session.setAttribute(USER_ID, user.getId());
        session.setAttribute("decora.user-name", user.getName());
        csrfService.token(request);
    }
    private Map<String, Object> publicUser(AppUser user) { return Map.of("id", user.getId(), "name", user.getName(), "email", user.getEmail()); }
    public record Credentials(String name, String email, String password) {}
}
