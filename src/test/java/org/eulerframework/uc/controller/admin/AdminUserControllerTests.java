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
package org.eulerframework.uc.controller.admin;

import org.eulerframework.uc.model.Authority;
import org.eulerframework.uc.model.User;
import org.eulerframework.uc.model.UserDto;
import org.eulerframework.uc.service.UserService;
import org.eulerframework.web.core.exception.web.api.ResourceNotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.MediaType;
import org.springframework.security.core.userdetails.UserDetailsPasswordService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminUserControllerTests {

    private static final String USER_ID = "user-1";

    @Mock
    UserService userService;

    @Mock
    PasswordEncoder passwordEncoder;

    @Mock
    UserDetailsPasswordService userDetailsPasswordService;

    private AutoCloseable mocks;
    private AdminUserController controller;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mocks = MockitoAnnotations.openMocks(this);
        this.controller = new AdminUserController(
                this.userService,
                this.passwordEncoder,
                this.userDetailsPasswordService
        );
        this.mockMvc = MockMvcBuilders.standaloneSetup(this.controller).build();
    }

    @AfterEach
    void tearDown() throws Exception {
        this.mocks.close();
    }

    @Test
    void getUserReturnsDtoWithoutPassword() throws Exception {
        when(this.userService.loadUserById(USER_ID)).thenReturn(persistedUser(true));

        this.mockMvc.perform(get("/admin/api/users/{userId}", USER_ID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(USER_ID))
                .andExpect(jsonPath("$.username").value("alice"))
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.authorities[0].authority").value("user"));
    }

    @Test
    void getUserThrowsNotFoundWhenMissing() {
        when(this.userService.loadUserById("missing")).thenReturn(null);

        assertThatThrownBy(() -> this.controller.getUser("missing"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void patchUserEnabledPassesOnlyEnabledAndReturnsUpdatedDto() throws Exception {
        when(this.userService.loadUserById(USER_ID)).thenReturn(persistedUser(false));

        this.mockMvc.perform(patch("/admin/api/users/{userId}", USER_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(USER_ID))
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.authorities[0].authority").value("user"));

        ArgumentCaptor<UserDto> captor = ArgumentCaptor.forClass(UserDto.class);
        verify(this.userService).patchUser(eq(USER_ID), captor.capture());
        UserDto sent = captor.getValue();
        assertThat(sent.getEnabled()).isFalse();
        assertThat(sent.getEmail()).isNull();
        assertThat(sent.getPhone()).isNull();
        assertThat(sent.getAccountNonExpired()).isNull();
        assertThat(sent.getAccountNonLocked()).isNull();
        assertThat(sent.getCredentialsNonExpired()).isNull();
        assertThat(sent.getAuthorities()).isNull();
        assertThat(sent.getTags()).isNull();
    }

    @Test
    void createUserReturnsCreatedAndOmitsPassword() throws Exception {
        when(this.passwordEncoder.encode("plain-secret")).thenReturn("{bcrypt}encoded");
        when(this.userService.createUser(any(User.class))).thenReturn(persistedUser(true));

        this.mockMvc.perform(post("/admin/api/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "alice",
                                  "password": "plain-secret",
                                  "enabled": true,
                                  "accountNonExpired": true,
                                  "accountNonLocked": true,
                                  "credentialsNonExpired": true,
                                  "authorities": [{"authority": "user"}]
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.userId").value(USER_ID))
                .andExpect(jsonPath("$.username").value("alice"))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.authorities[0].authority").value("user"));

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(this.userService).createUser(captor.capture());
        assertThat(captor.getValue().getPassword()).isEqualTo("{bcrypt}encoded");
        assertThat(captor.getValue().isEnabled()).isTrue();
    }

    @Test
    void listUsersReturnsDtosWithoutPassword() throws Exception {
        when(this.userService.listUsers(0, 10)).thenReturn(List.of(persistedUser(true)));

        this.mockMvc.perform(get("/admin/api/users").param("offset", "0").param("limit", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].userId").value(USER_ID))
                .andExpect(jsonPath("$[0].username").value("alice"))
                .andExpect(jsonPath("$[0].password").doesNotExist());
    }

    @Test
    void updateUserUsesPathUserIdAndReturnsUpdatedDto() throws Exception {
        when(this.userService.loadUserById(USER_ID)).thenReturn(persistedUser(true));

        this.mockMvc.perform(put("/admin/api/users/{userId}", USER_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "enabled": true,
                                  "accountNonExpired": true,
                                  "accountNonLocked": true,
                                  "credentialsNonExpired": true,
                                  "authorities": [{"authority": "user"}]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(USER_ID))
                .andExpect(jsonPath("$.password").doesNotExist());

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(this.userService).updateUser(captor.capture());
        assertThat(captor.getValue().getUserId()).isEqualTo(USER_ID);
        assertThat(captor.getValue().isEnabled()).isTrue();
    }

    private static User persistedUser(boolean enabled) {
        Authority roleUser = new Authority();
        roleUser.setAuthority("user");
        User user = new User();
        user.setUserId(USER_ID);
        user.setUsername("alice");
        user.setPassword("{bcrypt}secret");
        user.setEnabled(enabled);
        user.setAccountNonExpired(true);
        user.setAccountNonLocked(true);
        user.setCredentialsNonExpired(true);
        user.setAuthorities(List.of(roleUser));
        return user;
    }
}
