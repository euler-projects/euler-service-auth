/*
 * Copyright 2013-present the original author or authors.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package org.eulerframework.uc.resend;

import org.eulerframework.common.http.Header;
import org.eulerframework.common.http.HttpMethod;
import org.eulerframework.common.http.HttpRequest;
import org.eulerframework.common.http.HttpResponse;
import org.eulerframework.common.http.HttpTemplate;
import org.eulerframework.common.http.request.StringRequestBody;
import org.eulerframework.common.util.jackson.JacksonUtils;
import org.eulerframework.security.authentication.otp.OneTimePasswordChannelNotFoundException;
import org.eulerframework.security.authentication.otp.OneTimePasswordDelivering;
import org.eulerframework.security.authentication.otp.OneTimePasswordDeliveryException;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ResendEmailOneTimePasswordChannelTests {

    private static final Executor DIRECT_EXECUTOR = Runnable::run;

    @Test
    void sendsResendTemplatePayloadWithFromNameAndDefaultTemplate() {
        ResendProperties properties = baseProperties();
        AtomicReference<HttpRequest> captured = new AtomicReference<>();
        HttpTemplate httpTemplate = request -> {
            captured.set(request);
            return jsonResponse(200, "{\"id\":\"re_email_123\"}");
        };

        ResendEmailOneTimePasswordChannel channel =
                new ResendEmailOneTimePasswordChannel(properties, httpTemplate, DIRECT_EXECUTOR);

        channel.send(new OneTimePasswordDelivering(
                "email", "alice@example.com", null, "482910", Duration.ofSeconds(90))).join();

        HttpRequest request = captured.get();
        assertThat(request).isNotNull();
        assertThat(request.getMethod()).isEqualTo(HttpMethod.POST);
        assertThat(request.getUri().toString()).isEqualTo(ResendProperties.DEFAULT_API_URL);
        assertThat(findHeader(request, "Authorization")).isEqualTo("Bearer re_test_key");
        assertThat(findHeader(request, "Content-Type")).startsWith("application/json");

        Map<String, Object> payload = readPayload(request);
        assertThat(payload.get("from")).isEqualTo("Euler Projects <no-reply@eulerproject.org>");
        assertThat(payload.get("to")).isEqualTo(List.of("alice@example.com"));
        assertThat(payload).doesNotContainKey("subject");

        Map<?, ?> template = (Map<?, ?>) payload.get("template");
        assertThat(template.get("id")).isEqualTo("otp-default");
        assertThat(template.get("variables")).isEqualTo(Map.of(
                "code", "482910",
                "minutes", "2"));
    }

    @Test
    void selectsPurposeTemplateAndOptionalSubjectAndQuotesSpecialSenderName() {
        ResendProperties properties = baseProperties();
        properties.getFrom().setName("Euler, Inc.");
        properties.setSubject("Your verification code");
        properties.getTemplates().put("login", "tpl-login-123");

        AtomicReference<HttpRequest> captured = new AtomicReference<>();
        HttpTemplate httpTemplate = request -> {
            captured.set(request);
            return jsonResponse(200, "{\"id\":\"re_email_456\"}");
        };

        ResendEmailOneTimePasswordChannel channel =
                new ResendEmailOneTimePasswordChannel(properties, httpTemplate, DIRECT_EXECUTOR);

        channel.send(new OneTimePasswordDelivering(
                "email", "bob@example.com", "login", "654321", Duration.ofMinutes(5))).join();

        Map<?, ?> payload = readPayload(captured.get());
        assertThat(payload.get("from")).isEqualTo("\"Euler, Inc.\" <no-reply@eulerproject.org>");
        assertThat(payload.get("subject")).isEqualTo("Your verification code");

        Map<?, ?> template = (Map<?, ?>) payload.get("template");
        assertThat(template.get("id")).isEqualTo("tpl-login-123");
        assertThat(template.get("variables")).isEqualTo(Map.of(
                "code", "654321",
                "minutes", "5"));
    }

    @Test
    void omitsFromWhenNotConfiguredSoResendUsesTemplateDefault() {
        ResendProperties properties = new ResendProperties();
        properties.setApiKey("re_test_key");
        properties.getTemplates().put(ResendProperties.DEFAULT_TEMPLATE_KEY, "otp-default");

        AtomicReference<HttpRequest> captured = new AtomicReference<>();
        HttpTemplate httpTemplate = request -> {
            captured.set(request);
            return jsonResponse(200, "{\"id\":\"re_email_789\"}");
        };

        ResendEmailOneTimePasswordChannel channel =
                new ResendEmailOneTimePasswordChannel(properties, httpTemplate, DIRECT_EXECUTOR);

        channel.send(new OneTimePasswordDelivering(
                "email", "carol@example.com", "unknown-purpose", "111222", Duration.ofSeconds(60))).join();

        Map<String, Object> payload = readPayload(captured.get());
        assertThat(payload).doesNotContainKey("from");
        Map<?, ?> template = (Map<?, ?>) payload.get("template");
        assertThat(template.get("id")).isEqualTo("otp-default");
        assertThat(template.get("variables")).isEqualTo(Map.of(
                "code", "111222",
                "minutes", "1"));
    }

    @Test
    void failsWithDeliveryExceptionOnNon2xxResponse() {
        HttpTemplate httpTemplate = request -> jsonResponse(422, "{\"message\":\"Invalid template\"}");
        ResendEmailOneTimePasswordChannel channel =
                new ResendEmailOneTimePasswordChannel(baseProperties(), httpTemplate, DIRECT_EXECUTOR);

        assertThatThrownBy(() -> channel.send(new OneTimePasswordDelivering(
                "email", "alice@example.com", null, "482910", Duration.ofMinutes(5))).join())
                .isInstanceOf(CompletionException.class)
                .hasCauseInstanceOf(OneTimePasswordDeliveryException.class)
                .hasMessageContaining("HTTP 422")
                .hasMessageContaining("Invalid template");
    }

    @Test
    void failsWithDeliveryExceptionOnIoError() {
        HttpTemplate httpTemplate = request -> {
            throw new IOException("connection refused");
        };
        ResendEmailOneTimePasswordChannel channel =
                new ResendEmailOneTimePasswordChannel(baseProperties(), httpTemplate, DIRECT_EXECUTOR);

        assertThatThrownBy(() -> channel.send(new OneTimePasswordDelivering(
                "email", "alice@example.com", null, "482910", Duration.ofMinutes(5))).join())
                .isInstanceOf(CompletionException.class)
                .hasCauseInstanceOf(OneTimePasswordDeliveryException.class)
                .hasMessageContaining("Failed to call Resend mail send API");
    }

    @Test
    void rejectsUnsupportedChannelSynchronously() {
        ResendEmailOneTimePasswordChannel channel = new ResendEmailOneTimePasswordChannel(
                baseProperties(), request -> jsonResponse(200, "{}"), DIRECT_EXECUTOR);

        assertThatThrownBy(() -> channel.send(new OneTimePasswordDelivering(
                "sms", "+15550001234", null, "482910", Duration.ofMinutes(5))))
                .isInstanceOf(OneTimePasswordChannelNotFoundException.class);
    }

    @Test
    void validatesRequiredPropertiesOnConstruction() {
        ResendProperties missingKey = new ResendProperties();
        missingKey.getTemplates().put("default", "otp-default");
        assertThatThrownBy(() -> new ResendEmailOneTimePasswordChannel(missingKey, DIRECT_EXECUTOR))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("resend.api-key");

        ResendProperties missingDefaultTemplate = new ResendProperties();
        missingDefaultTemplate.setApiKey("re_test_key");
        assertThatThrownBy(() -> new ResendEmailOneTimePasswordChannel(missingDefaultTemplate, DIRECT_EXECUTOR))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("resend.templates.default");
    }

    private static ResendProperties baseProperties() {
        ResendProperties properties = new ResendProperties();
        properties.setApiKey("re_test_key");
        properties.getFrom().setEmail("no-reply@eulerproject.org");
        properties.getFrom().setName("Euler Projects");
        properties.getTemplates().put(ResendProperties.DEFAULT_TEMPLATE_KEY, "otp-default");
        return properties;
    }

    private static HttpResponse jsonResponse(int status, String body) {
        return HttpResponse.newBuilder()
                .status(status)
                .header("Content-Type", "application/json")
                .content(new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)))
                .build();
    }

    private static String findHeader(HttpRequest request, String name) {
        return request.getHeaders().stream()
                .filter(header -> header.getName().equalsIgnoreCase(name))
                .map(Header::getValue)
                .findFirst()
                .orElse(null);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> readPayload(HttpRequest request) {
        assertThat(request.getBody()).isInstanceOf(StringRequestBody.class);
        String json = ((StringRequestBody) request.getBody()).getContent();
        return JacksonUtils.readValue(json, Map.class);
    }
}
