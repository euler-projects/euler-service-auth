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

import org.eulerframework.common.http.ContentType;
import org.eulerframework.common.http.HttpRequest;
import org.eulerframework.common.http.HttpResponse;
import org.eulerframework.common.http.HttpTemplate;
import org.eulerframework.common.http.JdkHttpClientTemplate;
import org.eulerframework.common.http.ResponseBody;
import org.eulerframework.common.http.request.StringRequestBody;
import org.eulerframework.common.util.jackson.JacksonUtils;
import org.eulerframework.security.authentication.otp.AbstractAsyncOneTimePasswordChannel;
import org.eulerframework.security.authentication.otp.OneTimePasswordChannel;
import org.eulerframework.security.authentication.otp.OneTimePasswordDelivering;
import org.eulerframework.security.authentication.otp.OneTimePasswordDeliveryException;
import org.springframework.util.Assert;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.net.URISyntaxException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;

/**
 * {@link OneTimePasswordChannel} backed by the Resend send email API using
 * Resend Templates. Extends {@link AbstractAsyncOneTimePasswordChannel}, so the
 * blocking HTTP call runs on the injected executor and never blocks the OTP
 * issue request thread.
 * <p>
 * Selects a published Resend template id or alias by
 * {@link OneTimePasswordDelivering#purpose() purpose}, falling back to the
 * {@link ResendProperties#DEFAULT_TEMPLATE_KEY default} template when the
 * purpose is empty or has no dedicated entry. The template receives
 * {@code code} (the OTP value) and {@code minutes} (the OTP validity in
 * rounded-up minutes) as template variables.
 *
 * @see <a href="https://resend.com/docs/api-reference/emails/send-email">
 * Resend Send Email API</a>
 */
public class ResendEmailOneTimePasswordChannel extends AbstractAsyncOneTimePasswordChannel {

    private static final String CHANNEL_NAME = "email";

    private final HttpTemplate httpTemplate;
    private final String apiKey;
    private final String apiUrl;
    private final String fromHeader;
    private final String subject;
    private final Map<String, String> templates;

    public ResendEmailOneTimePasswordChannel(ResendProperties properties, Executor executor) {
        this(properties, JdkHttpClientTemplate.INSTANCE, executor);
    }

    public ResendEmailOneTimePasswordChannel(ResendProperties properties, HttpTemplate httpTemplate, Executor executor) {
        super(executor);
        Assert.notNull(properties, "properties must not be null");
        Assert.hasText(properties.getApiKey(), "resend.api-key must be configured");
        Assert.hasText(properties.getApiUrl(), "resend.api-url must be configured");
        Assert.notNull(properties.getTemplates(), "resend.templates must not be null");
        Assert.hasText(properties.getTemplates().get(ResendProperties.DEFAULT_TEMPLATE_KEY),
                "resend.templates." + ResendProperties.DEFAULT_TEMPLATE_KEY
                        + " is required as the fallback template");
        Assert.notNull(httpTemplate, "httpTemplate must not be null");
        this.apiKey = properties.getApiKey();
        this.apiUrl = properties.getApiUrl();
        this.fromHeader = formatFrom(properties.getFrom());
        this.subject = StringUtils.hasText(properties.getSubject()) ? properties.getSubject().trim() : null;
        this.templates = Map.copyOf(properties.getTemplates());
        this.httpTemplate = httpTemplate;
    }

    @Override
    public String getChannel() {
        return CHANNEL_NAME;
    }

    @Override
    protected void doSend(OneTimePasswordDelivering delivering) throws OneTimePasswordDeliveryException {
        // Defensive re-check; unsupported channels are already rejected
        // synchronously by AbstractAsyncOneTimePasswordChannel via supports().
        Assert.isTrue(CHANNEL_NAME.equalsIgnoreCase(delivering.channel()),
                "ResendEmailOneTimePasswordChannel only support email channel.");

        StringRequestBody body = new StringRequestBody(
                JacksonUtils.writeValueAsString(buildPayload(delivering)),
                ContentType.APPLICATION_JSON);

        try (HttpResponse response = this.httpTemplate.execute(
                HttpRequest.post(this.apiUrl)
                        .header("Authorization", "Bearer " + this.apiKey)
                        .body(body)
                        .build())) {
            // Resend answers 200 OK with {"id": "..."} on success.
            if (response.getStatus() < 200 || response.getStatus() >= 300) {
                throw new OneTimePasswordDeliveryException("Resend mail request failed with HTTP "
                        + response.getStatus() + ", body=" + readBody(response));
            }
        } catch (IOException | URISyntaxException e) {
            throw new OneTimePasswordDeliveryException("Failed to call Resend mail send API", e);
        }
    }

    /**
     * Assemble the Resend {@code POST /emails} payload using the Templates API;
     * serialised by Jackson so recipient addresses and template variables are
     * always properly escaped.
     */
    private Map<String, Object> buildPayload(OneTimePasswordDelivering delivering) {
        Map<String, Object> variables = new LinkedHashMap<>();
        variables.put("code", delivering.otp());
        // Rounded-up minutes, e.g. a 90s TTL renders as "2".
        variables.put("minutes",
                String.valueOf((delivering.expiresIn().toSeconds() + 59) / 60));

        Map<String, Object> template = new LinkedHashMap<>();
        template.put("id", pickTemplate(delivering.purpose()));
        template.put("variables", variables);

        Map<String, Object> payload = new LinkedHashMap<>();
        if (StringUtils.hasText(this.fromHeader)) {
            payload.put("from", this.fromHeader);
        }
        payload.put("to", List.of(delivering.recipient()));
        if (StringUtils.hasText(this.subject)) {
            payload.put("subject", this.subject);
        }
        payload.put("template", template);
        return payload;
    }

    private String pickTemplate(String purpose) {
        if (StringUtils.hasText(purpose)) {
            String template = this.templates.get(purpose);
            if (StringUtils.hasText(template)) {
                return template;
            }
        }
        return this.templates.get(ResendProperties.DEFAULT_TEMPLATE_KEY);
    }

    private static String formatFrom(ResendProperties.From from) {
        if (from == null || !StringUtils.hasText(from.getEmail())) {
            return null;
        }
        String email = from.getEmail().trim();
        if (!StringUtils.hasText(from.getName())) {
            return email;
        }
        String name = from.getName().trim();
        if (needsQuoting(name)) {
            String escaped = name.replace("\\", "\\\\").replace("\"", "\\\"");
            return "\"" + escaped + "\" <" + email + ">";
        }
        return name + " <" + email + ">";
    }

    private static boolean needsQuoting(String name) {
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (c == '"' || c == '\\' || c == ',' || c == ';' || c == '<' || c == '>' || c == '(' || c == ')') {
                return true;
            }
        }
        return false;
    }

    private static String readBody(HttpResponse response) throws IOException {
        ResponseBody responseBody = response.getBody();
        if (responseBody == null) {
            return "";
        }
        String text = responseBody.asText();
        return text == null ? "" : text;
    }
}
