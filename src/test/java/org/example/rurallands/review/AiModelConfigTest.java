package org.example.rurallands.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class AiModelConfigTest {

    final ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(AiModelConfig.class);

    @Test
    void withoutProviderTheClientReportsUnavailable() {
        runner.run(ctx -> {
            var client = ctx.getBean(AiModelClient.class);
            assertThat(client.modelName()).isEqualTo("unconfigured");
            assertThatThrownBy(() -> client.complete("s", "u")).isInstanceOf(ModelUnavailableException.class);
        });
    }

    @Test
    void withProviderTheChatModelIsUsedAndNamed() {
        var chat = mock(ChatModel.class);
        when(chat.getDefaultOptions()).thenReturn(ChatOptions.builder().build());
        when(chat.getOptions()).thenReturn(ChatOptions.builder().build());
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(java.util.List.of(new Generation(new AssistantMessage("{\"ok\":true}")))));

        runner.withBean(ChatModel.class, () -> chat)
                .withPropertyValues("rurallands.ai.model-name=test-model")
                .run(ctx -> {
                    var client = ctx.getBean(AiModelClient.class);
                    assertThat(client.modelName()).isEqualTo("test-model");
                    assertThat(client.complete("system", "user")).isEqualTo("{\"ok\":true}");
                });
    }

    @Test
    void providerFailuresBecomeModelUnavailable() {
        var chat = mock(ChatModel.class);
        when(chat.getDefaultOptions()).thenReturn(ChatOptions.builder().build());
        when(chat.getOptions()).thenReturn(ChatOptions.builder().build());
        when(chat.call(any(Prompt.class))).thenThrow(new RuntimeException("boom"));

        runner.withBean(ChatModel.class, () -> chat)
                .withPropertyValues("rurallands.ai.model-name=test-model")
                .run(ctx -> assertThatThrownBy(() -> ctx.getBean(AiModelClient.class).complete("s", "u"))
                        .isInstanceOf(ModelUnavailableException.class));
    }

    @Test
    void providerWithoutModelNameFailsFast() {
        runner.withBean(ChatModel.class, () -> mock(ChatModel.class))
                .run(ctx -> assertThat(ctx).hasFailed());
    }
}
