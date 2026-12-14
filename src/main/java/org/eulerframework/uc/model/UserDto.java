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
package org.eulerframework.uc.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.eulerframework.resource.Tag;
import org.eulerframework.security.core.EulerAuthority;
import org.eulerframework.security.core.EulerUser;

import java.util.Collection;
import java.util.Collections;

/**
 * Transport DTO for the Admin User API ({@code /admin/api/users}), shared by
 * both request and response payloads.
 *
 * <p>Unlike the domain model {@link User} (which implements {@link EulerUser}
 * with primitive {@code boolean} flags and non-null collection defaults), all
 * mutable fields here are nullable so that HTTP {@code PATCH} requests can
 * cleanly distinguish omitted fields ({@code null}, meaning "keep unchanged")
 * from explicit values (including {@code false} or an empty collection).
 *
 * <p>{@code password} is marked {@link JsonProperty.Access#WRITE_ONLY} so it
 * can be accepted on user creation while never being serialized in responses.
 */
public class UserDto {
    private String userId;
    private String username;
    private String email;
    private String phone;
    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private String password;
    private Collection<Authority> authorities;
    private Collection<Tag> tags;
    private Boolean accountNonExpired;
    private Boolean accountNonLocked;
    private Boolean credentialsNonExpired;
    private Boolean enabled;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public Collection<Authority> getAuthorities() {
        return authorities;
    }

    public void setAuthorities(Collection<Authority> authorities) {
        this.authorities = authorities;
    }

    public Collection<Tag> getTags() {
        return tags;
    }

    public void setTags(Collection<Tag> tags) {
        this.tags = tags;
    }

    public Boolean getAccountNonExpired() {
        return accountNonExpired;
    }

    public void setAccountNonExpired(Boolean accountNonExpired) {
        this.accountNonExpired = accountNonExpired;
    }

    public Boolean getAccountNonLocked() {
        return accountNonLocked;
    }

    public void setAccountNonLocked(Boolean accountNonLocked) {
        this.accountNonLocked = accountNonLocked;
    }

    public Boolean getCredentialsNonExpired() {
        return credentialsNonExpired;
    }

    public void setCredentialsNonExpired(Boolean credentialsNonExpired) {
        this.credentialsNonExpired = credentialsNonExpired;
    }

    public Boolean getEnabled() {
        return enabled;
    }

    public void setEnabled(Boolean enabled) {
        this.enabled = enabled;
    }

    /**
     * Materializes a domain {@link User} from this DTO for full-representation
     * paths (such as HTTP {@code PUT}). Absent boolean flags default to
     * {@code false} and absent collections default to empty lists.
     *
     * @return the populated domain model
     */
    public User toModel() {
        User model = new User();
        model.setUserId(this.userId);
        model.setUsername(this.username);
        model.setEmail(this.email);
        model.setPhone(this.phone);
        model.setPassword(this.password);
        model.setAuthorities(this.authorities != null ? this.authorities : Collections.emptyList());
        model.setTags(this.tags != null ? this.tags : Collections.emptyList());
        model.setAccountNonExpired(Boolean.TRUE.equals(this.accountNonExpired));
        model.setAccountNonLocked(Boolean.TRUE.equals(this.accountNonLocked));
        model.setCredentialsNonExpired(Boolean.TRUE.equals(this.credentialsNonExpired));
        model.setEnabled(Boolean.TRUE.equals(this.enabled));
        return model;
    }

    /**
     * Projects an {@link EulerUser} into its API transport form. Credentials
     * ({@code password}) are never copied.
     *
     * @param eulerUser the domain user, or {@code null}
     * @return the DTO, or {@code null} when {@code eulerUser} is {@code null}
     */
    public static UserDto fromModel(EulerUser eulerUser) {
        if (eulerUser == null) {
            return null;
        }
        UserDto dto = new UserDto();
        dto.setUserId(eulerUser.getUserId());
        dto.setUsername(eulerUser.getUsername());
        if (eulerUser instanceof User user) {
            dto.setEmail(user.getEmail());
            dto.setPhone(user.getPhone());
        }
        dto.setAccountNonExpired(eulerUser.isAccountNonExpired());
        dto.setAccountNonLocked(eulerUser.isAccountNonLocked());
        dto.setCredentialsNonExpired(eulerUser.isCredentialsNonExpired());
        dto.setEnabled(eulerUser.isEnabled());
        dto.setAuthorities(eulerUser.getAuthorities() == null
                ? Collections.emptyList()
                : eulerUser.getAuthorities().stream()
                        .map(UserDto::toAuthority)
                        .toList());
        dto.setTags(eulerUser.getTags() == null
                ? Collections.emptyList()
                : eulerUser.getTags().stream()
                        .map(tag -> new Tag(tag.key(), tag.value()))
                        .toList());
        return dto;
    }

    private static Authority toAuthority(EulerAuthority eulerAuthority) {
        if (eulerAuthority instanceof Authority authority) {
            return authority;
        }
        Authority authority = new Authority();
        authority.setAuthority(eulerAuthority.getAuthority());
        authority.setName(eulerAuthority.getName());
        authority.setDescription(eulerAuthority.getDescription());
        return authority;
    }
}
