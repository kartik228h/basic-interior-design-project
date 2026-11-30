package com.aidecor.web;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
public class RequestRateLimiter {
    private static final int LIMIT = 10;
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private final Map<String, ArrayDeque<Instant>> requests = new HashMap<>();

    public synchronized boolean allow(String clientAddress) {
        Instant now = Instant.now();
        ArrayDeque<Instant> recent = requests.computeIfAbsent(clientAddress, ignored -> new ArrayDeque<>());
        while (!recent.isEmpty() && Duration.between(recent.peekFirst(), now).compareTo(WINDOW) >= 0) recent.removeFirst();
        if (recent.size() >= LIMIT) return false;
        recent.addLast(now);
        return true;
    }
}
