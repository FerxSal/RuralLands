package org.example.rurallands.review;

/** Provider-neutral model access (Amazon Bedrock, Anthropic API, a test fake...). */
public interface AiModelClient {

    String modelName();

    /** Returns the raw model text. Throws {@link ModelUnavailableException} if no model can be reached. */
    String complete(String systemPrompt, String userPrompt);
}
