package com.aidecor.ai;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class DesignService {
    private static final Set<String> STYLES = Set.of("Modern", "Minimal", "Warm");
    private static final Set<String> CATEGORIES = Set.of("sofa", "chair", "table", "bed", "fan", "chandelier", "vase");
    private static final String MODEL = "@cf/black-forest-labs/flux-2-klein-9b";
    private static final String[] ORDINALS = {"second", "third", "fourth"};
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();

    @Value("${decora.image-provider}") private String provider;
    @Value("${decora.cloudflare.account-id}") private String accountId;
    @Value("${decora.cloudflare.api-token}") private String apiToken;
    @Value("${decora.gemini.api-key}") private String geminiKey;

    public DesignService(ObjectMapper mapper) { this.mapper = mapper; }

    public Map<String, Object> design(MultipartFile roomImage, MultipartFile[] uploads, String style, String furnitureJson) {
        String selectedProvider = provider.toLowerCase();
        if (roomImage == null || roomImage.isEmpty()) throw bad("A roomImage file is required.", selectedProvider);
        validateImage(roomImage, selectedProvider);
        if (!STYLES.contains(style)) throw bad("Choose a supported design style.", selectedProvider);
        List<FurnitureProduct> products = parseFurniture(furnitureJson, selectedProvider);
        Map<String, MultipartFile> byName = new java.util.HashMap<>();
        if (uploads != null) for (MultipartFile file : uploads) {
            validateImage(file, selectedProvider);
            byName.put(file.getOriginalFilename(), file);
        }
        List<FurnitureProduct> referenced = products.stream().filter(p -> p.referenceImageName() != null && byName.containsKey(p.referenceImageName())).limit(3).toList();
        String prompt = buildPrompt(style, products, referenced);
        try {
            GeneratedImage image = switch (selectedProvider) {
                case "cloudflare" -> cloudflare(roomImage, referenced.stream().map(p -> byName.get(p.referenceImageName())).toList(), prompt);
                case "gemini" -> gemini(roomImage, referenced.stream().map(p -> byName.get(p.referenceImageName())).toList(), prompt);
                default -> throw new DesignException(500, "Unsupported image provider.", 0, selectedProvider, false, null);
            };
            return Map.of("success", true, "generatedImage", "data:" + image.mime() + ";base64," + image.base64(), "message", "Your room design was generated successfully.");
        } catch (DesignException ex) { throw ex; }
        catch (Exception ex) { throw providerError(ex, selectedProvider); }
    }

    private List<FurnitureProduct> parseFurniture(String json, String selectedProvider) {
        try {
            List<Map<String, Object>> rows = mapper.readValue(json, new TypeReference<>() {});
            if (rows.isEmpty() || rows.size() > 20) throw bad("Select between 1 and 20 furniture products.", selectedProvider);
            List<FurnitureProduct> result = new ArrayList<>();
            for (Map<String, Object> row : rows) {
                String id = string(row.get("id")), name = string(row.get("name")), category = string(row.get("category")), material = string(row.get("material"));
                if (id == null || name == null || !CATEGORIES.contains(category) || material == null || !number(row.get("price"))) throw bad("One or more selected furniture products are invalid.", selectedProvider);
                result.add(new FurnitureProduct(id, name, category, material, ((Number) row.get("price")).doubleValue(), string(row.get("referenceImageName"))));
            }
            return result;
        } catch (IOException ex) { throw bad("Furniture selection must be valid JSON.", selectedProvider); }
    }

    private String buildPrompt(String style, List<FurnitureProduct> products, List<FurnitureProduct> refs) {
        String furniture = products.stream().map(p -> p.name() + " (" + p.category() + ", " + p.material() + ")").reduce((a,b) -> a + "; " + b).orElse("");
        StringBuilder refText = new StringBuilder();
        for (int i = 0; i < refs.size(); i++) refText.append(" The ").append(ORDINALS[i]).append(" image is the catalog reference for the ").append(refs.get(i).name()).append("; match its shape, color and material.");
        return "Edit the first image, which is a photo of a room. Keep the room's walls, windows, doors, floor, ceiling, camera angle and layout exactly unchanged. Add the following furniture naturally, with correct scale, perspective, lighting and shadows: " + furniture + "." + refText + " Interior style: " + style + ". Do not add any other furniture.";
    }

    private GeneratedImage cloudflare(MultipartFile room, List<MultipartFile> refs, String prompt) throws Exception {
        String boundary = "----Decora" + UUID.randomUUID();
        List<byte[]> pieces = new ArrayList<>();
        field(pieces, boundary, "prompt", prompt);
        file(pieces, boundary, "input_image_0", "room" + extension(room), room.getBytes());
        for (int i = 0; i < refs.size(); i++) file(pieces, boundary, "input_image_" + (i + 1), "reference" + i + extension(refs.get(i)), refs.get(i).getBytes());
        field(pieces, boundary, "width", "1024");
        field(pieces, boundary, "height", "1024");
        pieces.add(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        byte[] body = join(pieces);
        HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.cloudflare.com/client/v4/accounts/" + accountId + "/ai/run/" + MODEL))
                .timeout(Duration.ofSeconds(100)).header("Authorization", "Bearer " + apiToken)
                .header("Content-Type", "multipart/form-data; boundary=" + boundary).POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        Map<String, Object> result = mapper.readValue(response.body(), new TypeReference<>() {});
        if (response.statusCode() < 200 || response.statusCode() >= 300 || !Boolean.TRUE.equals(result.get("success"))) {
            String message = "Cloudflare request failed.";
            Object errors = result.get("errors");
            if (errors instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> e) message = String.valueOf(e.get("message"));
            throw new ProviderFailure(message, response.statusCode());
        }
        Object payload = result.get("result");
        if (!(payload instanceof Map<?, ?> map) || map.get("image") == null) throw new ProviderFailure("Cloudflare completed without returning an image.", response.statusCode());
        String base64 = String.valueOf(map.get("image"));
        String mime = base64.startsWith("/9j/") ? "image/jpeg" : base64.startsWith("UklGR") ? "image/webp" : "image/png";
        return new GeneratedImage(mime, base64);
    }

    private GeneratedImage gemini(MultipartFile room, List<MultipartFile> refs, String prompt) throws Exception {
        if (geminiKey.isBlank()) throw new DesignException(500, "GEMINI_API_KEY is missing. Configure it and restart the server.", 0, "gemini", false, null);
        List<Map<String, Object>> parts = new ArrayList<>();
        parts.add(Map.of("text", prompt));
        parts.add(Map.of("text", "The next image is the original room photograph."));
        parts.add(imagePart(room));
        for (MultipartFile ref : refs) { parts.add(Map.of("text", "The next image is a catalog reference for the selected furniture.")); parts.add(imagePart(ref)); }
        Map<String, Object> payload = Map.of("contents", List.of(Map.of("role", "user", "parts", parts)), "generationConfig", Map.of("responseModalities", List.of("TEXT", "IMAGE")));
        HttpRequest request = HttpRequest.newBuilder(URI.create("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=" + geminiKey))
                .timeout(Duration.ofSeconds(100)).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        Map<String, Object> root = mapper.readValue(response.body(), new TypeReference<>() {});
        if (response.statusCode() < 200 || response.statusCode() >= 300) throw new ProviderFailure("Gemini request failed.", response.statusCode());
        Map<?, ?> candidate = (Map<?, ?>) ((List<?>) root.get("candidates")).get(0);
        Map<?, ?> content = (Map<?, ?>) candidate.get("content");
        for (Object obj : (List<?>) content.get("parts")) if (obj instanceof Map<?, ?> part && part.get("inlineData") instanceof Map<?, ?> data && data.get("data") != null) return new GeneratedImage(String.valueOf(data.get("mimeType")), String.valueOf(data.get("data")));
        throw new ProviderFailure("Gemini completed without returning an image.", response.statusCode());
    }

    private Map<String, Object> imagePart(MultipartFile file) throws IOException { return Map.of("inlineData", Map.of("mimeType", file.getContentType(), "data", Base64.getEncoder().encodeToString(file.getBytes()))); }
    private void validateImage(MultipartFile file, String selectedProvider) {
        String mime = file.getContentType();
        if (file.getSize() > 10L * 1024 * 1024) throw bad("Each image must be 10 MB or smaller.", selectedProvider);
        if (!Set.of("image/jpeg", "image/png", "image/webp").contains(mime)) throw bad("Only JPG, JPEG, PNG, and WEBP images are supported.", selectedProvider);
    }
    private void field(List<byte[]> parts, String boundary, String name, String value) { parts.add(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n").getBytes(StandardCharsets.UTF_8)); }
    private void file(List<byte[]> parts, String boundary, String name, String filename, byte[] data) { parts.add(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"; filename=\"" + filename + "\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8)); parts.add(data); parts.add("\r\n".getBytes(StandardCharsets.UTF_8)); }
    private byte[] join(List<byte[]> parts) { int length = parts.stream().mapToInt(a -> a.length).sum(); byte[] out = new byte[length]; int offset = 0; for (byte[] part : parts) { System.arraycopy(part, 0, out, offset, part.length); offset += part.length; } return out; }
    private String extension(MultipartFile f) { return f.getOriginalFilename() != null && f.getOriginalFilename().toLowerCase().endsWith(".webp") ? ".webp" : f.getContentType().equals("image/png") ? ".png" : ".jpg"; }
    private String string(Object value) { return value instanceof String s && !s.isBlank() ? s : null; }
    private boolean number(Object value) { return value instanceof Number n && Double.isFinite(n.doubleValue()); }
    private DesignException bad(String message, String selectedProvider) { return new DesignException(400, message, 0, selectedProvider, false, null); }
    private DesignException providerError(Exception ex, String selectedProvider) {
        int status = ex instanceof ProviderFailure p ? p.status : 502;
        String text = ex.getMessage() == null ? "" : ex.getMessage().toLowerCase();
        if (status == 429 || text.contains("quota") || text.contains("neurons")) {
            String retry = LocalDate.now(ZoneOffset.UTC).plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC).toString();
            return new DesignException(429, "Daily image limit reached. Please wait for the limit to reset.", status, selectedProvider, true, retry);
        }
        if (status == 401 || status == 403) return new DesignException(502, selectedProvider.equals("gemini") ? "Gemini rejected the API key. Check GEMINI_API_KEY." : "Cloudflare rejected the credentials. Check CF_ACCOUNT_ID and CF_API_TOKEN.", status, selectedProvider, false, null);
        if (status == 504 || ex instanceof java.net.http.HttpTimeoutException) return new DesignException(504, "Image generation took too long. Please try again.", status, selectedProvider, false, null);
        if (status == 400 || status == 413 || status == 415) return new DesignException(400, "One of the supplied images could not be processed. Try a different JPG, PNG or WEBP image.", status, selectedProvider, false, null);
        return new DesignException(502, selectedProvider + " could not generate an image right now. Please try again.", status, selectedProvider, false, null);
    }
    private record GeneratedImage(String mime, String base64) {}
    private static class ProviderFailure extends RuntimeException { final int status; ProviderFailure(String message, int status) { super(message); this.status = status; } }
}
