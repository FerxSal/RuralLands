package org.example.rurallands.review;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class AiModelConfig {

    /**
     * Uses the Spring AI ChatModel when a provider is enabled (spring.ai.model.chat=bedrock-converse|anthropic);
     * otherwise reviews degrade to NEEDS_REVIEW instead of failing the application.
     */
    @Bean
    AiModelClient aiModelClient(ObjectProvider<ChatModel> chatModel,
                                @Value("${rurallands.ai.model-name:unconfigured}") String modelName) {
        ChatModel model = chatModel.getIfAvailable();
        if (model == null) {
            return new AiModelClient() {
                @Override public String modelName() { return "unconfigured"; }
                @Override public String complete(String systemPrompt, String userPrompt) {
                    throw new ModelUnavailableException("No chat model provider is configured");
                }
            };
        }
        if (modelName.isBlank() || modelName.equals("unconfigured")) {
            // Every stored review records the model name, so a provider without one is a config error.
            throw new IllegalStateException(
                    "A chat model is enabled but rurallands.ai.model-name (AI_MODEL_NAME) is not set");
        }
        var client = ChatClient.create(model);
        return new AiModelClient() {
            @Override public String modelName() { return modelName; }
            @Override public String complete(String systemPrompt, String userPrompt) {
                try {
                    return client.prompt().system(systemPrompt).user(userPrompt).call().content();
                } catch (RuntimeException e) {
                    throw new ModelUnavailableException("Model call failed", e);
                }
            }
        };
    }
}
