package com.aidecor.auth;

import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private final UserRepository users;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder(12);
    public AuthService(UserRepository users) { this.users = users; }

    @Transactional
    public AppUser register(String rawName, String rawEmail, String password) {
        String name = rawName == null ? "" : rawName.trim();
        String email = normalize(rawEmail);
        validateCredentials(name, email, password, true);
        if (users.existsByEmail(email)) throw new AuthException(409, "An account with this email already exists.");
        return users.save(new AppUser(email, name, passwordEncoder.encode(password)));
    }

    @Transactional(readOnly = true)
    public AppUser login(String rawEmail, String password) {
        String email = normalize(rawEmail);
        if (email.isBlank() || password == null || password.isBlank()) throw new AuthException(400, "Enter your email and password.");
        AppUser user = users.findByEmail(email).orElse(null);
        if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) throw new AuthException(401, "Email or password is incorrect.");
        return user;
    }

    private void validateCredentials(String name, String email, String password, boolean registration) {
        if (registration && (name.length() < 2 || name.length() > 80)) throw new AuthException(400, "Name must be between 2 and 80 characters.");
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) throw new AuthException(400, "Enter a valid email address.");
        if (password == null || password.length() < 8 || password.length() > 72) throw new AuthException(400, "Password must be between 8 and 72 characters.");
    }
    private String normalize(String email) { return email == null ? "" : email.trim().toLowerCase(Locale.ROOT); }
}
