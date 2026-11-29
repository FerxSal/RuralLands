package org.example.rurallands.review;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.example.rurallands.property.PropertyResponse;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** Loads the versioned prompt files from src/main/resources/prompts/. */
@Component
class ReviewPrompt {

    static final String VERSION = "property-review-v1";

    private final String system = read(VERSION + ".system.txt");
    private final String userTemplate = read(VERSION + ".user.txt");

    String system() {
        return system;
    }

    String user(PropertyResponse p) {
        return userTemplate
                .replace("{{title}}", p.title())
                .replace("{{areaHectares}}", p.areaHectares().toPlainString())
                .replace("{{latitude}}", Double.toString(p.latitude()))
                .replace("{{longitude}}", Double.toString(p.longitude()))
                .replace("{{cropType}}", p.cropType())
                .replace("{{description}}", p.description() == null ? "(not provided)" : p.description());
    }

    static String read(String name) {
        try (var in = new ClassPathResource("prompts/" + name).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot load prompt resource " + name, e);
        }
    }
}
